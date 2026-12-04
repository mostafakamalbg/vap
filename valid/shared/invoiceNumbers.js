import { getDepotCode } from './depots.js';

export function formatDepotInvoiceNumber(depotCode, sequence) {
  const code = String(depotCode || 'RNG').trim().toUpperCase();
  return `INV-${code}-${String(sequence).padStart(4, '0')}`;
}

export function parseInvoiceNumber(value) {
  const invoiceNumber = String(value || '').trim();
  const compactMatch = invoiceNumber.match(/^INV-([A-Z]{3})-(\d+)$/i);
  if (compactMatch) {
    const sequence = Number(compactMatch[2]);
    return Number.isSafeInteger(sequence)
      ? { depotCode: compactMatch[1].toUpperCase(), year: null, sequence }
      : null;
  }

  const formattedMatch = invoiceNumber.match(/^(?:INV-[A-Z]{3}-|VAP-)(\d{4})-(\d+)$/i);
  const legacyMatch = invoiceNumber.match(/^VAP:(\d{4})-\s*(\d+)$/i);
  const match = formattedMatch || legacyMatch;
  if (!match) return null;

  const year = Number(match[1]);
  const sequence = Number(match[2]);
  if (!Number.isSafeInteger(year) || !Number.isSafeInteger(sequence)) return null;
  return {
    depotCode: invoiceNumber.match(/^INV-([A-Z]{3})-/i)?.[1]?.toUpperCase() || '',
    year,
    sequence
  };
}

export function replaceInvoiceNumberSequence(value, sequence) {
  if (!Number.isSafeInteger(sequence) || sequence < 0) return '';
  const invoiceNumber = String(value || '').trim();
  const compact = invoiceNumber.match(/^(INV-[A-Z]{3}-)(\d+)$/i);
  if (compact) return `${compact[1]}${String(sequence).padStart(compact[2].length, '0')}`;

  const yearFormatted = invoiceNumber.match(/^(INV-[A-Z]{3}-\d{4}-|VAP-\d{4}-)(\d+)$/i);
  if (yearFormatted) {
    return `${yearFormatted[1]}${String(sequence).padStart(yearFormatted[2].length, '0')}`;
  }

  const legacy = invoiceNumber.match(/^(VAP:\d{4}-\s*)(\d+)$/i);
  if (legacy) return `${legacy[1]}${String(sequence).padStart(legacy[2].length, '0')}`;
  return '';
}

function getStoredSequence(record, includeId = false) {
  const preferredNumber = parseInvoiceNumber(record?.invoiceNo)
    || (includeId ? parseInvoiceNumber(record?.id) : null);
  const storedSeqNumber = Number(record?.seqNumber);
  return Math.max(
    preferredNumber?.sequence || 0,
    Number.isSafeInteger(storedSeqNumber) && storedSeqNumber >= 0 ? storedSeqNumber : 0
  );
}

export function getHighestStoredInvoiceSequence(invoices = [], orders = []) {
  let highest = 0;
  invoices.forEach((invoice) => {
    highest = Math.max(highest, getStoredSequence(invoice, true));
  });
  orders.forEach((order) => {
    highest = Math.max(highest, getStoredSequence(order));
  });
  return highest;
}

export function buildInvoiceSequenceRemapPlan(
  invoices = [],
  orders = [],
  sourceStart = 3191,
  targetStart = 3074
) {
  const offset = sourceStart - targetStart;
  const sourceSequence = (record, includeId) => {
    const parsedNumber = parseInvoiceNumber(record?.invoiceNo)
      || (includeId ? parseInvoiceNumber(record?.id) : null);
    const storedSeqNumber = Number(record?.seqNumber);
    return Math.max(
      parsedNumber?.sequence || 0,
      Number.isSafeInteger(storedSeqNumber) && storedSeqNumber >= 0 ? storedSeqNumber : 0
    );
  };
  const makeUpdate = (record, includeId) => {
    const currentSequence = sourceSequence(record, includeId);
    if (currentSequence < sourceStart) return null;
    const targetSequence = currentSequence - offset;
    const currentNumber = parseInvoiceNumber(record.invoiceNo)
      ? record.invoiceNo
      : parseInvoiceNumber(record.id)
        ? record.id
        : '';
    const invoiceNo = replaceInvoiceNumberSequence(currentNumber, targetSequence)
      || formatDepotInvoiceNumber(
        record.depotCode || getDepotCode(record.depotId),
        targetSequence
      );
    return {
      _id: record._id,
      currentSequence,
      targetSequence,
      invoiceNo
    };
  };
  const invoiceUpdates = invoices.map((invoice) => makeUpdate(invoice, true)).filter(Boolean);
  const orderUpdates = orders.map((order) => makeUpdate(order, false)).filter(Boolean);
  const mappedInvoiceIds = new Set(invoiceUpdates.map((update) => String(update._id)));
  const mappedOrderIds = new Set(orderUpdates.map((update) => String(update._id)));

  const unshiftedSequences = [
    ...invoices
      .filter((invoice) => !mappedInvoiceIds.has(String(invoice._id)))
      .map((invoice) => sourceSequence(invoice, true)),
    ...orders
      .filter((order) => !mappedOrderIds.has(String(order._id)))
      .map((order) => sourceSequence(order, false))
  ].filter((sequence) => sequence >= targetStart);
  if (unshiftedSequences.length) {
    throw new Error(
      `Cannot safely reset numbering: existing sequence ${unshiftedSequences.reduce(
        (lowest, sequence) => Math.min(lowest, sequence),
        Number.MAX_SAFE_INTEGER
      )} is at or above ${targetStart} but is not part of the remap.`
    );
  }

  const sourceSequences = [...new Set([
    ...invoiceUpdates.map((update) => update.currentSequence),
    ...orderUpdates.map((update) => update.currentSequence)
  ])].sort((left, right) => left - right);
  if (sourceSequences.length) {
    if (sourceSequences[0] !== sourceStart) {
      throw new Error(`Cannot safely remap: the first stored sequence must be ${sourceStart}.`);
    }
    for (let index = 1; index < sourceSequences.length; index += 1) {
      if (sourceSequences[index] !== sourceSequences[index - 1] + 1) {
        throw new Error('Cannot safely remap: stored invoice sequences contain a gap.');
      }
    }
  }

  const highestMappedSequence = sourceSequences.length
    ? sourceSequences[sourceSequences.length - 1] - offset
    : targetStart - 1;
  return {
    invoiceUpdates,
    orderUpdates,
    highestMappedSequence,
    nextSequence: highestMappedSequence + 1,
    sequenceMap: sourceSequences.map((from) => ({
      from,
      to: from - offset,
      invoices: invoiceUpdates.filter((update) => update.currentSequence === from).length,
      orders: orderUpdates.filter((update) => update.currentSequence === from).length
    }))
  };
}
