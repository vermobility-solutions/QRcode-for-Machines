import { useEffect, useRef, useState } from 'react';
import { MapPin, Navigation, Phone } from 'lucide-react';
import { request } from './api.js';
import './nearby.css';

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
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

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
          <p role="status">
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
                <p>{c.address || 'No address recorded'}</p>
                {c.productType && (
                  <p>{c.productType} {c.model} {c.serialNumber}</p>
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
    </section>
  );
}