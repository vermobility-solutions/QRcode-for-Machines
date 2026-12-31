import { Router } from 'express';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import mongoose from 'mongoose';
import { authenticate, allowRoles, asyncHandler } from './middleware.js';
import { ChildPart, Product, SalesAudit } from './sales-models.js';

const router = Router();
const columns = ['Product', 'Part Number', 'Short Description', 'Long Description', 'HSN Code', 'Purchase Price', 'Distributor Price', 'Sales Price', 'Tax Rate'];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single('file');
const fail = (message, status = 422) => Object.assign(new Error(message), { status });
const normalized = value => String(value || '').trim().toUpperCase();
const samePart = (a, b) => ['shortDescription', 'longDescription', 'hsnCode', 'purchasePrice', 'distributorPrice', 'salesPrice', 'taxRate']
  .every(key => String(a[key] ?? '') === String(b[key] ?? ''));

router.use(authenticate, allowRoles('admin'));
router.get('/template', asyncHandler(async (_req, res) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Child Parts', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map(header => ({ header, key: header, width: header.includes('Description') ? 38 : 22 }));
  sheet.getRow(1).height = 28;
  sheet.getRow(1).eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF145C4A' } };
  });
  for (const name of ['Product', 'Part Number', 'HSN Code']) sheet.getColumn(name).numFmt = '@';
  for (const name of ['Purchase Price', 'Distributor Price', 'Sales Price']) sheet.getColumn(name).numFmt = '#,##0.00';
  sheet.getColumn('Tax Rate').numFmt = '0.##';
  sheet.autoFilter = `A1:I1`;
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .attachment('child-part-import-template.xlsx')
    .send(Buffer.from(await workbook.xlsx.writeBuffer()));
}));

router.post('/', (req, res, next) => upload(req, res, error => error
  ? res.status(422).json({ message: error.code === 'LIMIT_FILE_SIZE' ? 'File must be 5 MB or smaller.' : 'Upload one CSV or .xlsx file.' })
  : next()), asyncHandler(async (req, res) => {
  if (!req.file) throw fail('Choose a CSV or .xlsx file.');
  const workbook = new ExcelJS.Workbook();
  let sheet;
  try {
    if (/\.xlsx$/i.test(req.file.originalname)) {
      await workbook.xlsx.load(req.file.buffer);
      sheet = workbook.getWorksheet('Child Parts') || workbook.worksheets[0];
    } else if (/\.csv$/i.test(req.file.originalname)) {
      sheet = await workbook.csv.read(Readable.from([req.file.buffer]), { map: value => value });
    } else throw fail('Use CSV or .xlsx. Save old .xls files as .xlsx first.');
  } catch (error) {
    throw fail(error.status ? error.message : 'File could not be read. Use the downloadable child-part template.');
  }
  if (!sheet || sheet.rowCount > 501) throw fail('Upload up to 500 child-part rows per file.');
  const headers = sheet.getRow(1).values.slice(1).map(value => String(value || '').replace(/^\uFEFF/, '').trim());
  if (headers.length !== columns.length || columns.some((column, index) => headers[index] !== column) || new Set(headers).size !== headers.length) {
    throw fail(`Headers must match the template exactly: ${columns.join(', ')}.`);
  }
  const [products, existingParts] = await Promise.all([
    Product.find({ itemType: { $ne: 'service' } }).select('itemCode name').lean(),
    ChildPart.find({}).select('+partNumberKey').lean()
  ]);
  const productByCode = new Map();
  for (const product of products) {
    const key = normalized(product.itemCode);
    if (!key) continue;
    const matches = productByCode.get(key) || [];
    matches.push(product);
    productByCode.set(key, matches);
  }
  const existingByNumber = new Map(existingParts.map(part => [part.partNumberKey || normalized(part.partNumber), part]));
  const candidates = [];
  const results = [];
  for (let number = 2; number <= sheet.rowCount; number++) {
    const row = sheet.getRow(number);
    if (row.cellCount > columns.length) throw fail(`Row ${number} contains extra columns.`);
    const values = {};
    let unsupported = false;
    columns.forEach((column, index) => {
      const value = row.getCell(index + 1).value;
      if (value && typeof value === 'object') unsupported = true;
      values[column] = value == null ? '' : String(value).trim();
    });
    if (Object.values(values).every(value => value === '')) continue;
    const entry = { row: number, product: values.Product, partNumber: values['Part Number'], status: 'Error', reason: '' };
    results.push(entry);
    if (unsupported) { entry.reason = 'Use plain values, not formulas, dates or linked cells.'; continue; }
    if (!values.Product) { entry.reason = 'Product code is required.'; continue; }
    const matchingProducts = productByCode.get(normalized(values.Product)) || [];
    if (!matchingProducts.length) { entry.reason = 'Unknown product code.'; continue; }
    if (matchingProducts.length !== 1) { entry.reason = 'Product code is not unique in Product Master.'; continue; }
    if (!values['Part Number'] || !values['Short Description'] || !values['HSN Code'] ||
        values['Purchase Price'] === '' || values['Distributor Price'] === '' || values['Sales Price'] === '') {
      entry.reason = 'Fill Part Number, Short Description, HSN Code and all three prices.'; continue;
    }
    const numeric = {};
    let invalid = '';
    for (const [column, key] of [['Purchase Price', 'purchasePrice'], ['Distributor Price', 'distributorPrice'], ['Sales Price', 'salesPrice']]) {
      const amount = Number(values[column]);
      if (!Number.isFinite(amount) || amount < 0 || amount > 100000000) { invalid = `${column} must be a non-negative amount.`; break; }
      numeric[key] = amount;
    }
    const taxRate = values['Tax Rate'] === '' ? 18 : Number(values['Tax Rate']);
    if (!invalid && (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100)) invalid = 'Tax Rate must be between 0 and 100.';
    if (invalid) { entry.reason = invalid; continue; }
    if (values['Part Number'].length > 100 || values['Short Description'].length > 250 ||
        values['Long Description'].length > 4000 || values['HSN Code'].length > 30) {
      entry.reason = 'One or more text fields exceed their maximum length.'; continue;
    }
    candidates.push({
      entry, product: matchingProducts[0],
      part: {
        partNumber: values['Part Number'], shortDescription: values['Short Description'],
        longDescription: values['Long Description'], hsnCode: values['HSN Code'],
        ...numeric, taxRate
      }
    });
  }

  const grouped = new Map();
  for (const candidate of candidates) {
    const key = normalized(candidate.part.partNumber);
    const group = grouped.get(key) || [];
    group.push(candidate);
    grouped.set(key, group);
  }
  const operations = [];
  for (const [key, group] of grouped) {
    const conflict = group.some(candidate => !samePart(candidate.part, group[0].part));
    const productIds = group.map(candidate => String(candidate.product._id));
    const repeatedProduct = new Set(productIds).size !== productIds.length;
    const existing = existingByNumber.get(key);
    const alreadyLinked = existing && group.some(candidate => (existing.products || []).some(id => String(id) === String(candidate.product._id)));
    if (conflict || repeatedProduct) {
      for (const candidate of group) candidate.entry.reason = conflict
        ? 'Conflicting details for this part number in the file.'
        : 'This part number is repeated for the same product in the file.';
      continue;
    }
    const fieldsChanged = existing && (
      !samePart(group[0].part, existing) ||
      String(group[0].part.partNumber) !== String(existing.partNumber)
    );
    for (const candidate of group) {
      candidate.entry.status = existing ? 'Update' : 'New';
      candidate.entry.reason = fieldsChanged ? 'Existing part details will be updated.' : alreadyLinked ? 'Existing part is already linked to this product.' : existing ? 'Existing part will be linked to this product.' : '';
    }
    operations.push({ key, part: group[0].part, products: group.map(candidate => candidate.product._id), existing, fieldsChanged, entries: group.map(candidate => candidate.entry) });
  }
  const updates = operations.filter(operation => operation.fieldsChanged).length;
  const validCount = operations.reduce((count, operation) => count + operation.entries.length, 0);
  const errorRows = results.filter(row => row.status === 'Error');
  if (req.query.preview !== 'false') {
    return res.json({
      rows: results, validCount, errorCount: errorRows.length,
      newCount: operations.filter(operation => !operation.existing).length,
      updateCount: operations.filter(operation => operation.existing).length,
      overwriteCount: updates
    });
  }
  if (updates && req.body.confirmOverwrite !== 'true' && req.body.confirmOverwrite !== true) {
    throw fail('This import updates existing part details. Review the preview and confirm overwriting before importing.', 409);
  }
  if (!validCount && !errorRows.length) throw fail('Add child-part rows below the headers.');
  await mongoose.connection.transaction(async session => {
    for (const operation of operations) {
      const before = operation.existing?.toObject?.() || operation.existing;
      const filter = operation.existing ? { _id: operation.existing._id } : { partNumberKey: operation.key };
      const data = {
        ...operation.part, partNumberKey: operation.key,
        products: [...new Set([...(operation.existing?.products || []).map(String), ...operation.products.map(String)])]
      };
      const part = await ChildPart.findOneAndUpdate(filter, { $set: data }, {
        new: true, upsert: !operation.existing, runValidators: true, session, setDefaultsOnInsert: true
      });
      await SalesAudit.create([{
        entity: 'child_part', entityId: part.id, actor: req.user.id,
        action: operation.existing ? 'import_update' : 'import',
        ...(operation.existing ? { before } : {}), after: part.toObject()
      }], { session });
    }
  });
  res.json({ importedCount: validCount, newCount: operations.filter(operation => !operation.existing).length, updatedCount: operations.filter(operation => operation.existing).length, errorCount: errorRows.length, rows: results });
}));

export default router;
