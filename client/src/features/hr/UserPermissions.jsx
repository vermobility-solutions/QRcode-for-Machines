import { useState } from 'react';
import { ArrowRight, Check, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import './hr.css';

const groups = [
  { key: 'admins', title: 'Admins', description: 'Full access to company administration, payroll and security.', permissions: ['Manage users and permissions', 'Manage company details', 'Approve expenses and payments', 'View all reports'], links: [{ to: '/admin/service/team', label: 'Manage admin users' }] },
  { key: 'employees', title: 'Employee & Managers', description: 'Operational access for employees, managers and department leads.', permissions: ['View assigned attendance', 'Submit expenses and claims', 'Access service and customer workflows', 'View team reports'], links: [{ to: '/admin/service/team', label: 'Manage employees and managers' }] },
  { key: 'accountants', title: 'Chartered Accountant', description: 'Finance-focused access for accounting and statutory reporting.', permissions: ['View payments and collections', 'Review approved expenses', 'Export financial reports', 'View quotations and invoices'], links: [{ to: '/admin/sales/settings', label: 'Open access and audit' }] }
];

export default function UserPermissions() {
  const [open, setOpen] = useState('admins');
  const [enabled, setEnabled] = useState(() => { try { return JSON.parse(localStorage.getItem('hr-permissions') || '{}'); } catch { return {}; } });
  function toggle(group, permission) { const key = `${group}:${permission}`; setEnabled(current => { const next = { ...current, [key]: current[key] !== false }; localStorage.setItem('hr-permissions', JSON.stringify(next)); return next; }); }
  return <div className="data-page hr-page permissions-page"><div className="page-heading"><div><span className="eyebrow">HR &amp; PAYROLL</span><h1>Users &amp; Permissions</h1><p>Choose a role group to review access and permissions.</p></div></div><div className="permission-groups">{groups.map(group => <section className={'panel permission-group' + (open === group.key ? ' is-open' : '')} key={group.key}><button type="button" className="permission-group-toggle" onClick={() => setOpen(open === group.key ? '' : group.key)} aria-expanded={open === group.key}><span className="permission-group-icon"><Users size={23}/></span><span><b>{group.title}</b></span><ArrowRight size={22} className="permission-chevron" /></button>{open === group.key && <div className="permission-details"><div className="permission-list">{group.permissions.map(permission => <label key={permission}><input type="checkbox" checked={enabled[`${group.key}:${permission}`] !== false} onChange={() => toggle(group.key, permission)} /><span><Check size={14}/>{permission}</span></label>)}</div><div className="permission-links">{group.links.map(link => <Link key={link.to} className="button button-outline button-sm" to={link.to}>{link.label}<ArrowRight size={14}/></Link>)}</div></div>}</section>)}</div></div>;
}
