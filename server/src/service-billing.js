const EARTH_RADIUS_KM = 6371.0088;

export function distanceKm(from, to) {
  if (!from || !to || !Number.isFinite(Number(from.latitude)) || !Number.isFinite(Number(from.longitude)) ||
      !Number.isFinite(Number(to.latitude)) || !Number.isFinite(Number(to.longitude))) return null;
  const radians = value => Number(value) * Math.PI / 180;
  const latitudeDelta = radians(to.latitude - from.latitude);
  const longitudeDelta = radians(to.longitude - from.longitude);
  const term = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(term), Math.sqrt(1 - term));
}

export function resolveRoundTripSlab(oneWayKm) {
  if (!Number.isFinite(oneWayKm) || oneWayKm < 0) return null;
  const roundTripKm = oneWayKm * 2;
  const slab = roundTripKm <= 200 ? 'upto200' : roundTripKm <= 500 ? 'upto500' : 'over500';
  return { roundTripKm: Math.round(roundTripKm * 100) / 100, slab };
}

export function roundMoney(value) {
  if (!Number.isFinite(Number(value)) || Number(value) < 0) throw new RangeError('Amount must be a non-negative finite number.');
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function calculateServiceTax(baseAmount, rate = 18) {
  const base = roundMoney(baseAmount);
  if (!Number.isFinite(Number(rate)) || Number(rate) < 0 || Number(rate) > 100) throw new RangeError('Tax rate must be between 0 and 100.');
  const tax = roundMoney(base * Number(rate) / 100);
  return { base, tax, total: roundMoney(base + tax), rate: Number(rate) };
}

export function calculateWarrantyCredit(slabCharge) {
  return roundMoney(roundMoney(slabCharge) / 2);
}

export function serviceChargeFor(product, slab) {
  if (!['upto200', 'upto500', 'over500'].includes(slab)) return 0;
  const configured = product?.serviceChargeSlabs?.[slab];
  if (configured != null) return Number(configured);
  const name = String(product?.name || '').toLowerCase();
  if (name.includes('wheel aligner')) return { upto200: 5500, upto500: 7500, over500: 0 }[slab];
  if (name.includes('wheel balancer') && slab === 'upto200') return 3500;
  return 0;
}

export function calibrationChargeFor(product, slab) {
  if (!['upto200', 'upto500', 'over500'].includes(slab)) return 0;
  const configured = product?.calibrationChargeSlabs?.[slab];
  if (configured != null) return Number(configured);
  return Number(product?.calibrationCharge || 0);
}

export function amcChargeFor(product, slab) {
  if (!['upto200', 'upto500', 'over500'].includes(slab)) return 0;
  const configured = product?.amcChargeSlabs?.[slab];
  if (configured != null) return Number(configured);
  return Number(product?.amcCharge || 0);
}

export function serviceWarrantyStatus(machine, warranty = {}) {
  if (machine?.coverageStatus === 'AMC') return 'AMC';
  if (machine?.coverageStatus === 'Out of Warranty' || warranty.warrantyStatus === 'Expired') return 'Out-of-Warranty';
  if (warranty.warrantyCalculationComplete && warranty.warrantyStatus === 'Active') return 'In-Warranty';
  return 'Pending verification';
}
