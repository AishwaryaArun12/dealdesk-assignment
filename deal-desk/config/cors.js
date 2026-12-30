// Add another trusted frontend by appending its exact origin here, including
// scheme and port. Express and Socket.IO both use this allowlist.
const ALLOWED_ORIGINS = Object.freeze([
    'https://dealdesk-assignment.vercel.app',
    'http://localhost:5173'
]);

const allowedOrigins = new Set(ALLOWED_ORIGINS);

function isAllowedOrigin(origin) {
    return allowedOrigins.has(origin);
}

const corsOptions = {
    origin(origin, callback) {
        // Requests without Origin do not need browser CORS headers.
        callback(null, Boolean(origin && isAllowedOrigin(origin)));
    }
};

function rejectDisallowedOrigin(req, res, next) {
    const origin = req.get('Origin');

    if (origin && !isAllowedOrigin(origin)) {
        return res.status(403).json({ message: 'Origin not allowed' });
    }

    return next();
}

const socketIoOptions = {
    cors: corsOptions,
    allowRequest(req, callback) {
        const origin = req.headers.origin;
        callback(null, !origin || isAllowedOrigin(origin));
    }
};

module.exports = {
    ALLOWED_ORIGINS,
    corsOptions,
    rejectDisallowedOrigin,
    socketIoOptions
};
