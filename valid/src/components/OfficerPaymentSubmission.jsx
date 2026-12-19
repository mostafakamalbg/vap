import React from 'react';
import DealerTransactionPosting from './DealerTransactionPosting';
import { readJsonResponse } from '../utils/api';

export default function OfficerPaymentSubmission({
  dealers,
  officer,
  invoices = [],
  sessionOptions = []
}) {
  const submitForApproval = async (form, cashInvoice) => {
    const response = await fetch('/api/officer-payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: form.date,
        session: form.session,
        sessionCode: form.sessionCode,
        dealerId: form.dealerId,
        officerId: form.officerId,
        entries: form.entries,
        paymentMethod: form.paymentMethod,
        customValues: form.customValues || {},
        reference: form.reference,
        receivedBy: form.receivedBy,
        note: form.note,
        proofDataUrl: form.proofDataUrl,
        ...(cashInvoice ? {
          cashInvoiceId: cashInvoice.id,
          cashInvoiceNumber: cashInvoice.invoiceNumber || cashInvoice.invoiceNo || cashInvoice.id,
          cashInvoiceDepotId: cashInvoice.depotId
        } : {})
      })
    });
    const result = await readJsonResponse(response);
    return result.message;
  };

  return (
    <DealerTransactionPosting
      dealers={dealers}
      officer={officer}
      invoices={invoices}
      sessionOptions={sessionOptions}
      onSubmit={submitForApproval}
      submitLabel="অনুমোদনের জন্য জমা দিন"
    />
  );
}
