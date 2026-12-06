export function printInvoiceSheet(sheet) {
  if (!sheet) return;
  const { body } = document;
  const alreadyPrintingInvoice = body.classList.contains('print-invoice-only');
  let finished = false;
  const finishPrinting = () => {
    if (finished) return;
    finished = true;
    window.removeEventListener('afterprint', finishPrinting);
    if (!alreadyPrintingInvoice) body.classList.remove('print-invoice-only');
  };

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
