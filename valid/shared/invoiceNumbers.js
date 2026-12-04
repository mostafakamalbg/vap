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

export function getHighestStoredInvoiceSequence(invoices = [], orders = []) {
  return [
    ...invoices.flatMap((invoice) => [invoice.id, invoice.invoiceNo]),
    ...orders.map((order) => order.invoiceNo)
  ].reduce((highest, invoiceNumber) => {
    const parsed = parseInvoiceNumber(invoiceNumber);
    return parsed ? Math.max(highest, parsed.sequence) : highest;
  }, 0);
}
