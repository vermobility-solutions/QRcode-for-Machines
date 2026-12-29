import { useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, Search } from 'lucide-react';
import { downloadFile, request } from './api.js';
import './service-revenue.css';

const dateText = value => value ? new Date(value).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—';
const money = value => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function ServiceRevenueDashboard() {
  const [filters, setFilters] = useState({ from: '', to: '', engineer: '', customer: '', warranty: '', payment: '', search: '' });
  const [engineers, setEngineers] = useState([]);
  const [data, setData] = useState({ items: [], total: 0, page: 1, pages: 0 });
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const params = useMemo(() => {
    const query = new URLSearchParams({ page: String(page), limit: '50' });
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
    return query.toString();
  }, [filters, page]);

  useEffect(() => {
    request('/assignment-options').then(result => setEngineers(result.engineers || [])).catch(exception => setError(exception.message));
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    request('/admin/service-revenue?' + params, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(exception => { if (!controller.signal.aborted) setError(exception.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [params, revision]);

  async function exportRows() {
    setExporting(true); setError('');
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
    try { await downloadFile('/admin/service-revenue/export?' + query.toString(), 'engineer-service-revenue.xlsx'); }
    catch (exception) { setError(exception.message); }
    finally { setExporting(false); }
  }
  function change(key, value) { setPage(1); setFilters(current => ({ ...current, [key]: value })); }
  return <section className="service-revenue-dashboard">
    <header className="page-heading"><div><span className="eyebrow">ACCOUNTS</span><h1>Engineer service revenue</h1><p>Ticket-level billing, GST, payment status, and exactly-once engineer credits.</p></div><div className="sales-actions"><button className="button button-outline" disabled={exporting} onClick={exportRows}><Download size={16}/>{exporting ? 'Preparing…' : 'Export to Excel'}</button></div></header>
    {error && <div className="alert-error" role="alert">{error}</div>}
    <section className="panel service-revenue-filters">
      <label className="field-label">From<input type="date" value={filters.from} onChange={event => change('from', event.target.value)} /></label>
      <label className="field-label">To<input type="date" value={filters.to} onChange={event => change('to', event.target.value)} /></label>
      <label className="field-label">Engineer<select value={filters.engineer} onChange={event => change('engineer', event.target.value)}><option value="">All engineers</option>{engineers.map(engineer => <option key={engineer._id} value={engineer._id}>{engineer.name}</option>)}</select></label>
      <label className="field-label">Customer<input value={filters.customer} onChange={event => change('customer', event.target.value)} placeholder="Name, contact or address" /></label>
      <label className="field-label">Warranty<select value={filters.warranty} onChange={event => change('warranty', event.target.value)}><option value="">All warranty states</option><option>In-Warranty</option><option>Out-of-Warranty</option><option>AMC</option><option>Pending verification</option></select></label>
      <label className="field-label">Payment<select value={filters.payment} onChange={event => change('payment', event.target.value)}><option value="">All payment states</option><option>Paid</option><option>Unpaid</option><option>Not applicable</option></select></label>
      <label className="field-label service-revenue-search"><span>Search ticket, invoice, machine or engineer</span><span className="search-box"><Search size={16}/><input value={filters.search} onChange={event => change('search', event.target.value)} /></span></label>
      <button type="button" className="icon-button" aria-label="Refresh service revenue" disabled={loading} onClick={() => setRevision(value => value + 1)}><RefreshCw size={17} className={loading ? 'spin' : ''}/></button>
    </section>
    <section className="panel service-revenue-table"><div className="data-toolbar"><b>{data.total.toLocaleString('en-IN')} tickets</b><span>{loading ? 'Refreshing…' : 'Service charge amounts are before GST.'}</span></div><div className="table-scroll"><table><thead><tr><th>Ticket / date</th><th>Customer / contact</th><th>Address</th><th>Machine / serial</th><th>Warranty</th><th>Distance / slab</th><th>Engineer</th><th>Quotation</th><th>Invoice</th><th>Service charge</th><th>GST</th><th>Total</th><th>Payment</th><th>Engineer credit</th></tr></thead><tbody>
      {data.items.map((row, index) => <tr key={`${row.ticketNumber}-${index}`}><td><b>{row.ticketNumber}</b><small>{dateText(row.date)}</small></td><td>{row.customerName}<small>{row.contact}</small></td><td>{row.address}</td><td>{row.machine}<small>{row.machineCode} · {row.serialNumber}</small></td><td>{row.warrantyStatus}</td><td>{row.distanceKm !== '' ? `${row.distanceKm} km · ${row.distanceSlab}` : '—'}</td><td>{row.engineerName}<small>{row.engineerMobile}</small></td><td>{row.quotationNumber}</td><td>{row.invoiceNumber}</td><td>{money(row.serviceCharge)}</td><td>{money(row.gst)}</td><td>{money(row.total)}</td><td>{row.paymentStatus}</td><td>{money(row.engineerCredit)}</td></tr>)}
      {!loading && !data.items.length && <tr><td colSpan="14">No service records match these filters.</td></tr>}
    </tbody></table></div><div className="pagination"><span>Page {page} of {Math.max(data.pages, 1)}</span><div><button className="button button-outline button-sm" disabled={page <= 1 || loading} onClick={() => setPage(value => value - 1)}>Previous</button><button className="button button-outline button-sm" disabled={page >= data.pages || loading} onClick={() => setPage(value => value + 1)}>Next</button></div></div></section>
  </section>;
}
