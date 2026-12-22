import dbConnect from '../lib/mongodb.js';
import { BusinessRecord, Dealer, Invoice, Order, Payment, SalesOfficer, User } from '../lib/models.js';
import { authorize } from '../lib/auth.js';
import { normalizeOfficerCode } from '../shared/codes.js';
import { getOfficerSalesTarget } from '../shared/officerSalesTargets.js';
import {
  FARE_AMOUNT_FIELDS,
  LC_AMOUNT_FIELDS,
  LEGACY_PAYMENT_RECORD_TYPES,
  OFFICE_PAYMENT_AMOUNT_FIELDS,
  SALARY_AMOUNT_FIELDS,
  getPaymentAmount,
  getPaymentRecordTypeValue,
  getPaymentTypeAliases,
  getPaymentTransactionKeys,
  deduplicatePayments,
  canonicalizePaymentType,
  PAYMENT_TYPE_FIELDS,
  PAYMENT_TYPES,
  normalizePaymentMethod,
  resolvePaymentRecordType
} from '../shared/paymentMethods.js';
import {
  dateRangeCondition,
  parseReportMonth,
  parseSessionDateRange,
  sessionPrimaryCondition,
  sessionsMatch
} from '../shared/reportDateFilters.js';
import {
  getInvoiceSessionForDate,
  INVOICE_SESSIONS,
  LEGACY_INVOICE_SESSION,
  normalizeSessionText
} from '../shared/sessions.js';
import {
  ACTIVE_USER_STATUS_REGEX,
  ADMIN_ROLES,
  ASM_ROLE,
  HIERARCHY_ROLE_REGEX,
  HIERARCHY_ROLE_VALUES,
  LOGISTIC_OFFICER_ROLE,
  LOGISTIC_OFFICER_ROLE_ALIASES,
  isLogisticOfficerRole,
  normalizeRole,
  RSM_ROLE
} from '../shared/roles.js';
import { resolveHierarchyScope } from '../lib/hierarchy.js';
import {
  buildDealerOwnerFilter,
  buildOfficerOwnerFilter,
  buildReportOwnerMatch,
  getOfficerHierarchyMembers,
  matchesOfficerScope
} from '../shared/hierarchy.js';
import {
  isRemovedOfficerRosterEntry,
  mergeOfficerRecords,
  officerRecordsMatch
} from '../shared/officerIdentity.js';
import { getOfficerDirectoryRecords } from '../lib/officerDirectory.js';
import { getOfficerPreviousDueByDealer } from '../shared/officerLedger.js';
import {
  clearMatchingDealerDueFields,
  isLionTradersStaleDue
} from '../shared/staleDealerDues.js';
import {
  canAccessHeadOfficeStock,
  DEFAULT_DEPOT_ID,
  getDepotRecordFilter,
  getLogisticOfficerDepotId,
  isValidDepotId
} from '../shared/depots.js';
import {
  INVOICE_CANCELLATION_DATES,
  INVOICE_CANCELLATION_FLAGS,
  getChallanCountExpressions
} from '../shared/salesChallans.js';

export { buildReportOwnerMatch };

const DAMAGE_TYPES = ['factory_damage', 'depot_factory_return'];
const EXPENSE_FIELDS = {
  office_payment: 'officePayment',
  salary: 'salary',
  vehicle_rent: 'fare',
  lc_commission: 'lc'
};
function isAllSelection(value) {
  return ['all', 'all sessions', 'all months', 'সকল সেশন', 'সকল মাস', 'সকল সেশন / সকল মাস']
    .includes(String(value || '').trim().toLocaleLowerCase());
}

export function normalizeReportPeriod(period, value) {
  const resolvedPeriod = ['session', 'month'].includes(period) && isAllSelection(value)
    ? 'all'
    : period;
  return {
    period: resolvedPeriod,
    value: resolvedPeriod === 'all' ? 'ALL' : value
  };
}

function invoiceValidityCondition() {
  return {
    $and: [
      { status: { $not: /cancel|void|delete|বাতিল/i } },
      { invoiceStatus: { $not: /cancel|void|delete|বাতিল/i } },
      ...INVOICE_CANCELLATION_FLAGS.map((field) => ({ [field]: { $ne: true } })),
      ...INVOICE_CANCELLATION_DATES.map((field) => ({ [field]: { $in: [null, ''] } }))
    ]
  };
}

async function settleReportSources(sources) {
  const results = await Promise.allSettled(sources.map(([, query]) => query));
  const values = {};
  const warnings = [];
  results.forEach((result, index) => {
    const [name] = sources[index];
    if (result.status === 'fulfilled') {
      values[name] = result.value;
      return;
    }
    console.error(`Dashboard report ${name} source failed:`, result.reason);
    warnings.push(name);
    values[name] = [];
  });
  return { values, warnings };
}

export function getPeriodRange(period, value, startSession, endSession, startDate, endDate) {
  if (period === 'all') return { start: '0001-01-01', end: '9999-12-31' };
  if (period === 'month') return parseReportMonth(value);
  if (period === 'session') return parseSessionDateRange(value);
  if (period === 'session-range') {
    const start = parseSessionDateRange(startSession)?.start;
    const endRange = parseSessionDateRange(endSession);
    if (!start || !endRange) return null;
    if (start >= endRange.end) return null;
    return { start, end: endRange.end };
  }
  if (period === 'date-range') {
    const validDate = (date) => /^\d{4}-\d{2}-\d{2}$/.test(date)
      && !Number.isNaN(new Date(`${date}T00:00:00.000Z`).valueOf())
      && new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10) === date;
    if (!validDate(startDate) || !validDate(endDate) || startDate > endDate) return null;
    const nextDay = new Date(`${endDate}T00:00:00.000Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    return { start: startDate, end: nextDay.toISOString().slice(0, 10) };
  }
  if (period === 'year' && /^20\d{2}$/.test(value)) {
    return { start: `${value}-01-01`, end: `${Number(value) + 1}-01-01` };
  }
  return null;
}

export function getLegacyPaymentFilter(period, periodRange, depotId = '') {
  const filter = { type: { $in: LEGACY_PAYMENT_RECORD_TYPES } };
  if (depotId) {
    filter.$and = [depotId === DEFAULT_DEPOT_ID
      ? {
        $or: [
          { 'data.depotId': depotId },
          { 'data.depotId': { $exists: false } },
          { 'data.depotId': null },
          { 'data.depotId': '' }
        ]
      }
      : { 'data.depotId': depotId }];
  }
  if (['month', 'year', 'date-range'].includes(period)) {
    const dateFilter = dateRangeCondition('data.date', periodRange);
    if (dateFilter && filter.$and) filter.$and.push(dateFilter);
    else if (dateFilter) Object.assign(filter, dateFilter);
  }
  return filter;
}

export function orderMatchesPeriod(order, period, value, periodRange) {
  if (period === 'all') return true;
  const session = normalizeSessionText(order?.session);
  if (period === 'session' && session) return sessionsMatch(session, value);
  const sessionRange = session ? parseSessionDateRange(session) : null;
  if (period === 'session-range' && session) {
    return Boolean(
      sessionRange
      && sessionRange.start >= periodRange.start
      && sessionRange.end <= periodRange.end
    );
  }
  const date = String(order?.date || sessionRange?.start || '');
  return Boolean(date && date >= periodRange.start && date < periodRange.end);
}

export function priorSessionCondition(value) {
  const selectedRange = parseSessionDateRange(value);
  if (!selectedRange) return null;
  const priorSessions = INVOICE_SESSIONS.filter((session) => {
    const range = parseSessionDateRange(session);
    return range && range.end <= selectedRange.start;
  });
  const priorSessionAliases = priorSessions.flatMap((session) => {
    const range = parseSessionDateRange(session);
    const year = range.start.slice(0, 4);
    const aliases = range.start.endsWith('-01-01')
      ? [`January-June ${year}`, `January - June ${year}`]
      : [`July-December ${year}`, `July - December ${year}`];
    return [session, ...aliases];
  });
  return {
    $or: [
      { session: { $in: [...new Set(priorSessionAliases)] } },
      {
        $and: [
          { session: { $in: ['', null, LEGACY_INVOICE_SESSION] } },
          { date: { $lt: selectedRange.start } }
        ]
      }
    ]
  };
}

function reportOwnerField(field, dealerFields) {
  const dealerValue = dealerFields.reduceRight(
    (value, dealerField) => ({
      $cond: [
        { $ne: [{ $ifNull: [`$dealerProfile.${dealerField}`, ''] }, ''] },
        `$dealerProfile.${dealerField}`,
        value
      ]
    }),
    ''
  );
  const strongFields = field === 'officerId'
    ? ['officerId', 'userId', 'officerUserId', 'employeeId']
    : [field];
  const weakFields = field === 'officerId'
    ? ['createdBy']
    : field === 'officerName'
      ? ['name']
      : [];
  const fieldValue = (fields) => fields.reduceRight(
    (value, directField) => ({
      $cond: [
        { $ne: [{ $ifNull: [`$${directField}`, ''] }, ''] },
        `$${directField}`,
        value
      ]
    }),
    ''
  );
  const strongValue = fieldValue(strongFields);
  const weakValue = fieldValue(weakFields);
  return {
    $cond: [
      { $ne: [strongValue, ''] },
      strongValue,
      {
        $cond: [
          { $ne: [dealerValue, ''] },
          dealerValue,
          weakValue
        ]
      },
    ]
  };
}

export function invoicePipeline(match, { openingBalance = false } = {}) {
  const paidAmount = {
    $convert: {
      input: '$paidAmount',
      to: 'double',
      onError: 0,
      onNull: 0
    }
  };
  const paymentMethod = {
    $toLower: {
      $trim: {
        input: {
          $convert: {
            input: { $ifNull: ['$paymentMethod', 'cash'] },
            to: 'string',
            onError: 'cash',
            onNull: 'cash'
          }
        }
      }
    }
  };
  const isNonCashPaymentMethod = {
    $or: [
      { $eq: [paymentMethod, 'credit'] },
      { $regexMatch: { input: paymentMethod, regex: 'ক্রেডিট' } },
      { $eq: [paymentMethod, 'mobile_banking'] },
      { $regexMatch: { input: paymentMethod, regex: 'মোবাইল|বিকাশ' } },
      { $eq: [paymentMethod, 'bank'] },
      { $regexMatch: { input: paymentMethod, regex: 'ব্যাংক' } }
    ]
  };
  return [
    {
      $match: {
        $and: [
          match,
          { invoiceType: { $nin: DAMAGE_TYPES } },
          invoiceValidityCondition()
        ]
      }
    },
    {
      $lookup: {
        from: Dealer.collection.name,
        localField: 'dealerId',
        foreignField: 'id',
        as: 'dealerProfile'
      }
    },
    { $set: { dealerProfile: { $first: '$dealerProfile' } } },
    {
      $set: {
        reportAmount: {
          $abs: {
            $cond: [
              { $ne: [{ $ifNull: ['$totalAmount', 0] }, 0] },
              '$totalAmount',
              { $ifNull: ['$grandTotal', '$totalAmount'] }
            ]
          }
        },
        reportOfficerId: reportOwnerField(
          'officerId',
          ['assignedOfficerId', 'officerId', 'salesOfficerId', 'officerUserId', 'soId', 'asmId', 'rsmId']
        ),
        reportOfficerCode: reportOwnerField(
          'officerCode',
          ['assignedOfficerCode', 'officerCode', 'soCode', 'asmCode', 'rsmCode']
        ),
        reportOfficerName: reportOwnerField('officerName', ['assignedOfficerName', 'officerName'])
      }
    },
    { $sort: { date: 1, createdAt: 1 } },
    {
      $group: {
        _id: {
          officerId: '$reportOfficerId',
          officerCode: '$reportOfficerCode',
          officerName: '$reportOfficerName',
          dealerId: '$dealerId',
          dealerCode: '$dealerCode',
          dealerName: {
            $cond: [
              { $ne: [{ $ifNull: ['$dealerName', ''] }, ''] },
              '$dealerName',
              '$dealerProfile.shopName'
            ]
          },
          mobileNo: {
            $cond: [
              { $ne: [{ $ifNull: ['$dealerPhone', ''] }, ''] },
              '$dealerPhone',
              { $ifNull: ['$dealerProfile.phone', '$dealerProfile.mobile'] }
            ]
          },
          openingDue: {
            $ifNull: [
              openingBalance ? '$dealerProfile.openingDue' : '$dealerProfile.lastSessionDue',
              openingBalance ? '$dealerProfile.lastSessionDue' : '$dealerProfile.openingDue'
            ]
          }
        },
        salesAmount: {
          $sum: { $cond: [{ $eq: ['$invoiceType', 'dealer_return'] }, 0, '$reportAmount'] }
        },
        returnAmount: {
          $sum: { $cond: [{ $eq: ['$invoiceType', 'dealer_return'] }, '$reportAmount', 0] }
        },
        invoicePaid: {
          $sum: { $cond: [{ $eq: ['$invoiceType', 'dealer_return'] }, 0, { $ifNull: ['$paidAmount', 0] }] }
        },
        cashAmount: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $ne: ['$invoiceType', 'dealer_return'] },
                  { $not: [isNonCashPaymentMethod] }
                ]
              },
              paidAmount,
              0
            ]
          }
        },
        nonCashAmount: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $ne: ['$invoiceType', 'dealer_return'] },
                  isNonCashPaymentMethod
                ]
              },
              paidAmount,
              0
            ]
          }
        },
        ...getChallanCountExpressions(),
        recordedPreviousDue: { $first: { $ifNull: ['$previousDue', 0] } }
      }
    }
  ];
}

function prefixMatchFields(match, prefix = 'data.') {
  return Object.fromEntries(Object.entries(match).map(([field, value]) => {
    if (['$and', '$or', '$nor'].includes(field)) {
      return [field, value.map((condition) => prefixMatchFields(condition, prefix))];
    }
    return [field.startsWith('$') ? field : `${prefix}${field}`, value];
  }));
}

export function legacyInvoicePipeline(match, options = {}, excludedInvoiceIds = []) {
  const excluded = excludedInvoiceIds.length
    ? {
        $nor: [
          { 'data.id': { $in: excludedInvoiceIds } },
          { 'data.invoiceNo': { $in: excludedInvoiceIds } }
        ]
      }
    : {};
  return [
    {
      $match: {
        type: 'invoices',
        ...prefixMatchFields(match),
        ...excluded
      }
    },
    { $replaceRoot: { newRoot: '$data' } },
    ...invoicePipeline(match, options)
  ];
}

export function getActivityRoster(rows) {
  return rows.map((row) => {
    const owner = row._id || row;
    return {
      id: String(owner.officerId || ''),
      officerId: String(owner.officerId || ''),
      code: normalizeOfficerCode(owner.officerCode),
      officerCode: String(owner.officerCode || ''),
      name: String(owner.officerName || ''),
      officerName: String(owner.officerName || '')
    };
  });
}

export function paymentPipeline(match) {
  const directMatch = { ...match };
  const matchConditions = Array.isArray(directMatch.$and) ? directMatch.$and : [];
  delete directMatch.$and;
  const normalizeTypeField = (field) => ({
    $toLower: {
      $trim: {
        input: {
          $regexReplace: {
            input: {
              $regexReplace: {
                input: {
                  $regexReplace: {
                    input: {
                      $convert: {
                        input: `$${field}`,
                        to: 'string',
                        onError: '',
                        onNull: ''
                      }
                    },
                    regex: '[._-]+',
                    replacement: ' '
                  }
                },
                regex: '\\s*/\\s*',
                replacement: '/'
              }
            },
            regex: '\\s+',
            replacement: ' '
          }
        }
      }
    }
  });
  const paymentTypeBranches = PAYMENT_TYPE_FIELDS.flatMap((field) => (
    PAYMENT_TYPES.map((type) => ({
      case: { $in: [normalizeTypeField(field), getPaymentTypeAliases(type.value)] },
      then: type.value
    }))
  ));
  const numericExpression = (input) => ({
    $convert: {
      input,
      to: 'double',
      onError: 0,
      onNull: 0
    }
  });
  const choosePositiveAmount = (first, second) => ({
    $cond: [
      { $gt: [numericExpression(first), 0] },
      numericExpression(first),
      numericExpression(second)
    ]
  });
  const namedFieldsAmount = (fields) => fields.reduceRight(
    (value, field) => choosePositiveAmount(
      `$${field}`,
      choosePositiveAmount(`$paymentAndExpense.${field}`, value)
    ),
    0
  );
  const blankCategoryFields = PAYMENT_TYPE_FIELDS
    .filter((field) => field !== 'type')
    .map((field) => ({ $eq: [normalizeTypeField(field), ''] }));
  const namedExpenseBranches = [
    ['office_payment', OFFICE_PAYMENT_AMOUNT_FIELDS],
    ['salary', SALARY_AMOUNT_FIELDS],
    ['vehicle_rent', FARE_AMOUNT_FIELDS],
    ['lc_commission', LC_AMOUNT_FIELDS]
  ].map(([type, fields]) => ({
    case: {
      $gt: [namedFieldsAmount(fields), 0]
    },
    then: type
  }));
  const resolvedRawPaymentType = {
    $switch: {
      branches: [...paymentTypeBranches, ...namedExpenseBranches],
      default: {
        $cond: [
          { $and: blankCategoryFields },
          'dealer_collection',
          ''
        ]
      }
    }
  };
  const resolvedPaymentType = {
    $let: {
      vars: { paymentType: resolvedRawPaymentType },
      in: {
        $cond: [
          { $eq: ['$$paymentType', 'dealer_collection'] },
          'office_payment',
          '$$paymentType'
        ]
      }
    }
  };
  const amountFieldExpression = (field) => {
    const fields = field === 'officePayment'
      ? OFFICE_PAYMENT_AMOUNT_FIELDS
      : field === 'fare'
        ? FARE_AMOUNT_FIELDS
        : field === 'lc'
          ? LC_AMOUNT_FIELDS
          : field === 'salary'
            ? SALARY_AMOUNT_FIELDS
            : [field];
    return namedFieldsAmount(fields);
  };
  const amountExpression = (field) => ({
    $cond: [
      { $gt: [numericExpression('$amount'), 0] },
      numericExpression('$amount'),
      choosePositiveAmount('$totalAmount', amountFieldExpression(field))
    ]
  });
  const standardAmount = amountExpression('totalAmount');
  const reportAmount = {
    $switch: {
      branches: [
        { case: { $eq: ['$resolvedPaymentType', 'office_payment'] }, then: amountExpression('officePayment') },
        { case: { $eq: ['$resolvedPaymentType', 'salary'] }, then: amountExpression('salary') },
        { case: { $eq: ['$resolvedPaymentType', 'vehicle_rent'] }, then: amountExpression('fare') },
        { case: { $eq: ['$resolvedPaymentType', 'lc_commission'] }, then: amountExpression('lc') }
      ],
      default: standardAmount
    }
  };
  const transactionLink = {
    $switch: {
      branches: [
        { case: { $ne: [{ $ifNull: ['$sourceInvoiceId', ''] }, ''] }, then: '$sourceInvoiceId' },
        { case: { $ne: [{ $ifNull: ['$approvalRequestId', ''] }, ''] }, then: '$approvalRequestId' },
        { case: { $ne: [{ $ifNull: ['$approvalId', ''] }, ''] }, then: '$approvalId' },
        {
          case: {
            $and: [
              { $ne: [{ $ifNull: ['$reference', ''] }, ''] },
              { $not: [{ $in: [{ $toLower: { $ifNull: ['$reference', ''] } }, ['নগদ রসিদ', 'জমার রশিদ', 'cash receipt', 'receipt']] }] }
            ]
          },
          then: '$reference'
        }
      ],
      default: { $toString: '$_id' }
    }
  };
  const paymentDedupeKey = {
    $concat: [
      transactionLink,
      '|', { $ifNull: ['$date', ''] },
      '|', { $ifNull: ['$dealerId', ''] },
      '|', '$resolvedPaymentType',
      '|', { $toString: '$reportAmount' }
    ]
  };
  return [
    {
      $match: {
        ...directMatch,
        $and: [
          ...matchConditions,
          {
            $or: [
              { sourceInvoiceId: { $exists: false } },
              { sourceInvoiceId: '' },
              { sourceInvoiceId: null }
            ]
          },
          { reference: { $not: /(?:invoice|চালান)\s*#/i } }
        ]
      }
    },
    {
      $lookup: {
        from: Dealer.collection.name,
        localField: 'dealerId',
        foreignField: 'id',
        as: 'dealerProfile'
      }
    },
    { $set: { dealerProfile: { $first: '$dealerProfile' } } },
    {
      $set: {
        resolvedPaymentType,
        reportOfficerId: reportOwnerField(
          'officerId',
          ['assignedOfficerId', 'officerId', 'salesOfficerId', 'officerUserId', 'employeeId', 'soId', 'asmId', 'rsmId']
        ),
        reportOfficerCode: reportOwnerField(
          'officerCode',
          ['assignedOfficerCode', 'officerCode', 'soCode', 'asmCode', 'rsmCode']
        ),
        reportOfficerName: reportOwnerField('officerName', ['assignedOfficerName', 'officerName', 'name'])
      }
    },
    { $set: { reportAmount } },
    { $set: { paymentDedupeKey } },
    { $group: { _id: '$paymentDedupeKey', payment: { $first: '$$ROOT' } } },
    { $replaceRoot: { newRoot: '$payment' } },
    {
      $group: {
        _id: {
          officerId: '$reportOfficerId',
          officerCode: '$reportOfficerCode',
          officerName: '$reportOfficerName',
          dealerId: '$dealerId',
          dealerName: {
            $cond: [
              { $ne: [{ $ifNull: ['$dealerName', ''] }, ''] },
              '$dealerName',
              '$dealerProfile.shopName'
            ]
          },
          mobileNo: {
            $cond: [
              { $ne: [{ $ifNull: ['$dealerPhone', ''] }, ''] },
              '$dealerPhone',
              { $ifNull: ['$dealerProfile.phone', '$dealerProfile.mobile'] }
            ]
          },
          openingDue: {
            $ifNull: ['$dealerProfile.lastSessionDue', '$dealerProfile.openingDue']
          }
        },
        officePayment: {
          $sum: {
            $cond: [
              { $in: ['$resolvedPaymentType', ['dealer_collection', 'office_payment']] },
              '$reportAmount',
              0
            ]
          }
        },
        salary: {
          $sum: {
            $cond: [
              { $eq: ['$resolvedPaymentType', 'salary'] },
              '$reportAmount',
              0
            ]
          }
        },
        fare: {
          $sum: {
            $cond: [
              { $eq: ['$resolvedPaymentType', 'vehicle_rent'] },
              '$reportAmount',
              0
            ]
          }
        },
        lc: {
          $sum: {
            $cond: [
              { $eq: ['$resolvedPaymentType', 'lc_commission'] },
              '$reportAmount',
              0
            ]
          }
        }
      }
    }
  ];
}

function officerMatches(row, officer) {
  return officerRecordsMatch(row, officer);
}

function matchesHierarchyUser(officer, entry) {
  return officerRecordsMatch(officer, {
    ...entry,
    hierarchyUserId: entry._id || entry.id
  });
}

export function filterDashboardOfficerRows(rows, officerFilter, hierarchyUsers = []) {
  if (!officerFilter) return rows;
  const selectedUser = hierarchyUsers.find((entry) => officerRecordsMatch(
    { officerId: officerFilter, officerCode: officerFilter },
    entry
  ));
  if (!selectedUser) {
    return rows.filter((row) => (
      row.officerId === officerFilter || row.officerCode === officerFilter
    ));
  }
  const selectedOfficers = getOfficerHierarchyMembers(selectedUser, hierarchyUsers);
  return rows.filter((row) => selectedOfficers.some((officer) => (
    officerRecordsMatch(row, {
      ...officer,
      hierarchyUserId: officer._id || officer.id || officer.userId
    })
  )));
}

export function addPaymentRows(groups, rows, { period, periodValue, periodRange, beforePeriod, scope }) {
  deduplicatePayments(rows).forEach((payment) => {
    const date = String(payment.date || '');
    const explicitSession = normalizeSessionText(payment.session);
    const periodDate = date || (
      period === 'session-range'
        ? parseSessionDateRange(explicitSession)?.start || ''
        : ''
    );
    if (period === 'all' && beforePeriod) return;
    if (period === 'session') {
      if (explicitSession) {
        if (beforePeriod) {
          const paymentSessionRange = parseSessionDateRange(explicitSession);
          if (!paymentSessionRange || paymentSessionRange.end > periodRange.start) return;
        } else if (!sessionsMatch(explicitSession, periodValue)) {
          return;
        }
      } else if (date && (beforePeriod
        ? date >= periodRange.start
        : date < periodRange.start || date >= periodRange.end)) {
        return;
      } else if (!date) {
        return;
      }
    } else if (period !== 'all') {
      if (!periodDate) return;
      if (beforePeriod
        ? periodDate >= periodRange.start
        : periodDate < periodRange.start || periodDate >= periodRange.end) return;
    }
    if (!matchesOfficerScope(payment, scope)) return;
    if (payment.sourceInvoiceId || /(?:invoice|চালান)\s*#/i.test(String(payment.reference || ''))) return;
    const owner = {
      officerId: payment.assignedOfficerId
        || payment.officerId
        || payment.salesOfficerId
        || payment.userId
        || payment.officerUserId
        || payment.employeeId
        || payment.soId
        || payment.asmId
        || payment.rsmId
        || payment.createdBy
        || '',
      officerCode: payment.assignedOfficerCode
        || payment.officerCode
        || payment.soCode
        || payment.asmCode
        || payment.rsmCode
        || '',
      officerName: payment.assignedOfficerName || payment.officerName || payment.name || ''
    };
    const dealerKey = payment.dealerId || payment.dealerName || payment.dealerPhone || '';
    const key = `${owner.officerId}|${normalizeOfficerCode(owner.officerCode)}|${owner.officerName}|${dealerKey}`;
    const group = groups.get(key) || {
      _id: {
        ...owner,
        dealerId: payment.dealerId || '',
        dealerName: payment.dealerName || '',
        mobileNo: payment.dealerPhone || '',
        openingDue: payment.openingDue
      },
      officePayment: 0,
      salary: 0,
      fare: 0,
      lc: 0,
      cashAmount: 0,
      nonCashAmount: 0
    };
    const type = resolvePaymentRecordType(payment)
      || (!getPaymentRecordTypeValue(payment) ? 'dealer_collection' : '');
    const typeField = EXPENSE_FIELDS[canonicalizePaymentType(type)];
    const amount = getPaymentAmount(payment);
    if (typeField) group[typeField] += amount;
    if (normalizePaymentMethod(payment.paymentMethod) === 'cash') {
      group.cashAmount += amount;
    } else {
      group.nonCashAmount += amount;
    }
    groups.set(key, group);
  });
}

function roundAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount) : 0;
}

function combineMatches(...matches) {
  const filters = matches.filter((match) => match && Object.keys(match).length);
  if (!filters.length) return {};
  return filters.length === 1 ? filters[0] : { $and: filters };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const user = await authorize(
    req,
    res,
    [...ADMIN_ROLES, ...HIERARCHY_ROLE_VALUES]
  );
  if (!user) return;

  const requestedPeriod = String(req.query?.period || 'all');
  const depotId = isLogisticOfficerRole(user.role)
    ? getLogisticOfficerDepotId(user)
    : String(req.query?.depotId || DEFAULT_DEPOT_ID);
  if (!isValidDepotId(depotId)) return res.status(400).json({ error: 'সঠিক ডিপো নির্বাচন করুন।' });
  if (depotId === 'head-office' && !canAccessHeadOfficeStock(user.role)) {
    return res.status(403).json({ error: 'হেড অফিস রিপোর্ট দেখার অনুমতি নেই।' });
  }
  const requestedValue = String(req.query?.sessionCode || req.query?.value || (requestedPeriod === 'all' ? 'ALL' : ''));
  const { period, value } = normalizeReportPeriod(requestedPeriod, requestedValue);
  const periodRange = getPeriodRange(
    period,
    value,
    String(req.query?.startSessionCode || req.query?.startSession || ''),
    String(req.query?.endSessionCode || req.query?.endSession || ''),
    String(req.query?.startDate || ''),
    String(req.query?.endDate || '')
  );
  if (!periodRange) return res.status(400).json({ error: 'রিপোর্টের সময়সীমা সঠিক নয়।' });

  try {
    const scope = await resolveHierarchyScope(user);
    const dealerSource = await settleReportSources([[
      'dealerRecords',
      Dealer.find(combineMatches(
        scope.global ? {} : buildDealerOwnerFilter(scope),
        isLogisticOfficerRole(user.role) ? getDepotRecordFilter(depotId) : {}
      ))
        .select('id code shopName phone mobile officerId assignedOfficerId officerCode assignedOfficerCode officerName assignedOfficerName salesOfficerId officerUserId soId soCode asmId asmCode rsmId rsmCode openingDue lastSessionDue previousDue previousDueDate previousDueSession previousDueOfficerId previousDueHistory')
        .lean()
    ]]);
    const scopedDealers = dealerSource.values.dealerRecords;
    const reportDealers = scopedDealers.map((dealer) => ({
      ...dealer,
      ...clearMatchingDealerDueFields(dealer, 215322).patch,
      officerId: dealer.assignedOfficerId
        || dealer.officerId
        || dealer.salesOfficerId
        || dealer.officerUserId
        || dealer.soId
        || dealer.asmId
        || dealer.rsmId
        || '',
      officerCode: dealer.assignedOfficerCode
        || dealer.officerCode
        || dealer.soCode
        || dealer.asmCode
        || dealer.rsmCode
        || ''
    }));
    const dealerById = new Map(reportDealers.map((dealer) => [
      String(dealer.id || ''),
      dealer
    ]));
    const addDealerOfficer = (record) => {
      const dealer = dealerById.get(String(record.dealerId || ''));
      const withDealerProfile = dealer ? {
        ...record,
        dealerName: record.dealerName || dealer.shopName || dealer.code || '',
        dealerPhone: record.dealerPhone || dealer.phone || dealer.mobile || '',
        openingDue: record.openingDue
          ?? dealer.lastSessionDue
          ?? dealer.openingDue
          ?? 0
      } : record;
      const ownerFields = [
        record.assignedOfficerId,
        record.officerId,
        record.salesOfficerId,
        record.officerUserId,
        record.userId,
        record.employeeId,
        record.soId,
        record.asmId,
        record.rsmId,
        record.createdBy,
        record.assignedOfficerCode,
        record.officerCode,
        record.soCode,
        record.asmCode,
        record.rsmCode,
        record.assignedOfficerName,
        record.officerName,
        record.name
      ];
      if (ownerFields.some(Boolean)) return withDealerProfile;
      return dealer ? {
        ...withDealerProfile,
        officerId: String(dealer.officerId || ''),
        officerCode: String(dealer.officerCode || ''),
        officerName: String(dealer.assignedOfficerName || dealer.officerName || '')
      } : withDealerProfile;
    };
    const scopedDealerIds = scopedDealers.map((dealer) => String(dealer.id || '')).filter(Boolean);
    const ownerMatch = buildOfficerOwnerFilter(scope);
    const reportOwnerMatch = combineMatches(
      buildReportOwnerMatch(scope, scopedDealerIds),
      depotId === DEFAULT_DEPOT_ID
        ? {
          $or: [
            { depotId },
            { depotId: { $exists: false } },
            { depotId: null },
            { depotId: '' }
          ]
        }
        : { depotId }
    );
    const asmFilter = String(req.query?.asm || '');
    const selectedAsm = asmFilter
      ? normalizeRole(user.role) === RSM_ROLE
        ? scope.users.find((entry) => (
          normalizeRole(entry.role) === ASM_ROLE && String(entry._id || entry.id) === asmFilter
        ))
        : null
      : null;
    if (asmFilter && !selectedAsm) {
      return res.status(403).json({ error: 'নির্বাচিত ASM আপনার অনুমোদিত অধীনস্থ নন।' });
    }
    const hierarchyUsers = selectedAsm
      ? scope.users.filter((entry) => (
        String(entry._id || entry.id) === asmFilter || String(entry.asmId || '') === asmFilter
      ))
      : scope.users;
    const userRosterQuery = scope.global
      ? User.find(combineMatches({
          $or: [
            { role: { $regex: HIERARCHY_ROLE_REGEX } },
            { role: { $in: [LOGISTIC_OFFICER_ROLE, ...LOGISTIC_OFFICER_ROLE_ALIASES] } }
          ],
          status: { $regex: ACTIVE_USER_STATUS_REGEX }
        }, isLogisticOfficerRole(user.role) ? getDepotRecordFilter(depotId) : {}))
        .select('_id id userId name role officerId officerCode phone territory asmId rsmId depotId assignedDepotId primaryDepotId logisticDepotId depotIds depot').lean()
      : Promise.resolve(scope.users);
    const periodMatch = period === 'all'
      ? reportOwnerMatch
      : combineMatches(
        period === 'session'
          ? sessionPrimaryCondition(value)
          : dateRangeCondition('date', periodRange),
        reportOwnerMatch
      );
    const priorMatch = period === 'all' ? { _id: null } : {
      $and: [
        depotId === DEFAULT_DEPOT_ID
          ? {
            $or: [
              { depotId },
              { depotId: { $exists: false } },
              { depotId: null },
              { depotId: '' }
            ]
          }
          : { depotId },
        period === 'session'
          ? priorSessionCondition(value)
          : { date: { $lt: periodRange.start } },
        buildReportOwnerMatch(scope, scopedDealerIds)
      ]
    };
    const { values: reportSources, warnings: sourceWarnings } = await settleReportSources([
      ['officerRecords', getOfficerDirectoryRecords()],
      ['salesOfficerRecords', SalesOfficer.find(ownerMatch).sort({ slNo: 1 }).lean()],
      ['periodInvoices', Invoice.aggregate(invoicePipeline(periodMatch, { openingBalance: period === 'all' }))],
      ['priorInvoices', Invoice.aggregate(invoicePipeline(priorMatch))],
      ['invoiceIdentities', Invoice.find({ $or: [periodMatch, priorMatch] }).select('id invoiceNo').lean()],
      ['typedPaymentRecords', Payment.find(reportOwnerMatch).lean()],
      ['orders', Order.find(reportOwnerMatch).lean()],
      ['legacyPaymentRecords', BusinessRecord.find(
        getLegacyPaymentFilter(period, periodRange, depotId)
      ).select('data').lean()],
      ['userRecords', userRosterQuery]
    ]);
    const officerRecords = reportSources.officerRecords;
    const salesOfficerRecords = reportSources.salesOfficerRecords;
    const normalizeAggregatedDealerDues = (rows) => rows.map((row) => {
      const dealerName = row._id?.dealerName;
      const openingDue = row._id?.openingDue;
      return {
        ...row,
        _id: {
          ...row._id,
          openingDue: isLionTradersStaleDue(dealerName, openingDue) ? 0 : openingDue
        },
        recordedPreviousDue: isLionTradersStaleDue(dealerName, row.recordedPreviousDue)
          ? 0
          : row.recordedPreviousDue
      };
    });
    const periodInvoices = normalizeAggregatedDealerDues(reportSources.periodInvoices);
    const priorInvoices = normalizeAggregatedDealerDues(reportSources.priorInvoices);
    const invoiceIdentities = reportSources.invoiceIdentities;
    const typedPayments = reportSources.typedPaymentRecords.map(addDealerOfficer);
    const reportOrders = reportSources.orders.map(addDealerOfficer)
      .filter((order) => orderMatchesPeriod(order, period, value, periodRange));
    const typedPaymentIds = typedPayments;
    const legacyRecords = reportSources.legacyPaymentRecords;
    const userRecords = reportSources.userRecords;
    const userRoster = userRecords.map((record) => ({
      ...record,
      role: normalizeRole(record.role)
    }));
    const excludedInvoiceIds = [...new Set(invoiceIdentities.flatMap((invoice) => (
      [invoice.id, invoice.invoiceNo].filter(Boolean).map(String)
    )))];
    const legacyInvoiceSources = sourceWarnings.includes('invoiceIdentities')
      ? { values: { legacyPeriodInvoices: [], legacyPriorInvoices: [] }, warnings: [] }
      : await settleReportSources([
          ['legacyPeriodInvoices', BusinessRecord.aggregate(legacyInvoicePipeline(
            periodMatch,
            { openingBalance: period === 'all' },
            excludedInvoiceIds
          ))],
          ['legacyPriorInvoices', period === 'all'
            ? Promise.resolve([])
            : BusinessRecord.aggregate(legacyInvoicePipeline(priorMatch, {}, excludedInvoiceIds))]
        ]);
    const reportWarnings = [
      ...dealerSource.warnings,
      ...sourceWarnings,
      ...legacyInvoiceSources.warnings
    ];
    const legacyPeriodInvoices = normalizeAggregatedDealerDues(
      legacyInvoiceSources.values.legacyPeriodInvoices
    );
    const legacyPriorInvoices = normalizeAggregatedDealerDues(
      legacyInvoiceSources.values.legacyPriorInvoices
    );
    periodInvoices.push(...legacyPeriodInvoices);
    priorInvoices.push(...legacyPriorInvoices);

    const typedPaymentIdSet = new Set(typedPaymentIds.map((payment) => String(payment.id)));
    const typedInvoiceSources = new Set(typedPayments.map((payment) => String(payment.sourceInvoiceId || '')).filter(Boolean));
    const typedPaymentKeys = new Set(typedPayments.flatMap(getPaymentTransactionKeys));
    const legacyPaymentIds = new Set(typedPaymentIdSet);
    const rawLegacyCandidates = legacyRecords.map((record) => record.data).filter((payment) => {
        if (!payment || (payment.id && legacyPaymentIds.has(String(payment.id)))) return false;
        if (payment.sourceInvoiceId && typedInvoiceSources.has(String(payment.sourceInvoiceId))) return false;
        if (payment.id) legacyPaymentIds.add(String(payment.id));
        return !getPaymentTransactionKeys(payment).some((key) => typedPaymentKeys.has(key));
      });
    const rawLegacyPayments = deduplicatePayments(rawLegacyCandidates);
    const legacyPayments = rawLegacyPayments.map(addDealerOfficer);
    const typedPeriodPaymentGroups = new Map();
    const typedPriorPaymentGroups = new Map();
    const periodPaymentGroups = new Map();
    const priorPaymentGroups = new Map();
    addPaymentRows(typedPeriodPaymentGroups, typedPayments, {
      period,
      periodValue: value,
      periodRange,
      beforePeriod: false,
      scope
    });
    addPaymentRows(typedPriorPaymentGroups, typedPayments, {
      period,
      periodValue: value,
      periodRange,
      beforePeriod: true,
      scope
    });
    addPaymentRows(periodPaymentGroups, legacyPayments, {
      period,
      periodValue: value,
      periodRange,
      beforePeriod: false,
      scope
    });
    addPaymentRows(priorPaymentGroups, legacyPayments, {
      period,
      periodValue: value,
      periodRange,
      beforePeriod: true,
      scope
    });
    const allPeriodPayments = normalizeAggregatedDealerDues([
      ...typedPeriodPaymentGroups.values(),
      ...periodPaymentGroups.values()
    ]);
    const allPriorPayments = normalizeAggregatedDealerDues([
      ...typedPriorPaymentGroups.values(),
      ...priorPaymentGroups.values()
    ]);
    const activityRoster = getActivityRoster([
      ...periodInvoices,
      ...priorInvoices,
      ...allPeriodPayments,
      ...allPriorPayments,
      ...reportOrders
    ]);
    const roster = mergeOfficerRecords([
      ...officerRecords,
      ...salesOfficerRecords,
      ...activityRoster.map((officer) => ({
        ...officer,
        ...(isLogisticOfficerRole(user.role) ? { depotId } : {})
      })),
      ...userRoster.map((entry) => ({
        id: String(entry.officerId || entry.id || entry.userId || entry._id || ''),
        userId: String(entry.userId || entry._id || entry.id || ''),
        hierarchyUserId: String(entry._id || entry.id || entry.userId || ''),
        officerId: String(entry.officerId || ''),
        code: normalizeOfficerCode(entry.officerCode),
        officerCode: entry.officerCode || '',
        name: entry.name || '',
        phone: entry.phone || '',
        territory: entry.territory || '',
        role: normalizeRole(entry.role),
        asmId: String(entry.asmId || ''),
        rsmId: String(entry.rsmId || ''),
        depotId: entry.depotId || '',
        assignedDepotId: entry.assignedDepotId || '',
        primaryDepotId: entry.primaryDepotId || '',
        logisticDepotId: entry.logisticDepotId || '',
        depotIds: Array.isArray(entry.depotIds) ? entry.depotIds : [],
        depot: entry.depot || ''
      }))
    ]);

    const filteredRoster = roster
      .filter((officer) => !isRemovedOfficerRosterEntry(officer))
      .filter((officer) => (
      (!isLogisticOfficerRole(user.role) || (
        !isLogisticOfficerRole(officer.role || officer.designation)
        && [
          officer.depotId,
          officer.assignedDepotId,
          officer.primaryDepotId,
          officer.logisticDepotId,
          ...(Array.isArray(officer.depotIds) ? officer.depotIds : []),
          typeof officer.depot === 'string' ? officer.depot : officer.depot?.id,
          officer.depot?.depotId
        ].some((value) => String(value || '').trim() === depotId)
      ))
      && matchesOfficerScope({
        officerId: officer.id || officer.officerId,
        officerCode: officer.code || officer.officerCode,
        officerName: officer.name || officer.officerName
      }, scope)
      && (!selectedAsm || hierarchyUsers.some((entry) => matchesHierarchyUser(officer, entry)))
      ));
    const rows = filteredRoster.map((officer, index) => {
      const periodOfficerInvoices = periodInvoices.filter((row) => officerMatches(row._id, officer));
      const priorOfficerInvoices = priorInvoices.filter((row) => officerMatches(row._id, officer));
      const periodOfficerPayments = allPeriodPayments.filter((row) => officerMatches(row._id, officer));
      const priorOfficerPayments = allPriorPayments.filter((row) => officerMatches(row._id, officer));
      const officerOrders = reportOrders.filter((order) => officerMatches(order, officer));
      const partyMap = new Map();
      const addInvoice = (row, isPrior) => {
        const dealer = row._id;
        const key = dealer.dealerId || dealer.dealerName || dealer.mobileNo || `${officer.id}-unknown`;
        const party = partyMap.get(key) || {
          dealerId: dealer.dealerId || '',
          dealerName: dealer.dealerName || dealer.dealerCode || 'নাম নেই',
          mobileNo: dealer.mobileNo || '',
          previousDue: roundAmount(dealer.openingDue ?? dealer.recordedPreviousDue),
          sales: 0,
          returns: 0,
          invoicePaid: 0,
          salesChallanCount: 0,
          returnChallanCount: 0,
          salary: 0,
          officePayment: 0,
          fare: 0,
          lc: 0
        };
        if (isPrior) {
          party.previousDue += roundAmount(row.salesAmount) - roundAmount(row.returnAmount)
            - roundAmount(row.invoicePaid);
        } else {
          party.sales += roundAmount(row.salesAmount);
          party.returns += roundAmount(row.returnAmount);
          party.invoicePaid += roundAmount(row.invoicePaid);
          party.salesChallanCount += roundAmount(row.salesChallanCount);
          party.returnChallanCount += roundAmount(row.returnChallanCount);
        }
        partyMap.set(key, party);
      };
      priorOfficerInvoices.forEach((row) => addInvoice(row, true));
      periodOfficerInvoices.forEach((row) => addInvoice(row, false));
      const expenses = { officePayment: 0, fare: 0, salary: 0, lc: 0 };
      const collectPayments = (paymentRows, isPrior) => paymentRows.forEach((row) => {
        const group = row._id;
        const dealerKey = group.dealerId || group.dealerName || group.mobileNo;
        if (dealerKey) {
          const party = partyMap.get(dealerKey) || {
            dealerId: group.dealerId || '',
            dealerName: group.dealerName || 'নাম নেই',
            mobileNo: group.mobileNo || '',
            previousDue: roundAmount(group.openingDue),
            sales: 0,
            returns: 0,
            invoicePaid: 0,
            salesChallanCount: 0,
            returnChallanCount: 0,
            salary: 0,
            officePayment: 0,
            fare: 0,
            lc: 0
          };
          if (isPrior) {
            party.previousDue -= roundAmount(row.officePayment)
              + roundAmount(row.salary)
              + roundAmount(row.fare)
              + roundAmount(row.lc);
          }
          else {
            party.officePayment += roundAmount(row.officePayment);
            party.salary += roundAmount(row.salary);
            party.fare += roundAmount(row.fare);
            party.lc += roundAmount(row.lc);
          }
          partyMap.set(dealerKey, party);
        }
        if (!isPrior) {
          expenses.officePayment += roundAmount(row.officePayment);
          expenses.fare += roundAmount(row.fare);
          expenses.salary += roundAmount(row.salary);
          expenses.lc += roundAmount(row.lc);
        }
      });
      collectPayments(priorOfficerPayments, true);
      collectPayments(periodOfficerPayments, false);

      const dueSession = period === 'session'
        ? value
        : period === 'session-range' || period === 'date-range'
          ? getInvoiceSessionForDate(periodRange.start)
          : period === 'year' ? `জানুয়ারি - জুন ${periodRange.start.slice(0, 4)}` : 'ALL';
      const dueByDealer = getOfficerPreviousDueByDealer(reportDealers, {
        officerIds: [
          officer.id,
          officer.officerId,
          officer.userId,
          officer.hierarchyUserId
        ].filter(Boolean),
        officerCode: officer.code || officer.officerCode,
        designation: officer.designation
      }, {
        session: dueSession,
        month: period === 'month' ? periodRange.start.slice(0, 7) : 'ALL',
        openingBalance: period === 'all'
      });
      dueByDealer.forEach((due, dealerId) => {
        const dealer = reportDealers.find((entry) => String(entry.id) === dealerId);
        const party = partyMap.get(dealerId) || {
          dealerId,
          dealerName: dealer?.shopName || dealer?.code || 'নাম নেই',
          mobileNo: dealer?.phone || dealer?.mobile || '',
          previousDue: 0,
          sales: 0,
          returns: 0,
          invoicePaid: 0,
          salesChallanCount: 0,
          returnChallanCount: 0,
          salary: 0,
          officePayment: 0,
          fare: 0,
          lc: 0
        };
        party.previousDue = roundAmount(due.amount);
        partyMap.set(dealerId, party);
      });

      const parties = [...partyMap.values()].map((party, partyIndex) => {
        const netSales = party.sales - party.returns;
        const expensesForParty = party.officePayment + party.salary + party.fare + party.lc;
        const actualReceived = party.invoicePaid + expensesForParty;
        const previousPlusNetSales = party.previousDue + netSales;
        const totalCollection = expensesForParty;
        return {
          ...party,
          invoiceCount: party.salesChallanCount,
          slNo: partyIndex + 1,
          sales: roundAmount(party.sales),
          returns: roundAmount(party.returns),
          netSales: roundAmount(netSales),
          actualReceived: roundAmount(actualReceived),
          previousPlusNetSales: roundAmount(previousPlusNetSales),
          totalCollection: roundAmount(totalCollection),
          dues: roundAmount(previousPlusNetSales - actualReceived),
          ledgerDues: roundAmount(previousPlusNetSales - totalCollection)
        };
      }).sort((left, right) => left.dealerName.localeCompare(right.dealerName));

      const salesAmount = parties.reduce((sum, party) => sum + party.sales, 0);
      const returnAmount = parties.reduce((sum, party) => sum + party.returns, 0);
      const totalNetSales = salesAmount - returnAmount;
      const derivedPreviousDue = parties.reduce((sum, party) => sum + party.previousDue, 0);
      const previousDue = derivedPreviousDue;
      const previousPlusNetSales = previousDue + totalNetSales;
      const totalExpenses = Object.values(expenses).reduce((sum, amount) => sum + amount, 0);
      const actualCollections = parties.reduce(
        (sum, party) => sum + party.invoicePaid,
        0
      );
      const totalReceivedAmount = roundAmount(totalExpenses + actualCollections);
      const cashAmount = roundAmount(
        periodOfficerInvoices.reduce((sum, row) => sum + roundAmount(row.cashAmount), 0)
        + periodOfficerPayments.reduce((sum, row) => sum + roundAmount(row.cashAmount), 0)
      );
      const nonCashAmount = roundAmount(
        periodOfficerInvoices.reduce((sum, row) => sum + roundAmount(row.nonCashAmount), 0)
        + periodOfficerPayments.reduce((sum, row) => sum + roundAmount(row.nonCashAmount), 0)
      );
      const session = period === 'session'
        ? value
        : period === 'month'
          ? getInvoiceSessionForDate(periodRange.start)
          : period === 'year' ? `জানুয়ারি - জুন ${value}` : '';
      const allTargets = getOfficerSalesTarget(officer, 'ALL');
      const sessionTarget = period === 'all'
        ? allTargets
        : period === 'session-range' || period === 'date-range'
        ? INVOICE_SESSIONS.filter((entry) => {
            const range = parseSessionDateRange(entry);
            return Boolean(range && range.start >= periodRange.start && range.end <= periodRange.end);
          }).reduce((sum, entry) => sum + getOfficerSalesTarget(officer, entry), 0)
        : session ? getOfficerSalesTarget(officer, session) : 0;
      const targetYear = periodRange.start.match(/\d{4}/)?.[0] || String(new Date().getFullYear());
      const julyDecemberTarget = getOfficerSalesTarget(officer, `জুলাই - ডিসেম্বর ${targetYear}`);
      const yearlyTarget = allTargets;
      const target = period === 'year' ? yearlyTarget : sessionTarget;
      const totalOfficePayment = roundAmount(expenses.officePayment + expenses.fare);
      const totalExpense = roundAmount(expenses.salary + expenses.lc);
      const totalAmountDues = roundAmount(previousPlusNetSales - totalReceivedAmount);
      return {
        slNo: officer.slNo || index + 1,
        officerId: officer.id || officer.officerId || '',
        officerCode: officer.code || officer.officerCode || '',
        officerName: officer.name || officer.officerName || user.name || '',
        role: normalizeRole(officer.role || officer.designation),
        userId: officer.userId || '',
        hierarchyUserId: officer.hierarchyUserId || '',
        depotId: officer.depotId || '',
        assignedDepotId: officer.assignedDepotId || '',
        primaryDepotId: officer.primaryDepotId || '',
        logisticDepotId: officer.logisticDepotId || '',
        depotIds: Array.isArray(officer.depotIds) ? officer.depotIds : [],
        depot: officer.depot || '',
        asmId: officer.asmId || '',
        rsmId: officer.rsmId || '',
        mobileNo: officer.phone || officer.mobileNo || '',
        annualSalesTarget: roundAmount(yearlyTarget),
        yearlyTarget: roundAmount(yearlyTarget),
        sessionTarget: roundAmount(sessionTarget),
        julyDecemberTarget: roundAmount(julyDecemberTarget),
        lastDue: roundAmount(previousDue),
        salesAmount: roundAmount(salesAmount),
        returnAmount: roundAmount(returnAmount),
        previousPlusNetSales: roundAmount(previousPlusNetSales),
        paymentAndExpense: Object.fromEntries(
          Object.entries(expenses).map(([field, amount]) => [field, roundAmount(amount)])
        ),
        cashAmount,
        nonCashAmount,
        totalReceivedAmount,
        totalOfficePayment,
        totalExpense,
        totalAmountDues,
        totalNetSales: roundAmount(totalNetSales),
        totalSalesDues: roundAmount(target - previousPlusNetSales),
        salesPercentage: yearlyTarget
          ? roundAmount(totalNetSales / yearlyTarget * 100)
          : 0,
        paymentPercentage: Number.isFinite(totalAmountDues)
          && totalAmountDues !== 0
          ? roundAmount((totalOfficePayment + totalExpense) / totalAmountDues * 100)
          : 0,
        salesChallanCount: parties.reduce(
          (sum, party) => sum + party.salesChallanCount,
          0
        ),
        returnChallanCount: parties.reduce(
          (sum, party) => sum + party.returnChallanCount,
          0
        ),
        invoiceCount: parties.reduce(
          (sum, party) => sum + party.salesChallanCount,
          0
        ),
        orderCount: officerOrders.length,
        pendingOrderCount: officerOrders.filter((order) => (
          ['pending', 'pending_approval'].includes(String(order.status || '').toLowerCase())
        )).length,
        approvedOrderCount: officerOrders.filter((order) => (
          String(order.status || '').toLowerCase() === 'approved'
        )).length,
        rejectedOrderCount: officerOrders.filter((order) => (
          String(order.status || '').toLowerCase() === 'rejected'
        )).length,
        totalExpenses: roundAmount(totalExpenses),
        expensePercentage: totalNetSales ? roundAmount(totalExpenses / totalNetSales * 100) : 0,
        parties
      };
    });

    const officerFilter = String(req.query?.officer || '');
    const resultRows = filterDashboardOfficerRows(rows, officerFilter, userRoster);
    const asms = normalizeRole(user.role) === RSM_ROLE
      ? userRoster.filter((entry) => normalizeRole(entry.role) === ASM_ROLE).map((entry) => ({
        id: String(entry._id || entry.id || ''),
        name: String(entry.name || ''),
        officerCode: String(entry.officerCode || '')
      }))
      : [];
    return res.status(200).json({
      period,
      value,
      asms,
      officers: resultRows,
      warnings: [...new Set(reportWarnings)]
    });
  } catch (error) {
    console.error('Dashboard report aggregation failed:', error);
    return res.status(500).json({ error: 'লাইভ ড্যাশবোর্ড রিপোর্ট তৈরি করা যায়নি।' });
  }
}
