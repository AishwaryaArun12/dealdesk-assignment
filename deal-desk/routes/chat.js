const express = require('express');
const router = express.Router();

const ChatThread = require('../models/ChatThread');
const ChatMessage = require('../models/ChatMessage');
const auth = require('../middleware/auth');
const { guard } = require('../middleware/guard');

// GET /chat/threads
// Only threads the logged-in user participates in, with preview and unread count.
router.get('/threads', auth, guard('chat.send'), async (req, res) => {
    try {
        const threads = await ChatThread.find({
            participants: req.user._id
        })
            .populate({
                path: 'dealId',
                select: 'title status customerId',
                populate: { path: 'customerId', select: 'name' }
            })
            .sort({ updatedAt: -1 });

        const payload = [];

        for (const thread of threads) {
            if (!thread.dealId) continue;

            const [lastMessage, unread] = await Promise.all([
                ChatMessage.findOne({ threadId: thread._id })
                    .sort({ createdAt: -1 })
                    .populate('senderId', 'name'),
                ChatMessage.countDocuments({
                    threadId: thread._id,
                    senderId: { $ne: req.user._id },
                    readBy: { $nin: [req.user._id] }
                })
            ]);

            payload.push({
                threadId: thread._id,
                dealId: thread.dealId._id,
                title: thread.dealId.title,
                status: thread.dealId.status,
                customer: thread.dealId.customerId?.name || 'Customer',
                unread,
                lastMessage: lastMessage
                    ? {
                        text: lastMessage.message,
                        sender: lastMessage.senderId?.name || 'User',
                        createdAt: lastMessage.createdAt
                    }
                    : null
            });
        }

        return res.json(payload);
    } catch (error) {
        console.error('List chat threads error:', error);
        return res.status(500).json({ error: 'Unable to load chat threads' });
    }
});

module.exports = router;
