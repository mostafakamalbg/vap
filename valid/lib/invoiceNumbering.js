import { Invoice, InvoiceSequence, Order } from './models.js';
import { getCompanyId, VALID_COMPANY_ID } from './companyContext.js';
import { DEFAULT_DEPOT_ID, HEAD_OFFICE_DEPOT_ID, getDepotCode } from '../shared/depots.js';
import { formatDepotInvoiceNumber, parseInvoiceNumber } from '../shared/invoiceNumbers.js';

const FIRST_INVOICE_SEQUENCE = 3074;

function getCompanyNumberPrefix() {
  const companyId = getCompanyId();
  return companyId === VALID_COMPANY_ID
    ? ''
    : `C${companyId.slice(-12).toUpperCase()}-`;
}

function formatCompanyNumber(number) {
  return `${getCompanyNumberPrefix()}${number}`;
}

function getSequenceId(sequenceId) {
  return `${getCompanyNumberPrefix()}${sequenceId}`;
}

function getSavedInvoiceNumber(invoice, depotCode) {
  if (
    invoice.invoiceType === 'depot_factory_return'
    || /^DR-/i.test(String(invoice.damageReturnNo || invoice.invoiceNo || invoice.id || '').trim())
  ) return null;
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

function getDepotInvoiceFilter(depotId) {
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

function getDamageReturnSequence(invoice, depotCode) {
  const serial = String(invoice.damageReturnNo || invoice.invoiceNo || invoice.id || '').trim();
  const match = serial.match(/^DR-([A-Z]{3})-(\d+)$/i);
  const serialSequence = match && match[1].toUpperCase() === depotCode
    ? Number(match[2])
    : 0;
  const storedSequence = Number(invoice.damageReturnSeqNumber) || 0;
  const sequence = Math.max(serialSequence, storedSequence);
  return Number.isSafeInteger(sequence) ? sequence : 0;
}

async function getLatestDamageReturnSequence(depotId, depotCode, session) {
  const filter = {
    ...getDepotInvoiceFilter(depotId),
    invoiceType: 'depot_factory_return'
  };
  let invoiceQuery = Invoice.find(filter).select('id invoiceNo damageReturnNo damageReturnSeqNumber');
  if (session) invoiceQuery = invoiceQuery.session(session);
  const invoices = await invoiceQuery.lean();
  return invoices.reduce(
    (latest, invoice) => Math.max(latest, getDamageReturnSequence(invoice, depotCode)),
    0
  );
}

function formatDamageReturnNumber(depotCode, sequence) {
  return `DR-${depotCode}-${String(sequence).padStart(4, '0')}`;
}

function getDamageReturnDepotCode(depotId) {
  return depotId === HEAD_OFFICE_DEPOT_ID ? 'HOF' : getDepotCode(depotId);
}

export async function getNextInvoiceNumber(depotId, session) {
  const resolvedDepotId = String(depotId || DEFAULT_DEPOT_ID).trim();
  const depotCode = getDepotCode(resolvedDepotId);
  const depotFilter = getDepotInvoiceFilter(resolvedDepotId);
  let invoiceQuery = Invoice.find(depotFilter).select('id invoiceNo seqNumber invoiceType damageReturnNo');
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
  const companyInvoiceNo = formatCompanyNumber(invoiceNo);

  return {
    id: companyInvoiceNo,
    invoiceNo: companyInvoiceNo,
    depotId: resolvedDepotId,
    depotCode,
    seqNumber: sequence
  };
}

export async function getNextDamageReturnNumber(depotId, session) {
  const resolvedDepotId = String(depotId || DEFAULT_DEPOT_ID).trim();
  const depotCode = getDamageReturnDepotCode(resolvedDepotId);
  const sequence = (await getLatestDamageReturnSequence(resolvedDepotId, depotCode, session)) + 1;
  const serial = formatCompanyNumber(formatDamageReturnNumber(depotCode, sequence));
  return {
    id: serial,
    invoiceNo: serial,
    damageReturnNo: serial,
    depotId: resolvedDepotId,
    depotCode,
    seqNumber: sequence,
    damageReturnSeqNumber: sequence
  };
}

export async function reserveNextInvoiceNumber(depotId) {
  const resolvedDepotId = String(depotId || DEFAULT_DEPOT_ID).trim();
  const depotCode = getDepotCode(resolvedDepotId);
  const counterId = getSequenceId(`invoice-sequence:${depotCode}:from-${FIRST_INVOICE_SEQUENCE}`);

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

    const invoiceNo = formatCompanyNumber(formatDepotInvoiceNumber(depotCode, sequence.sequence));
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

export async function reserveNextDamageReturnNumber(depotId) {
  const resolvedDepotId = String(depotId || DEFAULT_DEPOT_ID).trim();
  const depotCode = getDamageReturnDepotCode(resolvedDepotId);
  const counterId = getSequenceId(`damage-return-sequence:${depotCode}`);
  const latestSequence = await getLatestDamageReturnSequence(resolvedDepotId, depotCode);

  try {
    await InvoiceSequence.updateOne(
      { _id: counterId },
      { $setOnInsert: { sequence: latestSequence } },
      { upsert: true, runValidators: true }
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
  }

  if (latestSequence > 0) {
    await InvoiceSequence.updateOne(
      { _id: counterId },
      { $max: { sequence: latestSequence } },
      { runValidators: true }
    );
  }

  while (true) {
    const counter = await InvoiceSequence.findOneAndUpdate(
      { _id: counterId },
      { $inc: { sequence: 1 } },
      { new: true, runValidators: true }
    );
    if (!counter || !Number.isSafeInteger(counter.sequence)) {
      throw new Error(`Could not reserve a damage return number for depot "${resolvedDepotId}".`);
    }

    const serial = formatCompanyNumber(formatDamageReturnNumber(depotCode, counter.sequence));
    const [existingInvoice, existingOrder] = await Promise.all([
      Invoice.exists({ $or: [{ id: serial }, { invoiceNo: serial }] }),
      Order.exists({ $or: [{ id: serial }, { invoiceNo: serial }] })
    ]);
    if (existingInvoice || existingOrder) continue;

    return {
      id: serial,
      invoiceNo: serial,
      damageReturnNo: serial,
      depotId: resolvedDepotId,
      depotCode,
      seqNumber: counter.sequence,
      damageReturnSeqNumber: counter.sequence
    };
  }
}
