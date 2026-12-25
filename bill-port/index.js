
const express = require('express');
const crypto = require('crypto');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

function loadEnvFile() {
    const file = path.join(__dirname, '.env');
    if (!fs.existsSync(file)) return;

    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const separator = trimmed.indexOf('=');
        if (separator === -1) continue;
        const key = trimmed.slice(0, separator).trim();
        const value = trimmed.slice(separator + 1).trim().replace(/^["']|["']$/g, '');
        if (key && process.env[key] === undefined) {
            process.env[key] = value;
        }
    }
}

loadEnvFile();

const app = express();
let billingAvailable = true;

app.use(cors());

// Preserve raw request body for signature verification
app.use(express.json({
    verify: (req, res, buf) => {
        req.rawBody = buf;
    }
}));

const PORT = process.env.PORT || 4001;
const SHARED_SECRET =
    process.env.SHARED_SECRET || 'billport-super-secret-key-123';

    const DEALDESK_WEBHOOK_URL =
    process.env.DEALDESK_WEBHOOK_URL ||
    'http://localhost:4000/api/billing/webhook';
const FINAL_BILLING_STATUS =
    String(process.env.BILLPORT_FINAL_STATUS || 'PAID').toUpperCase() === 'FAILED'
        ? 'FAILED'
        : 'PAID';


// In-memory databases
const invoices = new Map();
const idempotencyStore = new Map();
const processedRequests = new Map();

// Generate HMAC signature
function generateSignature(rawBody) {
    return crypto
        .createHmac('sha256', SHARED_SECRET)
        .update(rawBody)
        .digest('hex');
}

// Verify HMAC signature
function verifySignature(rawBody, signature) {
    if (!signature || !rawBody) return false;

    const expectedSignature = Buffer.from(
        generateSignature(rawBody),
        'hex'
    );

    let receivedSignature;

    try {
        receivedSignature = Buffer.from(signature, 'hex');
    } catch (error) {
        return false;
    }

    if (receivedSignature.length !== expectedSignature.length) {
        return false;
    }

    return crypto.timingSafeEqual(
        expectedSignature,
        receivedSignature
    );
}

// Schedule the next invoice status update
function scheduleProgress(externalId) {
    const delay = Math.floor(Math.random() * 26000) + 5000;

    setTimeout(async () => {
        const invoice = invoices.get(externalId);

        if (!invoice) return;

        if (
            invoice.status === 'PAID' ||
            invoice.status === 'FAILED'
        ) {
            return;
        }

        let nextStatus;
        let nextSequence;

        switch (invoice.status) {
            case 'QUEUED':
                nextStatus = 'SENT';
                nextSequence = 1;
                break;

            case 'SENT':
                nextStatus = 'VIEWED';
                nextSequence = 2;
                break;

            case 'VIEWED':
                nextStatus = FINAL_BILLING_STATUS;
                nextSequence = 3;
                break;

            default:
                return;
        }

        invoice.status = nextStatus;
        invoice.sequence = nextSequence;
        invoice.updatedAt = new Date();

        console.log(
            `Invoice ${externalId} status updated to ${nextStatus}`
        );

        // About one in five VIEWED transitions also delivers PAID first.
        if (nextSequence === 2 && Math.random() < 0.2) {
            console.log('Misbehaviour: delivering PAID before VIEWED');
            await sendWebhook({
                externalId: invoice.externalId,
                status: 'PAID',
                sequence: 3
            });
        }

        await sendWebhook(invoice);

        // Continue until invoice reaches a final status
        if (
            nextStatus !== 'PAID' &&
            nextStatus !== 'FAILED'
        ) {
            scheduleProgress(externalId);
        }

    }, delay);
}

// Webhook testing controls
let webhookBlocked = false;

app.get('/admin/status', (req, res) => {
    res.json({ billingAvailable, webhookBlocked });
});

app.post('/admin/billing/availability', (req, res) => {
    if (typeof req.body?.available !== 'boolean') {
        return res.status(400).json({ error: 'available must be a boolean' });
    }
    billingAvailable = req.body.available;
    return res.json({ success: true, billingAvailable });
});

async function postWebhook(rawBody, signature) {
    return fetch(DEALDESK_WEBHOOK_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Signature': signature
        },
        body: rawBody,
        signal: AbortSignal.timeout(3000)
    });
}

// Automatic misbehaviour from the brief:
// 20% of webhooks are delivered twice, 10% are signed badly on the first try,
// and a delivery that gets no answer within 3 seconds is retried.
// Pass faithful: true for the recording controls so those scenarios stay deterministic.
async function sendWebhook(invoice, options = {}) {
    if (webhookBlocked) {
        console.log('Webhook delivery blocked:', invoice.externalId);
        return false;
    }

    const webhookPayload = {
        eventId: options.eventId || crypto.randomUUID(),
        externalId: invoice.externalId,
        status: invoice.status,
        sequence: invoice.sequence,
        occurredAt: new Date().toISOString()
    };

    const rawBody = JSON.stringify(webhookPayload);
    const goodSignature = generateSignature(rawBody);
    const maxAttempts = options.faithful ? 1 : 4;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (webhookBlocked) {
            console.log('Webhook blocked during retry.');
            return false;
        }

        const useBadSignature =
            !options.faithful && attempt === 1 && Math.random() < 0.1;
        const signature = useBadSignature
            ? crypto.randomBytes(32).toString('hex')
            : goodSignature;

        if (useBadSignature) {
            console.log('Misbehaviour: webhook signed with a bad signature');
        }

        try {
            const response = await postWebhook(rawBody, signature);

            if (response.ok) {
                console.log(
                    `Webhook delivered: ${invoice.externalId} | ${invoice.status} | seq ${invoice.sequence}`
                );

                if (!options.faithful && Math.random() < 0.2) {
                    console.log('Misbehaviour: duplicate webhook', webhookPayload.eventId);
                    await postWebhook(rawBody, goodSignature).catch((error) => {
                        console.error('Duplicate webhook failed:', error.message);
                    });
                }

                return true;
            }

            console.log(`Webhook attempt ${attempt} failed: HTTP ${response.status}`);
        } catch (error) {
            console.error(
                `Webhook attempt ${attempt} got no answer within 3s:`,
                error.message
            );
        }

        if (attempt < maxAttempts) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
        }
    }

    console.error(`Webhook delivery exhausted for ${invoice.externalId}`);
    return false;
}


// 1. POST /billing/invoices
app.post('/billing/invoices', async (req, res) => {
    try {
        if (!billingAvailable) {
            return res.status(503).json({
                error: 'BillPort billing is unavailable (acceptance test control)'
            });
        }

        const idempotencyKey =
            req.headers['idempotency-key'];

        const signature = req.headers['x-signature'];

        // Verify incoming request signature
        if (!verifySignature(req.rawBody, signature)) {
            return res.status(401).json({
                error: 'Invalid request signature'
            });
        }

        // Idempotency key is required
        if (!idempotencyKey) {
            return res.status(400).json({
                error: 'Idempotency-Key header is required'
            });
        }

        // Return existing invoice for duplicate requests
        if (idempotencyStore.has(idempotencyKey)) {
            const existingId =
                idempotencyStore.get(idempotencyKey);

            const existingInvoice = invoices.get(existingId);

            console.log(
                `Duplicate request detected: ${idempotencyKey}`
            );

            return res.status(201).json({
                externalId: existingInvoice.externalId,
                status: existingInvoice.status,
                updatedAt: existingInvoice.updatedAt
            });
        }

        // Simulate 15% chance of service unavailable
        if (Math.random() < 0.15) {
            console.log('Simulating 503 Service Unavailable');

            return res.status(503).json({
                error: 'BillPort service temporarily unavailable'
            });
        }

        // Generate external invoice ID
        const externalId =
            'ext_' + crypto.randomUUID();

        const newInvoice = {
            externalId,
            status: 'QUEUED',
            sequence: 0,
            updatedAt: new Date(),
            payload: req.body
        };

        // Reserve the idempotency key immediately.
        // This prevents duplicate invoice creation
        // even when the first request is delayed.
        invoices.set(externalId, newInvoice);
        idempotencyStore.set(idempotencyKey, externalId);

        const responseData = {
            externalId,
            status: 'QUEUED',
            updatedAt: newInvoice.updatedAt
        };

        // Simulate 10% chance of a 6-second delay
        const isDelayed = Math.random() < 0.10;

        if (isDelayed) {
            console.log('Simulating 6-second delay');

            await new Promise(resolve => {
                setTimeout(resolve, 6000);
            });
        }

        // Send invoice creation response
        res.status(201).json(responseData);

        // Start asynchronous status progression
        scheduleProgress(externalId);

    } catch (error) {
        console.error('Invoice creation error:', error);

        if (!res.headersSent) {
            res.status(500).json({
                error: 'Internal server error'
            });
        }
    }
});

// 2. GET /billing/invoices/:externalId
app.get('/billing/invoices/:externalId', (req, res) => {
    const externalId = req.params.externalId;

    const invoice = invoices.get(externalId);

    if (!invoice) {
        return res.status(404).json({
            error: 'Invoice not found'
        });
    }

    return res.status(200).json({
        externalId: invoice.externalId,
        status: invoice.status,
        sequence: invoice.sequence,
        updatedAt: invoice.updatedAt
    });
});


// Block webhook delivery.
app.post('/admin/webhooks/block', (req, res) => {
    webhookBlocked = true;

    res.json({
        success: true,
        webhookBlocked
    });
});

// Restore webhook delivery.
app.post('/admin/webhooks/unblock', (req, res) => {
    webhookBlocked = false;

    res.json({
        success: true,
        webhookBlocked
    });
});

// Replay the latest invoice webhook.
app.post('/admin/webhooks/:externalId/replay', async (req, res) => {
    const invoice = invoices.get(req.params.externalId);

    if (!invoice) {
        return res.status(404).json({
            error: 'Invoice not found'
        });
    }

    const deliveries = Number(req.body.deliveries) || 3;

    if (deliveries < 1 || deliveries > 5) {
        return res.status(400).json({
            error: 'Deliveries must be between 1 and 5'
        });
    }

    // Reuse eventId to simulate duplicate delivery.
    const eventId = crypto.randomUUID();

    for (let i = 0; i < deliveries; i++) {
        await sendWebhook(invoice, { eventId, faithful: true });
    }

    res.json({
        success: true,
        eventId,
        deliveries
    });
});

// Deterministically send a well-formed body with a signature for different bytes.
app.post('/admin/webhooks/:externalId/tampered', async (req, res) => {
    const invoice = invoices.get(req.params.externalId);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });

    const payload = {
        eventId: crypto.randomUUID(),
        externalId: invoice.externalId,
        status: 'PAID',
        sequence: invoice.sequence + 1,
        occurredAt: new Date().toISOString()
    };
    const signedBody = JSON.stringify(payload);
    const tamperedBody = JSON.stringify({ ...payload, status: 'FAILED' });
    const response = await postWebhook(tamperedBody, generateSignature(signedBody));
    return res.json({
        attempted: true,
        webhookStatus: response.status,
        rejected: response.status === 401,
        response: await response.json().catch(() => ({}))
    });
});

// Send an older sequence event to test out-of-order protection.
app.post('/admin/webhooks/:externalId/out-of-order', async (req, res) => {
    const invoice = invoices.get(req.params.externalId);

    if (!invoice) {
        return res.status(404).json({
            error: 'Invoice not found'
        });
    }

    const olderInvoice = {
        ...invoice,
        status: 'VIEWED',
        sequence: Math.max(0, invoice.sequence - 1)
    };

    await sendWebhook(olderInvoice, { faithful: true });

    res.json({
        success: true,
        message: 'Older webhook event sent',
        sequence: olderInvoice.sequence,
        currentSequence: invoice.sequence
    });
});


// Health check
app.get('/health', (req, res) => {
    res.status(200).json({
        service: 'BillPort',
        status: 'running'
    });
});

// Start server
app.listen(PORT, () => {
    console.log(`BillPort mock service running on port ${PORT}`);
});
