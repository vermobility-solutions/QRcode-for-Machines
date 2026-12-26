import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import router, { InstallationRequest, installationRequestReference } from '../src/installation-requests.js';
import assignmentRouter from '../src/installation-assignment-routes.js';
import coreRouter from '../src/routes.js';
import { Engineer, EngineerNotification, Machine, User } from '../src/models.js';
import { config } from '../src/config.js';

test('installation request assignment notifies the engineer once, including QR machine codes', { timeout: 120000 }, async () => {
  const database = await createMySqlFixture();
  let server;
  try {
    await connectMySql(database.uri);
    const admin = await User.create({ name: 'Admin', email: 'request-notify@test.invalid', passwordHash: 'fixture', role: 'admin' });
    const engineer = await Engineer.create({ name: 'Installer', mobile: '9000000101' });
    const request = await InstallationRequest.create({
      requestId: randomUUID(), customerName: 'Workshop', mobile: '9000000102', address: 'Workshop road Thane',
      lines: [{ productType: 'Lift', quantity: 2 }]
    });
    const app = express();
    app.use(express.json());
    app.use(router);
    app.use(assignmentRouter);
    app.use(coreRouter);
    app.use((error, _req, res, _next) => res.status(error.status || 500).json({ message: error.message }));
    server = await new Promise(resolve => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    const adminToken = jwt.sign({ id: admin.id, role: 'admin' }, config.jwtSecret);
    const engineerToken = jwt.sign({ id: engineer.id, role: 'engineer' }, config.jwtSecret);
    const call = async (path, token, body) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
      const text = await response.text();
      try {
        return { status: response.status, data: JSON.parse(text) };
      } catch {
        return { status: response.status, data: { message: text.slice(0, 300) } };
      }
    };
    const assignmentPath = `/admin/installation-requests/${request.id}/assign`;
    const assignmentBody = { engineerId: engineer.id };
    const assigned = await call(assignmentPath, adminToken, assignmentBody);
    assert.equal(assigned.status, 200, assigned.data.message);
    assert.equal(await Machine.countDocuments({ installationRequest: request._id }), 2);
    assert.equal(await EngineerNotification.countDocuments({ engineer: engineer._id }), 1);
    const notification = await EngineerNotification.findOne({ engineer: engineer._id }).lean();
    assert.equal(notification.type, 'installation');
    assert.equal(notification.installationRequest.toString(), request.id);
    assert.equal(notification.requestReference, installationRequestReference(request.id));
    assert.equal(notification.qrNumbers.length, 2);
    const queue = await call('/engineer/assigned-installations', engineerToken);
    assert.equal(queue.status, 200);
    assert.equal(queue.data.items.length, 2, 'the engineer can see every pending machine');
    for (const machine of queue.data.items) {
      assert.equal((await call(`/engineer/assigned-installations/${machine._id}/start`, engineerToken, {})).status, 200);
      assert.equal((await call('/engineer/installation/start', engineerToken, { machineCode: machine.machineCode })).status, 200);
    }
    const queueAfterStarting = await call('/engineer/assigned-installations', engineerToken);
    assert.equal(queueAfterStarting.data.items.length, 2, 'starting an installation does not hide the rest of the pending queue');

    assert.equal((await call(assignmentPath, adminToken, assignmentBody)).status, 200);
    assert.equal(await EngineerNotification.countDocuments({ engineer: engineer._id }), 1, 'retries do not duplicate notifications');
    const inbox = await call('/engineer/notifications', engineerToken);
    assert.equal(inbox.status, 200);
    assert.equal(inbox.data.items[0].requestReference, installationRequestReference(request.id));
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await disconnectMySql();
    await database.stop();
  }
});
