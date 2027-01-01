import mongoose from 'mongoose';
import { LEGACY_INVOICE_SESSION } from '../shared/sessions.js';
import { USER_ROLE_VALUES, USER_STATUS_VALUES } from '../shared/roles.js';
import {
  tenantIsolationPlugin,
  zeroDestructiveOperationsPlugin
} from './companyContext.js';
import { createTenantModelProxy } from './tenantResolver.js';

const { Schema } = mongoose;
const tenantSchemas = [];

const flexibleOptions = { timestamps: true, strict: false, minimize: false };

const userSchema = new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: USER_ROLE_VALUES, required: true },
  companyRole: { type: String, default: '' },
  status: {
    type: String,
    enum: USER_STATUS_VALUES,
    default: 'pending'
  },
  officerId: { type: String, default: '' },
  officerCode: { type: String, default: '' },
  dealerId: { type: String, default: undefined },
  dealerCode: { type: String, default: '' },
  territory: { type: String, default: '' },
  depotId: { type: String, default: '' },
  depotName: { type: String, default: '' },
  rsmId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  asmId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  phone: { type: String, default: '' },
  officerPhoneMismatch: { type: Boolean, default: false },
  registeredOfficerPhone: { type: String, default: '' },
  lastActiveAt: { type: Date, default: null }
}, { timestamps: true });
tenantSchemas.push(userSchema);

const adminSeatSchema = new Schema({
  _id: { type: Number, min: 1, max: 11, required: true },
  email: { type: String, required: true, lowercase: true, trim: true }
}, { timestamps: true });

const businessRecordSchema = new Schema({
  type: { type: String, required: true, index: true },
  recordId: { type: String, required: true },
  companyId: { type: String, index: true },
  data: { type: Schema.Types.Mixed, required: true }
}, { timestamps: true, minimize: false });
businessRecordSchema.index({ type: 1, recordId: 1 }, { unique: true });
tenantSchemas.push(businessRecordSchema);

const productSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, default: '' },
  variants: { type: [Schema.Types.Mixed], default: [] }
}, flexibleOptions);
tenantSchemas.push(productSchema);

const dealerSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  code: { type: String, default: '' },
  shopName: { type: String, default: '' },
  openingDue: { type: Number, default: 0 },
  lastSessionDue: { type: Number, default: null },
  previousDue: { type: Number, default: 0 },
  previousDueSession: { type: String, default: '' },
  previousDueSessionCode: { type: String, default: '' },
  previousDueDate: { type: String, default: '' },
  previousDueOfficerId: { type: String, default: '' },
  previousDueHistory: {
    type: [{
      date: { type: String, required: true },
      session: { type: String, required: true },
      sessionCode: { type: String, default: '' },
      amount: { type: Number, min: 0, required: true },
      officerId: { type: String, default: '' },
      postedAt: { type: Date, default: Date.now }
    }],
    default: []
  }
}, flexibleOptions);
tenantSchemas.push(dealerSchema);

const invoiceItemSchema = new Schema({
  productId: { type: String, default: '' },
  productName: { type: String, default: '' },
  sku: { type: String, default: '' },
  size: { type: String, default: '' },
  cartons: { type: Number, min: 0, default: 0 },
  quantity: { type: Number, min: 0, default: 0 },
  packPerBox: { type: Number, min: 1, default: 1 },
  totalPieces: { type: Number, min: 0, default: 0 },
  retailPieces: { type: Number, min: 0, default: 0 },
  piecePrice: { type: Number, min: 0, default: 0 },
  isRetailOnly: { type: Boolean, default: false },
  unitPrice: { type: Number, min: 0, default: 0 },
  cartonPrice: { type: Number, min: 0, default: 0 },
  commission: { type: Number, min: 0, default: 0 },
  commissionAmount: { type: Number, min: 0, default: 0 },
  netTotal: { type: Number, min: 0, default: 0 },
  total: { type: Number, min: 0, default: 0 }
}, { _id: false, strict: false });

const invoiceReturnAdjustmentSchema = new Schema({
  productId: { type: String, required: true },
  productName: { type: String, default: '' },
  sku: { type: String, default: '' },
  size: { type: String, default: '' },
  quantity: { type: Number, min: 0, default: 0 },
  quantityPieces: { type: Number, min: 0, default: 0 },
  unit: { type: String, default: '' },
  packPerBox: { type: Number, min: 1, default: 1 },
  price: { type: Number, min: 0, default: 0 },
  unitPrice: { type: Number, min: 0, default: 0 },
  total: { type: Number, min: 0, default: 0 },
  reason: { type: String, default: '' }
}, { _id: false, strict: false });

const invoiceSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  invoiceNo: { type: String, default: '' },
  challanNo: { type: String, default: '', maxlength: 100 },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  session: {
    type: String,
    required: true,
    default: LEGACY_INVOICE_SESSION,
    trim: true
  },
  sessionCode: { type: String, default: '', uppercase: true, trim: true },
  officerId: { type: String, default: '' },
  officerCode: { type: String, default: '' },
  officerName: { type: String, default: '' },
  dealerId: { type: String, default: '' },
  dealerCode: { type: String, default: '' },
  dealerName: { type: String, default: '' },
  dealerProprietor: { type: String, default: '' },
  dealerAddress: { type: String, default: '' },
  dealerPhone: { type: String, default: '' },
  officerDesignation: { type: String, default: '' },
  items: { type: [invoiceItemSchema], default: [] },
  returnAdjustments: { type: [invoiceReturnAdjustmentSchema], default: [] },
  returnAdjustmentTotal: { type: Number, min: 0, default: 0 },
  totalCartons: { type: Number, min: 0, default: 0 },
  subtotal: { type: Number, min: 0, default: 0 },
  commissionAmount: { type: Number, min: 0, default: 0 },
  transportCost: { type: Number, min: 0, default: 0 },
  totalAmount: { type: Number, min: 0, default: 0 },
  grandTotal: { type: Number, min: 0, default: 0 },
  paidAmount: { type: Number, min: 0, default: 0 },
  dueAmount: { type: Number, min: 0, default: 0 },
  currentDue: { type: Number, min: 0, default: 0 },
  previousDue: { type: Number, default: 0 },
  netPayable: { type: Number, default: 0 },
  paymentMethod: { type: String, default: 'credit' },
  seqNumber: { type: Number, default: 0 },
  damageReturnNo: { type: String },
  damageReturnSeqNumber: { type: Number, min: 0 },
  transport: { type: String, default: '' },
  transportNumber: { type: String, default: '', maxlength: 100 },
  note: { type: String, default: '' },
  returnReason: { type: String, default: '' },
  invoiceType: { type: String, default: 'regular' }
}, flexibleOptions);
tenantSchemas.push(invoiceSchema);

const paymentSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  date: { type: String, default: '', index: true },
  session: { type: String, required: true, trim: true, maxlength: 100, index: true },
  sessionCode: { type: String, default: '', uppercase: true, trim: true },
  paymentType: {
    type: String,
    enum: ['dealer_collection', 'dealer_discount', 'office_payment', 'salary', 'vehicle_rent', 'lc_commission'],
    default: 'dealer_collection',
    index: true
  },
  amount: { type: Number, min: 0, default: 0 },
  paymentMethod: { type: String, default: 'cash' },
  dealerId: { type: String, default: '', index: true },
  dealerName: { type: String, default: '' },
  officerId: { type: String, default: '', index: true },
  officerCode: { type: String, default: '', index: true },
  officerName: { type: String, default: '' },
  reference: { type: String, default: '' },
  receivedBy: { type: String, default: '' },
  note: { type: String, default: '' },
  sourceInvoiceId: { type: String, default: '', index: true }
}, flexibleOptions);
tenantSchemas.push(paymentSchema);

const orderItemSchema = new Schema({}, { _id: false, strict: false });
const orderSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  invoiceNo: { type: String, default: undefined },
  seqNumber: { type: Number, default: 0 },
  officerId: { type: String, required: true, index: true },
  status: { type: String, enum: ['pending', 'pending_approval', 'approved', 'rejected'], default: 'pending' },
  approvedBy: { type: String, default: '' },
  approvedByRole: { type: String, default: '' },
  editedByLogistic: { type: String, default: '' },
  editedBy: { type: String, default: '' },
  editedByRole: { type: String, default: '' },
  approvedAt: { type: Date, default: null },
  items: { type: [orderItemSchema], default: [] }
}, flexibleOptions);
tenantSchemas.push(orderSchema);
orderSchema.index({ invoiceNo: 1 }, { unique: true, sparse: true });

const invoiceSequenceSchema = new Schema({
  _id: { type: String, required: true },
  sequence: { type: Number, required: true, min: 0 },
  companyId: { type: String, index: true }
}, { timestamps: true });
tenantSchemas.push(invoiceSequenceSchema);

const paymentAndExpenseSchema = new Schema({
  officePayment: { type: Number, default: 0 },
  fare: { type: Number, default: 0 },
  salary: { type: Number, default: 0 },
  lc: { type: Number, default: 0 }
}, { _id: false });

const salesOfficerSchema = new Schema({
  slNo: { type: Number, required: true, unique: true },
  officerId: { type: String, default: '', index: true },
  officerCode: { type: String, default: '', index: true },
  officerName: { type: String, required: true, trim: true },
  mobileNo: { type: String, default: '' },
  salesTargets: { type: Schema.Types.Mixed, default: () => ({}) },
  salesTargetDates: { type: Schema.Types.Mixed, default: () => ({}) },
  salesTargetJulyDec2026: { type: Number, default: 0 },
  salesTargetJanJune2027: { type: Number, default: 0 },
  lastSessionDue: { type: Number, default: 0 },
  salesAmount: { type: Number, default: 0 },
  returnAmount: { type: Number, default: 0 },
  previousPlusNetSales: { type: Number, default: 0 },
  paymentAndExpense: { type: paymentAndExpenseSchema, default: () => ({}) },
  totalReceivedAmount: { type: Number, default: 0 },
  totalAmountDues: { type: Number, default: 0 },
  totalNetSales: { type: Number, default: 0 },
  totalSalesDues: { type: Number, default: 0 },
  expensePercentage: { type: Number, default: 0 },
  salesPercentage: { type: Number, default: 0 },
  paymentPercentage: { type: Number, default: 0 }
}, flexibleOptions);
tenantSchemas.push(salesOfficerSchema);

const officerDirectorySchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  code: { type: String, default: '', index: true },
  name: { type: String, required: true, trim: true },
  designation: { type: String, default: '' },
  phone: { type: String, default: '' },
  territory: { type: String, default: '' },
  rosterStatus: { type: String, default: 'active' }
}, { ...flexibleOptions, collection: 'officers' });
tenantSchemas.push(officerDirectorySchema);

const adminDirectorySchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  accountId: { type: String, required: true, index: true },
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  role: { type: String, required: true },
  status: { type: String, default: 'active' },
  phone: { type: String, default: '' }
}, { ...flexibleOptions, collection: 'admins' });
tenantSchemas.push(adminDirectorySchema);

const dealerSalesTargetSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  dealerId: { type: String, required: true, index: true },
  dealerCode: { type: String, default: '' },
  dealerName: { type: String, required: true, trim: true },
  targetDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  session: { type: String, required: true, trim: true },
  targetAmount: { type: Number, required: true, min: 0 },
  enteredBy: { type: String, default: '' }
}, flexibleOptions);
dealerSalesTargetSchema.index({ dealerId: 1, session: 1 }, { unique: true });
tenantSchemas.push(dealerSalesTargetSchema);

const reportPartySchema = new Schema({
  slNo: { type: Number, default: 0 },
  nameOfTheParty: { type: String, required: true, trim: true },
  lastMonthDues: { type: Number, default: 0 },
  presentMonth: {
    sales: { type: Number, default: 0 },
    return: { type: Number, default: 0 },
    netSales: { type: Number, default: 0 }
  },
  lastAndPresent: {
    netSales: { type: Number, default: 0 },
    salary: { type: Number, default: 0 },
    collection: { type: Number, default: 0 },
    fare: { type: Number, default: 0 },
    l_c: { type: Number, default: 0 }
  },
  presentMonthTotalCollection: { type: Number, default: 0 },
  presentMonthNetDues: { type: Number, default: 0 }
}, { _id: false });

const monthlySalesCollectionSchema = new Schema({
  personName: { type: String, required: true, trim: true },
  designation: { type: String, default: '' },
  areaName: { type: String, default: '' },
  mobileNo: { type: String, default: '' },
  monthOfReport: { type: String, required: true, trim: true },
  session: { type: String, required: true, trim: true },
  sessionCode: { type: String, default: '', uppercase: true, trim: true },
  reportingDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  officerId: { type: String, default: '', index: true },
  officerCode: { type: String, default: '', index: true },
  parties: { type: [reportPartySchema], default: [] }
}, flexibleOptions);
monthlySalesCollectionSchema.index({ session: 1, monthOfReport: 1 });
tenantSchemas.push(monthlySalesCollectionSchema);

const presenceSessionSchema = new Schema({
  userId: { type: String, required: true, unique: true, index: true },
  lastActiveAt: { type: Date, default: null, index: true },
  lastHeartbeatAt: { type: Date, default: null },
  activeDurationMs: { type: Number, default: 0, min: 0 },
  todayDurationMs: { type: Number, default: 0, min: 0 },
  todayKey: { type: String, default: '' },
  status: { type: String, enum: ['online', 'offline'], default: 'offline' }
}, flexibleOptions);
tenantSchemas.push(presenceSessionSchema);

const sessionCatalogSchema = new Schema({
  sessionCode: { type: String, required: true, uppercase: true, trim: true },
  label: { type: String, required: true, trim: true },
  rangeStart: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }
}, flexibleOptions);
sessionCatalogSchema.index({ companyId: 1, sessionCode: 1 }, { unique: true });
sessionCatalogSchema.index({ companyId: 1, rangeStart: 1 }, { unique: true });
tenantSchemas.push(sessionCatalogSchema);

const companySchema = new Schema({
  _id: { type: String, required: true },
  slug: { type: String, lowercase: true, trim: true, unique: true, sparse: true },
  databaseName: { type: String, default: '' },
  name: { type: String, required: true, trim: true },
  secondaryName: { type: String, default: '' },
  tagline: { type: String, default: '' },
  logoUrl: { type: String, default: '' },
  address: { type: String, default: '' },
  hotline: { type: String, default: '' },
  status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
  dbProvisioning: {
    type: String,
    enum: ['ready', 'pendingProvisioning', 'lazyInitialized'],
    default: 'ready',
    index: true
  },
  ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

const companySettingsSchema = new Schema({
  _id: { type: String, required: true },
  customFields: { type: [Schema.Types.Mixed], default: [] },
  paymentMethods: { type: [Schema.Types.Mixed], default: [] },
  invoiceHeaderFields: { type: [Schema.Types.Mixed], default: [] }
}, { timestamps: true, minimize: false });

const tenantDomainSchema = new Schema({
  host: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  companyId: { type: String, required: true, index: true },
  isPrimary: { type: Boolean, default: false },
  registeredInDb: { type: Boolean, default: true },
  connectedToVercel: { type: Boolean, default: false },
  dnsConfigured: { type: Boolean, default: false },
  ownershipVerified: { type: Boolean, default: false },
  active: { type: Boolean, default: false },
  removedAt: { type: Date, default: null },
  verificationToken: { type: String, default: '' },
  verificationExpiresAt: { type: Date, default: null },
  verifiedAt: { type: Date, default: null },
  connectedAt: { type: Date, default: null }
}, { timestamps: true });

const domainExchangeCodeSchema = new Schema({
  codeHash: { type: String, required: true, unique: true, index: true },
  userId: { type: String, required: true, index: true },
  companyId: { type: String, required: true, index: true },
  sourceHost: { type: String, required: true },
  destinationHost: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: true },
  usedAt: { type: Date, default: null }
}, { timestamps: true });

tenantSchemas.forEach((schema) => {
  schema.set('autoCreate', false);
  schema.set('autoIndex', false);
  schema.plugin(tenantIsolationPlugin);
});
companySettingsSchema.set('autoCreate', false);
companySettingsSchema.set('autoIndex', false);
companySettingsSchema.plugin(tenantIsolationPlugin);
companySchema.plugin(zeroDestructiveOperationsPlugin);
adminSeatSchema.plugin(zeroDestructiveOperationsPlugin);
tenantDomainSchema.plugin(zeroDestructiveOperationsPlugin);
domainExchangeCodeSchema.plugin(zeroDestructiveOperationsPlugin);

const defaultUserModel = mongoose.models.User || mongoose.model('User', userSchema);
export const User = createTenantModelProxy(defaultUserModel);
export const Company = mongoose.models.Company || mongoose.model('Company', companySchema);
const defaultCompanySettingsModel = mongoose.models.CompanySettings
  || mongoose.model('CompanySettings', companySettingsSchema);
export const CompanySettings = createTenantModelProxy(defaultCompanySettingsModel);
export const TenantDomain = mongoose.models.TenantDomain
  || mongoose.model('TenantDomain', tenantDomainSchema);
export const DomainExchangeCode = mongoose.models.DomainExchangeCode
  || mongoose.model('DomainExchangeCode', domainExchangeCodeSchema);
export const AdminSeat = mongoose.models.AdminSeat || mongoose.model('AdminSeat', adminSeatSchema);
const defaultBusinessRecordModel = mongoose.models.BusinessRecord
  || mongoose.model('BusinessRecord', businessRecordSchema);
export const BusinessRecord = createTenantModelProxy(defaultBusinessRecordModel);
const defaultProductModel = mongoose.models.Product || mongoose.model('Product', productSchema);
export const Product = createTenantModelProxy(defaultProductModel);
const defaultDealerModel = mongoose.models.Dealer || mongoose.model('Dealer', dealerSchema);
export const Dealer = createTenantModelProxy(defaultDealerModel);
const defaultInvoiceModel = mongoose.models.Invoice || mongoose.model('Invoice', invoiceSchema);
export const Invoice = createTenantModelProxy(defaultInvoiceModel);
const defaultPaymentModel = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
export const Payment = createTenantModelProxy(defaultPaymentModel);
const defaultOrderModel = mongoose.models.Order || mongoose.model('Order', orderSchema);
export const Order = createTenantModelProxy(defaultOrderModel);
const defaultInvoiceSequenceModel = mongoose.models.InvoiceSequence
  || mongoose.model('InvoiceSequence', invoiceSequenceSchema);
export const InvoiceSequence = createTenantModelProxy(defaultInvoiceSequenceModel);
const defaultSalesOfficerModel = mongoose.models.SalesOfficer
  || mongoose.model('SalesOfficer', salesOfficerSchema);
export const SalesOfficer = createTenantModelProxy(defaultSalesOfficerModel);
const defaultOfficerDirectoryModel = mongoose.models.OfficerDirectory
  || mongoose.model('OfficerDirectory', officerDirectorySchema);
export const OfficerDirectory = createTenantModelProxy(defaultOfficerDirectoryModel);
const defaultAdminDirectoryModel = mongoose.models.AdminDirectory
  || mongoose.model('AdminDirectory', adminDirectorySchema);
export const AdminDirectory = createTenantModelProxy(defaultAdminDirectoryModel);
const defaultDealerSalesTargetModel = mongoose.models.DealerSalesTarget
  || mongoose.model('DealerSalesTarget', dealerSalesTargetSchema);
export const DealerSalesTarget = createTenantModelProxy(defaultDealerSalesTargetModel);
const defaultMonthlySalesCollectionModel = mongoose.models.MonthlySalesCollection
  || mongoose.model('MonthlySalesCollection', monthlySalesCollectionSchema);
export const MonthlySalesCollection = createTenantModelProxy(defaultMonthlySalesCollectionModel);
const defaultPresenceSessionModel = mongoose.models.PresenceSession
  || mongoose.model('PresenceSession', presenceSessionSchema);
export const PresenceSession = createTenantModelProxy(defaultPresenceSessionModel);
const defaultSessionCatalogModel = mongoose.models.SessionCatalog
  || mongoose.model('SessionCatalog', sessionCatalogSchema);
export const SessionCatalog = createTenantModelProxy(defaultSessionCatalogModel);
