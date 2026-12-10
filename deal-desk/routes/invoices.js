
const express = require('express');
const router = express.Router();

const Invoice = require('../models/Invoice');
const Deal = require('../models/Deal');

const auth = require('../middleware/auth');
const { guard, applyDataScope } = require('../middleware/guard');

const {
    processWebhookEvent,
    verifyWebhookSignature
} = require('../services/invoiceService');

// GET /api/billing/invoices
// Return invoices belonging to deals within the user's data scope.
router.get('/invoices', auth, guard('deal.view'), async (req, res) => {
    try {
        const allowedDeals = await Deal.find(
            applyDataScope(req, {})
        ).select('_id');

        const dealIds = allowedDeals.map(deal => deal._id);

        const invoices = await Invoice.find({
            dealId: { $in: dealIds }
        })
            .populate({
                path: 'dealId',
                select: 'title amount discountPercentage status customerId',
                populate: {
                    path: 'customerId',
                    select: 'name'
                }
            })
            .sort({ createdAt: -1 });

        return res.status(200).json(invoices);
    } catch (error) {
        console.error('Get invoices error:', error);
        return res.status(500).json({
            error: 'Unable to fetch invoices'
        });
    }
});

// POST /api/billing/webhook
router.post('/webhook', (req, res) => {
    const signature = req.headers['x-signature'];
    const rawBody = req.rawBody;

    if (!verifyWebhookSignature(rawBody, signature)) {
        return res.status(401).json({
            success: false,
            message: 'Invalid webhook signature'
        });
    }

    res.status(200).json({
        received: true
    });

    processWebhookEvent(
        req.body,
        rawBody,
        signature,
        req.app.get('io')
    ).catch(error => {
        console.error(
            'Webhook processing error:',
            error.message
        );
    });
});

module.exports = router;
