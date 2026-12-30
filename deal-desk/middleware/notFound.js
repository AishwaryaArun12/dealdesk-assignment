function notFound(req, res) {
    const requestId = req.id || res.getHeader('X-Request-Id') || null;

    if (requestId) {
        res.setHeader('X-Request-Id', requestId);
    }

    return res.status(404).json({
        error: 'Not found',
        message: 'Route not found.',
        requestId
    });
}

module.exports = notFound;
