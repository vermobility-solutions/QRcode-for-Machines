import { useEffect, useState } from 'react';
import { request } from './api.js';
import './service-charge-master.css';

const slabs = [['upto200', '0–200 km'], ['upto500', '>200–500 km'], ['over500', '>500 km']];
const dateInput = value => value ? new Date(value).toISOString().slice(0, 10) : '';
const today = () => new Date().toISOString().slice(0, 10);

export default function ServiceChargeMaster({ amc = false }) {
  const [products, setProducts] = useState([]);
  const [records, setRecords] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [newRate, setNewRate] = useState({ product: '', chargeType: 'Service', distanceSlab: 'upto200', plan: 'Annual AMC', durationMonths: 12, visits: 4, amount: '', effectiveFrom: today() });
  const [settings, setSettings] = useState({ officeAddress: 'Thane, Maharashtra', officeLocation: { latitude: 19.2183, longitude: 72.9781 }, defaultMonthlyRevenueTarget: 50000, defaultDailyCallTarget: 3 });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true); setError('');
    try {
      const [productData, rateData, operations] = await Promise.all([
        request('/sales/products'),
        request(amc ? '/sales/amc-charge-plans' : '/sales/service-charge-rates'),
        amc ? Promise.resolve(null) : request('/sales/service-operations-settings')
      ]);
      setProducts(productData.items.filter(item => item.itemType !== 'service'));
      setRecords(rateData.items);
      setSettings(operations || settings);
      setDrafts(Object.fromEntries(rateData.items.map(item => [item._id, {
        plan: item.plan, durationMonths: item.durationMonths, visits: item.visits, distanceSlab: item.distanceSlab || 'upto200',
        amount: item.amount, effectiveFrom: dateInput(item.effectiveFrom), status: item.status
      }])));
      if (!newRate.product && productData.items[0]) setNewRate(current => ({ ...current, product: productData.items.find(item => item.itemType !== 'service')?._id || '' }));
    } catch (exception) { setError(exception.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [amc]);

  async function saveSettings(event) {
    event.preventDefault(); setBusy('settings'); setError(''); setNotice('');
    try {
      const saved = await request('/sales/service-operations-settings', { method: 'PUT', body: JSON.stringify(settings) });
      setSettings(saved); setNotice('Service operations settings saved.');
    } catch (exception) { setError(exception.message); }
    finally { setBusy(''); }
  }

  async function create(event) {
    event.preventDefault(); setBusy('new'); setError(''); setNotice('');
    try {
      const url = amc ? '/sales/amc-charge-plans' : '/sales/service-charge-rates';
      const body = amc
        ? { product: newRate.product, plan: newRate.plan, durationMonths: Number(newRate.durationMonths), visits: Number(newRate.visits), distanceSlab: newRate.distanceSlab, amount: Number(newRate.amount), effectiveFrom: newRate.effectiveFrom }
        : { product: newRate.product, chargeType: newRate.chargeType, distanceSlab: newRate.distanceSlab, amount: Number(newRate.amount), effectiveFrom: newRate.effectiveFrom };
      const created = await request(url, { method: 'POST', body: JSON.stringify(body) });
      setRecords(current => [created, ...current]);
      setDrafts(current => ({ ...current, [created._id]: { plan: created.plan, durationMonths: created.durationMonths, visits: created.visits, distanceSlab: created.distanceSlab || 'upto200', amount: created.amount, effectiveFrom: dateInput(created.effectiveFrom), status: created.status } }));
      setNewRate(current => ({ ...current, amount: '' }));
      setNotice('Rate added. New assignments use the latest active effective rate.');
    } catch (exception) { setError(exception.message); }
    finally { setBusy(''); }
  }

  async function save(record, status = drafts[record._id].status) {
    const draft = drafts[record._id];
    setBusy(record._id); setError(''); setNotice('');
    try {
      const url = amc ? '/sales/amc-charge-plans/' : '/sales/service-charge-rates/';
      const body = {
        ...(amc ? { plan: draft.plan, durationMonths: Number(draft.durationMonths), visits: Number(draft.visits), distanceSlab: draft.distanceSlab || 'upto200' } : {}),
        amount: Number(draft.amount), effectiveFrom: draft.effectiveFrom, status, updatedAt: record.updatedAt
      };
      const updated = await request(url + record._id, { method: 'PATCH', body: JSON.stringify(body) });
      setRecords(current => current.map(item => item._id === record._id ? updated : item));
      setDrafts(current => ({ ...current, [record._id]: { plan: updated.plan, durationMonths: updated.durationMonths, visits: updated.visits, distanceSlab: updated.distanceSlab || 'upto200', amount: updated.amount, effectiveFrom: dateInput(updated.effectiveFrom), status: updated.status } }));
      setNotice('Charge master record updated.');
    } catch (exception) { setError(exception.message); }
    finally { setBusy(''); }
  }

  function changeRate(id, key, value) { setDrafts(current => ({ ...current, [id]: { ...current[id], [key]: value } })); }
  const activeProducts = products.filter(product => product.active !== false);
  return <section className="service-charge-master">
    <div className="page-heading"><div><span className="eyebrow">CHARGE MASTER</span><h1>{amc ? 'AMC charge master' : 'Service charge master'}</h1><p>{amc ? 'Manage effective-dated maintenance plans by product and distance slab.' : 'Manage effective-dated service and calibration rates by product and distance slab.'} GST at 18% is applied on top.</p></div><button className="button button-outline button-sm" disabled={loading} onClick={() => load()}>Refresh</button></div>
    {error && <div className="alert-error" role="alert">{error}</div>}
    {notice && <p className="info-note" role="status">{notice}</p>}
    {!amc && <form className="panel service-charge-card service-operations-settings" onSubmit={saveSettings}>
      <header><div><h2>Service operations settings</h2><p>Office location is used for coordinate distance estimates; use the ticket override for verified road distance.</p></div><button className="button button-outline button-sm" disabled={Boolean(busy)}>Save settings</button></header>
      <div className="service-charge-slabs">
        <label className="field-label">Office address<input required maxLength={300} value={settings.officeAddress || ''} onChange={event => setSettings(current => ({ ...current, officeAddress: event.target.value }))} /></label>
        <label className="field-label">Office latitude<input type="number" min="-90" max="90" step="any" value={settings.officeLocation.latitude} onChange={event => setSettings(current => ({ ...current, officeLocation: { ...current.officeLocation, latitude: Number(event.target.value) } }))} /></label>
        <label className="field-label">Office longitude<input type="number" min="-180" max="180" step="any" value={settings.officeLocation.longitude} onChange={event => setSettings(current => ({ ...current, officeLocation: { ...current.officeLocation, longitude: Number(event.target.value) } }))} /></label>
        <label className="field-label">Default monthly engineer target (INR)<input type="number" min="0" value={settings.defaultMonthlyRevenueTarget} onChange={event => setSettings(current => ({ ...current, defaultMonthlyRevenueTarget: Number(event.target.value) }))} /></label>
        <label className="field-label">Default daily call target<input type="number" min="0" value={settings.defaultDailyCallTarget} onChange={event => setSettings(current => ({ ...current, defaultDailyCallTarget: Number(event.target.value) }))} /></label>
      </div>
    </form>}
    <form className="panel service-charge-card" onSubmit={create}>
      <header><div><h2>Add {amc ? 'AMC plan' : 'service charge rate'}</h2><p>Amounts are before GST. Effective rates are selected when an engineer is assigned.</p></div></header>
      <div className="service-charge-slabs">
        <label className="field-label">Product<select required value={newRate.product} onChange={event => setNewRate(current => ({ ...current, product: event.target.value }))}><option value="">Select product</option>{activeProducts.map(product => <option key={product._id} value={product._id}>{product.name}{product.model ? ` · ${product.model}` : ''}</option>)}</select></label>
        {amc ? <>
          <label className="field-label">Plan<input required maxLength={120} value={newRate.plan} onChange={event => setNewRate(current => ({ ...current, plan: event.target.value }))} /></label>
          <label className="field-label">Duration (months)<input type="number" min="1" max="120" required value={newRate.durationMonths} onChange={event => setNewRate(current => ({ ...current, durationMonths: event.target.value }))} /></label>
          <label className="field-label">Visits<input type="number" min="0" max="1000" required value={newRate.visits} onChange={event => setNewRate(current => ({ ...current, visits: event.target.value }))} /></label>
          <label className="field-label">Round-trip distance slab<select value={newRate.distanceSlab} onChange={event => setNewRate(current => ({ ...current, distanceSlab: event.target.value }))}>{slabs.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        </> : <>
          <label className="field-label">Charge type<select value={newRate.chargeType} onChange={event => setNewRate(current => ({ ...current, chargeType: event.target.value }))}><option>Service</option><option>Calibration</option></select></label>
          <label className="field-label">Round-trip distance slab<select value={newRate.distanceSlab} onChange={event => setNewRate(current => ({ ...current, distanceSlab: event.target.value }))}>{slabs.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        </>}
        <label className="field-label">Amount (INR, before GST)<input type="number" min="0.01" step="0.01" required value={newRate.amount} onChange={event => setNewRate(current => ({ ...current, amount: event.target.value }))} /></label>
        <label className="field-label">Effective from<input type="date" required value={newRate.effectiveFrom} onChange={event => setNewRate(current => ({ ...current, effectiveFrom: event.target.value }))} /></label>
      </div>
      <div className="service-charge-submit"><button className="button button-primary button-sm" disabled={Boolean(busy) || !activeProducts.length}>{busy === 'new' ? 'Adding…' : 'Add rate'}</button></div>
      {!activeProducts.length && <p className="muted">Add an active equipment product before configuring charges.</p>}
    </form>
    <div className="service-charge-list">{loading ? <p role="status">Loading charge masters…</p> : records.map(record => {
      const draft = drafts[record._id] || {};
      return <article className="panel service-charge-card" key={record._id}>
        <header><div><h2>{record.product?.name || 'Unknown product'}</h2><p>{amc ? `${draft.plan || record.plan} · ${draft.durationMonths || record.durationMonths} months · ${draft.visits ?? record.visits} visits · ${slabs.find(([key]) => key === (draft.distanceSlab || record.distanceSlab))?.[1] || ''}` : `${record.chargeType} · ${slabs.find(([key]) => key === record.distanceSlab)?.[1] || record.distanceSlab}`}{record.product?.model ? ` · ${record.product.model}` : ''}</p></div><span className={`status-pill status-${(draft.status || record.status).toLowerCase()}`}>{draft.status || record.status}</span></header>
        <div className="service-charge-slabs">
          {amc && <><label className="field-label">Plan<input value={draft.plan || ''} maxLength={120} onChange={event => changeRate(record._id, 'plan', event.target.value)} /></label><label className="field-label">Duration (months)<input type="number" min="1" max="120" value={draft.durationMonths ?? ''} onChange={event => changeRate(record._id, 'durationMonths', event.target.value)} /></label><label className="field-label">Visits<input type="number" min="0" max="1000" value={draft.visits ?? ''} onChange={event => changeRate(record._id, 'visits', event.target.value)} /></label><label className="field-label">Round-trip distance slab<select value={draft.distanceSlab || 'upto200'} onChange={event => changeRate(record._id, 'distanceSlab', event.target.value)}>{slabs.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label></>}
          <label className="field-label">Amount (INR, before GST)<input type="number" min="0.01" step="0.01" value={draft.amount ?? ''} onChange={event => changeRate(record._id, 'amount', event.target.value)} /></label>
          <label className="field-label">Effective from<input type="date" value={draft.effectiveFrom || ''} onChange={event => changeRate(record._id, 'effectiveFrom', event.target.value)} /></label>
          <label className="field-label">Status<select value={draft.status || record.status} onChange={event => changeRate(record._id, 'status', event.target.value)}><option>Active</option><option>Inactive</option></select></label>
        </div>
        <div className="service-charge-actions"><small>18% GST applies to these charges.</small><span><button className="button button-outline button-sm" disabled={Boolean(busy)} onClick={() => save(record)}>{busy === record._id ? 'Saving…' : 'Save changes'}</button>{record.status === 'Active' && <button className="button button-outline button-sm" disabled={Boolean(busy)} onClick={() => save(record, 'Inactive')}>Deactivate</button>}</span></div>
      </article>;
    })}{!loading && !records.length && <div className="panel service-charge-empty">No rates configured. Missing rates block engineer assignment until an admin adds a rate.</div>}</div>
  </section>;
}
