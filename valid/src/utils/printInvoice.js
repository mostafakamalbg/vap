export function printInvoiceSheet(sheet) {
  if (!sheet) return;
  const { body } = document;
  const alreadyPrintingInvoice = body.classList.contains('print-invoice-only');
  if (!alreadyPrintingInvoice) body.classList.add('print-invoice-only');
  try {
    window.print();
  } finally {
    if (!alreadyPrintingInvoice) body.classList.remove('print-invoice-only');
  }
}
