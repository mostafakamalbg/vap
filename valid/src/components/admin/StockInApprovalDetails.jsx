import React from 'react';
import { formatBDNumber } from '../../utils/bengali';

function getStockInApprovalChanges(request) {
  const snapshots = (Array.isArray(request.original) ? request.original : [request.original])
    .filter(Boolean);
  const originals = snapshots.map((entry) => entry.data || entry);
  if (Array.isArray(request.proposed?.changes)) return request.proposed.changes;
  if (request.requestType === 'stock_in_delete') {
    return originals.map((oldEntry, index) => ({
      id: snapshots[index].id || oldEntry.id,
      oldEntry,
      newEntry: null
    }));
  }

  const proposedEntries = Array.isArray(request.proposed?.entries)
    ? request.proposed.entries
    : request.proposed && !request.proposed.payment ? [request.proposed] : [];
  const originalById = new Map();
  originals.forEach((entry, index) => {
    const snapshotId = String(snapshots[index].id || '');
    const dataId = String(entry.id || '');
    if (snapshotId) originalById.set(snapshotId, entry);
    if (dataId) originalById.set(dataId, entry);
  });
  const proposedById = new Map(proposedEntries.map((entry) => [String(entry.id || ''), entry]));
  const ids = [...new Set([...originalById.keys(), ...proposedById.keys()])].filter(Boolean);
  return ids.flatMap((id) => {
    const oldEntry = originalById.get(id) || null;
    const newEntry = proposedById.get(id) || null;
    if (JSON.stringify(oldEntry) === JSON.stringify(newEntry)) return [];
    return [{ id, oldEntry, newEntry }];
  });
}

function getStockInEntrySummary(entry, emptyLabel) {
  if (!entry) return emptyLabel;
  const product = entry.productName || entry.productId || 'অজানা পণ্য';
  const variant = entry.size || entry.sku;
  const quantity = Number(entry.cartons ?? entry.quantity) || 0;
  const unit = entry.quantityUnit || 'কার্টুন';
  const pieces = Number(entry.quantityPieces) || 0;
  return [
    `${product}${variant ? ` • ${variant}` : ''}`,
    `${formatBDNumber(quantity)} ${unit}${pieces ? ` (${formatBDNumber(pieces)} পিস)` : ''}`,
    entry.date ? `তারিখ: ${entry.date}` : ''
  ].filter(Boolean).join(' • ');
}

export default function StockInApprovalDetails({ request }) {
  const original = (Array.isArray(request.original) ? request.original : [request.original])
    .filter(Boolean)
    .map((entry) => entry.data || entry);
  const changes = getStockInApprovalChanges(request);
  const representative = original[0]
    || changes.find((change) => change.oldEntry || change.newEntry)?.oldEntry
    || changes.find((change) => change.newEntry)?.newEntry
    || {};
  const challanNo = representative.challanNo
    || representative.challanNumber
    || representative.invoiceNo
    || representative.voucherNo
    || request.targetId;
  const proposedRepresentative = changes.find((change) => change.newEntry)?.newEntry;
  const proposedChallanNo = proposedRepresentative?.challanNo
    || proposedRepresentative?.challanNumber
    || proposedRepresentative?.invoiceNo
    || proposedRepresentative?.voucherNo;

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
        <p><span className="font-bold">চালান নম্বর:</span> {challanNo}</p>
        <p><span className="font-bold">তারিখ:</span> {representative.date || '—'}</p>
        {request.requestType === 'stock_in_update' && proposedRepresentative && (
          <>
            <p><span className="font-bold">প্রস্তাবিত চালান নম্বর:</span> {proposedChallanNo || '—'}</p>
            <p><span className="font-bold">প্রস্তাবিত তারিখ:</span> {proposedRepresentative.date || '—'}</p>
          </>
        )}
        {request.requestType === 'stock_in_delete' && (
          <p className="mt-1 font-semibold text-rose-700">অনুমোদন করলে তালিকাভুক্ত পণ্যের স্টক চালান অনুযায়ী কমবে।</p>
        )}
      </div>
      {changes.map((change) => (
        <div key={change.id} className="grid gap-3 rounded-lg border border-slate-200 p-3 lg:grid-cols-2">
          <div className="min-w-0 rounded-md bg-rose-50 p-3">
            <h3 className="mb-1 text-xs font-black text-rose-800">আগের তথ্য</h3>
            <p className="break-words text-sm text-slate-800">{getStockInEntrySummary(change.oldEntry, 'আগে চালানে ছিল না')}</p>
          </div>
          <div className="min-w-0 rounded-md bg-emerald-50 p-3">
            <h3 className="mb-1 text-xs font-black text-emerald-800">অনুমোদনের পর</h3>
            <p className="break-words text-sm text-slate-800">{getStockInEntrySummary(change.newEntry, 'চালান থেকে সরানো হবে')}</p>
          </div>
        </div>
      ))}
      {!changes.length && <p className="text-xs text-slate-500">পরিবর্তিত পণ্যের তথ্য পাওয়া যায়নি।</p>}
    </div>
  );
}
