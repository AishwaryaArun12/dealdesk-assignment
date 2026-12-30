const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { after, test } = require('node:test');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dealdesk-cors-tests-only-secret';
process.env.BILLPORT_SHARED_SECRET = 'dealdesk-cors-webhook-test-secret';

const request = require('supertest');
const { Server: SocketIOServer } = require('socket.io');
const WebSocket = require('ws');
const app = require('../app');
const { ALLOWED_ORIGINS, socketIoOptions } = require('../config/cors');

const PRODUCTION_ORIGIN = 'https://dealdesk-assignment.vercel.app';
const LOCAL_ORIGIN = 'http://localhost:5173';

let socketServer;

async function startSocketCorsServer() {
    const server = http.createServer();
    const io = new SocketIOServer(server, socketIoOptions);

    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });

    return {
        url: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise(resolve => io.close(resolve))
    };
}

async function getSocketPollingHandshake(url, origin) {
    const headers = origin ? { Origin: origin } : {};
    return fetch(`${url}/socket.io/?EIO=4&transport=polling`, { headers });
}

function getSocketWebSocketHandshake(url, origin) {
    return new Promise((resolve, reject) => {
        const headers = origin ? { Origin: origin } : {};
        const socket = new WebSocket(
            `${url.replace(/^http/, 'ws')}/socket.io/?EIO=4&transport=websocket`,
            { headers }
        );
        let settled = false;
        const timeout = setTimeout(() => {
            settled = true;
            socket.terminate();
            reject(new Error('Timed out waiting for WebSocket origin decision'));
        }, 5000);

        function finish(result) {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            if (socket.readyState === WebSocket.OPEN) socket.close();
            resolve(result);
        }

        socket.once('open', () => finish({ accepted: true }));
        socket.once('unexpected-response', (req, response) => {
            finish({ accepted: false, status: response.statusCode });
        });
        socket.once('error', error => {
            if (!error.message.startsWith('Unexpected server response:')) {
                clearTimeout(timeout);
                reject(error);
            }
        });
    });
}

test('Express allows the production frontend origin', async () => {
    const response = await request(app)
        .get('/')
        .set('Origin', PRODUCTION_ORIGIN);

    assert.equal(response.status, 200);
    assert.equal(response.headers['access-control-allow-origin'], PRODUCTION_ORIGIN);
});

test('Express allows localhost Vite origin', async () => {
    const response = await request(app)
        .get('/')
        .set('Origin', LOCAL_ORIGIN);

    assert.equal(response.status, 200);
    assert.equal(response.headers['access-control-allow-origin'], LOCAL_ORIGIN);
});

test('Express rejects an unapproved origin', async () => {
    const response = await request(app)
        .get('/')
        .set('Origin', 'https://untrusted.example');

    assert.equal(response.status, 403);
    assert.deepEqual(response.body, { message: 'Origin not allowed' });
    assert.equal(response.headers['access-control-allow-origin'], undefined);
});

test('requests without Origin continue to route-level checks', async () => {
    const response = await request(app).get('/');

    assert.equal(response.status, 200);
    assert.equal(response.headers['access-control-allow-origin'], undefined);
});

test('no-Origin protected HTTP requests still require JWT authentication', async () => {
    const response = await request(app).get('/deals');

    assert.equal(response.status, 401);
    assert.deepEqual(response.body, {
        message: 'Authentication token required'
    });
});

test('no-Origin BillPort webhook still verifies its signature over raw bytes', async () => {
    const rawBody = Buffer.from('{"status":');
    const signature = crypto
        .createHmac('sha256', process.env.BILLPORT_SHARED_SECRET)
        .update(rawBody)
        .digest('hex');
    const response = await request(app)
        .post('/api/billing/webhook')
        .set('Content-Type', 'application/json')
        .set('X-Signature', signature)
        .send(rawBody.toString('utf8'));

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, {
        success: false,
        message: 'Webhook body is not valid JSON'
    });
    assert.equal(response.headers['access-control-allow-origin'], undefined);
});

test('Socket.IO polling uses the same origin allowlist and permits no-Origin clients', async () => {
    assert.deepEqual(ALLOWED_ORIGINS, [PRODUCTION_ORIGIN, LOCAL_ORIGIN]);
    socketServer = await startSocketCorsServer();

    const productionResponse = await getSocketPollingHandshake(
        socketServer.url,
        PRODUCTION_ORIGIN
    );
    assert.equal(productionResponse.status, 200);
    assert.equal(
        productionResponse.headers.get('access-control-allow-origin'),
        PRODUCTION_ORIGIN
    );

    const localResponse = await getSocketPollingHandshake(
        socketServer.url,
        LOCAL_ORIGIN
    );
    assert.equal(localResponse.status, 200);
    assert.equal(localResponse.headers.get('access-control-allow-origin'), LOCAL_ORIGIN);

    const rejectedResponse = await getSocketPollingHandshake(
        socketServer.url,
        'https://untrusted.example'
    );
    assert.equal(rejectedResponse.status, 403);
    assert.equal(rejectedResponse.headers.get('access-control-allow-origin'), null);

    const noOriginResponse = await getSocketPollingHandshake(socketServer.url);
    assert.equal(noOriginResponse.status, 200);
    assert.equal(noOriginResponse.headers.get('access-control-allow-origin'), null);

    assert.deepEqual(
        await getSocketWebSocketHandshake(socketServer.url, PRODUCTION_ORIGIN),
        { accepted: true }
    );
    assert.deepEqual(
        await getSocketWebSocketHandshake(socketServer.url, LOCAL_ORIGIN),
        { accepted: true }
    );
    assert.deepEqual(
        await getSocketWebSocketHandshake(socketServer.url, 'https://untrusted.example'),
        { accepted: false, status: 400 }
    );
    assert.deepEqual(
        await getSocketWebSocketHandshake(socketServer.url),
        { accepted: true }
    );
});

after(async () => {
    if (socketServer) {
        await socketServer.close();
    }
});
