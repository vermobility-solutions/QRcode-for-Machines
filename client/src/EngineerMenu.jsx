import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Camera, ChevronDown, ClipboardList, Menu, Receipt, Wrench, X, ClipboardCheck, History } from 'lucide-react';
import { request } from './api.js';
import './engineer-menu.css';

export default function EngineerMenu({ attendanceTarget = '/engineer/attendance', showAttendance }) {
  const location = useLocation(); const [open, setOpen] = useState(false); const [attendanceVisible, setAttendanceVisible] = useState(true);
  const jobsOpen = location.pathname === '/engineer' || location.pathname === '/engineer/assignments' || location.pathname === '/engineer/installation';
  const [jobsExpanded, setJobsExpanded] = useState(jobsOpen); const trigger = useRef(null); const close = useRef(null);
  useEffect(() => setJobsExpanded(jobsOpen), [jobsOpen]);
  useEffect(() => { setOpen(false); }, [location.pathname, location.hash]);
  useEffect(() => { if (!open || showAttendance !== undefined) return undefined; const token = localStorage.getItem('engineer-token'); if (!token) return undefined; const c = new AbortController(); request('/access-control/me', { headers: { Authorization: 'Bearer ' + token }, signal: c.signal }).then(a => setAttendanceVisible(a['attendance.page'] !== 'hidden')).catch(() => {}); return () => c.abort(); }, [open, showAttendance]);
  useEffect(() => { if (!open) return undefined; const previous = document.body.style.overflow; document.body.style.overflow = 'hidden'; const shell = document.querySelector('.staff-shell'); shell?.classList.add('engineer-menu-open'); close.current?.focus(); const escape = e => e.key === 'Escape' && dismiss(); document.addEventListener('keydown', escape); return () => { document.body.style.overflow = previous; shell?.classList.remove('engineer-menu-open'); document.removeEventListener('keydown', escape); }; }, [open]);
  function dismiss() { setOpen(false); document.querySelector('.staff-shell')?.classList.remove('engineer-menu-open'); trigger.current?.focus(); }
  const jobs = [{ to: '/engineer', label: 'Service', Icon: ClipboardList }, { to: '/engineer/assignments', label: 'Installation', Icon: Wrench }];
  const links = [{ to: '/engineer/expenses', label: 'Expense claims', Icon: Receipt }, { to: attendanceTarget, label: 'Attendance', Icon: Camera }, { to: '/engineer/customers', label: 'Party', Icon: ClipboardList }, { to: '/engineer/documents', label: 'Documents', Icon: ClipboardList }, { to: '/engineer/history', label: 'My history', Icon: History }];
  const item = ({ to, label, Icon }) => <Link key={label} to={to} onClick={dismiss} aria-current={location.pathname === to ? 'page' : undefined}><Icon size={21} /><span>{label}</span></Link>;
  return <div className="engineer-menu"><button ref={trigger} type="button" className="engineer-menu-trigger" aria-label="Open engineer menu" aria-expanded={open} aria-controls="engineer-sidebar" onClick={() => setOpen(true)}><Menu size={23} /></button>{open && <div className="engineer-menu-layer"><button className="engineer-menu-backdrop" aria-label="Close engineer menu" tabIndex={-1} onClick={dismiss}/><aside id="engineer-sidebar" className="engineer-sidebar" role="dialog" aria-modal="true" aria-label="Engineer menu"><header><div><small>ENGINEER APP</small><strong>Your workspace</strong></div><button ref={close} type="button" aria-label="Close engineer menu" onClick={dismiss}><X size={22}/></button></header><nav aria-label="Engineer app navigation"><div className={'engineer-menu-group'+(jobsExpanded?' expanded':'')}><button type="button" className="engineer-menu-group-toggle" aria-expanded={jobsExpanded} onClick={() => setJobsExpanded(v => !v)}><ClipboardCheck size={21}/><span>My jobs</span><ChevronDown size={17}/></button>{jobsExpanded && <div className="engineer-menu-subnav">{jobs.map(item)}</div>}</div>{links.filter(({label}) => label !== 'Attendance' || (showAttendance ?? attendanceVisible)).map(item)}</nav></aside></div>}</div>;
}
