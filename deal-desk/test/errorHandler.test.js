const assert = require('node:assert/strict');
const express = require('express');
const { beforeEach, test } = require('node:test');

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'debug';
process.env.JWT_SECRET = 'dealdesk-error-handler-tests-only-secret';

const request = require('supertest');
const app = require('../app');
const errorHandler = require('../middleware/errorHandler');
const notFound = require('../middleware/notFound');
const AppError = require('../utils/appError');
const {
    clearCapturedLogs,
    getCapturedLogs,
    httpLogger
} = require('../config/logger');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INTERNAL_MESSAGE = 'private database connection detail';
const INTERNAL_STACK = 'private stack path /srv/private/app.js:1:2';

beforeEach(() => {
    clearCapturedLogs();
});

function parsedLogs() {
    const output = getCapturedLogs().trim();
    return output ? output.split('\n').map(line => JSON.parse(line)) : [];
}

let delegatedError;

function createErrorTestApp() {
    const testApp = express();
    testApp.use(httpLogger);
    testApp.get('/sync-error/:id', () => {
        const error = new Error(INTERNAL_MESSAGE);
        error.stack = INTERNAL_STACK;
        throw error;
    });
    testApp.get('/async-error', async () => {
        await Promise.resolve();
        const error = new Error(INTERNAL_MESSAGE);
        error.stack = INTERNAL_STACK;
        throw error;
    });
    testApp.get('/typed-400', () => {
        throw new AppError({
            statusCode: 400,
            publicMessage: 'Invalid deal input.',
            code: 'INVALID_DEAL_INPUT'
        });
    });
    testApp.get('/typed-403', () => {
        throw new AppError({
            statusCode: 403,
            publicMessage: 'You cannot perform this action.',
            code: 'ACTION_FORBIDDEN'
        });
    });
    testApp.get('/typed-404', () => {
        throw new AppError({
            statusCode: 404,
            publicMessage: 'Deal not found.'
        });
    });
    testApp.get('/headers-sent', (req, res, next) => {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.write('started');
        next(new Error(INTERNAL_MESSAGE));
    });
    testApp.use(notFound);
    testApp.use(errorHandler);
    testApp.use((error, req, res, next) => {
        delegatedError = error;
        if (res.headersSent) {
            return res.end('-delegated');
        }
        return next(error);
    });
    return testApp;
}

test('unmatched routes return a JSON 404 with the request ID', async () => {
    const response = await request(app).get('/stage-two-unmatched-route');

    assert.equal(response.status, 404);
    assert.match(response.headers['x-request-id'], UUID_PATTERN);
    assert.deepEqual(response.body, {
        error: 'Not found',
        message: 'Route not found.',
        requestId: response.headers['x-request-id']
    });
});

test('synchronous errors return safe JSON and log the matching request ID', async () => {
    const response = await request(createErrorTestApp()).get('/sync-error/abc123');

    assert.equal(response.status, 500);
    assert.match(response.headers['x-request-id'], UUID_PATTERN);
    assert.deepEqual(response.body, {
        error: 'Internal server error',
        message: 'Something went wrong. Please try again.',
        requestId: response.headers['x-request-id']
    });
    assert.equal(JSON.stringify(response.body).includes(INTERNAL_MESSAGE), false);
    assert.equal(JSON.stringify(response.body).includes(INTERNAL_STACK), false);

    const errorLog = parsedLogs().find(record =>
        record.msg === 'Unhandled HTTP request error'
    );
    assert.ok(errorLog);
    assert.equal(errorLog.requestId, response.headers['x-request-id']);
    assert.equal(errorLog.errorType, 'Error');
    assert.equal(errorLog.statusCode, 500);
    assert.equal(errorLog.operation, 'GET /sync-error/:id');
    assert.equal(JSON.stringify(errorLog).includes(INTERNAL_MESSAGE), false);
    assert.equal(JSON.stringify(errorLog).includes(INTERNAL_STACK), false);
});

test('asynchronous rejected routes reach the centralized handler', async () => {
    const response = await request(createErrorTestApp()).get('/async-error');

    assert.equal(response.status, 500);
    assert.deepEqual(response.body, {
        error: 'Internal server error',
        message: 'Something went wrong. Please try again.',
        requestId: response.headers['x-request-id']
    });
    assert.equal(
        parsedLogs().some(record => record.msg === 'Unhandled HTTP request error'),
        true
    );
});

for (const { path, statusCode, publicMessage, code } of [
    {
        path: '/typed-400',
        statusCode: 400,
        publicMessage: 'Invalid deal input.',
        code: 'INVALID_DEAL_INPUT'
    },
    {
        path: '/typed-403',
        statusCode: 403,
        publicMessage: 'You cannot perform this action.',
        code: 'ACTION_FORBIDDEN'
    },
    {
        path: '/typed-404',
        statusCode: 404,
        publicMessage: 'Deal not found.'
    }
]) {
    test(`typed ${statusCode} errors return their safe public response`, async () => {
        const response = await request(createErrorTestApp()).get(path);

        assert.equal(response.status, statusCode);
        assert.match(response.headers['x-request-id'], UUID_PATTERN);
        assert.equal(response.body.error, publicMessage);
        assert.equal(response.body.message, publicMessage);
        assert.equal(response.body.requestId, response.headers['x-request-id']);
        if (code) {
            assert.equal(response.body.code, code);
        } else {
            assert.equal(Object.hasOwn(response.body, 'code'), false);
        }
    });
}

test('malformed ordinary JSON returns a safe JSON 400 with a request ID', async () => {
    const response = await request(app)
        .post('/auth/login')
        .set('Content-Type', 'application/json')
        .send('{"email":');

    assert.equal(response.status, 400);
    assert.match(response.headers['x-request-id'], UUID_PATTERN);
    assert.deepEqual(response.body, {
        error: 'Invalid JSON request body',
        message: 'Request body must contain valid JSON.',
        requestId: response.headers['x-request-id']
    });
});

test('headers-already-sent errors are delegated without a second response', async () => {
    delegatedError = undefined;
    const response = await request(createErrorTestApp()).get('/headers-sent');

    assert.equal(response.status, 200);
    assert.equal(response.text, 'started-delegated');
    assert.ok(delegatedError instanceof Error);
});
