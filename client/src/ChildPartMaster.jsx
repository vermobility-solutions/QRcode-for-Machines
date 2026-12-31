import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronRight, Download, FileSpreadsheet, Package, Plus, RefreshCw, Search, Upload, X } from 'lucide-react';
import { downloadFile, request } from './api.js';
import './child-part-master.css';

const blank = product => ({
  partNumber: '', shortDescription: '', longDescription: '', hsnCode: '',
  purchasePrice: '', distributorPrice: '', salesPrice: '', taxRate: 18,
  products: product ? [product] : []
});
const money = value => Number(value || 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
const quoteCsv = value => `"${String(value ?? '').replaceAll('"', '""')}"`;

export default function ChildPartMaster({ admin = false, token }) {
  const call = (path, options = {}) => request(path, {
    ...options,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers }
  });
  const [products, setProducts] = useState([]);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(null);
  const [search, setSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkSearch, setLinkSearch] = useState('');
  const [linkCandidates, setLinkCandidates] = useState([]);
  const [linkLoading, setLinkLoading] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [partJustAdded, setPartJustAdded] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ page: String(page), limit: '25' });
      if (search.trim()) query.set('search', search.trim());
      if (selectedProduct) query.set('product', selectedProduct);
      const [parts, productResult] = await Promise.all([
        admin && !selectedProduct ? Promise.resolve({ items: [], total: 0 }) : call(`/sales/child-parts?${query}`),
        admin ? call('/sales/child-parts/products') : Promise.resolve(null)
      ]);
      setItems(parts.items);
      setTotal(parts.total);
      if (productResult) setProducts(productResult.items);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [admin, page, search, selectedProduct, token]);

  useEffect(() => { load(); }, [load]);

  function edit(part = null) {
    if (admin && !selectedProduct) return;
    setPartJustAdded(false);
    setForm(part ? {
      ...part,
      purchasePrice: part.purchasePrice ?? '',
      products: (part.products || []).map(product => String(product._id))
    } : blank(selectedProduct));
    setError('');
    setNotice('');
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const saved = await call(`/sales/child-parts${form._id ? `/${form._id}` : ''}`, {
        method: form._id ? 'PATCH' : 'POST',
        body: JSON.stringify({
          ...form,
          purchasePrice: Number(form.purchasePrice),
          distributorPrice: Number(form.distributorPrice),
          salesPrice: Number(form.salesPrice),
          taxRate: Number(form.taxRate)
        })
      });
      setNotice(form._id
        ? `Part ${saved.partNumber} saved. Changes apply to every linked product.`
        : `${saved.partNumber} added and linked to ${selectedProductInfo?.name || 'the selected product'}.`);
      setPartJustAdded(!form._id);
      setForm(null);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function unlink(part, product) {
    if (!window.confirm(`Unlink ${part.partNumber} from ${product.name}? The shared part record will not be deleted.`)) return;
    setBusy(true);
    setPartJustAdded(false);
    setError('');
    try {
      await call(`/sales/child-parts/${part._id}/products/${product._id}`, { method: 'DELETE' });
      setNotice(`${part.partNumber} unlinked from ${product.name}. The part record was kept.`);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadImport(commit = false) {
    if (!file) return;
    setPartJustAdded(false);
    const data = new FormData();
    data.append('file', file);
    if (commit) data.append('confirmOverwrite', 'true');
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await call(`/sales/child-parts/import?preview=${commit ? 'false' : 'true'}`, { method: 'POST', body: data });
      if (commit) {
        setNotice(`Import complete: ${result.newCount} new, ${result.updatedCount} updated, ${result.errorCount} errors.`);
        setPreview(result);
        setFile(null);
        await load();
      } else setPreview(result);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function downloadErrors() {
    const errors = (preview?.rows || []).filter(row => row.status === 'Error');
    const csv = [['Row', 'Product', 'Part Number', 'Status', 'Reason'], ...errors.map(row => [row.row, row.product, row.partNumber, row.status, row.reason])]
      .map(row => row.map(quoteCsv).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'child-part-import-errors.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  async function findExistingParts(event) {
    event.preventDefault();
    setLinkLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ page: '1', limit: '50', search: linkSearch.trim() });
      const result = await call(`/sales/child-parts?${query}`);
      setLinkCandidates(result.items.filter(part =>
        !part.products.some(product => String(product._id) === selectedProduct)
      ));
    } catch (e) {
      setError(e.message);
    } finally {
      setLinkLoading(false);
    }
  }

  async function linkExisting(part) {
    setBusy(true);
    setPartJustAdded(false);
    setError('');
    try {
      await call(`/sales/child-parts/${part._id}/products/${selectedProduct}`, { method: 'POST' });
      setNotice(`${part.partNumber} linked to ${selectedProductInfo?.name || 'the selected product'}.`);
      setLinkCandidates(candidates => candidates.filter(candidate => candidate._id !== part._id));
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const selectedProductInfo = products.find(product => String(product._id) === selectedProduct);
  const visibleProducts = products.filter(product => {
    const query = productSearch.trim().toLowerCase();
    return !query || [product.name, product.itemCode, product.make, product.model]
      .some(value => String(value || '').toLowerCase().includes(query));
  });

  return <section className="child-part-master">
    <header className="child-part-heading">
      <div className="child-part-title-block">
        <h2>Child Part Master</h2>
        <p>Manage the parts linked to each product. Shared part details stay consistent everywhere.</p>
        {admin && selectedProduct && selectedProductInfo && <div className="child-part-product-context">
          <span className="child-part-context-icon"><Package size={17} /></span>
          <span><small>MANAGING PARTS FOR</small><b>{selectedProductInfo.name}</b><em>{[selectedProductInfo.make, selectedProductInfo.model, selectedProductInfo.itemCode].filter(Boolean).join(' · ')}</em></span>
          <button type="button" className={`button ${partJustAdded ? 'button-primary' : 'button-outline'} button-sm`} onClick={() => {
            setSelectedProduct('');
            setForm(null);
            setSearch('');
            setPage(1);
            setImportOpen(false);
            setLinkPickerOpen(false);
            setPartJustAdded(false);
          }}><ArrowLeft size={15} /> {partJustAdded ? 'Back to products' : 'Change product'}</button>
        </div>}
      </div>
      {admin && selectedProduct && <div className="child-part-actions">
        <div className="child-part-main-actions">
          <button type="button" className="button button-primary button-sm" disabled={busy} onClick={() => edit()}><Plus size={16} /> Add part</button>
          <button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => { setLinkPickerOpen(value => !value); setLinkCandidates([]); setLinkSearch(''); }}><Package size={16} /> Link existing part</button>
        </div>
        <button type="button" className={`button button-outline button-sm child-part-excel-toggle${importOpen ? ' is-open' : ''}`} disabled={busy} aria-expanded={importOpen} onClick={() => setImportOpen(value => !value)}><FileSpreadsheet size={16} /> Excel tools <ChevronDown size={15} /></button>
      </div>}
    </header>

    {notice && <p className="info-note" role="status">{notice}</p>}
    {error && <div className="alert-error" role="alert">{error}</div>}

    {admin && !selectedProduct && <section className="panel child-part-product-picker">
      <div className="child-part-picker-heading">
        <div><h3>Select a product</h3><p>Choose a product to open its child parts.</p></div>
        <label className="child-part-search"><Search size={17} /><input aria-label="Search products" placeholder="Search products" value={productSearch} onChange={event => setProductSearch(event.target.value)} /></label>
      </div>
      {loading ? <p className="child-part-state" role="status">Loading products…</p> : !visibleProducts.length
        ? <p className="child-part-state">{products.length ? 'No products match your search.' : 'No products are available.'}</p>
        : <div className="child-part-product-grid">{visibleProducts.map(product => <button type="button" className="child-part-product-card" key={product._id} onClick={() => {
          setSelectedProduct(String(product._id));
          setPartJustAdded(false);
          setSearch('');
          setPage(1);
        }}>
          <span className="child-part-product-icon"><Package size={19} /></span>
          <span className="child-part-product-copy"><b>{product.name}</b><small>{[product.make, product.model, product.itemCode].filter(Boolean).join(' · ') || 'No product code'}{product.active === false ? ' · Inactive' : ''}</small></span>
          <ChevronRight size={19} />
        </button>)}</div>}
    </section>}

    {admin && selectedProduct && linkPickerOpen && <section className="panel child-part-link-picker">
      <header><div><h3>Link an existing child part</h3><p>Reuse a shared part record instead of creating a duplicate.</p></div><button type="button" className="icon-button" aria-label="Close existing part search" onClick={() => setLinkPickerOpen(false)}><X size={18} /></button></header>
      <form className="child-part-link-search" onSubmit={findExistingParts}>
        <label className="child-part-search"><Search size={17} /><input aria-label="Search existing parts" placeholder="Enter part number or description" value={linkSearch} onChange={event => setLinkSearch(event.target.value)} /></label>
        <button className="button button-primary button-sm" disabled={linkLoading || !linkSearch.trim()}>{linkLoading ? 'Searching…' : 'Search parts'}</button>
      </form>
      {!!linkCandidates.length && <div className="child-part-link-results">{linkCandidates.map(part => <div key={part._id}>
        <span><b>{part.partNumber} · {part.shortDescription}</b><small>Linked to {part.products.map(product => product.name).join(', ') || 'no products'}</small></span>
        <button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => linkExisting(part)}>Link to this product</button>
      </div>)}</div>}
      {!linkLoading && linkSearch.trim() && !linkCandidates.length && <p className="child-part-link-empty">No unlinked matching parts found. Add a new part if this is a new record.</p>}
    </section>}

    {admin && selectedProduct && importOpen && <section className="panel child-part-import">
      <header><div><h3>Import and export</h3><p>Upload parts for one or more products, download a template, or export the catalogue.</p></div>
        <button type="button" className="icon-button" aria-label="Close Excel tools" onClick={() => setImportOpen(false)}><X size={18} /></button>
      </header>
      <div className="child-part-excel-actions">
        <button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => downloadFile('/sales/child-parts/import/template', 'child-part-import-template.xlsx', token ? { headers: { Authorization: `Bearer ${token}` } } : undefined)}><Download size={15} /> Template</button>
        <button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => downloadFile('/sales/child-parts/export', 'child-parts.xlsx', token ? { headers: { Authorization: `Bearer ${token}` } } : undefined)}><Download size={15} /> Export Excel</button>
        <span className="child-part-excel-divider" aria-hidden="true" />
        <label className="button button-outline button-sm child-part-file"><Upload size={15} /> Choose CSV or XLSX<input type="file" accept=".csv,.xlsx" onChange={event => { setFile(event.target.files?.[0] || null); setPreview(null); }} /></label>
        {file && <span className="child-part-filename">{file.name}</span>}
        <button type="button" className="button button-primary button-sm" disabled={!file || busy} onClick={() => uploadImport()}>{busy ? 'Checking…' : 'Preview import'}</button>
      </div>
      {preview && <>
        <div className="child-part-summary" role="status">
          {preview.newCount ?? 0} new · {preview.updateCount ?? preview.updatedCount ?? 0} updates · {preview.errorCount} errors
          {preview.overwriteCount > 0 && <span> · {preview.overwriteCount} existing records need overwrite confirmation</span>}
        </div>
        {preview.errorCount > 0 && <button type="button" className="button button-outline button-sm" onClick={downloadErrors}><Download size={15} /> Download error rows</button>}
        {!!preview.validCount && <button type="button" className="button button-primary button-sm" disabled={busy} onClick={() => {
          if (preview.overwriteCount > 0 && !window.confirm(`Overwrite details for ${preview.overwriteCount} existing part(s) and import the valid rows?`)) return;
          uploadImport(true);
        }}>{busy ? 'Importing…' : 'Import valid rows'}</button>}
        <div className="table-scroll child-part-preview"><table><thead><tr><th>Row</th><th>Product</th><th>Part number</th><th>Result</th><th>Details</th></tr></thead><tbody>
          {(preview.rows || []).map(row => <tr key={row.row}><td>{row.row}</td><td>{row.product}</td><td>{row.partNumber}</td><td><span className={`child-part-status ${row.status.toLowerCase()}`}>{row.status}</span></td><td>{row.reason || 'Ready to import'}</td></tr>)}
        </tbody></table></div>
      </>}
    </section>}

    {form && admin && selectedProduct && <form className="panel child-part-editor" onSubmit={save}>
      <header><h3>{form._id ? 'Edit child part' : 'Add child part'}</h3><button type="button" className="icon-button" aria-label="Close editor" disabled={busy} onClick={() => setForm(null)}><X size={19} /></button></header>
      <p>Prices are in ₹ and exclude tax. {form._id && 'Changes affect every product linked to this part.'}</p>
      <div className="child-part-fields">
        <label className="field-label">Part number *<input required maxLength="100" value={form.partNumber} onChange={event => setForm({ ...form, partNumber: event.target.value })} /></label>
        <label className="field-label">Short description *<input required maxLength="250" value={form.shortDescription} onChange={event => setForm({ ...form, shortDescription: event.target.value })} /></label>
        <label className="field-label child-part-wide">Long description<textarea rows="2" maxLength="4000" value={form.longDescription} onChange={event => setForm({ ...form, longDescription: event.target.value })} /></label>
        <label className="field-label">HSN code *<input required maxLength="30" value={form.hsnCode} onChange={event => setForm({ ...form, hsnCode: event.target.value })} /></label>
        <label className="field-label">Purchase price (₹) *<input required type="number" min="0" step="0.01" value={form.purchasePrice} onChange={event => setForm({ ...form, purchasePrice: event.target.value })} /></label>
        <label className="field-label">Distributor / dealer price (₹) *<input required type="number" min="0" step="0.01" value={form.distributorPrice} onChange={event => setForm({ ...form, distributorPrice: event.target.value })} /></label>
        <label className="field-label">Sales price (₹) *<input required type="number" min="0" step="0.01" value={form.salesPrice} onChange={event => setForm({ ...form, salesPrice: event.target.value })} /></label>
        <label className="field-label">GST / tax rate (%) *<input required type="number" min="0" max="100" step="0.01" value={form.taxRate} onChange={event => setForm({ ...form, taxRate: event.target.value })} /></label>
      </div>
      <p className="child-part-link-target">This part will be linked to <b>{selectedProductInfo?.name || 'the selected product'}</b>.{form._id && ` It is currently shared with ${(form.products || []).length} product(s); editing its details affects all linked products.`}</p>
      <footer><button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => setForm(null)}>Cancel</button><button className="button button-primary button-sm" disabled={busy}>{busy ? 'Saving…' : 'Save part'}</button></footer>
    </form>}

    {(!admin || selectedProduct) && <section className="panel child-part-catalogue">
      <header>
        <h3>Parts <small>{total}</small></h3>
        <label className="child-part-search"><Search size={17} /><input aria-label="Search child parts" placeholder="Search part or description" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
        <button type="button" className="icon-button" aria-label="Refresh child parts" disabled={loading} onClick={load}><RefreshCw size={17} /></button>
      </header>
      {loading ? <p className="child-part-state" role="status">Loading child parts…</p> : !items.length ? <div className="child-part-state"><Package size={28} /><p>{search ? 'No matching child parts.' : `No child parts have been added to ${selectedProductInfo?.name || 'this product'} yet.`}</p>{admin && !search && <button type="button" className="button button-outline button-sm" onClick={() => edit()}><Plus size={15} /> Add first part</button>}</div> : <>
        <div className="table-scroll"><table><thead><tr><th>Part</th><th>HSN / tax</th>{admin && <th>Purchase</th>}<th>Distributor / dealer</th><th>Sales price</th><th>Linked products</th>{admin && <th>Action</th>}</tr></thead><tbody>
          {items.map(part => <tr key={part._id}>
            <td><b>{part.partNumber}</b><small>{part.shortDescription}</small>{part.longDescription && <small>{part.longDescription}</small>}</td>
            <td>{part.hsnCode}<small>{part.taxRate}% GST</small></td>
            {admin && <td>{money(part.purchasePrice)}</td>}
            <td>{money(part.distributorPrice)}</td><td>{money(part.salesPrice)}</td>
            <td><div className="child-part-links">{part.products.map(product => <span key={product._id}>{product.name}{product.itemCode ? ` · ${product.itemCode}` : ''}</span>)}</div></td>
            {admin && <td><div className="child-part-row-actions"><button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => edit(part)}>Edit</button><button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => unlink(part, selectedProductInfo)}>Unlink</button></div></td>}
          </tr>)}
        </tbody></table></div>
        <footer className="child-part-pagination"><span>Showing {(page - 1) * 25 + 1}–{Math.min(page * 25, total)} of {total}</span><div><button type="button" className="button button-outline button-sm" disabled={page <= 1 || loading} onClick={() => setPage(value => value - 1)}>Previous</button><button type="button" className="button button-outline button-sm" disabled={page * 25 >= total || loading} onClick={() => setPage(value => value + 1)}>Next</button></div></footer>
      </>}
    </section>}
  </section>;
}
