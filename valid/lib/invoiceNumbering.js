import { Invoice, InvoiceSequence, Order } from './models.js';
import { DEFAULT_DEPOT_ID, getDepotCode } from '../shared/depots.js';
import { formatDepotInvoiceNumber } from '../shared/invoiceNumbers.js';

const FIRST_INVOICE_SEQUENCE = 3074;

export async function reserveNextInvoiceNumber(depotId) {
  const resolvedDepotId = String(depotId || DEFAULT_DEPOT_ID).trim();
  const depotCode = getDepotCode(resolvedDepotId);
  const counterId = `invoice-sequence:${depotCode}:from-${FIRST_INVOICE_SEQUENCE}`;

  try {
    await InvoiceSequence.updateOne(
      { _id: counterId },
      { $setOnInsert: { sequence: FIRST_INVOICE_SEQUENCE - 1 } },
      { upsert: true, runValidators: true }
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
  }

  while (true) {
    const sequence = await InvoiceSequence.findOneAndUpdate(
      { _id: counterId },
      { $inc: { sequence: 1 } },
      { new: true, runValidators: true }
    );
    if (!sequence || !Number.isSafeInteger(sequence.sequence)) {
      throw new Error(`Could not reserve an invoice number for depot "${resolvedDepotId}".`);
    }

    const invoiceNo = formatDepotInvoiceNumber(depotCode, sequence.sequence);
    const [existingInvoice, existingOrder] = await Promise.all([
      Invoice.exists({ $or: [{ id: invoiceNo }, { invoiceNo }] }),
      Order.exists({ $or: [{ id: invoiceNo }, { invoiceNo }] })
    ]);
    if (existingInvoice || existingOrder) continue;

    return {
      id: invoiceNo,
      invoiceNo,
      depotId: resolvedDepotId,
      depotCode,
      seqNumber: sequence.sequence
    };
  }
}
