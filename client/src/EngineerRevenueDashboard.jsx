import { useCallback, useEffect, useState } from 'react';
import { Activity, CheckCircle2, ClipboardList, Clock3, RefreshCw, Target, Wallet, Wrench } from 'lucide-react';
import { request } from './api.js';
import './engineer-revenue.css';

const monthNow = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' }).format(new Date());
const currency = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value || 0);

function Metric({ icon: Icon, label, value, note, tone = 'blue', highlight = false }) {
  return (
    <article className={`engineer-revenue-metric tone-${tone}${highlight ? ' highlight' : ''}`}>
      <div className="engineer-revenue-metric-top">
        <span className="engineer-revenue-metric-label">{label}</span>
        <span className="engineer-revenue-metric-icon" aria-hidden="true"><Icon size={17} /></span>
      </div>
      <b>{value}</b>
      <small>{note}</small>
    </article>
  );
}

export default function EngineerRevenueDashboard({ canEdit = true, engineerMode = false, token = '' }) {
  const [month, setMonth] = useState(monthNow);
  const [engineerFilter, setEngineerFilter] = useState('');
  const [data, setData] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);

  const load = useCallback(async signal => {
    setLoading(true);
    setError('');
    try {
      const endpoint = engineerMode
        ? '/engineer/revenue?month=' + encodeURIComponent(month)
        : '/admin/engineer-revenue?month=' + encodeURIComponent(month) + (engineerFilter ? '&engineer=' + encodeURIComponent(engineerFilter) : '');
      const result = await request(endpoint, { signal, ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}) });
      if (!signal?.aborted) {
        setData(result);
        setDrafts(Object.fromEntries(result.rows.map(row => [row.engineerId, {
          monthlyRevenueTarget: row.monthlyTarget,
          dailyCallTarget: row.dailyCallTarget
        }])));
      }
    } catch (exception) {
      if (!signal?.aborted) setError(exception.message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [month, engineerFilter, revision, engineerMode, token]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function saveTarget(row) {
    setBusy(row.engineerId);
    setError('');
    setNotice('');
    try {
      await request('/admin/engineer-revenue/' + row.engineerId, {
        method: 'PATCH',
        body: JSON.stringify({
          monthlyRevenueTarget: Number(drafts[row.engineerId].monthlyRevenueTarget),
          dailyCallTarget: Number(drafts[row.engineerId].dailyCallTarget)
        })
      });
      setNotice(`${row.name}'s targets saved.`);
      setRevision(value => value + 1);
    } catch (exception) {
      setError(exception.message);
    } finally {
      setBusy('');
    }
  }

  const totals = data?.totals || { calls: 0, actualBilled: 0, warrantyCredit: 0, creditedRevenue: 0, calculatedWarrantyCredit: 0, calculatedOowCharges: 0 };
  return (
    <section className="engineer-revenue-dashboard">
      <header className="engineer-revenue-heading">
        <div>
          <span className="eyebrow">SERVICE PERFORMANCE</span>
          <h1>{engineerMode ? 'My revenue & targets' : 'Engineer revenue & targets'}</h1>
          <p>Paid out-of-warranty billings and formula-based in-warranty credits against engineer targets.</p>
        </div>
        <div className="engineer-revenue-tools">
          <label className="field-label">
            Month
            <input type="month" value={month} onChange={event => setMonth(event.target.value)} />
          </label>
          {!engineerMode && (
            <label className="field-label">
              Engineer
              <select value={engineerFilter} onChange={event => setEngineerFilter(event.target.value)}>
                <option value="">All engineers</option>
                {data?.engineers?.map(engineer => <option key={engineer.id} value={engineer.id}>{engineer.name}</option>)}
              </select>
            </label>
          )}
          <button
            type="button"
            className="icon-button"
            aria-label="Refresh engineer revenue"
            disabled={loading}
            onClick={() => setRevision(value => value + 1)}
          >
            <RefreshCw size={17} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </header>

      {error && <div className="alert-error" role="alert">{error}</div>}
      {notice && <p className="info-note" role="status">{notice}</p>}

      <div className="engineer-revenue-metrics">
        <Metric icon={Wrench} tone="blue" label="Service calls" value={loading && !data ? '—' : totals.calls} note="Engineer visits reported this month" />
        <Metric icon={Wallet} tone="emerald" label="Actual paid billing" value={loading && !data ? '—' : currency(totals.actualBilled)} note="Out-of-warranty invoices marked paid" />
        <Metric icon={Activity} tone="indigo" label="Warranty credit" value={loading && !data ? '—' : currency(totals.warrantyCredit)} note="50% of the product distance-slab charge" />
        <Metric icon={Target} highlight={engineerMode} label="Total credited revenue" value={loading && !data ? '—' : currency(totals.creditedRevenue)} note="Actual paid billing plus warranty credit" />
        <Metric icon={Wallet} tone="slate" label="Calculated warranty credit" value={loading && !data ? '—' : currency(totals.calculatedWarrantyCredit)} note="50% of in-warranty service charge; GST excluded" />
        <Metric icon={Wallet} tone="amber" label="Calculated OOW charges" value={loading && !data ? '—' : currency(totals.calculatedOowCharges)} note="Out-of-warranty rate before GST; paid billing tracked separately" />
      </div>

      {engineerMode && (
        <div className="engineer-revenue-metrics engineer-revenue-metrics-secondary">
          <Metric icon={ClipboardList} tone="slate" label="Assigned calls" value={loading && !data ? '—' : data?.assignedCalls ?? 0} note="All tickets assigned to you" />
          <Metric icon={Clock3} tone="amber" label="Pending calls" value={loading && !data ? '—' : data?.pendingCalls ?? 0} note="Not yet resolved or closed" />
          <Metric icon={CheckCircle2} tone="emerald" label="Closed calls" value={loading && !data ? '—' : data?.closedCalls ?? 0} note="Completed service tickets" />
        </div>
      )}

      {loading && !data ? (
        <p role="status" className="muted">Loading engineer revenue…</p>
      ) : !data?.rows.length ? (
        <div className="panel engineer-revenue-empty">No active engineers are available.</div>
      ) : (
        <div className="engineer-revenue-list">
          {data.rows.map(row => {
            const draft = drafts[row.engineerId] || { monthlyRevenueTarget: row.monthlyTarget, dailyCallTarget: row.dailyCallTarget };
            const balance = row.balance ?? Math.max(0, row.monthlyTarget - row.creditedRevenue);
            return (
              <article className="panel engineer-revenue-card" key={row.engineerId}>
                <header>
                  <div className="engineer-revenue-identity">
                    <span className="engineer-revenue-avatar" aria-hidden="true">{row.name?.[0]?.toUpperCase() || 'E'}</span>
                    <div>
                      <h2>{row.name}</h2>
                      <p>{row.mobile}</p>
                    </div>
                  </div>
                  <span className="engineer-revenue-progress">
                    <Target size={14} aria-hidden="true" />
                    {Math.round(row.targetProgress)}% of monthly target
                  </span>
                </header>
                <div className="engineer-revenue-bar" role="progressbar" aria-valuenow={Math.round(row.targetProgress)} aria-valuemin={0} aria-valuemax={100}>
                  <i style={{ width: `${Math.min(100, Math.max(0, row.targetProgress))}%` }} />
                </div>
                <div className="engineer-revenue-breakdown">
                  <span>Paid OOW<b>{currency(row.actualBilled)}</b></span>
                  <span>Warranty credit<b>{currency(row.warrantyCredit)}</b></span>
                  <span>Calculated warranty credit<b>{currency(row.calculatedWarrantyCredit)}</b></span>
                  <span>Calculated OOW charges<b>{currency(row.calculatedOowCharges)}</b></span>
                  <span>Credited revenue<b>{currency(row.creditedRevenue)}</b></span>
                  <span className="accent-balance">Target balance<b>{currency(balance)}</b></span>
                  <span>Calls this month<b>{row.calls}</b></span>
                </div>
                {canEdit && !engineerMode && (
                  <div className="engineer-revenue-targets">
                    <label className="field-label">
                      Monthly target (INR)
                      <input type="number" min="0" step="1" value={draft.monthlyRevenueTarget} onChange={event => setDrafts(current => ({ ...current, [row.engineerId]: { ...draft, monthlyRevenueTarget: event.target.value } }))} />
                    </label>
                    <label className="field-label">
                      Daily call target
                      <input type="number" min="0" step="1" value={draft.dailyCallTarget} onChange={event => setDrafts(current => ({ ...current, [row.engineerId]: { ...draft, dailyCallTarget: event.target.value } }))} />
                    </label>
                    <button className="button button-outline button-sm" disabled={Boolean(busy)} onClick={() => saveTarget(row)}>
                      {busy === row.engineerId ? 'Saving…' : 'Save targets'}
                    </button>
                  </div>
                )}
                <details className="engineer-revenue-daily">
                  <summary>Daily calls &amp; revenue</summary>
                  {!row.daily.length ? (
                    <p className="muted">No service visits recorded this month.</p>
                  ) : (
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Calls</th>
                            <th>Daily target</th>
                            <th>Actual paid</th>
                            <th>Warranty credit</th>
                            <th>Calculated warranty credit (50%)</th>
                            <th>Calculated OOW charge</th>
                            <th>Total credited</th>
                          </tr>
                        </thead>
                        <tbody>
                          {row.daily.map(day => (
                            <tr key={day.date}>
                              <td>{new Date(day.date + 'T12:00:00+05:30').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</td>
                              <td>{day.calls}</td>
                              <td>{row.dailyCallTarget}</td>
                              <td>{currency(day.actualBilled)}</td>
                              <td>{currency(day.warrantyCredit)}</td>
                              <td>{currency(day.calculatedWarrantyCredit)}</td>
                              <td>{currency(day.calculatedOowCharges)}</td>
                              <td>{currency(day.creditedRevenue)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </details>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
