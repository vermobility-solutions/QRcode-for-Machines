import { attendanceFields } from './attendance-fields.js';
import { categorySchemaFields } from './customer-categories.js';
import { customerLocation } from './customer-location.js';
import { customerChangeSchema } from './customer-history.js';
import { machineWarranty } from './machine-warranty.js';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const { Schema, model } = mongoose;
const photoSchema = new Schema({ filename: String, url: String }, { _id: false });
const serviceReportSchema = new Schema({
  submittedByName: String, submittedBy: { type: Schema.Types.ObjectId, ref: 'Engineer' },
  reportType: { type: String, enum: ['Installation', 'Service'], required: true },
  trainingRecipientName: { type: String, required: true },
  trainingRecipientMobile: { type: String, required: true },
  managerName: { type: String, required: true },
  managerMobile: { type: String, required: true },
  ownerName: { type: String, required: true },
  ownerMobile: { type: String, required: true },
  managerSameAsOwner: { type: Boolean, default: false },
  mechanicName: { type: String, required: true },
  mechanicMobile: { type: String, required: true },
  state: { type: String, required: true },
  district: { type: String, required: true },
  city: { type: String, required: true },
  pinCode: { type: String, required: true },
  location: {
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true }
  },
  installationPhoto: photoSchema,
  attendancePhoto: { type: photoSchema, required: true },
  invoiceCopy: photoSchema,
  hardcopy: { type: String },
  engineerRemark: { type: String, maxlength: 2000 },
  reportText: { type: String, required: true, maxlength: 5000 },
  submittedAt: { type: Date, default: Date.now }
}, { _id: false });
const machineSchema = new Schema({
  installationRequest: { type: Schema.Types.ObjectId, ref: 'InstallationRequest' },
  salesCustomer: { type: Schema.Types.ObjectId, ref: 'SalesCustomer' },
  registeredCustomer: { type: Schema.Types.ObjectId, ref: 'Customer', index: true },
  salesperson: { type: Schema.Types.ObjectId, ref: 'User' },
  quotation: { type: Schema.Types.ObjectId, ref: 'Quotation' },
  machineCode: { type: String, unique: true, required: true, index: true },
  qrUrl: String,
  status: { type: String, enum: ['generated', 'installed', 'registered'], default: 'generated', index: true },
  productType: String, model: String, serialNumber: { type: String, index: true }
}, { timestamps: true });
machineSchema.add({ warrantyExpiryDate: { type: String, select: false } });
machineSchema.add({ warrantyMonths: Number });
machineSchema.add({ amcExpiryDate: Date });
machineSchema.pre('save', function () { this.warrantyExpiryDate = machineWarranty(this).warrantyExpiryDate; });
machineSchema.add({ extendedWarranty: Boolean, invoiceNumber: { type: String, maxlength: 100 }, invoiceDate: Date, product: { type: Schema.Types.ObjectId, ref: 'Product' }, purchaseDate: Date, modelNumber: String, manufacturingDate: Date, installationDate: Date, coverageStatus: { type: String, enum: ['Warranty', 'AMC', 'Out of Warranty'], default: 'Warranty' },
  qrImage: { type: String, maxlength: 200000 },
  qrDeletedAt: { type: Date, default: null, index: true },
  assignedEngineer: { type: Schema.Types.ObjectId, ref: 'Engineer', index: true },
  assignedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  assignedAt: Date,
  installationStatus: { type: String, enum: ['Unassigned', 'Assigned', 'In progress', 'Installed'], default: 'Unassigned', index: true }
});
machineSchema.index({ createdAt: -1 });
const installationReportSchema = serviceReportSchema.clone();
installationReportSchema.path('attendancePhoto').required(false);
installationReportSchema.path('reportText').required(false);
installationReportSchema.add({ customerRemark: { type: String, maxlength: 2000 } });
for (const field of ['trainingRecipientName', 'trainingRecipientMobile']) {
  installationReportSchema.path(field).required(function () { return this.ownerDocument().commissioningCertificate?.trainingGiven !== 'no'; });
}
const installationSchema = new Schema({
  machine: { type: Schema.Types.ObjectId, ref: 'Machine', required: true, unique: true },
  engineer: { type: Schema.Types.ObjectId, ref: 'Engineer' },
  engineerName: String,
  installationDate: { type: Date, required: true },
  invoiceDate: Date,
  warrantyMonths: Number,
  warrantyExpiryDate: String,
  siteAddress: { type: String, required: true },
  location: { latitude: Number, longitude: Number },
  customerName: { type: String, required: true },
  customerMobile: { type: String, required: true, index: true },
  serialNumber: { type: String, required: true, index: true },
  model: String, productType: { type: String, required: true },
  commissioningNotes: String, photos: [photoSchema],
  serviceReport: installationReportSchema,
  extendedWarranty: Boolean,
  commissioningCertificate: { type: Schema.Types.Mixed, select: false },
  hasCommissioningCertificate: Boolean,
  extendedWarrantySource: { type: String, enum: ['sales', 'installation'] },
  extendedWarrantyProof: { type: String, select: false },
  checklist: [{ label: String, complete: Boolean }]
}, { timestamps: true });
const customerSchema = new Schema({
  deletedAt: { type: Date, default: null, index: true }, deletedBy: { type: Schema.Types.ObjectId, ref: 'User' }, deletedByName: String,
  lastEditedBy: String, lastEditedAt: Date, ownerName: String, managerName: String, managerMobile: String, city: String, state: String, pinCode: String, changeHistory: [customerChangeSchema],
  name: { type: String, required: true },
  mobile: { type: String, required: true, index: true },
  email: String, address: String, location: { latitude: Number, longitude: Number }, machine: { type: Schema.Types.ObjectId, ref: 'Machine', required: true, unique: true },
  serialNumber: { type: String, required: true }, model: String, productType: String, purchaseDate: Date, dealer: String
}, { timestamps: true });
customerSchema.add({ contacts: [{ name: { type: String, maxlength: 150 }, role: { type: String, enum: ['owner', 'manager', 'operator', 'other'], default: 'operator' }, mobile: { type: String, required: true, match: /^\+?\d{10,15}$/ } }] });
customerSchema.add({ partyType: { type: String, enum: ['Vendor', 'Customer', 'Vendor/Customer'] }, vendorTypes: { type: [String], default: undefined } });
customerSchema.add(categorySchemaFields());
customerSchema.add({ competitorBrands: String, machinePhoto: photoSchema, district: String, ownerMobile: String, managerSameAsOwner: { type: Boolean, default: false } });
customerSchema.plugin(customerLocation);
const ticketReportSchema = serviceReportSchema.clone();
for (const field of ['trainingRecipientName', 'trainingRecipientMobile', 'managerName', 'managerMobile', 'ownerName', 'ownerMobile', 'mechanicName', 'mechanicMobile', 'state', 'district', 'city', 'pinCode', 'location.latitude', 'location.longitude', 'attendancePhoto']) ticketReportSchema.path(field).required(false);
ticketReportSchema.add({ template: Schema.Types.Mixed, diagnosis: String, workDone: String, partsUsed: String, followUp: String, siteAddress: String, outcome: { type: String, enum: ['In progress', 'Resolved', 'Follow-up required'] } });
const ticketSchema = new Schema({
  operatorName: { type: String, maxlength: 120 }, operatorMobile: String, serviceAddress: { type: String, maxlength: 1000 },
  requestLocation: { latitude:Number, longitude:Number, capturedAt:Date },
  serviceLocation: { latitude: Number, longitude: Number, verifiedAt: Date, verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' } },
  ticketNumber: { type: String, unique: true, index: true },
  machine: { type: Schema.Types.ObjectId, ref: 'Machine', required: true, index: true },
  customer: { type: Schema.Types.ObjectId, ref: 'Customer', required: function () { return !this.salesCustomer; } },
  salesCustomer: { type: Schema.Types.ObjectId, ref: 'SalesCustomer', index: true },
  machineType: String,
  affectedProducts: [{ machine: { type: Schema.Types.ObjectId, ref: 'Machine', required: true }, productName: String, productNumber: String, model: String }],
  issueCategory: { type: String, required: true, enum: ['Error code', 'Not starting', 'Noise', 'Performance', 'Other'] },
  description: { type: String, required: true },
  errorCode: String, photos: [photoSchema], complaintVideo: { type: String, select: false },
  priority: { type: String, enum: ['Low', 'Medium', 'High'], default: 'Medium' },
  status: { type: String, enum: ['Open', 'Assigned', 'In Progress', 'Resolved', 'Closed'], default: 'Open', index: true },
  backOfficeOwner: { type: String, default: 'VR Mobility Admin', maxlength: 120 },
  assignedTo: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  assignedEngineer: { type: Schema.Types.ObjectId, ref: 'Engineer', index: true },
  statusHistory: [{ status: String, note: String, changedBy: String, at: { type: Date, default: Date.now } }],
  auditTrail: [{ action: String, message: String, changedBy: String, at: { type: Date, default: Date.now } }],
  resolutionNotes: String,
  serviceReport: ticketReportSchema,
  warrantyStatus: { type: String, enum: ['In-Warranty', 'Out-of-Warranty', 'AMC', 'Pending verification'], default: 'Pending verification' },
  serviceProduct: { type: Schema.Types.ObjectId, ref: 'Product' },
  serviceChargeType: { type: String, enum: ['Service', 'Calibration'], default: 'Service' },
  serviceRate: { type: Schema.Types.ObjectId, ref: 'ServiceChargeRate' },
  quotation: { type: Schema.Types.ObjectId, ref: 'Quotation' },
  distanceKm: { type: Number, min: 0 },
  distanceOverrideKm: { type: Number, min: 0, max: 50000 },
  distanceMethod: { type: String, enum: ['coordinate estimate', 'admin road-distance override'] },
  distanceSlab: { type: String, enum: ['upto200', 'upto500', 'over500'] },
  serviceChargeBase: { type: Number, min: 0 },
  serviceChargeTax: { type: Number, min: 0 },
  serviceChargeTotal: { type: Number, min: 0 },
  warrantyCreditAmount: { type: Number, min: 0, default: 0 },
  revenueCreditAmount: { type: Number, min: 0, default: 0 },
  revenueCreditStatus: { type: String, enum: ['Pending', 'Credited', 'Not eligible'], default: 'Pending' },
  billedAmount: { type: Number, min: 0 },
  billedTax: { type: Number, min: 0 },
  billedTotal: { type: Number, min: 0 },
  invoiceNumber: { type: String, maxlength: 100 },
  invoiceDate: Date,
  paymentStatus: { type: String, enum: ['Not applicable', 'Unpaid', 'Paid'], default: 'Not applicable' },
  paidAt: Date,
  revenueCreditedAt: Date,
  idempotencyKey: { type: String, unique: true, sparse: true }
}, { timestamps: true });
ticketSchema.index({ createdAt: -1 });
ticketSchema.index({ 'affectedProducts.machine': 1, createdAt: -1 });
const engineerSchema = new Schema({
  deletedAt: { type: Date, default: null }, deletedBy: { type: Schema.Types.ObjectId, ref: 'User' }, deletedByName: String,
  name: { type: String, required: true },
  mobile: { type: String, required: true, unique: true },
  passwordHash: String,
  active: { type: Boolean, default: true },
  monthlyRevenueTarget: { type: Number, min: 0, default: 50000 },
  dailyCallTarget: { type: Number, min: 0, default: 3 }
}, { timestamps: true });
const engineerAttendanceSchema = new Schema({
  engineer: { type: Schema.Types.ObjectId, ref: 'Engineer', required: true, index: true },
  engineerName: { type: String, required: true, maxlength: 150 },
  dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  punchOutAt: { type: Date },
  punchOutPhoto: { type: photoSchema },
  ...attendanceFields
}, { timestamps: true, optimisticConcurrency: true });
engineerAttendanceSchema.index({ engineer: 1, dateKey: 1 }, { unique: true });
engineerAttendanceSchema.index({ dateKey: -1, employeeRole: 1 });
const userSchema = new Schema({
  systemAdmin: { type: Boolean, default: false },
  active: { type: Boolean, default: true }, deletedAt: { type: Date, default: null }, deletedBy: { type: Schema.Types.ObjectId, ref: 'User' }, deletedByName: String,
  department: { type: String, enum: ['Service', 'Sales', 'Admin', 'IT', 'Purchase'] },
  name: { type: String, required: true }, email: { type: String, required: true, unique: true, lowercase: true },
  passwordHash: { type: String, required: true }, role: { type: String, enum: ['admin', 'service', 'sales'], default: 'service' }
}, { timestamps: true });
const otpSchema = new Schema({
  mobile: { type: String, required: true },
  purpose: { type: String, required: true },
  codeHash: { type: String, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
  attempts: { type: Number, default: 0 }
});
userSchema.methods.comparePassword = function comparePassword(password) { return bcrypt.compare(password, this.passwordHash); };
userSchema.index({ systemAdmin: 1 }, { unique: true, partialFilterExpression: { systemAdmin: true }, name: 'one_system_admin' });
userSchema.statics.hashPassword = (password) => bcrypt.hash(password, 12);

export const Machine = model('Machine', machineSchema);
export const Installation = model('Installation', installationSchema);
export const Customer = model('Customer', customerSchema);
export const Ticket = model('Ticket', ticketSchema);
const engineerServiceCreditSchema = new Schema({
  ticket: { type: Schema.Types.ObjectId, ref: 'Ticket', required: true, unique: true },
  ticketNumber: { type: String, required: true, index: true },
  engineer: { type: Schema.Types.ObjectId, ref: 'Engineer', required: true, index: true },
  creditType: { type: String, enum: ['Warranty', 'Out-of-Warranty'], required: true },
  billedServiceAmount: { type: Number, min: 0, required: true },
  creditedAmount: { type: Number, min: 0, required: true },
  creditedAt: { type: Date, required: true },
  creditedBy: String,
  customerName: String
}, { timestamps: true });
engineerServiceCreditSchema.index({ engineer: 1, creditedAt: -1 });
export const EngineerServiceCredit = model('EngineerServiceCredit', engineerServiceCreditSchema);
export const Engineer = model('Engineer', engineerSchema);
export const EngineerAttendanceRecord = model('EngineerAttendanceRecord', engineerAttendanceSchema);
export const User = model('User', userSchema);
const salaryRevisionSchema = new Schema({
  effectiveFrom: { type: String, required: true }, salaryType: { type: String, enum: ['Monthly', 'Daily', 'Hourly'], default: 'Monthly' },
  department: String, designation: String, joiningDate: String,
  basic: { type: Number, default: 0 }, hra: { type: Number, default: 0 }, conveyance: { type: Number, default: 0 }, medical: { type: Number, default: 0 }, special: { type: Number, default: 0 }, otherAllowances: { type: Number, default: 0 }, incentives: { type: Number, default: 0 }, bonus: { type: Number, default: 0 }, overtimeRate: { type: Number, default: 0 }, professionalTax: { type: Number, default: 0 }, providentFund: { type: Number, default: 0 }, otherDeductions: { type: Number, default: 0 }, customComponents: [{ name: String, amount: Number, type: { type: String, enum: ['earning', 'deduction'], default: 'earning' } }],
  gross: { type: Number, default: 0 }, estimatedNet: { type: Number, default: 0 }, changedAt: { type: Date, default: Date.now }
}, { _id: true });
const salaryProfileSchema = new Schema({ employeeId: { type: Schema.Types.ObjectId, required: true, unique: true, index: true }, employeeType: { type: String, enum: ['User', 'Engineer'], required: true }, current: { type: salaryRevisionSchema, default: null }, history: { type: [salaryRevisionSchema], default: [] } }, { timestamps: true });
export const SalaryProfile = model('SalaryProfile', salaryProfileSchema);
export const OtpChallenge = model('OtpChallenge', otpSchema);
const engineerNotificationSchema = new Schema({
  engineer: { type: Schema.Types.ObjectId, ref: 'Engineer', required: true, index: true },
  order: { type: Schema.Types.ObjectId, ref: 'SalesOrder', required: function () { return this.type !== 'service' && !this.installationRequest; } },
  installationRequest: { type: Schema.Types.ObjectId, ref: 'InstallationRequest' },
  requestReference: { type: String, maxlength: 100 },
  type: { type: String, enum: ['installation', 'service'], default: 'installation' },
  ticket: { type: Schema.Types.ObjectId, ref: 'Ticket' },
  ticketNumber: String,
  title: { type: String, required: true, maxlength: 200 },
  message: { type: String, required: true, maxlength: 2000 },
  customerName: { type: String, required: true, maxlength: 200 },
  address: { type: String, maxlength: 1000 },
  quotationNumber: { type: String, required: function () { return this.type !== 'service' && !this.installationRequest; }, maxlength: 100 },
  qrNumbers: { type: [String], default: [] },
  readAt: Date
}, { timestamps: true });
engineerNotificationSchema.index({ engineer: 1, readAt: 1, createdAt: -1 });
engineerNotificationSchema.index({ engineer: 1, installationRequest: 1 }, { unique: true, partialFilterExpression: { installationRequest: { $exists: true } } });
export const EngineerNotification = model('EngineerNotification', engineerNotificationSchema);
