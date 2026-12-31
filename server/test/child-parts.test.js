import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import ExcelJS from 'exceljs';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import { User } from '../src/models.js';
import { ChildPart, Product, SalesAudit } from '../src/sales-models.js';
import salesRouter from '../src/sales-routes.js';
import { accessRouter } from '../src/access-control.js';
import { config } from '../src/config.js';

test('child part master sharing, permissions, exports and import preview/overwrite confirmation', { timeout: 120000 }, async () => {
  const database = await createMySqlFixture();
  let server;
  try {
    await connectMySql(database.uri);
    await Promise.all([ChildPart.init(), Product.init(), SalesAudit.init()]);
    const admin = await User.create({ name: 'Parts Admin', email: 'parts-admin@test.invalid', role: 'admin', passwordHash: 'unused' });
    const sales = await User.create({ name: 'Parts Sales', email: 'parts-sales@test.invalid', role: 'sales', passwordHash: 'unused' });
    const productA = await Product.create({ name: 'Lift A', make: 'VR', model: 'L1', itemCode: 'LIFT-001', price: 1000, stock: 2, tax: 18 });
    const productB = await Product.create({ name: 'Lift B', make: 'VR', model: 'L2', itemCode: 'LIFT-002', price: 1500, stock: 1, tax: 18 });
    const service = await Product.create({ name: 'Installation service', make: 'VR', model: 'S1', itemCode: 'SERVICE-1', itemType: 'service', price: 100, stock: 0, tax: 18 });
    const app = express();
    app.use(express.json());
    app.use('/sales', salesRouter);
    app.use('/access-control', accessRouter);
    app.use((error, _req, res, _next) => res.status(error.status || 500).json({ message: error.message }));
    server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    const base = `http://127.0.0.1:${server.address().port}/sales`;
    const headers = user => ({
      Authorization: `Bearer ${jwt.sign({ id: user.id, role: user.role }, config.jwtSecret)}`,
      'Content-Type': 'application/json'
    });
    const call = async (user, path, method = 'GET', body) => {
      const response = await fetch(base + path, { method, headers: headers(user), body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: response.status, data: response.headers.get('content-type')?.includes('application/json') ? await response.json() : response };
    };
    const upload = async (content, filename = 'child-parts.csv', preview = true, confirm = false) => {
      const body = new FormData();
      body.append('file', new Blob([content]), filename);
      if (confirm) body.append('confirmOverwrite', 'true');
      const response = await fetch(`${base}/child-parts/import?preview=${preview}`, { method: 'POST', headers: { Authorization: headers(admin).Authorization }, body });
      return { status: response.status, data: await response.json() };
    };

    const templateResponse = await fetch(`${base}/child-parts/import/template`, { headers: headers(admin) });
    assert.equal(templateResponse.status, 200);
    const template = new ExcelJS.Workbook();
    await template.xlsx.load(Buffer.from(await templateResponse.arrayBuffer()));
    assert.deepEqual(template.getWorksheet('Child Parts').getRow(1).values.slice(1), [
      'Product', 'Part Number', 'Short Description', 'Long Description', 'HSN Code',
      'Purchase Price', 'Distributor Price', 'Sales Price', 'Tax Rate'
    ]);

    const partData = {
      partNumber: 'BOLT-1', shortDescription: 'Wheel bolt', longDescription: 'M12 wheel bolt',
      hsnCode: '7318', purchasePrice: 10, distributorPrice: 15, salesPrice: 20, taxRate: 12,
      products: [productA.id]
    };
    const created = await call(admin, '/child-parts', 'POST', partData);
    assert.equal(created.status, 201, created.data.message);
    assert.equal(created.data.purchasePrice, 10);
    assert.equal((await call(admin, '/child-parts', 'POST', { ...partData, partNumber: 'bolt-1' })).status, 409);
    assert.equal((await call(admin, '/child-parts', 'POST', { ...partData, partNumber: 'MISSING-PRICE', purchasePrice: null })).status, 422);
    assert.equal((await call(admin, '/child-parts', 'POST', { ...partData, salesPrice: -1 })).status, 422);
    assert.equal((await call(admin, '/child-parts', 'POST', { ...partData, products: [service.id] })).status, 422);

    const salesList = await call(sales, '/child-parts');
    assert.equal(salesList.status, 200, JSON.stringify(salesList.data));
    assert.equal(salesList.data.items.length, 1);
    assert.equal('purchasePrice' in salesList.data.items[0], false);
    assert.equal((await call(sales, '/child-parts', 'POST', partData)).status, 403);
    assert.equal((await call(sales, `/child-parts/${created.data._id}/products/${productA.id}`, 'DELETE')).status, 403);

    const linked = await call(admin, `/child-parts/${created.data._id}/products/${productB.id}`, 'POST');
    assert.equal(linked.status, 200);
    assert.deepEqual(linked.data.products.map(product => product._id).sort(), [productA.id, productB.id].sort());
    assert.equal((await call(admin, `/child-parts/${created.data._id}/products/${productB.id}`, 'POST')).status, 409);
    const unlink = await call(admin, `/child-parts/${created.data._id}/products/${productA.id}`, 'DELETE');
    assert.equal(unlink.status, 200);
    assert.deepEqual(unlink.data.products.map(product => product._id), [productB.id]);
    assert.equal(await ChildPart.countDocuments(), 1);

    const salesExport = await fetch(`${base}/child-parts/export`, { headers: headers(sales) });
    assert.equal(salesExport.status, 200);
    const salesWorkbook = new ExcelJS.Workbook();
    await salesWorkbook.xlsx.load(Buffer.from(await salesExport.arrayBuffer()));
    const salesHeaders = salesWorkbook.getWorksheet('Child Parts').getRow(1).values;
    assert.equal(salesHeaders.includes('Purchase Price'), false);
    assert.equal(JSON.stringify(salesWorkbook.getWorksheet('Child Parts').getRow(2).values).includes('10'), false);
    const adminExport = await fetch(`${base}/child-parts/export`, { headers: headers(admin) });
    const adminWorkbook = new ExcelJS.Workbook();
    await adminWorkbook.xlsx.load(Buffer.from(await adminExport.arrayBuffer()));
    assert.ok(adminWorkbook.getWorksheet('Child Parts').getRow(1).values.includes('Purchase Price'));
    assert.ok(adminWorkbook.getWorksheet('Child Parts').getRow(2).values.includes(10));
    const catalogueResponse = await fetch(`http://127.0.0.1:${server.address().port}/access-control`, { headers: headers(admin) });
    assert.equal(catalogueResponse.status, 200);
    assert.ok((await catalogueResponse.json()).catalogue.some(feature => feature.key === 'parts.master'));

    const csv = [
      'Product,Part Number,Short Description,Long Description,HSN Code,Purchase Price,Distributor Price,Sales Price,Tax Rate',
      'LIFT-001,SHARED-1,Shared item,,7326,1,2,3,5',
      'LIFT-002,SHARED-1,Shared item,,7326,1,2,3,5',
      'UNKNOWN,UNKNOWN-1,Unknown item,,7326,1,2,3,18',
      'LIFT-001,MISSING-1,,,7326,1,2,3,18',
      'LIFT-001,NEGATIVE-1,Negative item,,7326,-1,2,3,18',
      'LIFT-001,CONFLICT-1,First item,,7326,1,2,3,18',
      'LIFT-002,CONFLICT-1,Different item,,7326,1,2,3,18'
    ].join('\r\n');
    const preview = await upload(csv);
    assert.equal(preview.status, 200, preview.data.message);
    assert.equal(preview.data.newCount, 1);
    assert.equal(preview.data.validCount, 2);
    assert.equal(preview.data.errorCount, 5);
    assert.equal(await ChildPart.countDocuments(), 1);
    const imported = await upload(csv, 'child-parts.csv', false);
    assert.equal(imported.status, 200, imported.data.message);
    assert.equal(imported.data.importedCount, 2);
    const shared = await ChildPart.findOne({ partNumberKey: 'SHARED-1' });
    assert.equal(shared.products.length, 2);

    const updateCsv = [
      'Product,Part Number,Short Description,Long Description,HSN Code,Purchase Price,Distributor Price,Sales Price,Tax Rate',
      'LIFT-001,SHARED-1,Updated shared item,,7326,4,5,6,18'
    ].join('\r\n');
    const updatePreview = await upload(updateCsv);
    assert.equal(updatePreview.data.updateCount, 1);
    assert.equal(updatePreview.data.overwriteCount, 1);
    assert.equal((await upload(updateCsv, 'child-parts.csv', false)).status, 409);
    assert.equal((await ChildPart.findOne({ partNumberKey: 'SHARED-1' })).salesPrice, 3);
    const overwrite = await upload(updateCsv, 'child-parts.csv', false, true);
    assert.equal(overwrite.status, 200, overwrite.data.message);
    assert.equal((await ChildPart.findOne({ partNumberKey: 'SHARED-1' })).salesPrice, 6);
    assert.ok(await SalesAudit.exists({ entity: 'child_part', action: 'import_update' }));

    template.getWorksheet('Child Parts').addRow(['LIFT-001', 'XLSX-1', 'Excel part', '', '7301', 0, 1, 2, '']);
    const xlsx = await template.xlsx.writeBuffer();
    const xlsxPreview = await upload(xlsx, 'child-parts.xlsx');
    assert.equal(xlsxPreview.status, 200, xlsxPreview.data.message);
    assert.equal(xlsxPreview.data.newCount, 1);
    const xlsxImported = await upload(xlsx, 'child-parts.xlsx', false);
    assert.equal(xlsxImported.status, 200, xlsxImported.data.message);
    assert.equal((await ChildPart.findOne({ partNumberKey: 'XLSX-1' })).taxRate, 18);

    const hideFeature = await fetch(`http://127.0.0.1:${server.address().port}/access-control/policy/role/sales`, {
      method: 'PUT', headers: headers(admin),
      body: JSON.stringify({ feature: 'parts.master', mode: 'hidden' })
    });
    assert.equal(hideFeature.status, 200);
    const hiddenAfterPolicy = await fetch(`${base}/child-parts`, { headers: headers(sales) });
    assert.equal(hiddenAfterPolicy.status, 403);
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await disconnectMySql();
    await database.stop();
  }
});
