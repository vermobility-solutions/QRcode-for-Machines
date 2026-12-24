import { useState } from 'react';
import { Save, X } from 'lucide-react';
import { brand } from '../../brand.js';
import './hr.css';

const initial = { name: brand.name.toUpperCase(), type: 'Distribution', address: 'Shop No 6, Building No 11, Vijay Vilas, Vijay Garden Road,', gst: '27AAHCV5599B1ZY', udyam: '' };

export default function CompanyDetails() {
  const [form, setForm] = useState(() => { try { return { ...initial, ...JSON.parse(localStorage.getItem('company-details') || '{}') }; } catch { return initial; } });
  const [logo, setLogo] = useState(() => localStorage.getItem('company-logo') || '/ve-r-mobility.jpg');
  const [saved, setSaved] = useState(false);
  const change = (key, value) => { setSaved(false); setForm(current => ({ ...current, [key]: value })); };
  function save(event) { event.preventDefault(); localStorage.setItem('company-details', JSON.stringify(form)); localStorage.setItem('company-logo', logo); setSaved(true); }
  function chooseLogo(event) { const file = event.target.files?.[0]; if (!file || !file.type.startsWith('image/')) return; const reader = new FileReader(); reader.onload = () => { setLogo(reader.result); setSaved(false); }; reader.readAsDataURL(file); }
  function cancel() { setForm(() => { try { return { ...initial, ...JSON.parse(localStorage.getItem('company-details') || '{}') }; } catch { return initial; } }); setSaved(false); }
  return <div className="data-page company-details-page">
    <div className="page-heading"><div><span className="eyebrow">COMPANY PROFILE</span><h1>Company Details</h1><p>Keep your company identity and registration details up to date.</p></div></div>
    <form className="panel company-details-form" onSubmit={save}>
      <div className="company-details-logo"><img src={logo} alt="Company logo" className="company-details-logo-image" /><label className="company-details-edit" title="Change company logo"><span aria-hidden="true">✎</span><input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={chooseLogo} /></label></div>
      <label className="field-label">Company Name<input value={form.name} onChange={event => change('name', event.target.value)} required /></label>
      <label className="field-label">Business Type<select value={form.type} onChange={event => change('type', event.target.value)}><option>Distribution</option><option>Manufacturing</option><option>Service</option><option>Retail</option><option>Other</option></select></label>
      <label className="field-label">Company Address<textarea rows="3" value={form.address} onChange={event => change('address', event.target.value)} required /></label>
      <label className="field-label">GST Number<input value={form.gst} onChange={event => change('gst', event.target.value.toUpperCase())} placeholder="GST number" /></label>
      <label className="field-label">Udyam Registration Number<input value={form.udyam} onChange={event => change('udyam', event.target.value.toUpperCase())} placeholder="Udyam Registration Number" /></label>
      {saved && <div className="info-note" role="status">Company details saved.</div>}
      <div className="company-details-actions"><button type="button" className="button button-outline" onClick={cancel}><X size={16} />Cancel</button><button type="submit" className="button button-primary"><Save size={16} />Save</button></div>
    </form>
  </div>;
}
