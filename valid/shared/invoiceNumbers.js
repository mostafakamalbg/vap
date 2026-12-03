export function formatDepotInvoiceNumber(depotCode, year, sequence) {
  const code = String(depotCode || 'RNG').trim().toUpperCase();
  return `INV-${code}-${year}-${String(sequence).padStart(4, '0')}`;
}

export function parseInvoiceNumber(value) {
  const invoiceNumber = String(value || '').trim();
  const formattedMatch = invoiceNumber.match(/^(?:INV-[A-Z]{3}-|VAP-)(\d{4})-(\d+)$/i);
  const legacyMatch = invoiceNumber.match(/^VAP:(\d{4})-\s*(\d+)$/i);
  const match = formattedMatch || legacyMatch;
  if (!match) return null;

  const year = Number(match[1]);
  const sequence = Number(match[2]);
  if (!Number.isSafeInteger(year) || !Number.isSafeInteger(sequence)) return null;
  return { year, sequence };
}
