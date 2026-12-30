const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { after, before, beforeEach, test } = require('node:test');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'dealdesk-approval-tests-only-secret';

const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

const TEST_DATABASE_NAME = 'dealdesk_approval_test';
const INTERNAL_MESSAGE = 'private database host and credentials';

let mongoServer;
let app;
let Branch;
let Role;
let User;
let ApprovalConfig;

before(async () => {
    if (mongoose.connection.readyState !== 0) {
        throw new Error('Refusing to run approval tests with an existing MongoDB connection');
    }

    mongoServer = await MongoMemoryServer.create();
    const memoryUri = mongoServer.getUri(TEST_DATABASE_NAME);
    const parsedUri = new URL(memoryUri);
    const allowedHosts = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
    if (
        !allowedHosts.has(parsedUri.hostname) ||
        parsedUri.pathname !== `/${TEST_DATABASE_NAME}`
    ) {
        throw new Error('Refusing an unsafe MongoDB approval test URI');
    }

    process.env.MONGO_URI = memoryUri;
    await mongoose.connect(memoryUri);
    if (
        mongoose.connection.readyState !== 1 ||
        mongoose.connection.host !== parsedUri.hostname ||
        mongoose.connection.port !== Number(parsedUri.port) ||
        mongoose.connection.name !== TEST_DATABASE_NAME
    ) {
        await mongoose.disconnect();
        throw new Error('Mongoose did not connect to the in-memory approval test database');
    }

    app = require('../app');
    Branch = require('../models/Branch');
    Role = require('../models/Role');
    User = require('../models/User');
    ApprovalConfig = require('../models/ApprovalConfig');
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

async function createUser(permissions) {
    const suffix = randomUUID();
    const branch = await Branch.create({ name: `Approval Test Branch ${suffix}` });
    const role = await Role.create({
        name: `approval_test_${suffix.replaceAll('-', '').slice(0, 32)}`,
        permissions,
        dataScope: 'all'
    });
    const user = await User.create({
        name: 'Approval Test User',
        email: `approval.${suffix}@dealdesk.local`,
        password: 'test-only-password-hash',
        roleId: role._id,
        branchId: branch._id
    });
    const token = jwt.sign(
        { userId: user._id.toString() },
        process.env.JWT_SECRET,
        { expiresIn: '1d' }
    );
    return token;
}

test('unexpected approval errors return generic 500 without internal details', async () => {
    const token = await createUser(['config.manage']);
    const originalFind = ApprovalConfig.find;
    ApprovalConfig.find = () => ({
        sort: () => Promise.reject(new Error(INTERNAL_MESSAGE))
    });

    let response;
    try {
        response = await request(app)
            .get('/approvals/config')
            .set('Authorization', `Bearer ${token}`);
    } finally {
        ApprovalConfig.find = originalFind;
    }

    assert.equal(response.status, 500);
    assert.match(response.headers['x-request-id'], /^[0-9a-f-]{36}$/i);
    assert.deepEqual(response.body, {
        error: 'Internal server error',
        message: 'Something went wrong. Please try again.',
        requestId: response.headers['x-request-id']
    });
    assert.equal(JSON.stringify(response.body).includes(INTERNAL_MESSAGE), false);
});

test('known approval validation errors retain a safe 400 response', async () => {
    const token = await createUser(['config.manage', 'discount.approve']);
    const response = await request(app)
        .post('/approvals/not-an-object-id/approve')
        .set('Authorization', `Bearer ${token}`)
        .send({});

    assert.equal(response.status, 400);
    assert.match(response.headers['x-request-id'], /^[0-9a-f-]{36}$/i);
    assert.deepEqual(response.body, {
        error: 'Invalid approval request.',
        message: 'Invalid approval request.',
        code: 'INVALID_APPROVAL_REQUEST',
        requestId: response.headers['x-request-id']
    });
});

test('explicit approval validation and permission responses remain safe', async () => {
    const configToken = await createUser(['config.manage']);
    const invalidConfig = await request(app)
        .put('/approvals/config')
        .set('Authorization', `Bearer ${configToken}`)
        .send({ bands: [] });

    assert.equal(invalidConfig.status, 400);
    assert.deepEqual(invalidConfig.body, {
        error: 'bands must be a non-empty array'
    });
    assert.match(invalidConfig.headers['x-request-id'], /^[0-9a-f-]{36}$/i);

    const restrictedToken = await createUser(['deal.view']);
    const forbidden = await request(app)
        .get('/approvals/config')
        .set('Authorization', `Bearer ${restrictedToken}`);

    assert.equal(forbidden.status, 403);
    assert.deepEqual(forbidden.body, { message: 'Forbidden' });
    assert.match(forbidden.headers['x-request-id'], /^[0-9a-f-]{36}$/i);
});
