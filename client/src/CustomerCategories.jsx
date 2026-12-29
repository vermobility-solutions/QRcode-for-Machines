import { useEffect, useState } from 'react';
import { Plus, Pencil, Tags } from 'lucide-react';
import { request } from './api.js';
import './customer-categories.css';
export default function CustomerCategories({ product = false }) {
  const endpoint = product ? '/product-categories' : '/field/categories';
  const subject = product ? 'products' : 'customers';
  const [items, setItems] = useState([]); const [name, setName] = useState(''); const [parent, setParent] = useState(''); const [edit, setEdit] = useState(null); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  async function load() { setLoading(true); try { setItems((await request(endpoint)).items); } finally { setLoading(false); } }
  useEffect(() => { load().catch(e => setError(e.message)); }, []);
  function reset() { setName(''); setParent(''); setEdit(null); }
  async function save(e) { e.preventDefault(); setBusy(true); setError(''); setNotice(''); try { const item = await request(endpoint + (edit ? '/' + edit._id : ''), { method: edit ? 'PATCH' : 'POST', body: JSON.stringify({ name, ...(!edit ? { parent: parent || null } : {}) }) }); setItems(old => [...old.filter(i => i._id !== item._id), item].sort((a, b) => a.name.localeCompare(b.name))); reset(); setNotice(`Saved. This option is available in ${subject} forms for your team.`); } catch (e) { setError(e.message); } finally { setBusy(false); } }
  function rename(item) { setEdit(item); setName(item.name); setParent(item.parent || ''); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  const categories = items.filter(i => !i.parent);
  return <div className="category-page"><div className="page-heading"><div><span className="eyebrow">{product ? 'PRODUCT CLASSIFICATION' : 'CUSTOMER CLASSIFICATION'}</span><h1>{product ? 'Product categories' : 'Customer categories'}</h1><p>Manage the categories and subcategories your team can assign to {subject}.</p></div></div><section className="panel category-editor"><h2>{edit ? 'Rename ' + (edit.parent ? 'subcategory' : 'category') : 'Add category or subcategory'}</h2><form onSubmit={save}><label className="field-label">Parent category<select value={parent} disabled={busy || Boolean(edit)} onChange={e => setParent(e.target.value)}><option value="">None — create a category</option>{categories.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}</select></label><label className="field-label">{parent ? 'Subcategory name' : 'Category name'}<input required maxLength={100} value={name} disabled={busy} onChange={e => setName(e.target.value)} placeholder={parent ? 'Enter subcategory' : 'Enter category'} /></label><button className="button button-primary" disabled={busy}><Plus size={17} />{busy ? 'Saving…' : edit ? 'Save name' : 'Add'}</button>{edit && <button className="button button-outline" type="button" disabled={busy} onClick={reset}>Cancel</button>}</form>{error && <div className="alert-error" role="alert">{error}</div>}{notice && <p className="info-note" role="status">{notice}</p>}</section><section className="category-list">{loading ? <p role="status">Loading categories…</p> : !categories.length ? <div className="panel category-empty"><Tags size={30} /><h3>No categories yet</h3><p>Add your first category above, then add its subcategories.</p></div> : categories.map(c => <article key={c._id} className="panel category-card"><header><h2>{c.name}</h2><button className="icon-button" title="Rename category" aria-label={'Rename ' + c.name} onClick={() => rename(c)}><Pencil size={16} /></button></header><ul>{items.filter(i => i.parent === c._id).map(sub => <li key={sub._id}><span>{sub.name}</span><button className="icon-button" aria-label={'Rename ' + sub.name} onClick={() => rename(sub)}><Pencil size={14} /></button></li>)}</ul><button className="button button-outline button-sm" onClick={() => { reset(); setParent(c._id); }}><Plus size={15} /> Add subcategory</button></article>)}</section></div>;
}

function BasicCategoryFields({ items, customer, onChange, disabled, loading, error, onRetry }) {
  const category = customer.category?._id || customer.category || ''; const sub = customer.subCategory?._id || customer.subCategory || '';
  return <><label className="field-label">Category<select name="category" value={category} disabled={disabled || loading} onChange={e => onChange({ category: e.target.value, subCategory: '' })}><option value="">{loading ? 'Loading categories…' : 'Select category'}</option>{items.filter(i => !i.parent).map(i => <option key={i._id} value={i._id}>{i.name}</option>)}</select></label><label className="field-label">Subcategory<select name="subCategory" value={sub} disabled={disabled || loading || !category} onChange={e => onChange({ subCategory: e.target.value })}><option value="">{category ? 'Select subcategory' : 'Choose category first'}</option>{items.filter(i => i.parent === category).map(i => <option key={i._id} value={i._id}>{i.name}</option>)}</select></label>{error && <div className="alert-error" role="alert">Categories could not be loaded. <button type="button" className="button button-outline button-sm" onClick={onRetry}>Retry</button></div>}</>;
}

export function CustomerCategoryFields({ includePartyType = true, ...props }) {
  const [types, setTypes] = useState([]); const [search, setSearch] = useState(''); const [vendorCategory, setVendorCategory] = useState('');
  useEffect(() => { if (includePartyType) request('/sales/vendor-types').then(data => setTypes((data.items || []).filter(item => item.active))).catch(() => {}); }, [includePartyType]);
  const values = Array.isArray(props.customer.vendorTypes) ? props.customer.vendorTypes : [];
  const multi = props.customer.partyType === 'Vendor/Customer';
  const categories = types.filter(item => !item.parent);
  const inferredCategory = categories.find(category => values.includes(category.name) || types.some(item => String(item.parent?._id || item.parent) === category._id && values.includes(item.name)));
  const activeCategory = categories.find(item => item._id === vendorCategory) || inferredCategory;
  const subcategories = activeCategory ? types.filter(item => String(item.parent?._id || item.parent) === activeCategory._id) : [];
  useEffect(() => { setVendorCategory(''); }, [props.customer._id]);
  const legacyCategorySelected = activeCategory && subcategories.length > 0 && values.includes(activeCategory.name);
  function toggleSubcategory(name, checked) {
    const next = values.filter(value => value !== activeCategory.name);
    props.onChange({ vendorTypes: checked ? [...new Set([...next, name])] : next.filter(value => value !== name) });
  }
  return <><BasicCategoryFields {...props}/>{includePartyType && <div className="party-type-fields"><label className="field-label">Party Type<select required disabled={props.disabled} value={props.customer.partyType || ''} onChange={e => { setVendorCategory(''); props.onChange({ partyType: e.target.value, vendorTypes: [] }); }}><option value="">Select party type</option><option>Vendor</option><option>Customer</option><option>Vendor/Customer</option></select></label>{props.customer.partyType && <div className="vendor-classification-fields">
    <label className="field-label">Vendor category<select disabled={props.disabled} value={vendorCategory} onChange={e => { setVendorCategory(e.target.value); props.onChange({ vendorTypes: [] }); }}><option value="">Select vendor category</option>{categories.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>
    {activeCategory && <label className="field-label">Vendor subcategory{types.length > 5 && <input placeholder="Search vendor subcategories" value={search} onChange={e => setSearch(e.target.value)} />}
      {multi ? <div className="vendor-subcategory-options" role="group" aria-label="Vendor subcategories">
        {subcategories.filter(item => item.name.toLowerCase().includes(search.toLowerCase())).map(item => <label key={item._id}><input type="checkbox" disabled={props.disabled} checked={values.includes(item.name)} onChange={e => toggleSubcategory(item.name, e.target.checked)} />{item.name}</label>)}
        {legacyCategorySelected && <label><input type="checkbox" disabled={props.disabled} checked onChange={() => props.onChange({ vendorTypes: values.filter(value => value !== activeCategory.name) })} />{activeCategory.name} (existing selection)</label>}
        {!subcategories.length && <label><input type="checkbox" disabled={props.disabled} checked={values.includes(activeCategory.name)} onChange={e => props.onChange({ vendorTypes: e.target.checked ? [activeCategory.name] : [] })} />{activeCategory.name}</label>}
        {!subcategories.length && <small>No subcategories yet. This category can be selected until subcategories are added.</small>}
      </div> : <select required disabled={props.disabled} value={values[0] || ''} onChange={e => props.onChange({ vendorTypes: e.target.value ? [e.target.value] : [] })}><option value="">{subcategories.length ? 'Select vendor subcategory' : 'Select vendor category'}</option>{legacyCategorySelected && <option value={activeCategory.name}>{activeCategory.name} (existing selection)</option>}{subcategories.filter(item => item.name.toLowerCase().includes(search.toLowerCase())).map(item => <option key={item._id} value={item.name}>{item.name}</option>)}{!subcategories.length && <option value={activeCategory.name}>{activeCategory.name}</option>}</select>}
    </label>}
  </div>}</div>}</>;
}
