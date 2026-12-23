const jwt = require('jsonwebtoken');
const User = require('../models/User');
const ChatThread = require('../models/ChatThread');
const ChatMessage = require('../models/ChatMessage');
const Deal = require('../models/Deal');
const { applyDataScope } = require('../middleware/guard');

function hasPermission(user, permission) {
    const permissions = user?.roleId?.permissions;
    return Array.isArray(permissions) && permissions.includes(permission);
}

function isParticipant(thread, userId) {
    return thread.participants.some((id) => String(id) === String(userId));
}

async function markThreadRead(threadId, userId) {
    await ChatMessage.updateMany(
        { threadId, readBy: { $nin: [userId] } },
        { $addToSet: { readBy: userId } }
    );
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

        socket.join(String(userId));

        try {
            const threads = await ChatThread.find({ participants: userId });
            threads.forEach((thread) => socket.join(String(thread._id)));
        } catch (err) {
            console.error('Error joining threads on connect:', err);
        }

        socket.on('join_thread', async ({ dealId }) => {
            try {
                const thread = await ChatThread.findOne({ dealId });

                if (!thread || !isParticipant(thread, userId)) {
                    return socket.emit('error', {
                        message: 'You are not a participant in this thread'
                    });
                }

                socket.join(String(thread._id));
                await markThreadRead(thread._id, userId);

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
                await markThreadRead(thread._id, userId);
            } catch (err) {
                socket.emit('error', { message: 'Failed to mark messages read' });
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
                    threadId: thread._id,
                    dealId,
                    message: populatedMessage
                });
            } catch (err) {
                socket.emit('error', { message: 'Failed to send message' });
            }
        });
    });
}

module.exports = initSocket;
