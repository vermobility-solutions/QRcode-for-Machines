import { productData } from './product-data.js';
import { Router } from 'express';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate, allowRoles, asyncHandler } from './middleware.js';
import { Product, SalesAudit } from './sales-models.js';
const router = Router();
const columns = ['name', 'category', 'subCategory', 'itemType', 'hsn', 'unit', 'secondaryUnit', 'conversionFactor', 'specifications', 'itemCode', 'make', 'model', 'photo', 'price', 'salePriceIncludesTax', 'mrp', 'discount', 'discountType', 'wholesalePrice', 'wholesalePriceIncludesTax', 'minWholesaleQty', 'purchasePrice', 'purchasePriceIncludesTax', 'tax', 'stock', 'stockValuePrice', 'stockAsOf', 'minStock', 'stockLocation', 'batch'];
const required = ['name', 'price', 'stock'];
const fail = message => Object.assign(new Error(message), { status: 422 });
const key = p => [p.name, p.make, p.model].map(v => v.trim().toLowerCase()).join('\u0000');
const text = z.string().trim().min(1).max(200);
const schema = z.object({ name: text, make: text, model: text, price: z.coerce.number().finite().min(0).max(100000000), stock: z.coerce.number().int().min(0).max(1000000), tax: z.coerce.number().min(0).max(100).default(18), specifications: z.string().max(4000).optional() });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single('file');
router.use(authenticate, allowRoles('admin'));
router.get('/template', asyncHandler(async (req, res) => {
  const workbook = new ExcelJS.Workbook(); const sheet = workbook.addWorksheet('Products', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map(k => ({ header: k, key: k, width: k === 'specifications' ? 50 : 24 }));
  sheet.getRow(1).height = 30; sheet.getRow(1).eachCell(cell => { cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF145C4A' } }; });
  sheet.getColumn('model').numFmt = '@'; sheet.getColumn('price').numFmt = '#,##0.00'; sheet.getColumn('stock').numFmt = '0'; sheet.autoFilter = 'A1:AA1';
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment('product-import-template.xlsx').send(Buffer.from(await workbook.xlsx.writeBuffer()));
}));
router.post('/', (req, res, next) => upload(req, res, error => error ? res.status(422).json({ message: error.code === 'LIMIT_FILE_SIZE' ? 'File must be 5 MB or smaller.' : 'Upload one CSV or .xlsx file.' }) : next()), asyncHandler(async (req, res) => {
  if (!req.file) throw fail('Choose a CSV or .xlsx file.');
  const workbook = new ExcelJS.Workbook(); let sheet;
  try {
    if (/\.xlsx$/i.test(req.file.originalname)) { await workbook.xlsx.load(req.file.buffer); sheet = workbook.getWorksheet('Products') || workbook.worksheets[0]; }
    else if (/\.csv$/i.test(req.file.originalname)) sheet = await workbook.csv.read(Readable.from([req.file.buffer]), { map: value => value });
    else throw fail('Use CSV or .xlsx. Save old .xls files as .xlsx first.');
  } catch (e) { throw fail(e.status ? e.message : 'File could not be read. Use the downloadable template.'); }
  if (!sheet || sheet.rowCount > 501) throw fail('Upload up to 500 product rows per file.');
  const headers = sheet.getRow(1).values.slice(1).map(v => String(v || '').replace(/^\uFEFF/, '').trim());
  if (required.some(k => !headers.includes(k)) || headers.some(k => !columns.includes(k)) || new Set(headers).size !== headers.length) throw fail('Headers do not match the product template. Required: name, price, stock.');
  const seen = new Set((await Product.find().select('name make model')).map(key)); const valid = []; const issues = [];
  for (let number = 2; number <= sheet.rowCount; number++) {
    const row = sheet.getRow(number); const values = {}; let unsupported = false;
    if (row.cellCount > headers.length) throw fail(`Row ${number} contains extra columns.`);
    headers.forEach((k, i) => { const v = row.getCell(i + 1).value; if (v && typeof v === 'object') unsupported = true; values[k] = v == null ? '' : String(v).trim(); });
    if (Object.values(values).every(v => !v)) continue;
    if (unsupported) { issues.push({ row: number, message: 'Use plain values, not formulas, dates or linked cells.' }); continue; }
    if (required.some(k => values[k] === '')) { issues.push({ row: number, message: 'Fill name, price and stock. Zero is allowed for price and stock.' }); continue; }
    let parsed;
    try {
      const input = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ''));
      for (const k of ['salePriceIncludesTax', 'wholesalePriceIncludesTax', 'purchasePriceIncludesTax']) if (input[k] !== undefined) {
        if (!['true', 'false'].includes(input[k].toLowerCase())) throw new Error(k + ': use true or false.');
        input[k] = input[k].toLowerCase() === 'true';
      }
      if (input.photo) { if (!/^\/uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/i.test(input.photo)) throw new Error('photo: use a valid uploaded photo URL (/uploads/<filename>).'); input.image = { filename: input.photo.split('/').pop(), url: input.photo }; }
      delete input.photo;
      parsed = productData(input);
    } catch (e) { issues.push({ row: number, message: e.message }); continue; }
    const data = { data: parsed };
    if (seen.has(key(data.data))) { issues.push({ row: number, message: 'Duplicate product name, make and model. Existing products are unchanged.' }); continue; }
    seen.add(key(data.data)); valid.push({ row: number, ...data.data });
  }
  if (!valid.length && !issues.length) throw fail('Add product rows below the headers.');
  if (req.query.preview !== 'false') return res.json({ validCount: valid.length, skippedCount: issues.length, preview: valid.slice(0, 10), issues });
  await mongoose.connection.transaction(async session => {
    for (const { row, ...data } of valid) {
      const [product] = await Product.create([data], { session });
      await SalesAudit.create([{ entity: 'product', entityId: product.id, actor: req.user.id, action: 'import', after: product.toObject() }], { session });
    }
  });
  res.json({ importedCount: valid.length, skippedCount: issues.length, issues });
}));
export default router;
