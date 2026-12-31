import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import { User, Engineer, Machine, Ticket } from '../src/models.js';
import { ChildPart, Product, SalesCustomer, ServiceChargeRate, AmcChargePlan, Quotation } from '../src/sales-models.js';
import ticketRouter from '../src/routes.js';
import quotationRouter from '../src/quotation-pdf-routes.js';
import { config } from '../src/config.js';

test('engineer OOW quotation selection, master snapshots and warranty gate', { timeout: 120000 }, async () => {
  const database = await createMySqlFixture();
  let server;
  try {
    await connectMySql(database.uri);
    await Promise.all([
      User.init(), Engineer.init(), Machine.init(), Ticket.init(), ChildPart.init(), Product.init(),
      SalesCustomer.init(), ServiceChargeRate.init(), AmcChargePlan.init(), Quotation.init()
    ]);
    const admin = await User.create({ name: 'Quote Admin', email: 'quote-admin@test.invalid', role: 'admin', passwordHash: 'unused' });
    const engineer = await Engineer.create({ name: 'Quote Engineer', mobile: '9000000711', active: true });
    const otherEngineer = await Engineer.create({ name: 'Other Quote Engineer', mobile: '9000000712', active: true });
    const customer = await SalesCustomer.create({ name: 'Quotation Workshop', mobile: '9000000713', address: 'Workshop Road, Pune', state: 'Maharashtra' });
    const product = await Product.create({ name: 'Workshop Lift', make: 'VR', model: 'WL-1', itemCode: 'WL-001', hsn: '8425', price: 50000, stock: 2, tax: 18 });
    const noPartsProduct = await Product.create({ name: 'Wheel Balancer', make: 'VR', model: 'WB-1', itemCode: 'WB-001', hsn: '9031', price: 35000, stock: 1, tax: 18 });
    const effectiveFrom = new Date(Date.now() - 2 * 86400000);
    await ServiceChargeRate.create([
      { product: product._id, chargeType: 'Service', distanceSlab: 'upto200', amount: 1000, effectiveFrom, status: 'Active' },
      { product: product._id, chargeType: 'Calibration', distanceSlab: 'upto200', amount: 200, effectiveFrom, status: 'Active' },
      { product: noPartsProduct._id, chargeType: 'Service', distanceSlab: 'upto200', amount: 500, effectiveFrom, status: 'Active' }
    ]);
    const amc = await AmcChargePlan.create({
      product: product._id, plan: 'Annual AMC', durationMonths: 12, visits: 4,
      distanceSlab: 'upto200', amount: 500, effectiveFrom, status: 'Active'
    });
    const [partA, partB] = await ChildPart.create([
      { partNumber: 'PART-A', shortDescription: 'Roller bearing', hsnCode: '8482', purchasePrice: 45, distributorPrice: 75, salesPrice: 100, taxRate: 5, products: [product._id] },
      { partNumber: 'PART-B', shortDescription: 'Control switch', hsnCode: '8536', purchasePrice: 120, distributorPrice: 180, salesPrice: 250, taxRate: 12, products: [product._id] }
    ]);
    const past = new Date(Date.now() - 800 * 86400000);
    const future = new Date(Date.now() + 300 * 86400000);
    async function makeMachine(machineProduct, number, outOfWarranty = true) {
      return Machine.create({
        machineCode: `QUOTE${number}`, status: 'registered', productType: machineProduct.name,
        model: machineProduct.model, serialNumber: `SN-${number}`, salesCustomer: customer._id,
        product: machineProduct._id, coverageStatus: 'Warranty', warrantyMonths: 12,
        invoiceDate: outOfWarranty ? past : new Date(), installationDate: outOfWarranty ? past : new Date()
      });
    }
    let ticketIndex = 0;
    async function makeTicket(machine, warrantyStatus = 'Out-of-Warranty') {
      ticketIndex++;
      return Ticket.create({
        ticketNumber: `TKT-QUOTE-${ticketIndex}`, machine: machine._id, salesCustomer: customer._id,
        issueCategory: 'Noise', description: 'Unusual machine noise.', status: 'Assigned',
        assignedEngineer: engineer._id, warrantyStatus, serviceProduct: machine.product,
        serviceChargeType: 'Service', serviceChargeBase: 1000, serviceChargeTax: 180,
        distanceSlab: 'upto200', distanceKm: 40
      });
    }
    const machines = await Promise.all(Array.from({ length: 6 }, (_, index) => makeMachine(product, index + 1)));
    const noPartsMachine = await makeMachine(noPartsProduct, 7);
    const inWarrantyMachine = await makeMachine(product, 8, false);
    const tickets = await Promise.all(machines.map(machine => makeTicket(machine)));
    const noPartsTicket = await makeTicket(noPartsMachine);
    const inWarrantyTicket = await makeTicket(inWarrantyMachine, 'In-Warranty');
    const adminToken = jwt.sign({ id: admin.id, role: 'admin' }, config.jwtSecret);
    const engineerToken = jwt.sign({ id: engineer.id, role: 'engineer' }, config.jwtSecret);
    const otherEngineerToken = jwt.sign({ id: otherEngineer.id, role: 'engineer' }, config.jwtSecret);
    const app = express();
    app.use(express.json());
    app.use(quotationRouter);
    app.use(ticketRouter);
    app.use((error, _req, res, _next) => res.status(error.status || 500).json({ message: error.message }));
    server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (token, path, method = 'GET', body) => {
      const response = await fetch(base + path, {
        method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
      return { status: response.status, data: await response.json() };
    };
    const options = await call(engineerToken, `/tickets/${tickets[0].id}/quotation-options`);
    assert.equal(options.status, 200, options.data.message);
    assert.equal(options.data.service.unitPrice, 1000);
    assert.equal(options.data.calibration.unitPrice, 200);
    assert.equal(options.data.amcPlans[0].unitPrice, 500);
    assert.equal(options.data.childParts.length, 2);
    assert.equal(options.data.childParts.some(part => 'purchasePrice' in part), false);
    const serviceOption = options.data.service;
    const calibrationOption = options.data.calibration;
    const amcOption = options.data.amcPlans[0];
    const partOptionA = options.data.childParts.find(part => part._id === partA.id);
    const partOptionB = options.data.childParts.find(part => part._id === partB.id);
    assert.equal((await call(otherEngineerToken, `/tickets/${tickets[0].id}/quotation-options`)).status, 403);

    assert.equal((await call(engineerToken, `/tickets/${tickets[0].id}/quotation`, 'POST', { items: [] })).status, 422);
    const serviceOnly = await call(engineerToken, `/tickets/${tickets[0].id}/quotation`, 'POST', {
      items: [{
        type: 'service', rateId: serviceOption.rateId, updatedAt: serviceOption.updatedAt,
        expectedUnitPrice: serviceOption.unitPrice, expectedTaxRate: serviceOption.taxRate, unitPrice: 0, tax: 0
      }]
    });
    assert.equal(serviceOnly.status, 201, serviceOnly.data.message);
    assert.equal(serviceOnly.data.items.length, 1);
    assert.equal(serviceOnly.data.items[0].unitPrice, 1000);
    assert.equal(serviceOnly.data.items[0].tax, 18);
    assert.equal(serviceOnly.data.totals.total, 118000);

    const partsOnly = await call(engineerToken, `/tickets/${tickets[1].id}/quotation`, 'POST', {
      items: [{ type: 'part', partId: partA.id, quantity: 2, updatedAt: partOptionA.updatedAt, expectedUnitPrice: partOptionA.unitPrice, expectedTaxRate: partOptionA.taxRate }]
    });
    assert.equal(partsOnly.status, 201, partsOnly.data.message);
    assert.equal(partsOnly.data.items.length, 1);
    assert.equal(partsOnly.data.items[0].quantity, 2);
    assert.equal(partsOnly.data.items[0].unitPrice, 100);
    assert.equal(partsOnly.data.items[0].tax, 5);
    assert.equal(partsOnly.data.totals.total, 21000);

    const severalParts = await call(engineerToken, `/tickets/${tickets[2].id}/quotation`, 'POST', {
      items: [
        { type: 'part', partId: partA.id, quantity: 2, updatedAt: partOptionA.updatedAt, expectedUnitPrice: partOptionA.unitPrice, expectedTaxRate: partOptionA.taxRate },
        { type: 'part', partId: partB.id, quantity: 3, updatedAt: partOptionB.updatedAt, expectedUnitPrice: partOptionB.unitPrice, expectedTaxRate: partOptionB.taxRate }
      ]
    });
    assert.equal(severalParts.status, 201, severalParts.data.message);
    assert.equal(severalParts.data.items.length, 2);
    assert.deepEqual(severalParts.data.items.map(item => [item.quantity, item.unitPrice, item.tax]), [[2, 100, 5], [3, 250, 12]]);
    assert.equal(severalParts.data.totals.subtotal, 95000);
    assert.equal(severalParts.data.totals.tax, 10000);
    assert.equal(severalParts.data.totals.total, 105000);

    const allItems = await call(engineerToken, `/tickets/${tickets[3].id}/quotation`, 'POST', {
      items: [
        { type: 'service', rateId: serviceOption.rateId, updatedAt: serviceOption.updatedAt, expectedUnitPrice: serviceOption.unitPrice, expectedTaxRate: serviceOption.taxRate },
        { type: 'calibration', rateId: calibrationOption.rateId, updatedAt: calibrationOption.updatedAt, expectedUnitPrice: calibrationOption.unitPrice, expectedTaxRate: calibrationOption.taxRate },
        { type: 'amc', planId: amc.id, updatedAt: amcOption.updatedAt, expectedUnitPrice: amcOption.unitPrice, expectedTaxRate: amcOption.taxRate },
        { type: 'part', partId: partA.id, quantity: 2, updatedAt: partOptionA.updatedAt, expectedUnitPrice: partOptionA.unitPrice, expectedTaxRate: partOptionA.taxRate },
        { type: 'part', partId: partB.id, quantity: 3, updatedAt: partOptionB.updatedAt, expectedUnitPrice: partOptionB.unitPrice, expectedTaxRate: partOptionB.taxRate }
      ]
    });
    assert.equal(allItems.status, 201, allItems.data.message);
    assert.equal(allItems.data.items.length, 5);
    assert.equal(allItems.data.totals.subtotal, 265000);
    assert.equal(allItems.data.totals.tax, 40600);
    assert.equal(allItems.data.totals.total, 305600);
    assert.equal(String((await Ticket.findById(tickets[3].id)).quotation), String(allItems.data._id));

    const pdf = await fetch(`${base}/quotations/${allItems.data._id}/pdf`, { headers: { Authorization: `Bearer ${engineerToken}` } });
    assert.equal(pdf.status, 200);
    assert.match(pdf.headers.get('content-type'), /application\/pdf/);
    const adminTicket = await call(adminToken, `/tickets/${tickets[3].id}`);
    assert.equal(String(adminTicket.data.ticket.quotation._id), String(allItems.data._id));

    const noPartsOptions = await call(engineerToken, `/tickets/${noPartsTicket.id}/quotation-options`);
    assert.equal(noPartsOptions.status, 200, noPartsOptions.data.message);
    assert.deepEqual(noPartsOptions.data.childParts, []);
    const noPartsQuote = await call(engineerToken, `/tickets/${noPartsTicket.id}/quotation`, 'POST', {
      items: [{
        type: 'service', rateId: noPartsOptions.data.service.rateId, updatedAt: noPartsOptions.data.service.updatedAt,
        expectedUnitPrice: noPartsOptions.data.service.unitPrice, expectedTaxRate: noPartsOptions.data.service.taxRate
      }]
    });
    assert.equal(noPartsQuote.status, 201, noPartsQuote.data.message);
    assert.equal(noPartsQuote.data.items.length, 1);

    assert.equal((await call(engineerToken, `/tickets/${inWarrantyTicket.id}/quotation-options`)).status, 409);
    assert.equal((await call(engineerToken, `/tickets/${inWarrantyTicket.id}/quotation`, 'POST', { items: [{ type: 'service' }] })).status, 409);
    assert.equal((await Ticket.findById(inWarrantyTicket.id)).quotation, undefined);

    await ServiceChargeRate.updateOne({ product: product._id, chargeType: 'Service', distanceSlab: 'upto200' }, { $set: { amount: 9000 } });
    await ChildPart.updateOne({ _id: partA._id }, { $set: { salesPrice: 999, taxRate: 18 } });
    const staleRateQuote = await call(engineerToken, `/tickets/${tickets[4].id}/quotation`, 'POST', {
      items: [{
        type: 'service', rateId: serviceOption.rateId, updatedAt: serviceOption.updatedAt,
        expectedUnitPrice: serviceOption.unitPrice, expectedTaxRate: serviceOption.taxRate
      }]
    });
    assert.equal(staleRateQuote.status, 409);
    const stalePartQuote = await call(engineerToken, `/tickets/${tickets[5].id}/quotation`, 'POST', {
      items: [{
        type: 'part', partId: partA.id, quantity: 1, updatedAt: partOptionA.updatedAt,
        expectedUnitPrice: partOptionA.unitPrice, expectedTaxRate: partOptionA.taxRate
      }]
    });
    assert.equal(stalePartQuote.status, 409);
    const savedService = await Quotation.findById(serviceOnly.data._id);
    const savedPart = await Quotation.findById(partsOnly.data._id);
    assert.deepEqual([savedService.items[0].unitPrice, savedService.items[0].tax], [1000, 18]);
    assert.deepEqual([savedPart.items[0].unitPrice, savedPart.items[0].tax], [100, 5]);
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await disconnectMySql();
    await database.stop();
  }
});
