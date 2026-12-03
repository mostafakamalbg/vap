import 'dotenv/config';
import mongoose from 'mongoose';
import {
  BusinessRecord,
  Invoice,
  InvoiceSequence,
  Order,
  Payment
} from '../lib/models.js';
import dbConnect from '../lib/mongodb.js';
import { DEFAULT_DEPOT_ID, getDepotCode, resolveRecordDepotId } from '../shared/depots.js';
import { formatDepotInvoiceNumber, parseInvoiceNumber } from '../shared/invoiceNumbers.js';

const apply = process.argv.includes('--apply');
const confirmed = process.argv.includes('--confirm=RENUMBER_RANGPUR_INVOICE_NUMBERS');

if (apply && !confirmed) {
  throw new Error('Apply requires --confirm=RENUMBER_RANGPUR_INVOICE_NUMBERS.');
}
if (!process.env.MONGODB_URI?.trim() && !process.env.MONGO_URI?.trim()) {
  throw new Error('Set MONGODB_URI or MONGO_URI before running the backfill.');
}
if (!await dbConnect()) throw new Error('Could not connect to MongoDB.');

function queryWithSession(model, projection, session) {
  let query = model.find({}).select(projection);
  if (session) query = query.session(session);
  return query.lean();
}

function compareInvoices(left, right) {
  const leftCreatedAt = new Date(left.createdAt || left.date || 0).getTime() || 0;
  const rightCreatedAt = new Date(right.createdAt || right.date || 0).getTime() || 0;
  if (leftCreatedAt !== rightCreatedAt) return leftCreatedAt - rightCreatedAt;

  const leftSequence = Number(left.seqNumber) || parseInvoiceNumber(left.invoiceNo || left.id)?.sequence || 0;
  const rightSequence = Number(right.seqNumber) || parseInvoiceNumber(right.invoiceNo || right.id)?.sequence || 0;
  if (leftSequence !== rightSequence) return leftSequence - rightSequence;
  return String(left.id || left._id).localeCompare(String(right.id || right._id));
}

function escaped(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function replaceInvoiceReferences(value, aliases, allowUnlabelled = false) {
  if (typeof value !== 'string' || !value) return value;
  let result = value;
  for (const [oldNumber, newNumber] of aliases) {
    if (!allowUnlabelled && !/(?:invoice|চালান|ইনভয়েস)\s*#/i.test(result)) continue;
    const pattern = new RegExp(`(^|[^A-Za-z0-9])${escaped(oldNumber)}(?=$|[^A-Za-z0-9])`, 'g');
    result = result.replace(pattern, (_, prefix) => `${prefix}${newNumber}`);
  }
  return result;
}

async function loadBackfillPlan(session) {
  const [allInvoices, allOrders, typedPayments, legacyPayments, sequence] = await Promise.all([
    queryWithSession(Invoice, '_id id invoiceNo depotId date createdAt seqNumber', session),
    queryWithSession(Order, '_id id invoiceNo depotId', session),
    queryWithSession(Payment, '_id paymentType sourceInvoiceId reference note', session),
    BusinessRecord.find({ type: 'payments' })
      .select('_id data.sourceInvoiceId data.reference data.note data.paymentType data.type data.category')
      .session(session || null)
      .lean(),
    InvoiceSequence.findById('global').select('sequence').session(session || null).lean()
  ]);
  const rangpurInvoices = allInvoices
    .filter((invoice) => resolveRecordDepotId(invoice) === DEFAULT_DEPOT_ID)
    .sort(compareInvoices);

  if (rangpurInvoices.some((invoice) => !invoice.id)) {
    throw new Error('A Rangpur invoice is missing its stable id; no records were changed.');
  }

  const aliasToInvoice = new Map();
  for (const invoice of rangpurInvoices) {
    for (const alias of new Set([invoice.id, invoice.invoiceNo].filter(Boolean).map(String))) {
      const owner = aliasToInvoice.get(alias);
      if (owner && String(owner._id) !== String(invoice._id)) {
        throw new Error('Invoice number aliases are ambiguous; no records were changed.');
      }
      aliasToInvoice.set(alias, invoice);
    }
  }

  const aliases = [...aliasToInvoice.keys()].sort((left, right) => right.length - left.length);
  const aliasToNewNumber = new Map();
  const depotCode = getDepotCode(DEFAULT_DEPOT_ID);
  const compactSequences = [
    ...allInvoices.flatMap((invoice) => [invoice.id, invoice.invoiceNo]),
    ...allOrders.map((order) => order.invoiceNo)
  ].map(parseInvoiceNumber)
    .filter((parsed) => parsed?.year == null)
    .map((parsed) => parsed.sequence);
  const highestReserved = Math.max(
    0,
    Number(sequence?.sequence) || 0,
    ...compactSequences
  );
  const existingRangpurNumbers = rangpurInvoices.map((invoice) => (
    parseInvoiceNumber(invoice.invoiceNo)
  ));
  const alreadyBackfilled = existingRangpurNumbers.length > 0
    && existingRangpurNumbers.every((parsed, index) => (
      parsed?.depotCode === depotCode
      && parsed.year == null
      && (index === 0 || parsed.sequence > existingRangpurNumbers[index - 1].sequence)
    ));
  const firstSequence = alreadyBackfilled
    ? existingRangpurNumbers[0].sequence
    : highestReserved + 1;

  rangpurInvoices.forEach((invoice, index) => {
    const newNumber = alreadyBackfilled
      ? String(invoice.invoiceNo)
      : formatDepotInvoiceNumber(depotCode, firstSequence + index);
    aliasToNewNumber.set(
      invoice.id,
      newNumber
    );
    if (invoice.invoiceNo) {
      aliasToNewNumber.set(
        String(invoice.invoiceNo),
        newNumber
      );
    }
  });

  const mappedInvoiceIds = new Set(rangpurInvoices.map((invoice) => String(invoice._id)));
  const orderUpdates = [];
  const mappedReferences = new Map();
  const conflicts = [];
  const targetOwner = new Map(rangpurInvoices.map((invoice, index) => [
    aliasToNewNumber.get(String(invoice.id)),
    String(invoice._id)
  ]));

  for (const invoice of allInvoices) {
    const target = targetOwner.get(String(invoice.invoiceNo || ''));
    if (target && target !== String(invoice._id) && !mappedInvoiceIds.has(String(invoice._id))) {
      conflicts.push('Invoice number collision');
    }
    const idTarget = targetOwner.get(String(invoice.id || ''));
    if (idTarget && idTarget !== String(invoice._id)) {
      conflicts.push('Stable invoice id collision');
    }
  }

  const invoiceAliases = new Set(aliases);
  for (const order of allOrders) {
    const oldNumber = String(order.invoiceNo || '');
    const newNumber = aliasToNewNumber.get(oldNumber);
    if (newNumber && oldNumber !== newNumber) {
      orderUpdates.push({ _id: order._id, invoiceNo: newNumber });
      continue;
    }
    if (targetOwner.has(oldNumber) && !invoiceAliases.has(oldNumber)) {
      conflicts.push('Order invoice number collision');
    }
  }

  const aliasEntries = [...aliasToNewNumber.entries()]
    .sort(([left], [right]) => right.length - left.length);
  const collectPaymentUpdate = (record, data = record) => {
    const linked = invoiceAliases.has(String(data.sourceInvoiceId || ''));
    const reference = replaceInvoiceReferences(data.reference, aliasEntries, linked);
    const note = replaceInvoiceReferences(data.note, aliasEntries, linked);
    if (reference !== data.reference || note !== data.note) {
      mappedReferences.set(String(record._id), {
        _id: record._id,
        legacy: Boolean(data !== record),
        reference,
        note
      });
    }
  };
  typedPayments.forEach((payment) => collectPaymentUpdate(payment));
  legacyPayments.forEach((record) => collectPaymentUpdate(record, record.data || {}));

  if (conflicts.length) {
    throw new Error(`Backfill stopped: ${[...new Set(conflicts)].join(', ')}. No records were changed.`);
  }

  return {
    rangpurInvoices,
    invoiceUpdates: rangpurInvoices.flatMap((invoice) => {
      const newNumber = aliasToNewNumber.get(String(invoice.id));
      return String(invoice.invoiceNo || '') === newNumber
        ? []
        : [{ _id: invoice._id, invoiceNo: newNumber }];
    }),
    orderUpdates,
    mappedReferences: [...mappedReferences.values()],
    aliasToNewNumber,
    firstSequence,
    highestAssignedSequence: rangpurInvoices.length
      ? Math.max(...[...aliasToNewNumber.values()].map((value) => (
        parseInvoiceNumber(value)?.sequence || 0
      )))
      : highestReserved,
    currentSequence: Number(sequence?.sequence) || 0
  };
}

function printSummary(plan, label) {
  const lastSequence = plan.rangpurInvoices.length
    ? plan.highestAssignedSequence
    : plan.currentSequence;
  console.log(`${label} Rangpur invoice-number backfill:`);
  console.log(JSON.stringify({
    invoicesToRename: plan.invoiceUpdates.length,
    linkedOrdersToUpdate: plan.orderUpdates.length,
    paymentReferenceRecordsToUpdate: plan.mappedReferences.length,
    firstNewNumber: plan.rangpurInvoices.length
      ? formatDepotInvoiceNumber(getDepotCode(DEFAULT_DEPOT_ID), plan.firstSequence)
      : null,
    lastNewNumber: plan.rangpurInvoices.length
      ? formatDepotInvoiceNumber(getDepotCode(DEFAULT_DEPOT_ID), lastSequence)
      : null,
    existingGlobalSequence: plan.currentSequence,
    globalSequenceAfterBackfill: lastSequence
  }, null, 2));
}

async function applyBackfill() {
  const session = await mongoose.startSession();
  let appliedPlan;
  try {
    await session.withTransaction(async () => {
      const plan = await loadBackfillPlan(session);
      if (
        plan.rangpurInvoices.length === 0
        || (
          plan.invoiceUpdates.length === 0
          && plan.orderUpdates.length === 0
          && plan.mappedReferences.length === 0
          && plan.currentSequence >= plan.highestAssignedSequence
        )
      ) {
        appliedPlan = plan;
        return;
      }

      if (plan.currentSequence < plan.highestAssignedSequence) {
        await InvoiceSequence.updateOne(
          { _id: 'global' },
          { $max: { sequence: plan.highestAssignedSequence } },
          { upsert: true, session }
        );
      }
      if (plan.invoiceUpdates.length) {
        await Invoice.bulkWrite(plan.invoiceUpdates.map((entry) => ({
          updateOne: {
            filter: { _id: entry._id },
            update: { $set: { invoiceNo: entry.invoiceNo } }
          }
        })), { session, timestamps: false });
      }
      if (plan.orderUpdates.length) {
        await Order.bulkWrite(plan.orderUpdates.map((entry) => ({
          updateOne: {
            filter: { _id: entry._id },
            update: { $set: { invoiceNo: entry.invoiceNo } }
          }
        })), { session, timestamps: false });
      }

      const typedPaymentUpdates = plan.mappedReferences.filter((entry) => !entry.legacy).map((entry) => ({
        updateOne: {
          filter: { _id: entry._id },
          update: { $set: { reference: entry.reference, note: entry.note } }
        }
      }));
      if (typedPaymentUpdates.length) {
        await Payment.bulkWrite(typedPaymentUpdates, { session, timestamps: false });
      }

      const legacyPaymentUpdates = plan.mappedReferences.filter((entry) => entry.legacy).map((entry) => ({
        updateOne: {
          filter: { _id: entry._id, type: 'payments' },
          update: { $set: {
            ...(entry.reference === undefined ? {} : { 'data.reference': entry.reference }),
            ...(entry.note === undefined ? {} : { 'data.note': entry.note })
          } }
        }
      }));
      if (legacyPaymentUpdates.length) {
        await BusinessRecord.bulkWrite(legacyPaymentUpdates, { session, timestamps: false });
      }
      appliedPlan = plan;
    });
  } finally {
    await session.endSession();
  }
  return appliedPlan;
}

try {
  if (!apply) {
    const plan = await loadBackfillPlan(null);
    printSummary(plan, 'Dry run');
    console.log('No records were changed. Apply only after reviewing this summary.');
  } else {
    const plan = await applyBackfill();
    printSummary(plan, 'Applied');
    console.log('Only invoiceNo and matching invoice-number reference fields were updated.');
  }
} finally {
  await mongoose.disconnect();
}
