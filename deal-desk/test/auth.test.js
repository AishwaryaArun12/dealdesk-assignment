const assert = require('node:assert/strict');
const http = require('node:http');
const { after, before, beforeEach, test } = require('node:test');

process.env.NODE_ENV = 'test';
const TEST_JWT_SECRET = 'dealdesk-auth-tests-only-secret';
process.env.JWT_SECRET = TEST_JWT_SECRET;

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const request = require('supertest');
const { Server: SocketIOServer } = require('socket.io');
const WebSocket = require('ws');
const { MongoMemoryServer } = require('mongodb-memory-server');

const TEST_DATABASE_NAME = 'dealdesk_auth_test';
const TEST_PASSWORD = 'dealdesk-test-password';

let mongoServer;
let app;
let Branch;
let Role;
let User;

before(async () => {
    if (mongoose.connection.readyState !== 0) {
        throw new Error(
            'Refusing to run auth tests because Mongoose is already connected'
        );
    }

    mongoServer = await MongoMemoryServer.create();
    const memoryUri = mongoServer.getUri(TEST_DATABASE_NAME);
    const parsedUri = new URL(memoryUri);
    const allowedHosts = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

    if (
        !allowedHosts.has(parsedUri.hostname) ||
        parsedUri.pathname !== `/${TEST_DATABASE_NAME}`
    ) {
        throw new Error(
            `Refusing unsafe MongoDB test URI: ${parsedUri.hostname}${parsedUri.pathname}`
        );
    }

    // Override any inherited development/production value before connecting.
    process.env.MONGO_URI = memoryUri;
    await mongoose.connect(memoryUri);

    const connection = mongoose.connection;
    if (
        connection.readyState !== 1 ||
        connection.host !== parsedUri.hostname ||
        connection.port !== Number(parsedUri.port) ||
        connection.name !== TEST_DATABASE_NAME
    ) {
        await mongoose.disconnect();
        throw new Error('Mongoose did not connect to the in-memory test database');
    }

    // Import only after test environment variables and the in-memory URI exist.
    app = require('../app');
    Branch = require('../models/Branch');
    Role = require('../models/Role');
    User = require('../models/User');
});

beforeEach(async () => {
    await Promise.all(
        Object.values(mongoose.connection.collections).map(collection =>
            collection.deleteMany({})
        )
    );
});

after(async () => {
    if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
    }

    if (mongoServer) {
        await mongoServer.stop();
    }
});

async function createTestUser() {
    const branch = await Branch.create({ name: 'Auth Test Branch' });
    const role = await Role.create({
        name: 'auth_test_role',
        permissions: ['deal.view', 'deal.edit'],
        dataScope: 'branch'
    });
    const password = await bcrypt.hash(TEST_PASSWORD, 10);
    const user = await User.create({
        name: 'Auth Test User',
        email: 'auth.test@dealdesk.local',
        password,
        roleId: role._id,
        branchId: branch._id
    });

    return { branch, role, user };
}

async function startSocketTestServer() {
    const server = http.createServer(app);
    const io = new SocketIOServer(server, {
        cors: { origin: '*' }
    });
    require('../sockets/chatSocket')(io);

    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });

    const address = server.address();
    return {
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise(resolve => io.close(resolve))
    };
}

function getSocketNamespaceConnectPacket(serverUrl, token) {
    return new Promise((resolve, reject) => {
        const socket = new WebSocket(
            `${serverUrl.replace(/^http/, 'ws')}/socket.io/?EIO=4&transport=websocket`
        );
        let sentConnectPacket = false;
        let settled = false;
        const timeout = setTimeout(() => {
            finish(new Error('Timed out waiting for Socket.IO authentication result'));
        }, 5000);

        function finish(error, packet) {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            if (socket.readyState === WebSocket.OPEN) socket.close();
            if (error) reject(error);
            else resolve(packet);
        }

        socket.on('message', data => {
            const packet = data.toString();
            if (packet.startsWith('0') && !sentConnectPacket) {
                sentConnectPacket = true;
                socket.send(token
                    ? `40${JSON.stringify({ token })}`
                    : '40');
                return;
            }

            if (packet.startsWith('40') || packet.startsWith('44')) {
                finish(null, packet);
            }
        });
        socket.on('error', error => finish(error));
        socket.on('close', () => {
            if (!settled) finish(new Error('Socket closed before authentication result'));
        });
    });
}

test('ordinary HTTP root request still works', async () => {
    const response = await request(app).get('/');

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {
        status: 'DealDesk Backend is running'
    });
});

test('Socket.IO accepts a valid JWT and rejects invalid or missing JWTs', async () => {
    const { user } = await createTestUser();
    const validToken = jwt.sign(
        { userId: user._id.toString() },
        TEST_JWT_SECRET,
        { expiresIn: '1d' }
    );
    const socketServer = await startSocketTestServer();

    try {
        const validPacket = await getSocketNamespaceConnectPacket(
            socketServer.url,
            validToken
        );
        const invalidPacket = await getSocketNamespaceConnectPacket(
            socketServer.url,
            'not-a-valid-jwt'
        );
        const missingPacket = await getSocketNamespaceConnectPacket(
            socketServer.url,
            null
        );

        assert.match(validPacket, /^40/);
        assert.match(invalidPacket, /^44/);
        assert.match(missingPacket, /^44/);
    } finally {
        await socketServer.close();
    }
});

test('empty JSON body returns 400 with the required-fields message', async () => {
    const response = await request(app)
        .post('/auth/login')
        .send({});

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, {
        message: 'Email and password are required'
    });
});

test('unknown email returns 401 with the generic credential message', async () => {
    const response = await request(app)
        .post('/auth/login')
        .send({ email: 'unknown@dealdesk.local', password: TEST_PASSWORD });

    assert.equal(response.status, 401);
    assert.deepEqual(response.body, {
        message: 'Invalid email or password'
    });
});

test('incorrect password returns 401 with the generic credential message', async () => {
    const { user } = await createTestUser();
    const response = await request(app)
        .post('/auth/login')
        .send({ email: user.email, password: 'incorrect-password' });

    assert.equal(response.status, 401);
    assert.deepEqual(response.body, {
        message: 'Invalid email or password'
    });
});

test('valid credentials return 200', async () => {
    const { user } = await createTestUser();
    const response = await request(app)
        .post('/auth/login')
        .send({ email: user.email, password: TEST_PASSWORD });

    assert.equal(response.status, 200);
    assert.equal(response.body.message, 'Login successful');
    assert.equal(typeof response.body.token, 'string');
});

test('successful response includes user data from populated role and branch', async () => {
    const { branch, role, user } = await createTestUser();
    const response = await request(app)
        .post('/auth/login')
        .send({ email: user.email, password: TEST_PASSWORD });

    assert.equal(response.status, 200);
    assert.deepEqual(response.body.user, {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: role.name,
        branch: branch.name,
        permissions: role.permissions,
        dataScope: role.dataScope
    });
});

test('successful response does not expose the password or password hash', async () => {
    const { user } = await createTestUser();
    const response = await request(app)
        .post('/auth/login')
        .send({ email: user.email, password: TEST_PASSWORD });
    const serializedResponse = JSON.stringify(response.body);

    assert.equal(response.status, 200);
    assert.equal(Object.hasOwn(response.body.user, 'password'), false);
    assert.equal(Object.hasOwn(response.body.user, 'passwordHash'), false);
    assert.equal(serializedResponse.includes(user.password), false);
    assert.equal(serializedResponse.includes(TEST_PASSWORD), false);
});

test('successful login token verifies and contains the expected userId', async () => {
    const { user } = await createTestUser();
    const response = await request(app)
        .post('/auth/login')
        .send({ email: user.email, password: TEST_PASSWORD });

    assert.equal(response.status, 200);
    const payload = jwt.verify(response.body.token, TEST_JWT_SECRET);
    assert.equal(payload.userId, user._id.toString());
    assert.equal(payload.exp - payload.iat, 24 * 60 * 60);
});
