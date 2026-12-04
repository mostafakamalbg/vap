import 'dotenv/config';
import mongoose from 'mongoose';
import dbConnect from '../lib/mongodb.js';
import { Invoice, InvoiceSequence, Order } from '../lib/models.js';
import { buildInvoiceSequenceRemapPlan } from '../shared/invoiceNumbers.js';

const apply = process.argv.includes('--apply');
const confirmed = process.argv.includes('--confirm=REMAP_INVOICES_AND_SET_3074');

if (apply && !confirmed) {
  throw new Error('Apply requires --confirm=REMAP_INVOICES_AND_SET_3074.');
}
if (!process.env.MONGODB_URI?.trim() && !process.env.MONGO_URI?.trim()) {
  throw new Error('Set MONGODB_URI or MONGO_URI before updating invoice numbering.');
}
if (!await dbConnect()) throw new Error('Could not connect to MongoDB.');

async function readPlan(session) {
  const [invoices, orders, counter] = await Promise.all([
    Invoice.find({})
      .select('_id id invoiceNo seqNumber depotCode depotId')
      .session(session || null)
      .lean(),
    Order.find({})
      .select('_id id invoiceNo seqNumber depotCode depotId')
      .session(session || null)
      .lean(),
    InvoiceSequence.findOne({ _id: 'global' })
      .select('sequence')
      .session(session || null)
      .lean()
  ]);
  return {
    plan: buildInvoiceSequenceRemapPlan(invoices, orders),
    counter: counter || null
  };
}

function summaryFor({ plan, counter }) {
  return {
    currentCounter: counter?.sequence ?? null,
    sequenceMap: plan.sequenceMap,
    invoicesToUpdate: plan.invoiceUpdates.length,
    ordersToUpdate: plan.orderUpdates.length,
    counterWillBeSetTo: plan.highestMappedSequence,
    nextSequence: plan.nextSequence,
    invoiceAmountsPaymentsDuesOfficerTargetsAndStockChanged: false
  };
}

try {
  if (!apply) {
    const state = await readPlan(null);
    console.log('Dry-run invoice numbering remap:');
    console.log(JSON.stringify(summaryFor(state), null, 2));
    console.log('No records were changed.');
    console.log('Apply with: npm run set:invoice-sequence-3074 -- --apply --confirm=REMAP_INVOICES_AND_SET_3074');
  } else {
    const session = await mongoose.startSession();
    let appliedSummary;
    try {
      await session.withTransaction(async () => {
        const state = await readPlan(session);
        for (const update of state.plan.invoiceUpdates) {
          const result = await Invoice.updateOne(
            { _id: update._id },
            { $set: { invoiceNo: update.invoiceNo, seqNumber: update.targetSequence } },
            { session, runValidators: true }
          );
          if (result.matchedCount !== 1) {
            throw new Error('An invoice changed during remapping; transaction aborted.');
          }
        }
        for (const update of state.plan.orderUpdates) {
          const result = await Order.updateOne(
            { _id: update._id },
            { $set: { invoiceNo: update.invoiceNo, seqNumber: update.targetSequence } },
            { session, runValidators: true }
          );
          if (result.matchedCount !== 1) {
            throw new Error('An order changed during remapping; transaction aborted.');
          }
        }
        if (state.counter) {
          const result = await InvoiceSequence.updateOne(
            { _id: 'global', sequence: state.counter.sequence },
            { $set: { sequence: state.plan.highestMappedSequence } },
            { session, runValidators: true }
          );
          if (result.matchedCount !== 1) {
            throw new Error('The invoice counter changed; transaction aborted.');
          }
        } else {
          await InvoiceSequence.create([{
            _id: 'global',
            sequence: state.plan.highestMappedSequence
          }], { session });
        }
        appliedSummary = summaryFor(state);
      });
    } finally {
      await session.endSession();
    }
    console.log('Applied invoice numbering remap:');
    console.log(JSON.stringify(appliedSummary, null, 2));
    console.log(`The next available invoice sequence is ${appliedSummary.nextSequence}.`);
    console.log('Only Invoice/Order invoiceNo and seqNumber metadata plus the sequence counter were changed.');
  }
} finally {
  await mongoose.disconnect();
}
