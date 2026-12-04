import dbConnect from '../lib/mongodb.js';
import { authorize } from '../lib/auth.js';
import { BusinessRecord, Dealer, Invoice } from '../lib/models.js';
import { resolveHierarchyScope } from '../lib/hierarchy.js';
import { buildOfficerOwnerFilter } from '../shared/hierarchy.js';
import {
  dateRangeCondition,
  sessionPrimaryCondition
} from '../shared/reportDateFilters.js';
import { normalizePaymentMethod } from '../shared/paymentMethods.js';
import { roundCurrency } from '../shared/invoiceTotals.js';
import {
  ADMIN_ROLES,
  HIERARCHY_ROLE_VALUES,
  LOGISTIC_OFFICER_ROLE
} from '../shared/roles.js';
import {
  canAccessHeadOfficeStock,
  DEFAULT_DEPOT_ID,
  isValidDepotId
} from '../shared/depots.js';
import {
  buildReportOwnerMatch,
  getPeriodRange,
  normalizeReportPeriod
} from './dashboard-reports.js';

const EXCLUDED_INVOICE_TYPES = [
  'dealer_return',
  'depot_factory_return',
  'factory_damage'
];
const CANCELLATION_FLAGS = [
  'isCancelled',
  'isCanceled',
  'cancelled',
  'canceled',
  'isDeleted',
  'deleted'
];
const CANCELLATION_DATES = ['cancelledAt', 'canceledAt', 'deletedAt'];
const INVOICE_FIELDS = [
  'id',
  'invoiceNo',
  'date',
  'session',
  'depotId',
  'paymentMethod',
  'invoiceType',
  'status',
  'invoiceStatus',
  ...CANCELLATION_FLAGS,
  ...CANCELLATION_DATES,
  'totalAmount',
  'grandTotal',
  'paidAmount',
  'previousDue',
  'netPayable',
  'officerId',
  'assignedOfficerId',
  'salesOfficerId',
  'officerUserId',
  'userId',
  'employeeId',
  'soId',
  'asmId',
  'rsmId',
  'officerCode',
  'assignedOfficerCode',
  'soCode',
  'asmCode',
  'rsmCode',
  'officerName',
  'assignedOfficerName',
  'dealerId',
  'dealerName',
  'items'
].join(' ');

function combineMatches(...matches) {
  const filters = matches.filter((match) => match && Object.keys(match).length);
  if (!filters.length) return {};
  return filters.length === 1 ? filters[0] : { $and: filters };
}

function depotMatch(depotId) {
  return depotId === DEFAULT_DEPOT_ID
    ? {
      $or: [
        { depotId },
        { depotId: { $exists: false } },
        { depotId: null },
        { depotId: '' }
      ]
    }
    : { depotId };
}

function invoiceValidityMatch() {
  return {
    $and: [
      { invoiceType: { $nin: EXCLUDED_INVOICE_TYPES } },
      { status: { $not: /cancel|void|delete|বাতিল/i } },
      { invoiceStatus: { $not: /cancel|void|delete|বাতিল/i } },
      ...CANCELLATION_FLAGS.map((field) => ({ [field]: { $ne: true } })),
      ...CANCELLATION_DATES.map((field) => ({ [field]: { $in: [null, ''] } }))
    ]
  };
}

function prefixMatchFields(match, prefix = 'data.') {
  return Object.fromEntries(Object.entries(match).map(([field, value]) => {
    if (['$and', '$or', '$nor'].includes(field)) {
      return [field, value.map((condition) => prefixMatchFields(condition, prefix))];
    }
    return [field.startsWith('$') ? field : `${prefix}${field}`, value];
  }));
}

export function isCashInvoice(invoice) {
  return Boolean(invoice)
    && !EXCLUDED_INVOICE_TYPES.includes(String(invoice.invoiceType || 'regular'))
    && normalizePaymentMethod(invoice.paymentMethod) === 'cash';
}

function finiteAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
}

export function toCashInvoiceRow(invoice, dealer = {}) {
  if (!isCashInvoice(invoice)) return null;
  const sales = Math.max(0, finiteAmount(invoice.totalAmount) || finiteAmount(invoice.grandTotal));
  const received = Math.max(0, finiteAmount(invoice.paidAmount));
  const netPayable = finiteAmount(invoice.netPayable)
    || sales + finiteAmount(invoice.previousDue);
  const officerId = invoice.assignedOfficerId
    || invoice.officerId
    || invoice.salesOfficerId
    || invoice.officerUserId
    || invoice.userId
    || invoice.employeeId
    || invoice.soId
    || invoice.asmId
    || invoice.rsmId
    || dealer.assignedOfficerId
    || dealer.officerId
    || dealer.salesOfficerId
    || dealer.officerUserId
    || dealer.soId
    || dealer.asmId
    || dealer.rsmId
    || '';
  const officerCode = invoice.assignedOfficerCode
    || invoice.officerCode
    || invoice.soCode
    || invoice.asmCode
    || invoice.rsmCode
    || dealer.assignedOfficerCode
    || dealer.officerCode
    || dealer.soCode
    || dealer.asmCode
    || dealer.rsmCode
    || '';
  const officerName = invoice.assignedOfficerName
    || invoice.officerName
    || dealer.assignedOfficerName
    || dealer.officerName
    || '';

  return {
    id: String(invoice.id || invoice.invoiceNo || ''),
    invoiceNumber: String(invoice.invoiceNo || invoice.id || ''),
    date: String(invoice.date || ''),
    session: String(invoice.session || ''),
    depotId: String(invoice.depotId || DEFAULT_DEPOT_ID),
    officerId: String(officerId),
    officerCode: String(officerCode),
    officerName: String(officerName),
    dealerName: String(invoice.dealerName || dealer.shopName || dealer.code || ''),
    cashSales: roundCurrency(sales),
    received: roundCurrency(received),
    unpaidCashDue: roundCurrency(Math.max(0, netPayable - received)),
    items: Array.isArray(invoice.items)
      ? invoice.items.map((item) => ({
        productKey: String(item.productId || item.sku || item.productName || item.name || ''),
        productId: String(item.productId || ''),
        sku: String(item.sku || ''),
        productName: String(item.productName || item.name || item.sku || ''),
        quantity: finiteAmount(item.totalPieces || item.quantity || item.cartons),
        sales: roundCurrency(finiteAmount(item.netTotal) || finiteAmount(item.total))
      }))
      : []
  };
}

function getInvoicePeriodMatch(period, value, periodRange) {
  if (period === 'all') return {};
  if (period === 'session') return sessionPrimaryCondition(value);
  return dateRangeCondition('date', periodRange);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const user = await authorize(
    req,
    res,
    [...ADMIN_ROLES, ...HIERARCHY_ROLE_VALUES, LOGISTIC_OFFICER_ROLE]
  );
  if (!user) return;

  const requestedPeriod = String(req.query?.period || 'all');
  const requestedValue = String(req.query?.value || (requestedPeriod === 'all' ? 'ALL' : ''));
  const { period, value } = normalizeReportPeriod(requestedPeriod, requestedValue);
  const periodRange = getPeriodRange(
    period,
    value,
    String(req.query?.startSession || ''),
    String(req.query?.endSession || ''),
    String(req.query?.startDate || ''),
    String(req.query?.endDate || '')
  );
  if (!periodRange) return res.status(400).json({ error: 'রিপোর্টের সময়সীমা সঠিক নয়।' });

  const depotId = String(req.query?.depotId || DEFAULT_DEPOT_ID);
  if (!isValidDepotId(depotId)) {
    return res.status(400).json({ error: 'সঠিক ডিপো নির্বাচন করুন।' });
  }
  if (depotId === 'head-office' && !canAccessHeadOfficeStock(user.role)) {
    return res.status(403).json({ error: 'হেড অফিস রিপোর্ট দেখার অনুমতি নেই।' });
  }

  try {
    const scope = await resolveHierarchyScope(user);
    const scopedDealers = scope.global
      ? []
      : await Dealer.find(buildOfficerOwnerFilter(scope))
        .select('id')
        .lean();
    const dealerIds = scopedDealers.map((dealer) => String(dealer.id || '')).filter(Boolean);
    const ownerMatch = buildReportOwnerMatch(scope, dealerIds);
    const invoiceMatch = combineMatches(
      getInvoicePeriodMatch(period, value, periodRange),
      depotMatch(depotId),
      ownerMatch,
      invoiceValidityMatch()
    );
    const [typedInvoices, legacyRecords] = await Promise.all([
      Invoice.find(invoiceMatch).select(INVOICE_FIELDS).lean(),
      BusinessRecord.find({
        type: 'invoices',
        ...prefixMatchFields(invoiceMatch)
      }).select('data').lean()
    ]);

    const seenInvoiceIds = new Set(typedInvoices.flatMap((invoice) => (
      [invoice.id, invoice.invoiceNo].filter(Boolean).map(String)
    )));
    const invoices = [...typedInvoices];
    legacyRecords.forEach((record) => {
      const invoice = record.data;
      if (!invoice) return;
      const identities = [invoice.id, invoice.invoiceNo].filter(Boolean).map(String);
      if (identities.some((identity) => seenInvoiceIds.has(identity))) return;
      identities.forEach((identity) => seenInvoiceIds.add(identity));
      invoices.push(invoice);
    });

    const invoiceDealerIds = [...new Set(invoices.map((invoice) => String(invoice.dealerId || '')).filter(Boolean))];
    const dealerMatch = invoiceDealerIds.length
      ? combineMatches(
        { id: { $in: invoiceDealerIds } },
        scope.global ? {} : buildOfficerOwnerFilter(scope)
      )
      : { _id: null };
    const dealerProfiles = invoiceDealerIds.length
      ? await Dealer.find(dealerMatch)
        .select('id code shopName officerId assignedOfficerId salesOfficerId officerUserId officerCode assignedOfficerCode soId soCode asmId asmCode rsmId rsmCode officerName assignedOfficerName')
        .lean()
      : [];
    const dealerById = new Map(dealerProfiles.map((dealer) => [String(dealer.id), dealer]));
    const cashInvoices = invoices
      .map((invoice) => toCashInvoiceRow(
        invoice,
        dealerById.get(String(invoice.dealerId || '')) || {}
      ))
      .filter(Boolean)
      .sort((left, right) => (
        right.date.localeCompare(left.date)
        || right.invoiceNumber.localeCompare(left.invoiceNumber)
      ));

    return res.status(200).json({ period, value, depotId, invoices: cashInvoices });
  } catch (error) {
    console.error('Cash dashboard invoice filtering failed:', error);
    return res.status(500).json({ error: 'ক্যাশ ড্যাশবোর্ডের তথ্য তৈরি করা যায়নি।' });
  }
}
