import { Product, ServiceChargeRate, AmcChargePlan } from './sales-models.js';
import { EngineerServiceCredit, Ticket } from './models.js';
import { amcChargeFor, calibrationChargeFor, serviceChargeFor } from './service-billing.js';

const slabs = ['upto200', 'upto500', 'over500'];
const effectiveDate = product => product.createdAt ? new Date(product.createdAt) : new Date();
const legacyRateKey = (product, type, slab) => `${product}:${type}:${slab}`;
const planSlab = plan => plan.distanceSlab || 'upto200';
const planKey = (product, plan = 'Annual AMC', durationMonths = 12, distanceSlab = 'upto200') => `${product}:${plan}:${durationMonths}:${distanceSlab}`;

async function saveCurrentRate(Model, filter, amount, actorId, effectiveFrom) {
  const active = await Model.findOne({ ...filter, status: 'Active', effectiveFrom: { $lte: effectiveFrom } }).sort({ effectiveFrom: -1 }).lean();
  if (!(amount > 0)) {
    await Model.updateMany({ ...filter, status: 'Active', effectiveFrom: { $lte: effectiveFrom } }, { $set: { status: 'Inactive', updatedBy: actorId } });
    return;
  }
  if (active && Number(active.amount) === Number(amount)) return;
  const nextEffectiveFrom = active && effectiveFrom <= new Date(active.effectiveFrom).getTime()
    ? new Date(new Date(active.effectiveFrom).getTime() + 1)
    : effectiveFrom;
  await Model.create({ ...filter, amount: Number(amount), effectiveFrom: nextEffectiveFrom, status: 'Active', createdBy: actorId, updatedBy: actorId });
}

export async function syncRatesFromProduct(product, actorId, { service = true, calibration = true, amc = true } = {}) {
  const effectiveFrom = new Date();
  for (const distanceSlab of slabs) {
    if (service) {
      await saveCurrentRate(ServiceChargeRate, { product: product._id, chargeType: 'Service', distanceSlab }, serviceChargeFor(product, distanceSlab), actorId, effectiveFrom);
    }
    if (calibration) {
      await saveCurrentRate(ServiceChargeRate, { product: product._id, chargeType: 'Calibration', distanceSlab }, calibrationChargeFor(product, distanceSlab), actorId, effectiveFrom);
    }
    if (amc) {
      await saveCurrentRate(AmcChargePlan, { product: product._id, plan: 'Annual AMC', durationMonths: 12, visits: 4, distanceSlab }, amcChargeFor(product, distanceSlab), actorId, effectiveFrom);
    }
  }
}

export async function migrateLegacyServiceCharges() {
  await Promise.all([ServiceChargeRate.init(), AmcChargePlan.init()]);
  const [products, rates, plans] = await Promise.all([
    Product.find({ itemType: { $ne: 'service' } }).select('_id name serviceChargeSlabs calibrationChargeSlabs calibrationCharge amcChargeSlabs amcCharge createdAt').lean(),
    ServiceChargeRate.find({}).select('product chargeType distanceSlab').lean(),
    AmcChargePlan.find({}).select('product plan durationMonths').lean()
  ]);
  const existingRates = new Set(rates.map(rate => legacyRateKey(rate.product, rate.chargeType, rate.distanceSlab)));
  const existingPlans = new Set(plans.map(plan => planKey(plan.product, plan.plan, plan.durationMonths, planSlab(plan))));
  let created = 0;
  for (const product of products) {
    for (const chargeType of ['Service', 'Calibration']) {
      for (const distanceSlab of slabs) {
        const key = legacyRateKey(product._id, chargeType, distanceSlab);
        if (existingRates.has(key)) continue;
        const configured = chargeType === 'Service'
          ? Number(product.serviceChargeSlabs?.[distanceSlab] || 0)
          : calibrationChargeFor(product, distanceSlab);
        const amount = configured || (chargeType === 'Service' ? serviceChargeFor({ name: product.name }, distanceSlab) : 0);
        if (!(amount > 0)) continue;
        try {
          await ServiceChargeRate.create({
            product: product._id, chargeType, distanceSlab, amount,
            effectiveFrom: effectiveDate(product), status: 'Active'
          });
          existingRates.add(key);
          created += 1;
        } catch (error) {
          if (error.code !== 11000) throw error;
        }
      }
    }
    for (const distanceSlab of slabs) {
      const key = planKey(product._id, 'Annual AMC', 12, distanceSlab);
      const amount = amcChargeFor(product, distanceSlab);
      if (!(amount > 0) || existingPlans.has(key)) continue;
      try {
        await AmcChargePlan.create({
          product: product._id, plan: 'Annual AMC', durationMonths: 12, visits: 4, distanceSlab,
          amount, effectiveFrom: effectiveDate(product), status: 'Active'
        });
        existingPlans.add(key);
        created += 1;
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }
  }
  return { products: products.length, created };
}

export async function syncProductPricingSnapshot(productId) {
  const now = new Date();
  const [rates, plans, product] = await Promise.all([
    ServiceChargeRate.find({ product: productId, status: 'Active', effectiveFrom: { $lte: now } }).sort({ effectiveFrom: -1, createdAt: -1 }).lean(),
    AmcChargePlan.find({ product: productId, status: 'Active', effectiveFrom: { $lte: now } }).sort({ effectiveFrom: -1, createdAt: -1 }).lean(),
    Product.findById(productId).select('serviceChargeSlabs calibrationChargeSlabs calibrationCharge amcChargeSlabs amcCharge').lean()
  ]);
  const changes = {};
  const plain = value => value?.toObject?.() || value || {};
  const serviceSlabs = {};
  const calibrationSlabs = {};
  const amcSlabs = {};
  for (const distanceSlab of slabs) {
    const rate = rates.find(item => item.chargeType === 'Service' && item.distanceSlab === distanceSlab);
    if (rate) serviceSlabs[distanceSlab] = rate.amount;
    const calibrationRate = rates.find(item => item.chargeType === 'Calibration' && item.distanceSlab === distanceSlab);
    if (calibrationRate) calibrationSlabs[distanceSlab] = calibrationRate.amount;
    const plan = plans.find(item => planSlab(item) === distanceSlab);
    if (plan) amcSlabs[distanceSlab] = plan.amount;
  }
  if (Object.keys(serviceSlabs).length) changes.serviceChargeSlabs = { ...plain(product?.serviceChargeSlabs), ...serviceSlabs };
  if (Object.keys(calibrationSlabs).length) {
    changes.calibrationChargeSlabs = { ...plain(product?.calibrationChargeSlabs), ...calibrationSlabs };
    changes.calibrationCharge = calibrationSlabs.upto200 ?? product?.calibrationCharge ?? 0;
  }
  if (Object.keys(amcSlabs).length) {
    changes.amcChargeSlabs = { ...plain(product?.amcChargeSlabs), ...amcSlabs };
    changes.amcCharge = amcSlabs.upto200 ?? product?.amcCharge ?? 0;
  }
  if (Object.keys(changes).length) await Product.updateOne({ _id: productId }, { $set: changes });
}

export async function migrateLegacyServiceCredits() {
  await EngineerServiceCredit.init();
  const tickets = await Ticket.find({ status: 'Closed', assignedEngineer: { $ne: null }, revenueCreditAmount: { $gt: 0 } })
    .select('ticketNumber assignedEngineer warrantyStatus billedAmount serviceChargeBase revenueCreditAmount revenueCreditedAt statusHistory salesCustomer customer')
    .lean();
  let created = 0;
  for (const ticket of tickets) {
    if (await EngineerServiceCredit.exists({ ticket: ticket._id })) continue;
    const creditType = ticket.warrantyStatus === 'In-Warranty' ? 'Warranty'
      : ticket.warrantyStatus === 'Out-of-Warranty' ? 'Out-of-Warranty' : null;
    if (!creditType) continue;
    try {
      await EngineerServiceCredit.create({
        ticket: ticket._id, ticketNumber: ticket.ticketNumber, engineer: ticket.assignedEngineer,
        creditType, billedServiceAmount: Number(ticket.billedAmount ?? ticket.serviceChargeBase ?? 0),
        creditedAmount: Number(ticket.revenueCreditAmount),
        creditedAt: ticket.revenueCreditedAt || ticket.statusHistory?.findLast?.(entry => entry.status === 'Closed')?.at || new Date(),
        customerName: ''
      });
      await Ticket.updateOne({ _id: ticket._id }, { $set: { revenueCreditStatus: 'Credited' } });
      created += 1;
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
  return { scanned: tickets.length, created };
}
