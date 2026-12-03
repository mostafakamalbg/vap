import { Invoice, InvoiceSequence, Order } from './models.js';
import { DEFAULT_DEPOT_ID, getDepotCode } from '../shared/depots.js';
import { formatDepotInvoiceNumber, parseInvoiceNumber } from '../shared/invoiceNumbers.js';

async function getHighestStoredSequence() {
  const [invoices, orders] = await Promise.all([
    Invoice.find({}).select('id invoiceNo').lean(),
    Order.find({ invoiceNo: { $exists: true, $ne: '' } }).select('invoiceNo').lean()
  ]);
  return [
    ...invoices.flatMap((invoice) => [invoice.id, invoice.invoiceNo]),
    ...orders.map((order) => order.invoiceNo)
  ].reduce((highest, invoiceNumber) => {
    const parsed = parseInvoiceNumber(invoiceNumber);
    return parsed ? Math.max(highest, parsed.sequence) : highest;
  }, 0);
}

export async function reserveNextInvoiceNumber(depotId) {
  let sequence = await InvoiceSequence.findOneAndUpdate(
    { _id: 'global' },
    { $inc: { sequence: 1 } },
    { new: true, runValidators: true }
  );

  if (!sequence) {
    const highestStoredSequence = await getHighestStoredSequence();
    try {
      await InvoiceSequence.updateOne(
        { _id: 'global' },
        { $setOnInsert: { sequence: highestStoredSequence } },
        { upsert: true, runValidators: true }
      );
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }

    sequence = await InvoiceSequence.findOneAndUpdate(
      { _id: 'global' },
      { $inc: { sequence: 1 } },
      { new: true, runValidators: true }
    );
  }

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
