import { Invoice, InvoiceSequence, Order } from './models.js';
import { DEFAULT_DEPOT_ID, getDepotCode } from '../shared/depots.js';
import { formatDepotInvoiceNumber, parseInvoiceNumber } from '../shared/invoiceNumbers.js';

const FIRST_INVOICE_SEQUENCE = 3074;

function getSavedInvoiceNumber(invoice, depotCode) {
  const invoiceNo = String(invoice.invoiceNo || invoice.id || '').trim();
  const parsed = parseInvoiceNumber(invoiceNo);
  if (parsed && (!parsed.depotCode || parsed.depotCode === depotCode)) {
    return { invoiceNo, sequence: parsed.sequence };
  }

  const simpleNumber = invoiceNo.match(/^(?:INV-)?(\d+)$/i);
  if (simpleNumber) {
    const sequence = Number(simpleNumber[1]);
    if (Number.isSafeInteger(sequence)) return { invoiceNo, sequence };
  }

  const sequence = Number(invoice.seqNumber);
  return Number.isSafeInteger(sequence) && sequence > 0
    ? { invoiceNo: '', sequence }
    : null;
}

function formatNextInvoiceNumber(latestInvoiceNo, depotCode, sequence) {
  const suffix = latestInvoiceNo.match(/^(.*?)(\d+)$/);
  return suffix
    ? `${suffix[1]}${String(sequence).padStart(suffix[2].length, '0')}`
    : formatDepotInvoiceNumber(depotCode, sequence);
}

export async function getNextInvoiceNumber(depotId, session) {
  const resolvedDepotId = String(depotId || DEFAULT_DEPOT_ID).trim();
  const depotCode = getDepotCode(resolvedDepotId);
  const depotFilter = resolvedDepotId === DEFAULT_DEPOT_ID
    ? {
      $or: [
        { depotId: resolvedDepotId },
        { depotId: { $exists: false } },
        { depotId: null },
        { depotId: '' }
      ]
    }
    : { depotId: resolvedDepotId };
  let invoiceQuery = Invoice.find(depotFilter).select('id invoiceNo seqNumber');
  if (session) invoiceQuery = invoiceQuery.session(session);
  const invoices = await invoiceQuery.lean();

  const latest = invoices.reduce((currentLatest, invoice) => {
    const candidate = getSavedInvoiceNumber(invoice, depotCode);
    return candidate && (!currentLatest || candidate.sequence > currentLatest.sequence)
      ? candidate
      : currentLatest;
  }, null);
  const sequence = latest ? latest.sequence + 1 : FIRST_INVOICE_SEQUENCE;
  const invoiceNo = latest
    ? formatNextInvoiceNumber(latest.invoiceNo, depotCode, sequence)
    : formatDepotInvoiceNumber(depotCode, sequence);

  return {
    id: invoiceNo,
    invoiceNo,
    depotId: resolvedDepotId,
    depotCode,
    seqNumber: sequence
  };
}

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
