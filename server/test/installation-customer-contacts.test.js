import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import companyRouter from '../src/company-routes.js';
import fieldRouter from '../src/field-routes.js';
import { resourceRouter } from '../src/product-resources.js';
import router from '../src/routes.js';
import { config } from '../src/config.js';
import { Customer, Engineer, Installation, Machine, User } from '../src/models.js';
import { phoneHash } from '../src/qr/scan-service.js';
import { SalesCustomer } from '../src/sales-models.js';

test('engineer installation contacts authenticate customers and survive QR registration', { timeout: 120000 }, async () => {
  const database = await createMySqlFixture();
  let server;
  const recipients = config.backOfficeEmails;
  config.backOfficeEmails = [];
  try {
    await connectMySql(database.uri);
    const engineer = await Engineer.create({ name: 'Installer', mobile: '9000000201' });
    const admin = await User.create({ name: 'Admin', email: 'direct-install-directory@test.invalid', passwordHash: 'fixture', role: 'admin' });
    const machine = await Machine.create({ machineCode: 'INSTALLCONTACTS1', assignedEngineer: engineer._id, extendedWarranty: false });
    await Customer.create({
      machine: machine._id, name: 'Workshop', mobile: '9000000205', serialNumber: 'SERIAL-20',
      ownerName: 'Previous owner', ownerMobile: '9000000206', managerName: 'Previous manager', managerMobile: '9000000207',
      userName: 'Previous operator', userMobile: '9000000208',
      contacts: [{ name: 'Other contact', role: 'other', mobile: '9000000209' }, { name: 'Previous operator', role: 'operator', mobile: '9000000210' }]
    });
    const app = express();
    app.use(express.json());
    app.use('/company', companyRouter);
    app.use(fieldRouter);
    app.use('/product-resources', resourceRouter);
    app.use(router);
    app.use((error, _req, res, _next) => res.status(error.status || 500).json({ message: error.message }));
    server = await new Promise(resolve => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    const engineerToken = jwt.sign({ id: engineer.id, role: 'engineer' }, config.jwtSecret);
    const adminToken = jwt.sign({ id: admin.id, role: 'admin' }, config.jwtSecret);
    const call = async (path, body, token = engineerToken, method = body ? 'POST' : 'GET') => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
      return { status: response.status, data: await response.json() };
    };
    const contacts = {
      ownerMobile: '9000000202', managerMobile: '9000000203', operatorMobile: '9000000204',
      ownerName: 'Owner', managerName: 'Manager', operatorName: 'Operator'
    };
    const photo = { filename: `${'a'.repeat(32)}.jpg`, url: `/uploads/${'a'.repeat(32)}.jpg` };
    const signature = [[[0.1, 0.2], [0.7, 0.5]]];
    const installationBody = {
      machineCode: machine.machineCode, serialNumber: 'SERIAL-20', productType: 'Lift', model: 'L20',
      customerName: 'Workshop', customerMobile: '9000000205', siteAddress: 'Workshop road Thane',
      installationDate: '2026-03-01', reportType: 'Installation', reportText: 'Installation completed.',
      engineerRemark: 'Checked and commissioned.', extendedWarranty: false,
      photos: [photo], installationPhoto: photo, attendancePhoto: photo,
      ownerName: contacts.ownerName, ownerMobile: contacts.ownerMobile, managerSameAsOwner: false,
      managerName: contacts.managerName, managerMobile: contacts.managerMobile,
      mechanicName: contacts.operatorName, mechanicMobile: contacts.operatorMobile,
      state: 'Maharashtra', district: 'Thane', city: 'Thane', pinCode: '400615',
      location: { latitude: 19.25, longitude: 72.95 },
      trainingRecipientName: 'Operator', trainingRecipientMobile: contacts.operatorMobile,
      certificate: {
        certificateDate: '2026-03-01', commissioningTime: '14:30', phase: '1', supplyVoltage: '230',
        neutralEarthVoltage: '0', upsInstalled: 'yes', trainingGiven: 'yes', faqExplained: 'no',
        customerSigner: 'Workshop contact', engineerSignature: signature, customerSignature: signature
      }
    };
    const installation = await call('/installations', installationBody);
    assert.equal(installation.status, 201, installation.data.message);
    const report = await Installation.findOne({ machine: machine._id });
    assert.equal(report.serviceReport.mechanicMobile, contacts.operatorMobile);
    let customer = await Customer.findOne({ machine: machine._id });
    assert.equal(customer.ownerMobile, contacts.ownerMobile);
    assert.equal(customer.managerMobile, contacts.managerMobile);
    assert.equal(customer.userMobile, contacts.operatorMobile);

    for (const mobile of [contacts.ownerMobile, contacts.managerMobile, contacts.operatorMobile]) {
      const access = await call('/company/access', { mobile }, undefined);
      assert.equal(access.status, 200, access.data.message);
      const account = await call('/company/account', undefined, access.data.token);
      assert.equal(account.status, 200);
      assert.equal(account.data.machines[0]._id, machine.id);
    }

    const enrollmentToken = jwt.sign({
      role: 'machine-enrollment', identityVerified: 'phone-match', machine: machine.id,
      phoneHash: phoneHash(contacts.operatorMobile)
    }, config.jwtSecret);
    const registration = await call('/customers/register', {
      machineCode: machine.machineCode, name: 'Workshop', mobile: contacts.operatorMobile, serialNumber: 'SERIAL-20'
    }, enrollmentToken);
    assert.equal(registration.status, 201, registration.data.message);
    assert.equal(await Customer.countDocuments({ machine: machine._id }), 1);
    customer = await Customer.findOne({ machine: machine._id });
    assert.equal(customer.ownerMobile, contacts.ownerMobile);
    assert.equal(customer.managerMobile, contacts.managerMobile);
    assert.equal(customer.userMobile, contacts.operatorMobile);

    const removedOwner = await call('/company/access', { mobile: '9000000206' }, undefined);
    assert.equal(removedOwner.status, 403, 'replaced installation contacts lose access');
    assert.equal((await call('/company/access', { mobile: '9000000210' }, undefined)).status, 403, 'replaced operator entries lose access');
    assert.equal((await call('/company/access', { mobile: '9000000209' }, undefined)).status, 200, 'unrelated customer contacts are preserved');

    const crmCustomer = await SalesCustomer.create({
      name: 'Existing CRM', mobile: '9000000211', address: 'Existing workshop road',
      contacts: [{ name: 'Previous operator', role: 'operator', mobile: '9000000215' }, { name: 'Other contact', role: 'other', mobile: '9000000216' }]
    });
    const crmMachine = await Machine.create({ machineCode: 'INSTALLCRMCONTACTS1', assignedEngineer: engineer._id, salesCustomer: crmCustomer._id, extendedWarranty: false });
    const crmInstallation = await call('/installations', {
      ...installationBody, machineCode: crmMachine.machineCode, serialNumber: 'SERIAL-21',
      customerName: crmCustomer.name, customerMobile: crmCustomer.mobile,
      ownerMobile: '9000000212', managerSameAsOwner: false, managerMobile: '9000000213', mechanicMobile: '9000000214'
    });
    assert.equal(crmInstallation.status, 201, crmInstallation.data.message);
    const updatedCrm = await SalesCustomer.findById(crmCustomer._id);
    assert.equal(updatedCrm.ownerMobile, '9000000212');
    assert.equal(updatedCrm.managerMobile, '9000000213');
    assert.equal(updatedCrm.userMobile, '9000000214');
    assert.ok(updatedCrm.contacts.some(contact => contact.mobile === '9000000216'), 'unrelated customer contacts are preserved');
    assert.equal((await call('/company/access', { mobile: '9000000215' }, undefined)).status, 403, 'replaced operator contacts lose access');
    const crmOperatorAccess = await call('/company/access', { mobile: '9000000214' }, undefined);
    assert.equal(crmOperatorAccess.status, 200);
    const crmAccount = await call('/company/account', undefined, crmOperatorAccess.data.token);
    assert.equal(crmAccount.status, 200);
    assert.ok(crmAccount.data.machines.some(item => item._id === crmMachine.id));

    const directCrm = await SalesCustomer.create({ name: 'Existing CRM contact', mobile: '9000000225', address: 'CRM office road' });
    const directMachine = await Machine.create({ machineCode: 'DIRECTINSTALL001', assignedEngineer: engineer._id, extendedWarranty: false });
    const directInstallation = await call('/installations', {
      ...installationBody, machineCode: directMachine.machineCode, serialNumber: 'SERIAL-22',
      customerName: 'Direct installation customer', customerMobile: directCrm.mobile,
      ownerName: 'Direct owner', ownerMobile: '9000000222', managerName: 'Direct manager',
      managerMobile: '9000000223', mechanicName: 'Direct operator', mechanicMobile: '9000000224'
    });
    assert.equal(directInstallation.status, 201, directInstallation.data.message);
    const directRecord = await Customer.findOne({ machine: directMachine._id });
    assert.ok(directRecord, 'a direct installation creates a customer-directory record');
    const directory = await call('/field/customers', undefined, adminToken);
    assert.ok(directory.data.items.some(item => item._id === directRecord.id && item.recordType === 'registered'), 'a direct customer remains visible even when its phone matches a CRM contact');
    const update = await call(`/field/customers/registered/${directRecord.id}`, {
      name: 'Direct customer details completed', mobile: directRecord.mobile,
      address: 'Completed workshop address', city: 'Pune', state: 'Maharashtra', pinCode: '411001',
      ownerName: 'Direct owner', ownerMobile: '9000000222', managerName: 'Direct manager',
      managerMobile: '9000000223', userName: 'Direct operator', userMobile: '9000000224',
      version: directRecord.__v || 0
    }, adminToken, 'PATCH');
    assert.equal(update.status, 200, update.data.message);
    assert.equal(update.data.address, 'Completed workshop address');

    const directAccess = await call('/company/access', { mobile: '9000000222' }, undefined);
    assert.equal(directAccess.status, 200);
    const resources = await call(`/product-resources/${directMachine.id}`, undefined, directAccess.data.token);
    assert.equal(resources.status, 200, resources.data.message);
    assert.deepEqual(resources.data, {}, 'machines without a product-catalogue link have no customer resources to show');
  } finally {
    config.backOfficeEmails = recipients;
    if (server) await new Promise(resolve => server.close(resolve));
    await disconnectMySql();
    await database.stop();
  }
});
