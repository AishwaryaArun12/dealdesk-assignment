
const express = require('express');
const router = express.Router();

const Invoice = require('../models/Invoice');
const Deal = require('../models/Deal');
const IntegrationLog = require('../models/IntegrationLog');

const auth = require('../middleware/auth');
const { guard, applyDataScope } = require('../middleware/guard');

const {
    processWebhookEvent,
    verifyWebhookSignature,
    pushInvoiceToBillPort,
    getIntegrationSettings
} = require('../services/invoiceService');

// Finance can inspect the integration audit trail when a push or webhook fails.
router.get('/integration-logs', auth, guard('invoice.issue'), async (req, res) => {
    try {
        const logs = await IntegrationLog.find({})
            .sort({ createdAt: -1 })
            .limit(200);
        return res.json(logs);
    } catch (error) {
        return res.status(500).json({ error: 'Unable to load integration logs' });
    }
});

router.get('/integration-status', auth, guard('invoice.issue'), (req, res) => {
    return res.json(getIntegrationSettings());
});

async function findInvoiceInScope(req, id) {
    const invoice = await Invoice.findById(id);
    if (!invoice) return null;

    const deal = await Deal.findOne(
        applyDataScope(req, { _id: invoice.dealId })
    );

    if (!deal) return null;
    return invoice;
}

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

// POST /api/billing/invoices/:id/retry
// Someone can act on a terminal failed push without creating a second BillPort invoice.
router.post('/invoices/:id/retry', auth, guard('invoice.issue'), async (req, res) => {
    try {
        const invoice = await findInvoiceInScope(req, req.params.id);

        if (!invoice) {
            return res.status(404).json({ error: 'Invoice not found' });
        }

        if (invoice.externalId) {
            return res.status(409).json({
                error: 'This invoice was already accepted by BillPort'
            });
        }

        if (invoice.status !== 'failed') {
            return res.status(409).json({
                error: 'Only a failed invoice push can be retried'
            });
        }

        invoice.status = 'pending';
        invoice.retryCount = 0;
        invoice.nextRetryAt = new Date();
        await invoice.save();

        setImmediate(() => {
            pushInvoiceToBillPort(invoice._id).catch((error) => {
                console.error('Manual invoice retry failed:', error.message);
            });
        });

        return res.json({
            message: 'Invoice push scheduled',
            invoice
        });
    } catch (error) {
        console.error('Retry invoice error:', error);
        return res.status(500).json({ error: 'Unable to retry invoice' });
    }
});

// POST /api/billing/invoices/:id/cancel
router.post('/invoices/:id/cancel', auth, guard('invoice.cancel'), async (req, res) => {
    try {
        const invoice = await findInvoiceInScope(req, req.params.id);

        if (!invoice) {
            return res.status(404).json({ error: 'Invoice not found' });
        }

        if (invoice.status === 'paid') {
            return res.status(409).json({ error: 'A paid invoice cannot be cancelled' });
        }

        if (invoice.status === 'cancelled') {
            return res.status(409).json({ error: 'Invoice is already cancelled' });
        }

        invoice.status = 'cancelled';
        invoice.nextRetryAt = null;
        await invoice.save();

        return res.json({
            message: 'Invoice cancelled',
            invoice
        });
    } catch (error) {
        console.error('Cancel invoice error:', error);
        return res.status(500).json({ error: 'Unable to cancel invoice' });
    }
});

// POST /api/billing/webhook
// Signature is checked against the raw body before the JSON is parsed.
router.post('/webhook', (req, res) => {
    const signature = req.headers['x-signature'];
    const rawBody = Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from('');

    if (!verifyWebhookSignature(rawBody, signature)) {
        return res.status(401).json({
            success: false,
            message: 'Invalid webhook signature'
        });
    }

    let payload;

    try {
        payload = JSON.parse(rawBody.toString('utf8'));
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: 'Webhook body is not valid JSON'
        });
    }

    res.status(200).json({
        received: true
    });

    processWebhookEvent(
        payload,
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
