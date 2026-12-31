const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
function dateKey(value) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = Object.fromEntries(calendar.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function addWarrantyMonths(value, months) {
  const key = dateKey(value); if (!key) return null;
  const [year, month, day] = key.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}
export function machineWarranty(machine, now = new Date()) {
  const n = machine?.warrantyMonths;
  const hasWarranty = Number.isInteger(n) && n > 0;
  const installationLimit = addWarrantyMonths(machine?.installationDate, hasWarranty ? n : 15);
  const invoiceDate = hasWarranty ? machine?.invoiceDate || machine?.purchaseDate : machine?.purchaseDate;
  const invoiceLimit = addWarrantyMonths(invoiceDate, hasWarranty ? n + 1 : 12);
  const expiry = [installationLimit, invoiceLimit].filter(Boolean).sort()[0] || null;
  const complete = Boolean(installationLimit && invoiceLimit);
  return {
    warrantyMonths: hasWarranty ? n : null,
    warrantyExpiryDate: expiry,
    warrantyDaysRemaining: expiry ? Math.max(0, (Date.parse(expiry) - Date.parse(dateKey(now))) / 86400000) : null,
    warrantyCalculationComplete: complete,
    warrantyStatus: expiry && dateKey(now) > expiry ? 'Expired' : complete ? 'Active' : 'Dates pending'
  };
}

export function amcExpiryDate(machine, now = new Date()) {
  if (!machine?.installationDate) return null;
  const duration = machine?.amcDurationMonths || 12;
  return addWarrantyMonths(machine.installationDate, duration);
}
