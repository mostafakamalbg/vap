import { Invoice, InvoiceSequence, Order } from './models.js';
import { DEFAULT_DEPOT_ID, getDepotCode } from '../shared/depots.js';
import {
  formatDepotInvoiceNumber,
  getHighestStoredInvoiceSequence
} from '../shared/invoiceNumbers.js';

export async function reserveNextInvoiceNumber(depotId) {
  const [invoices, orders] = await Promise.all([
    Invoice.find({}).select('id invoiceNo').lean(),
    Order.find({ invoiceNo: { $exists: true, $ne: '' } }).select('invoiceNo').lean()
  ]);
  const highestStoredSequence = getHighestStoredInvoiceSequence(invoices, orders);

  try {
    await InvoiceSequence.updateOne(
      { _id: 'global' },
      { $max: { sequence: highestStoredSequence } },
      { upsert: true, runValidators: true }
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
    await InvoiceSequence.updateOne(
      { _id: 'global' },
      { $max: { sequence: highestStoredSequence } },
      { runValidators: true }
    );
  }

  const sequence = await InvoiceSequence.findOneAndUpdate(
    { _id: 'global' },
    { $inc: { sequence: 1 } },
    { new: true, runValidators: true }
  );
  if (!sequence || !Number.isSafeInteger(sequence.sequence)) {
    throw new Error('Could not reserve a centralized invoice number.');
  }

  const depotCode = getDepotCode(depotId);
  const resolvedDepotId = String(depotId || DEFAULT_DEPOT_ID).trim();
  const invoiceNo = formatDepotInvoiceNumber(depotCode, sequence.sequence);
  return {
    id: invoiceNo,
    invoiceNo,
    depotId: resolvedDepotId,
    depotCode,
    seqNumber: sequence.sequence
  };
}
