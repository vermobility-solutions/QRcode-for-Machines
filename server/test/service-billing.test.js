import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import router from '../src/routes.js';
import salesRouter from '../src/sales-routes.js';
import quotationPdfRouter from '../src/quotation-pdf-routes.js';
import { config } from '../src/config.js';
import { Engineer, EngineerNotification, EngineerServiceCredit, Installation, Machine, Ticket, User } from '../src/models.js';
import { Product, Quotation, SalesCustomer, ServiceChargeRate } from '../src/sales-models.js';
import { QrCode } from '../src/qr/qr-model.js';
import { phoneHash } from '../src/qr/scan-service.js';
import { calculateServiceTax, calculateWarrantyCredit, distanceKm, resolveRoundTripSlab, serviceChargeFor } from '../src/service-billing.js';
import { productData } from '../src/product-data.js';

test('service distance slabs, tax and warranty-credit rounding', () => {
  assert.equal(distanceKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 }), 111.1950802335329);
  assert.deepEqual(resolveRoundTripSlab(0), { roundTripKm: 0, slab: 'upto200' });
  assert.deepEqual(resolveRoundTripSlab(100), { roundTripKm: 200, slab: 'upto200' });
  assert.deepEqual(resolveRoundTripSlab(100.01), { roundTripKm: 200.02, slab: 'upto500' });
  assert.deepEqual(resolveRoundTripSlab(250), { roundTripKm: 500, slab: 'upto500' });
  assert.deepEqual(resolveRoundTripSlab(250.01), { roundTripKm: 500.02, slab: 'over500' });
  assert.equal(resolveRoundTripSlab(-1), null);
  assert.deepEqual(calculateServiceTax(5500), { base: 5500, tax: 990, total: 6490, rate: 18 });
  assert.equal(calculateServiceTax(0.05, 18).tax, 0.01);
  assert.equal(calculateWarrantyCredit(3000), 1500);
  assert.equal(calculateWarrantyCredit(3001.01), 1500.51);
  assert.equal(serviceChargeFor({ name: 'Wheel Aligner' }, 'upto200'), 5500);
  assert.equal(serviceChargeFor({ name: 'Wheel Aligner' }, 'upto500'), 7500);
  assert.equal(serviceChargeFor({ name: 'Wheel Aligner', serviceChargeSlabs: { upto200: 0 } }, 'upto200'), 0);
  const aligner = productData({ name: 'Wheel Aligner', price: 10000, stock: 0 });
  assert.deepEqual(aligner.serviceChargeSlabs, { upto200: 5500, upto500: 7500, over500: 0 });
  const balancer = productData({ name: 'Wheel Balancer', price: 10000, stock: 0 });
  assert.equal(balancer.serviceChargeSlabs.upto200, 3500);
  assert.throws(() => productData({ name: 'Bad tax', price: 100, stock: 0, serviceChargeTax: 12 }), /Service charges must use 18% GST/);
  assert.throws(() => productData({ name: 'Bad slab', price: 100, stock: 0, serviceChargeSlabs: { upto200: -1, upto500: 0, over500: 0 } }), /serviceChargeSlabs.upto200/);
});

test('service tickets calculate warranty credit, quote with standard quotation schema, and close on payment', { timeout: 120000 }, async () => {
  const database = await createMySqlFixture();
  const recipients = config.backOfficeEmails;
  config.backOfficeEmails = [];
  let server;
  try {
    await connectMySql(database.uri);
    await Promise.all([Ticket.init(), EngineerNotification.init(), EngineerServiceCredit.init(), ServiceChargeRate.init(), QrCode.init(), Quotation.init()]);
    const admin = await User.create({ name: 'VR Mobility Admin', email: 'service-billing-admin@test.invalid', role: 'admin', passwordHash: 'fixture' });
    const engineer = await Engineer.create({ name: 'Field Engineer', mobile: '9000000421' });
    const otherEngineer = await Engineer.create({ name: 'Other Engineer', mobile: '9000000423' });
    const crm = await SalesCustomer.create({ name: 'Workshop', mobile: '9000000422', address: 'Workshop, Thane', location: { latitude: 19.2183, longitude: 72.9781 } });
    const product = await Product.create({
      name: 'Wheel Aligner', price: 10000, stock: 0, itemType: 'product', salePrice: 10000,
      serviceChargeSlabs: { upto200: 3000, upto500: 4500, over500: 7500 }, serviceChargeTax: 18
    });
    const effectiveFrom = new Date(Date.now() - 86400000);
    await ServiceChargeRate.create(['upto200', 'upto500', 'over500'].map((distanceSlab, index) => ({
      product: product._id, chargeType: 'Service', distanceSlab,
      amount: [3000, 4500, 7500][index], effectiveFrom, status: 'Active'
    })));
    const recent = new Date();
    const past = new Date(Date.now() - 600 * 86400000);
    const [covered, expired] = await Machine.create([
      { machineCode: 'BILLING001', status: 'registered', productType: 'Wheel Aligner', model: 'WA', serialNumber: 'WA-01', salesCustomer: crm._id, product: product._id, coverageStatus: 'Warranty', warrantyMonths: 12, purchaseDate: new Date(Date.now() - 60 * 86400000), invoiceDate: new Date(Date.now() - 30 * 86400000), installationDate: new Date(Date.now() - 30 * 86400000) },
      { machineCode: 'BILLING002', status: 'registered', productType: 'Wheel Aligner', model: 'WA', serialNumber: 'WA-02', salesCustomer: crm._id, product: product._id, coverageStatus: 'Warranty', warrantyMonths: 12, purchaseDate: past, invoiceDate: past, installationDate: past }
    ]);
    const qr = await QrCode.create({ code: 'QR-' + 'D'.repeat(24), batchId: 'service-billing', status: 'assigned', customerType: 'crm', customerId: crm._id, customerKey: 'crm:' + crm.id });
    const customerToken = jwt.sign({ role: 'qr-customer', identityVerified: 'otp', code: qr.code, customerType: 'crm', customerId: crm.id, assignmentVersion: qr.version, phoneHash: phoneHash(crm.mobile) }, config.jwtSecret);
    const adminToken = jwt.sign({ id: admin.id, role: 'admin' }, config.jwtSecret);
    const engineerToken = jwt.sign({ id: engineer.id, role: 'engineer' }, config.jwtSecret);
    const otherEngineerToken = jwt.sign({ id: otherEngineer.id, role: 'engineer' }, config.jwtSecret);
    const app = express();
    app.use(express.json());
    app.use('/sales', salesRouter);
    app.use(quotationPdfRouter);
    app.use(router);
    app.use((error, _req, res, _next) => res.status(error.status || 500).json({ message: error.message }));
    server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    const call = async (token, path, method = 'GET', body) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
      return { status: response.status, data: await response.json() };
    };
    const calibrationRate = await call(adminToken, '/sales/service-charge-rates', 'POST', {
      product: product.id, chargeType: 'Calibration', distanceSlab: 'upto200', amount: 1250, effectiveFrom: effectiveFrom.toISOString()
    });
    assert.equal(calibrationRate.status, 201);
    assert.equal((await call(adminToken, '/sales/service-charge-rates', 'POST', {
      product: product.id, chargeType: 'Calibration', distanceSlab: 'over500', amount: 0, effectiveFrom: effectiveFrom.toISOString()
    })).status, 422);
    const amcPlan = await call(adminToken, '/sales/amc-charge-plans', 'POST', {
      product: product.id, plan: 'Annual AMC', durationMonths: 12, visits: 4, amount: 18000, effectiveFrom: effectiveFrom.toISOString()
    });
    assert.equal(amcPlan.status, 201);
    assert.equal(amcPlan.data.durationMonths, 12);
    const defaultSettings = await call(adminToken, '/sales/service-operations-settings');
    assert.equal(defaultSettings.data.defaultMonthlyRevenueTarget, 50000);
    assert.equal((await call(adminToken, '/sales/service-operations-settings', 'PUT', {
      officeLocation: { latitude: 19.2183, longitude: 72.9781 }, defaultMonthlyRevenueTarget: 50000, defaultDailyCallTarget: 3
    })).status, 200);
    async function createTicket(machine) {
      return call(customerToken, '/tickets', 'POST', { machineId: machine.id, affectedMachineIds: [machine.id], issueCategory: 'Noise', description: 'Machine makes a loud noise.' });
    }
    const coveredResponse = await createTicket(covered);
    assert.equal(coveredResponse.status, 201);
    const coveredTicket = await Ticket.findOne({ ticketNumber: coveredResponse.data.ticket.ticketNumber });
    assert.equal(coveredTicket.warrantyStatus, 'In-Warranty');
    assert.equal(coveredTicket.backOfficeOwner, 'VR Mobility Admin');
    await Ticket.updateOne({ _id: coveredTicket._id }, { $unset: { serviceLocation: '' } });
    const coveredDetail = await call(adminToken, `/tickets/${coveredTicket.id}`);
    assert.deepEqual(coveredDetail.data.ticket.serviceLocation, { latitude: 19.2183, longitude: 72.9781 });
    assert.equal((await call(adminToken, `/tickets/${coveredTicket.id}`, 'PATCH', { assignedEngineer: engineer.id })).status, 200);
    assert.ok(await EngineerNotification.exists({ engineer: engineer.id, ticket: coveredTicket.id }));
    const coveredReport = await call(engineerToken, `/engineer/tickets/${coveredTicket.id}/report`, 'POST', {
      diagnosis: 'Loose assembly', workDone: 'Tightened and tested', outcome: 'Resolved', latitude: 19.2183, longitude: 72.9783
    });
    assert.equal(coveredReport.status, 201, coveredReport.data.message);
    const savedCovered = await Ticket.findById(coveredTicket.id);
    assert.equal(savedCovered.distanceSlab, 'upto200');
    assert.equal(savedCovered.serviceChargeBase, 3000);
    assert.equal(savedCovered.serviceChargeTax, 540);
    assert.equal(savedCovered.warrantyCreditAmount, 0);
    assert.equal(savedCovered.revenueCreditAmount, 0);
    assert.equal(savedCovered.revenueCreditStatus, 'Pending');
    const completedCoveredReport = await call(engineerToken, '/engineer/revenue?month=' + new Date().toISOString().slice(0, 7));
    assert.equal(completedCoveredReport.data.totals.calculatedWarrantyCredit, 1500);
    assert.equal(completedCoveredReport.data.totals.calculatedOowCharges, 0);
    assert.equal(completedCoveredReport.data.totals.warrantyCredit, 0);
    const coveredClosed = await call(adminToken, `/tickets/${coveredTicket.id}`, 'PATCH', { status: 'Closed' });
    assert.equal(coveredClosed.status, 200, coveredClosed.data.message);
    assert.equal(coveredClosed.data.ticket.revenueCreditAmount, 1500);
    assert.equal(await EngineerServiceCredit.countDocuments({ ticket: coveredTicket.id }), 1);

    await SalesCustomer.updateOne({ _id: crm._id }, { $unset: { location: '' } });
    await Installation.create({
      machine: expired._id, installationDate: new Date(), siteAddress: 'Saved installation address',
      customerName: crm.name, customerMobile: crm.mobile, serialNumber: expired.serialNumber,
      productType: expired.productType, location: { latitude: 19.2183, longitude: 72.9781 }
    });
    const expiredResponse = await createTicket(expired);
    assert.equal(expiredResponse.status, 201);
    const expiredTicket = await Ticket.findOne({ ticketNumber: expiredResponse.data.ticket.ticketNumber });
    assert.equal(expiredTicket.warrantyStatus, 'Out-of-Warranty');
    assert.deepEqual({ latitude: expiredTicket.serviceLocation.latitude, longitude: expiredTicket.serviceLocation.longitude }, { latitude: 19.2183, longitude: 72.9781 });
    assert.equal(expiredTicket.serviceAddress, 'Saved installation address');
    expiredTicket.serviceProduct = undefined;
    await expiredTicket.save();
    const assigned = await call(adminToken, `/tickets/${expiredTicket.id}`, 'PATCH', { assignedEngineer: engineer.id });
    assert.equal(assigned.status, 200);
    const expiredReport = await call(engineerToken, `/engineer/tickets/${expiredTicket.id}/report`, 'POST', {
      diagnosis: 'Worn component', workDone: 'Serviced and tested', outcome: 'Resolved', latitude: 19.2183, longitude: 72.9783
    });
    assert.equal(expiredReport.status, 201, expiredReport.data.message);
    assert.equal((await Ticket.findById(expiredTicket.id)).warrantyCreditAmount, 0);
    assert.equal(String((await Ticket.findById(expiredTicket.id)).serviceProduct), String(product.id));
    const completedExpiredReport = await call(engineerToken, '/engineer/revenue?month=' + new Date().toISOString().slice(0, 7));
    assert.equal(completedExpiredReport.data.totals.calculatedWarrantyCredit, 1500);
    assert.equal(completedExpiredReport.data.totals.calculatedOowCharges, 3000);
    const quotationOptions = await call(engineerToken, `/tickets/${expiredTicket.id}/quotation-options`);
    assert.equal(quotationOptions.status, 200);
    assert.equal(quotationOptions.data.service.unitPrice, 3000);
    assert.equal(quotationOptions.data.service.taxRate, 18);
    assert.equal((await call(engineerToken, `/tickets/${expiredTicket.id}/quotation`, 'POST', { items: [] })).status, 422);
    const quote = await call(engineerToken, `/tickets/${expiredTicket.id}/quotation`, 'POST', {
      items: [{
        type: 'service', rateId: quotationOptions.data.service.rateId, updatedAt: quotationOptions.data.service.updatedAt,
        expectedUnitPrice: quotationOptions.data.service.unitPrice, expectedTaxRate: quotationOptions.data.service.taxRate,
        unitPrice: 0, tax: 0
      }]
    });
    assert.equal(quote.status, 201, quote.data.message);
    assert.equal(quote.data.items[0].name, `Service call - ${expiredTicket.ticketNumber}`);
    assert.equal(quote.data.items[0].itemType, 'service');
    assert.equal(quote.data.items[0].lineType, 'Service');
    assert.equal(String(quote.data.serviceTicket), String(expiredTicket.id));
    assert.equal(quote.data.totals.total, 354000);
    assert.ok(await Quotation.exists({ _id: quote.data._id }));
    const pdfResponse = await fetch(`http://127.0.0.1:${server.address().port}/quotations/${quote.data._id}/pdf`, { headers: { Authorization: `Bearer ${engineerToken}` } });
    assert.equal(pdfResponse.status, 200);
    assert.match(pdfResponse.headers.get('content-type'), /application\/pdf/);
    const unauthorizedPdf = await fetch(`http://127.0.0.1:${server.address().port}/quotations/${quote.data._id}/pdf`, { headers: { Authorization: `Bearer ${otherEngineerToken}` } });
    assert.equal(unauthorizedPdf.status, 403);
    const closed = await call(adminToken, `/tickets/${expiredTicket.id}`, 'PATCH', {
      invoiceNumber: 'INV-2026-001', invoiceDate: recent.toISOString().slice(0, 10), billedAmount: 3000, paymentStatus: 'Paid'
    });
    assert.equal(closed.status, 200, closed.data.message);
    assert.equal(closed.data.ticket.status, 'Closed');
    assert.equal(closed.data.ticket.revenueCreditAmount, 3000);
    assert.equal(closed.data.ticket.billedTax, 540);
    assert.equal(closed.data.ticket.billedTotal, 3540);
    const duplicateClose = await call(adminToken, `/tickets/${expiredTicket.id}`, 'PATCH', { paymentStatus: 'Paid' });
    assert.equal(duplicateClose.status, 200, duplicateClose.data.message);
    assert.equal(await EngineerServiceCredit.countDocuments({ ticket: expiredTicket.id }), 1);
    const reversed = await call(adminToken, `/tickets/${expiredTicket.id}`, 'PATCH', { paymentStatus: 'Unpaid' });
    assert.equal(reversed.status, 409);
    const report = await call(adminToken, '/admin/engineer-revenue?month=' + new Date().toISOString().slice(0, 7));
    assert.equal(report.status, 200);
    assert.equal(report.data.rows[0].monthlyTarget, 50000);
    assert.equal(report.data.rows[0].dailyCallTarget, 3);
    assert.equal(report.data.totals.calls, 2);
    assert.equal(report.data.totals.actualBilled, 3000);
    assert.equal(report.data.totals.warrantyCredit, 1500);
    assert.equal(report.data.totals.creditedRevenue, 4500);
    assert.equal(report.data.totals.calculatedWarrantyCredit, 1500);
    assert.equal(report.data.totals.calculatedOowCharges, 3000);
    assert.equal(report.data.rows[0].calculatedWarrantyCredit, 1500);
    assert.equal(report.data.rows[0].calculatedOowCharges, 3000);
    assert.equal(report.data.rows[0].daily[0].calculatedWarrantyCredit, 1500);
    assert.equal(report.data.rows[0].daily[0].calculatedOowCharges, 3000);
    const engineerReport = await call(engineerToken, '/engineer/revenue?month=' + new Date().toISOString().slice(0, 7));
    assert.equal(engineerReport.status, 200);
    assert.equal(engineerReport.data.rows[0].balance, 45500);
    assert.equal(engineerReport.data.totals.calculatedWarrantyCredit, 1500);
    assert.equal(engineerReport.data.totals.calculatedOowCharges, 3000);
    const accounts = await call(adminToken, '/admin/service-revenue?engineer=' + engineer.id);
    assert.equal(accounts.status, 200);
    assert.equal(accounts.data.total, 2);
    assert.equal(accounts.data.items.find(item => item.ticketNumber === expiredTicket.ticketNumber).gst, 540);
    assert.equal((await call(engineerToken, '/admin/service-revenue')).status, 403);
    const exportResponse = await fetch(`http://127.0.0.1:${server.address().port}/admin/service-revenue/export?engineer=${engineer.id}`, { headers: { Authorization: `Bearer ${adminToken}` } });
    assert.equal(exportResponse.status, 200);
    assert.match(exportResponse.headers.get('content-type'), /spreadsheetml/);
    const updated = await call(adminToken, `/admin/engineer-revenue/${engineer.id}`, 'PATCH', { monthlyRevenueTarget: 60000, dailyCallTarget: 4 });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.monthlyRevenueTarget, 60000);
  } finally {
    config.backOfficeEmails = recipients;
    if (server) await new Promise(resolve => server.close(resolve));
    await disconnectMySql();
    await database.stop();
  }
});
