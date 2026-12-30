const { Writable } = require('node:stream');
const { randomUUID } = require('node:crypto');
const { IncomingMessage } = require('node:http');
const pino = require('pino');
const pinoHttp = require('pino-http');

const environment = process.env.NODE_ENV || 'development';
const level = process.env.LOG_LEVEL ||
    (environment === 'production' ? 'info' : 'debug');

const SENSITIVE_FIELD_NAMES = new Set([
    'authorization',
    'proxyauthorization',
    'cookie',
    'setcookie',
    'password',
    'passwordhash',
    'token',
    'accesstoken',
    'refreshtoken',
    'idtoken',
    'jwt',
    'jwttoken',
    'secret',
    'webhooksecret',
    'clientsecret',
    'sharedsecret',
    'apikey',
    'signature',
    'webhooksignature',
    'xsignature',
    'xwebhooksignature',
    'xbillportsignature'
]);

function isSensitiveField(name) {
    const normalized = String(name).replace(/[-_]/g, '').toLowerCase();
    return SENSITIVE_FIELD_NAMES.has(normalized) ||
        normalized.includes('authorization') ||
        ['password', 'token', 'cookie', 'secret', 'signature', 'apikey', 'jwt']
            .some(suffix => normalized.endsWith(suffix));
}

function sanitizeLogValue(value, seen = new WeakMap()) {
    try {
        return sanitizeLogValueUnsafe(value, seen);
    } catch {
        return '[UNSERIALIZABLE]';
    }
}

function sanitizeLogValueUnsafe(value, seen) {
    if (value === null || typeof value !== 'object') return value;
    if (Buffer.isBuffer(value)) return '[REDACTED_BINARY]';
    if (value instanceof Date) return value;
    if (value instanceof Error) {
        return { name: 'Error' };
    }
    if (value instanceof IncomingMessage) {
        let pathname = '/';
        try {
            pathname = new URL(value.url, 'http://localhost').pathname;
        } catch {
            // A malformed request target is represented by the safe fallback.
        }
        const route = safeRouteTemplate(value.method, pathname);
        return { method: value.method, url: route };
    }
    if (
        typeof value.getHeader === 'function' &&
        typeof value.statusCode === 'number'
    ) {
        return { statusCode: value.statusCode };
    }

    if (seen.has(value)) return seen.get(value);

    if (Array.isArray(value)) {
        const sanitized = [];
        seen.set(value, sanitized);
        for (let index = 0; index < value.length; index++) {
            try {
                sanitized.push(sanitizeLogValue(value[index], seen));
            } catch {
                sanitized.push('[UNSERIALIZABLE]');
            }
        }
        return sanitized;
    }

    const sanitized = {};
    seen.set(value, sanitized);
    let keys;
    try {
        keys = Object.keys(value);
    } catch {
        return '[UNSERIALIZABLE]';
    }

    for (const key of keys) {
        let nestedValue;
        try {
            nestedValue = value[key];
        } catch {
            nestedValue = '[UNREADABLE]';
        }

        Object.defineProperty(sanitized, key, {
            value: isSensitiveField(key)
                ? '[REDACTED]'
                : sanitizeLogValue(nestedValue, seen),
            enumerable: true,
            configurable: true,
            writable: true
        });
    }
    return sanitized;
}

// Log only known route shapes. New routes should be added here using their
// Express template; unmatched paths are intentionally logged as one label.
const ROUTE_TEMPLATES = [
    ['GET', '/'],
    ['POST', '/auth/login'],
    ['GET', '/deals/options'],
    ['POST', '/deals'],
    ['GET', '/deals'],
    ['GET', '/deals/:id'],
    ['PUT', '/deals/:id'],
    ['POST', '/deals/:id/discount-request'],
    ['GET', '/approvals/config'],
    ['PUT', '/approvals/config'],
    ['GET', '/approvals/pending'],
    ['POST', '/approvals/:id/approve'],
    ['POST', '/approvals/:id/reject'],
    ['GET', '/approvals/roles'],
    ['PUT', '/approvals/roles'],
    ['GET', '/chat/threads'],
    ['GET', '/api/billing/integration-logs'],
    ['GET', '/api/billing/integration-status'],
    ['GET', '/api/billing/invoices'],
    ['POST', '/api/billing/invoices/:id/retry'],
    ['POST', '/api/billing/invoices/:id/cancel'],
    ['POST', '/api/billing/webhook']
];

function safeRouteTemplate(method, pathname) {
    const segments = pathname.split('/').filter(Boolean);

    for (const [routeMethod, template] of ROUTE_TEMPLATES) {
        if (routeMethod !== method) continue;

        const templateSegments = template.split('/').filter(Boolean);
        if (templateSegments.length !== segments.length) continue;

        const matches = templateSegments.every((segment, index) =>
            segment.startsWith(':') || segment === segments[index]
        );
        if (matches) return template;
    }

    return '/[unmatched]';
}

const capturedLines = [];
const destination = environment === 'test'
    ? new Writable({
        write(chunk, encoding, callback) {
            capturedLines.push(chunk.toString());
            callback();
        }
    })
    : process.stdout;

const pinoLogger = pino({
    level,
    formatters: {
        bindings(bindings) {
            return sanitizeLogValue(bindings);
        },
        log(logObject) {
            return sanitizeLogValue(logObject);
        }
    },
    redact: {
        paths: [
            'authorization',
            '*.authorization',
            'headers.authorization',
            'req.headers.authorization',
            'cookie',
            '*.cookie',
            'headers.cookie',
            'req.headers.cookie',
            'password',
            '*.password',
            'passwordHash',
            '*.passwordHash',
            'token',
            '*.token',
            'accessToken',
            '*.accessToken',
            'refreshToken',
            '*.refreshToken',
            'idToken',
            '*.idToken',
            'jwt',
            '*.jwt',
            'secret',
            '*.secret',
            'webhookSecret',
            '*.webhookSecret',
            'clientSecret',
            '*.clientSecret',
            'apiKey',
            '*.apiKey',
            'sharedSecret',
            '*.sharedSecret',
            'signature',
            '*.signature',
            'webhookSignature',
            '*.webhookSignature',
            'req.headers.x-signature',
            'req.headers.x-webhook-signature',
            'req.headers.x-billport-signature'
        ],
        censor: '[REDACTED]'
    }
}, destination);

const LOG_METHODS = new Set([
    'trace', 'debug', 'info', 'warn', 'error', 'fatal'
]);

function createSafeLogger(instance) {
    return new Proxy(instance, {
        get(target, property, receiver) {
            if (property === 'child') {
                return (bindings, options) => createSafeLogger(
                    target.child(sanitizeChildBindings(bindings), options)
                );
            }

            const member = Reflect.get(target, property, receiver);
            if (LOG_METHODS.has(property) && typeof member === 'function') {
                return (...args) => {
                    try {
                        return member.apply(
                            target,
                            args.map(argument => sanitizeLogValue(argument))
                        );
                    } catch {
                        // A logging failure must not fail the request handler.
                        return undefined;
                    }
                };
            }

            return typeof member === 'function' ? member.bind(target) : member;
        }
    });
}

function sanitizeChildBindings(bindings) {
    const sanitized = sanitizeLogValue(bindings);
    return sanitized && typeof sanitized === 'object' && !Array.isArray(sanitized)
        ? sanitized
        : {};
}

const logger = createSafeLogger(pinoLogger);

const httpLogger = pinoHttp({
    logger,
    // These serializers are allowlists and operate directly on the live
    // request/response objects; pino-http's default wrappers are unnecessary.
    wrapSerializers: false,
    genReqId(req, res) {
        const suppliedId = req.headers['x-request-id'];
        const isUuid = typeof suppliedId === 'string' &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
                .test(suppliedId);
        const requestId = isUuid
            ? suppliedId
            : randomUUID();

        res.setHeader('X-Request-Id', requestId);
        return requestId;
    },
    serializers: {
        req(req) {
            let path = '/';
            try {
                path = new URL(req.url, 'http://localhost').pathname;
            } catch {
                // Keep malformed request targets out of logs.
            }

            return {
                method: req.method,
                path: safeRouteTemplate(req.method, path)
            };
        },
        res(res) {
            return { statusCode: res.statusCode };
        }
    },
    customProps(req) {
        return { requestId: req.id };
    }
});

function getCapturedLogs() {
    return capturedLines.join('');
}

function clearCapturedLogs() {
    capturedLines.length = 0;
}

module.exports = {
    logger,
    httpLogger,
    getCapturedLogs,
    clearCapturedLogs
};
