const assert = require('node:assert/strict');
const { beforeEach, test } = require('node:test');

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'debug';
process.env.JWT_SECRET = 'dealdesk-logging-tests-only-secret';

const request = require('supertest');
const express = require('express');
const app = require('../app');
const {
    clearCapturedLogs,
    getCapturedLogs,
    httpLogger,
    logger
} = require('../config/logger');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

beforeEach(() => {
    clearCapturedLogs();
});

function parsedLogs() {
    const output = getCapturedLogs().trim();
    return output ? output.split('\n').map(line => JSON.parse(line)) : [];
}

test('every HTTP response has an X-Request-Id', async () => {
    const response = await request(app).get('/');

    assert.equal(response.status, 200);
    assert.match(response.headers['x-request-id'], UUID_PATTERN);
});

test('independent requests receive distinct request IDs', async () => {
    const first = await request(app).get('/');
    const second = await request(app).get('/');

    assert.notEqual(
        first.headers['x-request-id'],
        second.headers['x-request-id']
    );
});

test('a valid supplied request ID is propagated', async () => {
    const suppliedId = '4b7a65c0-6c46-4d99-9b4f-1160f8f72a91';
    const response = await request(app)
        .get('/')
        .set('X-Request-Id', suppliedId);

    assert.equal(response.headers['x-request-id'], suppliedId);
});

test('invalid, non-UUID, and excessively long request IDs are replaced', async () => {
    const invalid = await request(app)
        .get('/')
        .set('X-Request-Id', 'not a safe id');
    const nonUuid = await request(app)
        .get('/')
        .set('X-Request-Id', 'client.request_42-abc');
    const tooLong = await request(app)
        .get('/')
        .set('X-Request-Id', 'a'.repeat(1000));

    assert.notEqual(invalid.headers['x-request-id'], 'not a safe id');
    assert.notEqual(nonUuid.headers['x-request-id'], 'client.request_42-abc');
    assert.notEqual(tooLong.headers['x-request-id'], 'a'.repeat(1000));
    assert.match(invalid.headers['x-request-id'], UUID_PATTERN);
    assert.match(nonUuid.headers['x-request-id'], UUID_PATTERN);
    assert.match(tooLong.headers['x-request-id'], UUID_PATTERN);
});

test('request logs include safe HTTP fields and omit query, credentials, and body', async () => {
    const response = await request(app)
        .post('/?querySecret=query-value-do-not-log')
        .set('Authorization', 'Bearer authorization-value-do-not-log')
        .set('Cookie', 'session=cookie-value-do-not-log')
        .set('X-Signature', 'signature-value-do-not-log')
        .send({
            email: 'email-value-do-not-log@example.test',
            password: 'password-value-do-not-log',
            token: 'token-value-do-not-log'
        });

    const records = parsedLogs();
    const matchingLogs = records.filter(record =>
        record.req?.method === 'POST' && record.req?.path === '/[unmatched]'
    );
    assert.equal(matchingLogs.length, 1);
    const requestLog = matchingLogs[0];

    assert.equal(requestLog.req.url, undefined);
    assert.equal(requestLog.res.statusCode, 404);
    assert.equal(typeof requestLog.responseTime, 'number');
    assert.equal(requestLog.requestId, response.headers['x-request-id']);

    const serializedLogs = JSON.stringify(records);
    for (const sensitiveValue of [
        'querySecret',
        'query-value-do-not-log',
        'authorization-value-do-not-log',
        'cookie-value-do-not-log',
        'signature-value-do-not-log',
        'email-value-do-not-log',
        'password-value-do-not-log',
        'token-value-do-not-log'
    ]) {
        assert.equal(serializedLogs.includes(sensitiveValue), false, sensitiveValue);
    }
});

test('nested sensitive log fields are redacted at arbitrary depths', () => {
    const secretValues = [
        'deep-password-value',
        'deep-token-value',
        'deep-access-token-value',
        'deep-refresh-token-value',
        'deep-authorization-value',
        'deep-cookie-value',
        'deep-secret-value',
        'deep-signature-value',
        'deep-webhook-signature-value',
        'deep-jwt-value',
        'deep-api-key-value'
    ];

    logger.info({
        event: 'redaction-test',
        nested: {
            levelTwo: {
                levelThree: {
                    password: secretValues[0],
                    token: secretValues[1],
                    accessToken: secretValues[2],
                    refreshToken: secretValues[3],
                    authorization: secretValues[4],
                    cookie: secretValues[5],
                    secret: secretValues[6],
                    signature: secretValues[7],
                    webhookSignature: secretValues[8]
                }
            }
        },
        items: [{ credentials: { headers: { Authorization: secretValues[4] } } }],
        very: {
            deep: {
                nested: {
                    structure: {
                        jwt: secretValues[9],
                        serviceApiKey: secretValues[10]
                    }
                }
            }
        }
    });

    const output = getCapturedLogs();
    for (const secretValue of secretValues) {
        assert.equal(output.includes(secretValue), false, secretValue);
    }

    const record = JSON.parse(output.trim());
    const deepest = record.nested.levelTwo.levelThree;
    for (const key of [
        'password', 'token', 'accessToken', 'refreshToken', 'authorization',
        'cookie', 'secret', 'signature', 'webhookSignature'
    ]) {
        assert.equal(deepest[key], '[REDACTED]', key);
    }
    assert.equal(record.items[0].credentials.headers.Authorization, '[REDACTED]');
    assert.equal(record.very.deep.nested.structure.jwt, '[REDACTED]');
    assert.equal(record.very.deep.nested.structure.serviceApiKey, '[REDACTED]');

    clearCapturedLogs();
    logger.child({ binding: { deeper: { password: 'child-binding-secret' } } })
        .info('child binding redaction');
    assert.equal(getCapturedLogs().includes('child-binding-secret'), false);
    assert.equal(getCapturedLogs().includes('[REDACTED]'), true);
});

test('every pino-http logger reference sanitizes child bindings and log objects', async () => {
    const loggingApp = express();
    loggingApp.use(httpLogger);
    loggingApp.get('/logger-reference-test', (req, res) => {
        const loggerReferences = [
            ['exported', logger],
            ['httpLogger.logger', httpLogger.logger],
            ['req.log', req.log],
            ['res.log', res.log],
            ['req.allLogs[0]', req.allLogs[0]],
            ['res.allLogs[0]', res.allLogs[0]]
        ];

        for (const [label, reference] of loggerReferences) {
            const secret = `${label}-child-secret`;
            reference.child({ bound: { deeper: { password: secret } } })
                .info({ nested: { fields: { accessToken: secret } } }, `logger-reference:${label}`);
        }

        const throwingObject = new Proxy({}, {
            ownKeys() {
                throw new Error('logging getter failure');
            }
        });
        req.log.info({ dangerous: throwingObject }, 'logging-failure-contained');
        res.status(200).json({ handled: true });
    });

    const response = await request(loggingApp).get('/logger-reference-test');
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { handled: true });

    const records = parsedLogs();
    const referenceLogs = records.filter(record =>
        typeof record.msg === 'string' && record.msg.startsWith('logger-reference:')
    );
    assert.equal(referenceLogs.length, 6);
    const output = JSON.stringify(records);

    for (const label of [
        'exported',
        'httpLogger.logger',
        'req.log',
        'res.log',
        'req.allLogs[0]',
        'res.allLogs[0]'
    ]) {
        const secret = `${label}-child-secret`;
        assert.equal(output.includes(secret), false, secret);
        const record = referenceLogs.find(
            item => item.msg === `logger-reference:${label}`
        );
        assert.ok(record, `missing log from ${label}`);
        assert.equal(record.bound.deeper.password, '[REDACTED]');
        assert.equal(record.nested.fields.accessToken, '[REDACTED]');
    }

    assert.equal(
        records.some(record => record.msg === 'logging-failure-contained'),
        true
    );
});

test('circular values, Errors, unusual Error names, and throwing getters are safe', () => {
    const original = {
        nested: { password: 'original-password-value' }
    };
    const circular = { original };
    circular.self = circular;

    const unusualError = new Error('error-message-secret-value');
    unusualError.name = 'jwt-unusual-name-secret-value';

    const getterFailure = {};
    Object.defineProperty(getterFailure, 'privateToken', {
        enumerable: true,
        get() {
            throw new Error('getter-error-secret-value');
        }
    });
    Object.defineProperty(getterFailure, 'unavailableValue', {
        enumerable: true,
        get() {
            throw new Error('getter-error-secret-value');
        }
    });

    assert.doesNotThrow(() => {
        logger.info({ circular, err: unusualError, getterFailure });
    });
    assert.equal(original.nested.password, 'original-password-value');

    const output = getCapturedLogs();
    for (const sensitiveValue of [
        'original-password-value',
        'error-message-secret-value',
        'jwt-unusual-name-secret-value',
        'getter-error-secret-value'
    ]) {
        assert.equal(output.includes(sensitiveValue), false, sensitiveValue);
    }

    const record = JSON.parse(output.trim());
    assert.equal(record.err.name, 'Error');
    assert.equal(record.getterFailure.privateToken, '[REDACTED]');
    assert.equal(record.getterFailure.unavailableValue, '[UNREADABLE]');
    assert.equal(output.includes('[Circular]'), true);
    assert.equal(output.includes('[UNREADABLE]'), true);
});

test('dynamic URL path values are replaced with safe route labels', async () => {
    const dynamicRouteResponse = await request(app)
        .get('/deals/jane.doe%40example.com');
    const response = await request(app)
        .get('/lookup/jane.doe%40example.com/5558675309/jwt-path-secret');

    assert.equal(dynamicRouteResponse.status, 401);
    assert.equal(response.status, 404);
    assert.match(response.headers['x-request-id'], UUID_PATTERN);

    const records = parsedLogs();
    assert.equal(records.length, 2);
    assert.equal(records[0].req.path, '/deals/:id');
    assert.equal(records[1].req.path, '/[unmatched]');
    const output = JSON.stringify(records);
    for (const sensitivePathValue of [
        'jane.doe',
        'example.com',
        '5558675309',
        'jwt-path-secret'
    ]) {
        assert.equal(output.includes(sensitivePathValue), false, sensitivePathValue);
    }
});

test('error responses include the same request ID returned in their single log', async () => {
    const response = await request(app)
        .post('/auth/login')
        .set('Content-Type', 'application/json')
        .send('{invalid-json');

    assert.equal(response.status, 400);
    assert.match(response.headers['x-request-id'], UUID_PATTERN);

    const records = parsedLogs();
    assert.equal(records.length, 1);
    assert.equal(records[0].res.statusCode, 400);
    assert.equal(records[0].requestId, response.headers['x-request-id']);
});
