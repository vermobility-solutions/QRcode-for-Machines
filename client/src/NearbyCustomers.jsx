import { useEffect, useRef, useState } from 'react';
import { ClipboardList, History, MapPin, Navigation, Phone, ShoppingBag, X } from 'lucide-react';
import { request } from './api.js';
import './nearby.css';

const date = value => value ? new Date(value).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—';

export default function NearbyCustomers({ token }) {
  const [radius, setRadius] = useState('10000');
  const [position, setPosition] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [locating, setLocating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [useManual, setUseManual] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [manualPosition, setManualPosition] = useState(null);
  const [historyCustomer, setHistoryCustomer] = useState(null);
  const [historyData, setHistoryData] = useState(null);
  const [historyError, setHistoryError] = useState('');
  const [historyLoading, setHistoryLoading] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!historyCustomer) return undefined;
    const controller = new AbortController();
    setHistoryData(null);
    setHistoryError('');
    setHistoryLoading(true);
    request(`/field/customers/${historyCustomer.recordType}/${historyCustomer._id}/nearby-history`, {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${token}` }
    }).then(result => {
      if (!controller.signal.aborted) setHistoryData(result);
    }).catch(e => {
      if (!controller.signal.aborted) setHistoryError(e.message);
    }).finally(() => {
      if (!controller.signal.aborted) setHistoryLoading(false);
    });
    return () => controller.abort();
  }, [historyCustomer, token]);

  useEffect(() => {
    if (!historyCustomer) return undefined;
    function closeOnEscape(event) {
      if (event.key === 'Escape') setHistoryCustomer(null);
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [historyCustomer]);

  function locate() {
    setError('');
    setLocating(true);
    setData(null);
    if (!window.isSecureContext) {
      setError('Location needs HTTPS or localhost.');
      setLocating(false);
      return;
    }
    if (!navigator.geolocation) {
      setError('Location is unavailable in this browser.');
      setLocating(false);
      return;
    }

    let best = null;
    let attempts = 0;
    const maxAttempts = 3;
    const startTime = Date.now();
    const maxTime = 12000;

    function finish(pos) {
      if (mounted.current && pos) {
        setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy });
      } else if (mounted.current) {
        setError('Could not determine location. Try moving outdoors or entering coordinates manually.');
      }
      setLocating(false);
    }

    function tryGetPosition() {
      if (!mounted.current) return;
      if (attempts >= maxAttempts) return finish(best);
      if (Date.now() - startTime > maxTime) return finish(best);
      navigator.geolocation.getCurrentPosition(
        p => {
          attempts++;
          if (!best || p.coords.accuracy < best.coords.accuracy) best = p;
          if (p.coords.accuracy <= 50) return finish(p);
          tryGetPosition();
        },
        () => {
          attempts++;
          tryGetPosition();
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }
      );
    }

    tryGetPosition();
  }

  const activeLat = useManual ? manualPosition?.lat : position?.lat;
  const activeLng = useManual ? manualPosition?.lng : position?.lng;

  useEffect(() => {
    if (!Number.isFinite(activeLat) || !Number.isFinite(activeLng)) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setData(null);
    request(
      `/customers/nearby?lat=${activeLat}&lng=${activeLng}&radius=${radius}`,
      { signal: controller.signal, headers: { Authorization: `Bearer ${token}` } }
    ).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [activeLat, activeLng, radius, token]);

  function applyManual() {
    const lat = Number(manualLat);
    const lng = Number(manualLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setError('Enter valid latitude and longitude.');
      return;
    }
    setManualPosition({ lat, lng });
    setError('');
  }

  return (
    <section className="nearby-page">
      <div className="staff-welcome">
        <span className="eyebrow">PLAN YOUR NEXT VISIT</span>
        <h1>Nearby customers</h1>
        <p>Find existing customers near your current location.</p>
      </div>

      <div className="panel nearby-controls">
        <label className="field-label">Search radius
          <select value={radius} onChange={e => setRadius(e.target.value)}>
            {[1, 5, 10, 25, 50, 100].map(km => (
              <option key={km} value={km * 1000}>
                {km} km
              </option>
            ))}
          </select>
        </label>

        {!useManual && (
          <>
            <button
              className="button button-primary"
              disabled={locating || loading}
              onClick={locate}
            >
              <Navigation size={18} />
              {locating ? 'Finding your location…' : position ? 'Refresh location' : 'Use my location'}
            </button>
            {position && (
              <small>
                GPS accuracy: approximately {Math.round(position.accuracy)} m.
                {position.accuracy > 200 && ' Location is imprecise; try moving outdoors or enter coordinates manually.'}
                {' '}Distances are straight-line estimates.
              </small>
            )}
          </>
        )}

        <button
          type="button"
          className="button button-outline"
          onClick={() => setUseManual(v => !v)}
        >
          {useManual ? 'Use GPS instead' : 'Enter coordinates manually'}
        </button>

        {useManual && (
          <div style={{ display: 'grid', gap: '8px' }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="number"
                step="any"
                placeholder="Latitude"
                value={manualLat}
                onChange={e => setManualLat(e.target.value)}
                style={{ flex: 1 }}
              />
              <input
                type="number"
                step="any"
                placeholder="Longitude"
                value={manualLng}
                onChange={e => setManualLng(e.target.value)}
                style={{ flex: 1 }}
              />
            </div>
            <button type="button" className="button button-primary" onClick={applyManual}>
              Use these coordinates
            </button>
          </div>
        )}
      </div>

      {error && <div className="alert-error" role="alert">{error}</div>}
      {loading && <p role="status">Finding nearby customers…</p>}

      {!position && !useManual && !error && (
        <div className="panel finance-empty">
          <MapPin size={28} />
          <p>Tap Use my location to find customers. Your search location is used for this request.</p>
        </div>
      )}

      {data && (
        <>
          <p className="nearby-results-count" role="status">
            {data.items.length} customers within {Number(radius) / 1000} km
            {data.limited ? ' · Showing the nearest 100' : ''}
          </p>
          {data.missingLocation > 0 && (
            <div className="info-note">
              {data.missingLocation} customer records have no saved location and are excluded. Save an address or capture GPS in their customer details.
            </div>
          )}
          <div className="nearby-results">
            {data.items.map(c => (
              <article className="panel nearby-card" key={c.recordType + c._id}>
                <div className="nearby-title">
                  <h2>{c.name}</h2>
                  <b>
                    {c.distanceMeters < 1000
                      ? `${Math.round(c.distanceMeters)} m`
                      : `${(c.distanceMeters / 1000).toFixed(1)} km`}
                  </b>
                </div>
                <p className="nearby-address">{c.address || 'No address recorded'}</p>
                {c.productType && (
                  <p className="nearby-machine">{[c.productType, c.model, c.serialNumber].filter(Boolean).join(' · ')}</p>
                )}
                <div className="nearby-actions">
                  <a
                    className="button button-outline"
                    href={`tel:${c.mobile.replace(/[^+\d]/g, '')}`}
                  >
                    <Phone size={16} />{c.mobile}
                  </a>
                  <a
                    className="button button-primary"
                    href={`https://www.google.com/maps/dir/?api=1&destination=${c.geoLocation.coordinates[1]},${c.geoLocation.coordinates[0]}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Navigation size={16} />Directions
                  </a>
                  <button type="button" className="button button-outline" onClick={() => setHistoryCustomer(c)}>
                    <History size={16} />View history
                  </button>
                </div>
              </article>
            ))}
          </div>
          {!data.items.length && (
            <div className="panel finance-empty">
              No customers with saved locations in this radius. Try a larger radius or a more accurate location.
            </div>
          )}
        </>
      )}
      {historyCustomer && <div className="nearby-history-backdrop" role="presentation" onMouseDown={event => {
        if (event.target === event.currentTarget) setHistoryCustomer(null);
      }}>
        <section className="nearby-history-dialog" role="dialog" aria-modal="true" aria-labelledby="nearby-history-title">
          <header className="nearby-history-heading">
            <div><span className="eyebrow">CUSTOMER HISTORY</span><h2 id="nearby-history-title">{historyCustomer.name}</h2>
              <p>{historyCustomer.mobile}{historyCustomer.address ? ` · ${historyCustomer.address}` : ''}</p></div>
            <button type="button" className="icon-button" aria-label="Close customer history" autoFocus onClick={() => setHistoryCustomer(null)}><X size={19} /></button>
          </header>
          {historyLoading && <p className="nearby-history-state" role="status">Loading customer history…</p>}
          {historyError && <div className="alert-error" role="alert">{historyError}</div>}
          {historyData && <div className="nearby-history-columns">
            <section className="nearby-history-section">
              <header><ShoppingBag size={18} /><h3>Purchase history</h3></header>
              {historyData.purchaseHistory.length || historyData.products.length || historyData.orders.length ? <>
                {historyData.purchaseHistory.map(item => <article className="nearby-history-entry" key={item._id}>
                  <b>{item.productName} · Qty {item.quantity}</b>
                  <span>{date(item.purchaseDate)}{item.serialNumber ? ` · S/N ${item.serialNumber}` : ''}{item.modelNumber ? ` · Model ${item.modelNumber}` : ''}</span>
                  {item.installationDate && <small>Installed {date(item.installationDate)}</small>}
                </article>)}
                {historyData.products.filter(machine => !historyData.purchaseHistory.some(item => item.serialNumber && item.serialNumber === machine.serialNumber)).map(machine => <article className="nearby-history-entry" key={machine._id}>
                  <b>{machine.productType || machine.model || 'Machine'}{machine.model ? ` · ${machine.model}` : ''}</b>
                  <span>{date(machine.purchaseDate)}{machine.serialNumber ? ` · S/N ${machine.serialNumber}` : ''}</span>
                </article>)}
                {!!historyData.orders.length && <div className="nearby-history-orders"><h4>Sales orders</h4>{historyData.orders.map(order => <article className="nearby-history-entry" key={order._id}>
                  <b>{order.number || 'Sales order'}</b><span>{date(order.createdAt)} · {order.status}</span>
                </article>)}</div>}
              </> : <p className="nearby-history-empty">No purchase history recorded.</p>}
            </section>
            <section className="nearby-history-section">
              <header><ClipboardList size={18} /><h3>Service history</h3></header>
              {historyData.serviceHistory.length ? historyData.serviceHistory.map(ticket => <article className="nearby-history-entry" key={ticket._id}>
                <b>{ticket.ticketNumber || 'Service ticket'} · {ticket.status}</b>
                <span>{ticket.issueCategory} · {date(ticket.createdAt)}</span>
                <p>{ticket.description}</p>
              </article>) : <p className="nearby-history-empty">No service history recorded.</p>}
            </section>
          </div>}
          <footer><button type="button" className="button button-outline button-sm" onClick={() => setHistoryCustomer(null)}>Close</button></footer>
        </section>
      </div>}
    </section>
  );
}