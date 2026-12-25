const jwt = require('jsonwebtoken');
const User = require('../models/User');
const ChatThread = require('../models/ChatThread');
const ChatMessage = require('../models/ChatMessage');
const Deal = require('../models/Deal');
const { applyDataScope } = require('../middleware/guard');

const onlineSockets = new Map();

function hasPermission(user, permission) {
    const permissions = user?.roleId?.permissions;
    return Array.isArray(permissions) && permissions.includes(permission);
}

function isParticipant(thread, userId) {
    return thread.participants.some((id) => String(id) === String(userId));
}

async function markThreadRead(threadId, userId) {
    const unreadMessages = await ChatMessage.find({
        threadId,
        senderId: { $ne: userId },
        readBy: { $nin: [userId] }
    }).select('_id');

    if (unreadMessages.length) {
        await ChatMessage.updateMany(
            { _id: { $in: unreadMessages.map((message) => message._id) } },
            { $addToSet: { readBy: userId } }
        );
    }

    return unreadMessages.map((message) => String(message._id));
}

function onlineParticipants(thread) {
    return thread.participants
        .map((participant) => String(participant._id || participant))
        .filter((participantId) => (onlineSockets.get(participantId)?.size || 0) > 0);
}

function emitPresenceSnapshot(socket, thread) {
    socket.emit('presence_snapshot', {
        dealId: String(thread.dealId),
        onlineUserIds: onlineParticipants(thread)
    });
}

function emitReadReceipt(io, thread, reader, messageIds) {
    if (!messageIds.length) return;

    io.to(String(thread._id)).emit('read_receipt', {
        dealId: String(thread.dealId),
        readerId: String(reader._id),
        messageIds
    });
}

function initSocket(io) {
    io.use(async (socket, next) => {
        try {
            const header = socket.handshake.headers.authorization;
            const token = socket.handshake.auth?.token ||
                (header && header.startsWith('Bearer ') ? header.split(' ')[1] : null);

            if (!token) {
                return next(new Error('Authentication error: Token missing'));
            }

            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            const userId = decoded.id || decoded.userId || decoded.sub;
            const user = await User.findById(userId)
                .populate('roleId')
                .populate('branchId');

            if (!user) {
                return next(new Error('Authentication error: User not found'));
            }

            socket.user = user;
            next();
        } catch (err) {
            next(new Error('Authentication error: Invalid token'));
        }
    });

    io.on('connection', async (socket) => {
        const userId = socket.user._id;
        const userKey = String(userId);
        const userSockets = onlineSockets.get(userKey) || new Set();
        const wasOnline = userSockets.size > 0;
        userSockets.add(socket.id);
        onlineSockets.set(userKey, userSockets);
        socket.data.threadIds = new Set();
        socket.data.threadDealIds = new Map();

        socket.join(userKey);

        // Register event handlers without waiting for this query. A client can
        // emit join_thread immediately after connect; delaying handlers until
        // MongoDB responds can silently drop that first event.
        ChatThread.find({ participants: userId })
            .then((threads) => {
                threads.forEach((thread) => {
                    const threadId = String(thread._id);
                    socket.join(threadId);
                    socket.data.threadIds.add(threadId);
                    socket.data.threadDealIds.set(threadId, String(thread.dealId));
                    emitPresenceSnapshot(socket, thread);
                    if (!wasOnline) {
                        io.to(threadId).emit('presence_update', {
                            dealId: String(thread.dealId),
                            userId: userKey,
                            online: true
                        });
                    }
                });
            })
            .catch((err) => {
                console.error('Error joining threads on connect:', err);
            });

        socket.on('join_thread', async ({ dealId }) => {
            try {
                const thread = await ChatThread.findOne({ dealId });

                if (!thread || !isParticipant(thread, userId)) {
                    return socket.emit('thread_access', {
                        dealId: String(dealId),
                        isParticipant: false
                    });
                }

                socket.emit('thread_access', {
                    dealId: String(dealId),
                    isParticipant: true
                });
                const threadId = String(thread._id);
                socket.join(threadId);
                socket.data.threadIds.add(threadId);
                socket.data.threadDealIds.set(threadId, String(thread.dealId));
                emitPresenceSnapshot(socket, thread);
                const readMessageIds = await markThreadRead(thread._id, userId);
                emitReadReceipt(io, thread, socket.user, readMessageIds);
                socket.emit('thread_read', { dealId: String(dealId) });

                const history = await ChatMessage.find({ threadId: thread._id })
                    .populate('senderId', 'name email')
                    .sort({ createdAt: 1 });

                socket.emit('message_history', { dealId, messages: history });
                socket.emit('joined_thread', { threadId: thread._id, dealId });
            } catch (err) {
                socket.emit('error', { message: 'Failed to join thread' });
            }
        });

        socket.on('mark_read', async ({ dealId }) => {
            try {
                const thread = await ChatThread.findOne({ dealId });
                if (!thread || !isParticipant(thread, userId)) return;
                const readMessageIds = await markThreadRead(thread._id, userId);
                emitReadReceipt(io, thread, socket.user, readMessageIds);
                socket.emit('thread_read', { dealId: String(dealId) });
            } catch (err) {
                socket.emit('error', { message: 'Failed to mark messages read' });
            }
        });

        socket.on('typing', async ({ dealId, isTyping }) => {
            try {
                const thread = await ChatThread.findOne({ dealId }).select('_id participants');
                if (!thread || !isParticipant(thread, userId)) return;

                socket.to(String(thread._id)).emit('typing_update', {
                    dealId: String(dealId),
                    userId: userKey,
                    name: socket.user.name,
                    isTyping: Boolean(isTyping)
                });
            } catch (err) {
                socket.emit('error', { message: 'Unable to update typing status' });
            }
        });

        socket.on('send_message', async ({ dealId, message }) => {
            try {
                const text = String(message || '').trim();
                if (!text) {
                    return socket.emit('error', { message: 'Message is empty' });
                }

                if (!hasPermission(socket.user, 'chat.send')) {
                    return socket.emit('error', { message: 'You cannot send messages' });
                }

                let thread = await ChatThread.findOne({ dealId });
                if (!thread) {
                    return socket.emit('error', { message: 'Thread not found' });
                }

                if (!isParticipant(thread, userId)) {
                    const deal = await Deal.findOne(
                        applyDataScope({ user: socket.user }, { _id: dealId })
                    );

                    if (!deal) {
                        return socket.emit('error', {
                            message: 'You are not a participant in this thread'
                        });
                    }

                    thread.participants.push(userId);
                    await thread.save();
                    socket.join(String(thread._id));
                    socket.data.threadIds.add(String(thread._id));
                    socket.data.threadDealIds.set(String(thread._id), String(thread.dealId));
                    emitPresenceSnapshot(socket, thread);
                    socket.emit('thread_access', {
                        dealId: String(dealId),
                        isParticipant: true
                    });
                    io.to(String(thread._id)).emit('presence_update', {
                        dealId: String(thread.dealId),
                        userId: userKey,
                        online: true
                    });
                }

                const chatMessage = await ChatMessage.create({
                    threadId: thread._id,
                    senderId: userId,
                    message: text,
                    readBy: [userId]
                });

                await ChatThread.updateOne(
                    { _id: thread._id },
                    { $currentDate: { updatedAt: true } }
                );

                const populatedMessage = await ChatMessage.findById(chatMessage._id)
                    .populate('senderId', 'name email');

                io.to(String(thread._id)).emit('new_message', {
                    threadId: String(thread._id),
                    dealId: String(dealId),
                    message: populatedMessage
                });
            } catch (err) {
                socket.emit('error', { message: 'Failed to send message' });
            }
        });

        socket.on('disconnect', () => {
            const sockets = onlineSockets.get(userKey);
            if (!sockets) return;

            sockets.delete(socket.id);
            if (sockets.size > 0) return;

            onlineSockets.delete(userKey);
            for (const threadId of socket.data.threadIds || []) {
                io.to(threadId).emit('presence_update', {
                    dealId: socket.data.threadDealIds.get(threadId),
                    userId: userKey,
                    online: false
                });
            }
        });
    });
}

module.exports = initSocket;
