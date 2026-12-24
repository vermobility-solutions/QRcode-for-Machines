import { ScanLine, ShieldCheck, Wallet, UserCheck, KeyRound, Building2, Bell, FileSpreadsheet } from 'lucide-react';

// Presentation metadata only. Existing attendance, staff and expense models remain authoritative.
const attendanceLinks = [
  { to: '/admin/attendance', label: 'Attendance logs & manual marking', hint: 'Daily attendance > Reports & manual attendance.' },
  { to: '/admin/attendance', label: 'Shifts & breaks', hint: 'Use Shifts & assignments for shifts, or Attendance settings for break policy.' },
  { to: '/admin/attendance', label: 'Leave requests & holidays', hint: 'Open the Approvals & leave tab.' }
];
const teamLink = { to: '/admin/service/team', label: 'Team members', hint: 'Existing staff accounts, departments, passwords and individual removal.' };
const expensesLink = { to: '/admin/expenses', label: 'Expense approvals', hint: 'Existing expenses and advances; separate from salary and payroll.' };

export const hrPages = [
  { slug: 'company-settings', title: 'Company Details', icon: Building2, description: 'View company profile and business details.', cards: [{ title: 'Company profile', description: 'Company name, business details, address, GST, Udyam, logo and company code.' }], links: [{ to: '/admin/service/qr-codes', label: 'Existing company QR', hint: 'Print the current company sticker.' }] },
  { slug: 'attendance-modes', title: 'Attendance modes', icon: ScanLine, description: 'Additional ways to record attendance. Existing GPS and camera punches remain unchanged.', cards: [
    { title: 'QR code attendance', description: 'Attendance-specific QR check-in. The existing company QR remains dedicated to machine workflows.', disabled: true },
    { title: 'AI face recognition', description: 'Face-based attendance verification.', disabled: true },
    { title: 'Biometric devices', description: 'Attendance integration with supported biometric hardware.', disabled: true },
    { title: 'Attendance kiosk', description: 'A shared-device attendance experience.', disabled: true }
  ], links: [{ to: '/admin/attendance', label: 'Open existing GPS & selfie attendance', hint: 'Existing punch records and camera evidence are available in Employee attendance.' }] },
  { slug: 'security', title: 'Security & fraud prevention', icon: ShieldCheck, description: 'Future attendance security controls. GPS geofencing is already managed in Employee attendance.', cards: [
    { title: 'Device verification', description: 'Trusted-device registration for attendance.', disabled: true },
    { title: 'Device verification requests', description: 'Review requests to verify an employee device.', disabled: true },
    { title: 'Liveness detection', description: 'Live-person checks beyond the existing camera selfie.', disabled: true },
    { title: 'Fake GPS prevention', description: 'Detection of spoofed or simulated locations.', disabled: true },
    { title: 'Live-location tracking', description: 'Continuous location tracking, separate from existing punch and visit GPS records.', disabled: true }
  ], links: [{ to: '/admin/attendance', label: 'Employee location restrictions', hint: 'Open Shifts & assignments, choose the employee and review Employee punch location.' }, { to: '/admin/attendance', label: 'Office geofence & selfie policy', hint: 'Open Attendance settings to review the existing office radius and selfie policy.' }, { to: '/admin/service/visits', label: 'Customer visit GPS & selfies', hint: 'Existing customer-visit arrival and departure evidence; not continuous tracking.' }] },
  { slug: 'payroll', title: 'Payroll & Salary Settings', icon: Wallet, description: 'Configure employee salary profiles and review salary structures.', cards: [], links: [teamLink, attendanceLinks[0], expensesLink] },
  { slug: 'staff-verification', title: 'Staff verification & actions', icon: UserCheck, description: 'Additional staff administration. Staff lists and individual account management remain in Team members.', cards: [
    { title: 'Staff verification', description: 'A future staff-verification review workflow.', disabled: true },
    { title: 'Delete all staff', description: 'Future bulk staff removal would require explicit confirmation and account safeguards. No deletion action is available here.', disabled: true }
  ], links: [teamLink] },
  { slug: 'permissions', title: 'Users & Permissions', icon: KeyRound, description: 'Manage role groups and access for HR, operations and finance.', cards: [
    { title: 'Manager access', description: 'Future manager-specific HR permissions.' },
    { title: 'Chartered accountant access', description: 'Future accountant access to payroll reports.' },
    { title: 'HR permissions', description: 'Additional HR permissions built on the existing authentication and role system.' }
  ], links: [teamLink, { to: '/admin/sales/settings', label: 'Existing sales permissions & audit', hint: 'Current sales-role permissions only; HR roles are not implemented yet.' }] },
  { slug: 'preferences', title: 'Notifications & preferences', icon: Bell, description: 'Future preference controls. Existing notification bells and feeds remain unchanged.', cards: [
    { title: 'Notification preferences', description: 'Preferences for HR and app notifications.' },
    { title: 'Company-wide issue visibility', description: 'Future controls for who can see company issues.' }
  ], links: [expensesLink, { to: '/admin/service/tickets', label: 'Existing service issues', hint: 'Current role-controlled ticket view; company-wide visibility preferences are not enabled.' }] },
  { slug: 'salary-reports', title: 'Salary reports', icon: FileSpreadsheet, description: 'Future salary reporting and export. Attendance reports already exist in Employee attendance.', cards: [{ title: 'Salary reports & export', description: 'Salary summaries and export options will be available here when payroll is implemented.' }], links: [{ to: '/admin/attendance', label: 'Existing attendance reports & export', hint: 'Open Reports & manual attendance, select a report and export CSV or XLSX.' }] }
];
