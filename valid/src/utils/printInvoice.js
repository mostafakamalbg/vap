export function printInvoiceSheet(sheet) {
  if (!sheet) return;
  const { body } = document;
  const alreadyPrintingInvoice = body.classList.contains('print-invoice-only');
  const invoiceCopies = sheet.closest('.invoice-print-copies') || sheet;
  const printRoot = document.createElement('div');
  printRoot.className = 'invoice-print-portal';
  printRoot.appendChild(invoiceCopies.cloneNode(true));
  let finished = false;
  const finishPrinting = () => {
    if (finished) return;
    finished = true;
    window.removeEventListener('afterprint', finishPrinting);
    printRoot.remove();
    if (!alreadyPrintingInvoice) body.classList.remove('print-invoice-only');
  };

  body.appendChild(printRoot);
  body.classList.add('print-invoice-only');
  window.addEventListener('afterprint', finishPrinting);
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      try {
        window.print();
      } catch (error) {
        finishPrinting();
        throw error;
      }
    });
  });
}
