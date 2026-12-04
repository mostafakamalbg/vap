import 'dotenv/config';
import dbConnect from '../lib/mongodb.js';
import { Invoice, InvoiceSequence, Order } from '../lib/models.js';
import { getHighestStoredInvoiceSequence } from '../shared/invoiceNumbers.js';

const firstSequence = 3074;
const counterSequence = firstSequence - 1;
const apply = process.argv.includes('--apply');
const confirmed = process.argv.includes('--confirm=SET_NEXT_INVOICE_3074');

if (apply && !confirmed) {
  throw new Error('Apply requires --confirm=SET_NEXT_INVOICE_3074.');
}
if (!process.env.MONGODB_URI?.trim() && !process.env.MONGO_URI?.trim()) {
  throw new Error('Set MONGODB_URI or MONGO_URI before updating the invoice sequence.');
}
if (!await dbConnect()) throw new Error('Could not connect to MongoDB.');

try {
  const [invoices, orders, counter] = await Promise.all([
    Invoice.find({}).select('id invoiceNo').lean(),
    Order.find({ invoiceNo: { $exists: true, $ne: '' } }).select('invoiceNo').lean(),
    InvoiceSequence.findOne({ _id: 'global' }).select('sequence').lean()
  ]);
  const highestStoredSequence = getHighestStoredInvoiceSequence(invoices, orders);
  if (highestStoredSequence >= firstSequence) {
    throw new Error(
      `Cannot safely start at ${firstSequence}: historical records already use sequence ${highestStoredSequence} or higher.`
    );
  }

  const summary = {
    currentCounter: counter?.sequence ?? null,
    highestHistoricalSequence: highestStoredSequence,
    counterWillBeSetTo: counterSequence,
    nextInvoiceSequence: firstSequence,
    invoicesOrdersPaymentsAndStockChanged: false
  };
  console.log(`${apply ? 'Applying' : 'Dry run'} invoice sequence update:`);
  console.log(JSON.stringify(summary, null, 2));

  if (!apply) {
    console.log('No records were changed.');
    console.log('Apply with: npm run set:invoice-sequence-3074 -- --apply --confirm=SET_NEXT_INVOICE_3074');
  } else if (counter) {
    const result = await InvoiceSequence.updateOne(
      { _id: 'global', sequence: counter.sequence },
      { $set: { sequence: counterSequence } },
      { runValidators: true }
    );
    if (result.matchedCount !== 1) {
      throw new Error('The invoice counter changed during update; no counter reset was applied.');
    }
    console.log('Invoice counter set. The next reserved number will be 3074.');
  } else {
    await InvoiceSequence.updateOne(
      { _id: 'global' },
      { $setOnInsert: { sequence: counterSequence } },
      { upsert: true, runValidators: true }
    );
    const currentCounter = await InvoiceSequence.findOne({ _id: 'global' }).select('sequence').lean();
    if (currentCounter?.sequence !== counterSequence) {
      throw new Error('The invoice counter was concurrently initialized; verify it before retrying.');
    }
    console.log('Invoice counter initialized. The next reserved number will be 3074.');
  }
} finally {
  const mongoose = await import('mongoose');
  await mongoose.default.disconnect();
}
