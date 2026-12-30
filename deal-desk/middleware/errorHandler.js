const AppError = require('../utils/appError');

function getRequestId(req, res) {
    return req.id || res.getHeader('X-Request-Id') || null;
}

function isMalformedJson(error) {
    try {
        return error?.type === 'entity.parse.failed';
    } catch {
        return false;
    }
}

function getOperation(req, error) {
    if (isMalformedJson(error)) {
        return 'request.body.parse';
    }

    const routePath = req.route?.path;
    if (typeof routePath === 'string') {
        return `${req.method} ${req.baseUrl || ''}${routePath}`;
    }

    return `${req.method} unmatched-route`;
}

function getErrorType(error) {
    let candidate = 'Error';
    try {
        if (error && typeof error.name === 'string') {
            candidate = error.name;
        }
    } catch {
        return 'Error';
    }

    return /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(candidate)
        ? candidate
        : 'Error';
}

function errorHandler(error, req, res, next) {
    if (res.headersSent) {
        return next(error);
    }

    const requestId = getRequestId(req, res);
    if (requestId) {
        res.setHeader('X-Request-Id', requestId);
    }

    if (isMalformedJson(error)) {
        return res.status(400).json({
            error: 'Invalid JSON request body',
            message: 'Request body must contain valid JSON.',
            requestId
        });
    }

    if (error instanceof AppError) {
        return res.status(error.statusCode).json({
            error: error.publicMessage,
            message: error.publicMessage,
            ...(error.code ? { code: error.code } : {}),
            requestId
        });
    }

    const statusCode = 500;
    try {
        req.log?.error({
            requestId,
            errorType: getErrorType(error),
            statusCode,
            operation: getOperation(req, error)
        }, 'Unhandled HTTP request error');
    } catch {
        // Logging must not prevent the generic error response.
    }

    return res.status(statusCode).json({
        error: 'Internal server error',
        message: 'Something went wrong. Please try again.',
        requestId
    });
}

module.exports = errorHandler;
