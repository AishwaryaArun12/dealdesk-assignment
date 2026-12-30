const express = require('express');
const cors = require('cors');
require('dotenv').config();
const {
    corsOptions,
    rejectDisallowedOrigin
} = require('./config/cors');
const { httpLogger } = require('./config/logger');

const dealsRoutes = require('./routes/deals');
const approvalsRoutes = require('./routes/approvals');
const invoiceRoutes = require('./routes/invoices');
const authRoutes = require('./routes/auth');
const chatRoutes = require('./routes/chat');
const { authenticateToken } = require('./middleware/guard');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.use(httpLogger);
app.use(cors(corsOptions));
app.use(rejectDisallowedOrigin);

const jsonParser = express.json({
    verify: (req, res, buffer) => {
        req.rawBody = Buffer.from(buffer);
    }
});

// The webhook must keep the raw bytes and must not be parsed until the
// signature has been checked inside the route.
app.use((req, res, next) => {
    if (req.originalUrl.startsWith('/api/billing/webhook')) {
        return express.raw({ type: '*/*', limit: '1mb' })(req, res, () => {
            req.rawBody = Buffer.isBuffer(req.body)
                ? req.body
                : Buffer.from(req.body || '');
            next();
        });
    }

    return jsonParser(req, res, next);
});

// Public authentication route
app.use('/auth', authRoutes);

// Protected API routes
app.use('/deals', authenticateToken, dealsRoutes);
app.use('/approvals', authenticateToken, approvalsRoutes);
app.use('/chat', chatRoutes);

// Webhook endpoint must remain public because BillPort authenticates
// requests using its HMAC signature instead of a user JWT.
app.use('/api/billing', invoiceRoutes);

// Basic test route
app.get('/', (req, res) => {
    res.send({
        status: 'DealDesk Backend is running'
    });
});

app.use(notFound);
app.use(errorHandler);

module.exports = app;
