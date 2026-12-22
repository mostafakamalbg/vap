import React, { useMemo, useState } from 'react';
import { getItemPackageCount } from '../../shared/invoiceCartons';
import { getPackageQuantityUnit } from '../../shared/quantityUnits';
import { compareNaturalText } from '../../shared/productSorting';
import { compareInvoiceItemsByIdAndSize } from '../../shared/invoiceSorting';
import { formatBDNumber } from '../utils/bengali';

const MISSING_DEALER_KEY = '__missing_dealer__';
const text = (value) => String(value ?? '').trim();
const formatNumber = (value) => formatBDNumber(value, { maximumFractionDigits: 2 });

function compareProductRows(left, right) {
  const codeOrder = compareNaturalText(left.productCode, right.productCode);
  if (codeOrder !== 0) return codeOrder;
  if (left.productCode && right.productCode) {
    return compareInvoiceItemsByIdAndSize(
      { ...left, productId: left.productCode },
      { ...right, productId: right.productCode }
    );
  }
  return compareInvoiceItemsByIdAndSize(left, right);
}

function findDealer(invoice, dealers) {
  const dealerId = text(invoice?.dealerId);
  const dealerCode = text(invoice?.dealerCode).toLowerCase();
  const dealerName = text(invoice?.dealerName).toLowerCase();
  return dealers.find((dealer) => (
    (dealerId && [dealer?.id, dealer?.dealerId].some((id) => text(id) === dealerId))
    || (dealerCode && text(dealer?.code || dealer?.dealerCode).toLowerCase() === dealerCode)
    || (dealerName && text(dealer?.shopName || dealer?.name).toLowerCase() === dealerName)
  )) || null;
}

export function getInvoiceDealerKey(invoice, dealers = []) {
  const dealer = findDealer(invoice, Array.isArray(dealers) ? dealers : []);
  if (dealer) return `dealer:${text(dealer.id || dealer.dealerId || dealer.code || dealer.shopName)}`;
  if (text(invoice?.dealerId)) return `id:${text(invoice.dealerId)}`;
  if (text(invoice?.dealerCode)) return `code:${text(invoice.dealerCode).toLowerCase()}`;
  if (text(invoice?.dealerName)) return `name:${text(invoice.dealerName).toLowerCase()}`;
  return MISSING_DEALER_KEY;
}

export default function SoldProductCartonSummary({
  invoices = [],
  products = [],
  dealers = [],
  aggregateByProduct = false,
  showDealerFilter = true,
  printSectionId = '',
  onPrint
}) {
  const [selectedDealer, setSelectedDealer] = useState('');
  const safeInvoices = Array.isArray(invoices)
    ? invoices.filter((invoice) => invoice && typeof invoice === 'object' && !Array.isArray(invoice))
    : [];
  const safeDealers = Array.isArray(dealers) ? dealers.filter(Boolean) : [];
  const safeProducts = Array.isArray(products) ? products.filter(Boolean) : [];
  const productCodes = useMemo(() => new Map(safeProducts.map((product) => [
    String(product.id || ''),
    String(product.productCode || product.code || product.id || '')
  ])), [safeProducts]);
  const productCatalog = useMemo(() => {
    const byId = new Map();
    const byCode = new Map();
    const bySku = new Map();
    safeProducts.forEach((product) => {
      [product.id, product._id].filter(Boolean).forEach((id) => byId.set(text(id), product));
      [product.productCode, product.code].filter(Boolean)
        .forEach((code) => byCode.set(text(code).toLowerCase(), product));
      (product.variants || []).forEach((variant) => {
        if (variant.sku) bySku.set(text(variant.sku).toLowerCase(), { product, variant });
      });
    });
    return { byId, byCode, bySku };
  }, [safeProducts]);

  const dealerOptions = useMemo(() => {
    const options = new Map();
    safeInvoices.forEach((invoice) => {
      const key = getInvoiceDealerKey(invoice, safeDealers);
      if (options.has(key)) return;
      const dealer = findDealer(invoice, safeDealers);
      options.set(key, {
        key,
        label: dealer?.shopName || dealer?.name || invoice.dealerName
          || invoice.dealerCode || invoice.dealerId || 'ডিলার নির্ধারিত নয়'
      });
    });
    return [...options.values()].sort((left, right) => left.label.localeCompare(right.label));
  }, [safeDealers, safeInvoices]);

  const rows = useMemo(() => {
    const summary = new Map();
    safeInvoices.forEach((invoice) => {
      if (['dealer_return', 'factory_damage', 'depot_factory_return'].includes(invoice.invoiceType)) return;
      const dealerKey = getInvoiceDealerKey(invoice, safeDealers);
      if (selectedDealer && dealerKey !== selectedDealer) return;
      const dealer = findDealer(invoice, safeDealers);
      const dealerName = dealer?.shopName || dealer?.name || invoice.dealerName
        || invoice.dealerCode || 'ডিলার নির্ধারিত নয়';
      (Array.isArray(invoice.items) ? invoice.items : []).forEach((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return;
        const productId = text(item.productId);
        const sku = text(item.sku);
        const catalogMatch = productCatalog.byId.get(productId)
          ? { product: productCatalog.byId.get(productId) }
          : productCatalog.byCode.get(text(item.productCode || item.code).toLowerCase())
            ? { product: productCatalog.byCode.get(text(item.productCode || item.code).toLowerCase()) }
            : productCatalog.bySku.get(sku.toLowerCase());
        const catalogProduct = catalogMatch?.product;
        const catalogVariant = catalogMatch?.variant
          || (catalogProduct?.variants || []).find((variant) => text(variant.sku) === sku);
        const productName = text(item.productName) || text(catalogProduct?.name) || 'পণ্য';
        const productCode = productCodes.get(productId)
          || text(item.productCode || item.code || catalogProduct?.productCode || catalogProduct?.code);
        const normalizedItem = {
          ...item,
          productName: [text(item.productName), text(catalogProduct?.name)].filter(Boolean).join(' '),
          generic: [text(item.generic), text(catalogProduct?.generic)].filter(Boolean).join(' '),
          packPerBox: item.packPerBox ?? catalogVariant?.packPerBox,
          unit: item.unit || catalogVariant?.unit
        };
        const productKey = productCode || productId || productName;
        const packKey = text(item.size) || sku;
        const key = aggregateByProduct
          ? `${productKey}::${packKey}`
          : `${dealerKey}::${productId || productCode || productName}::${sku}`;
        const row = summary.get(key) || {
          key,
          productId,
          sku,
          dealerName,
          productCode,
          productName,
          size: text(item.size),
          quantityUnit: getPackageQuantityUnit(normalizedItem),
          unit: text(normalizedItem.unit) || 'পিস/বোতল',
          packages: 0,
          units: 0,
          amount: 0
        };
        const packages = getItemPackageCount(normalizedItem);
        const packPerBox = Number(normalizedItem.packPerBox);
        const totalUnits = normalizedItem.totalPieces == null || normalizedItem.totalPieces === ''
          ? Number.NaN
          : Number(normalizedItem.totalPieces);
        const listedAmount = Number(item.total);
        const cartonPrice = Number(item.cartonPrice);
        const grossAmount = Number.isFinite(listedAmount) && listedAmount !== 0
          ? listedAmount
          : packages * (Number.isFinite(cartonPrice) ? cartonPrice : 0);
        row.packages += packages;
        row.units += Number.isFinite(totalUnits)
          ? totalUnits
          : packages * (Number.isFinite(packPerBox) && packPerBox > 0 ? packPerBox : 1);
        row.amount += grossAmount * (1 - (Number(item.commission) || 0) / 100);
        summary.set(key, row);
      });
    });
    return [...summary.values()].sort((left, right) => (
      aggregateByProduct
        ? compareProductRows(left, right)
        : left.dealerName.localeCompare(right.dealerName)
          || left.productName.localeCompare(right.productName)
          || left.size.localeCompare(right.size)
    ));
  }, [aggregateByProduct, productCatalog, productCodes, safeDealers, safeInvoices, selectedDealer]);
  const totals = rows.reduce((result, row) => ({
    packages: result.packages + row.packages,
    units: result.units + row.units,
    amount: result.amount + row.amount
  }), { packages: 0, units: 0, amount: 0 });

  return (
    <section
      data-dashboard-print={printSectionId || undefined}
      className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="font-black text-slate-900">বিক্রিত পণ্যের কার্টুন/বস্তা সংখ্যা</h2>
          <p className="text-xs text-slate-500">
            {aggregateByProduct
              ? 'ফিল্টার অনুযায়ী পণ্য, কার্টুন/বস্তা, মোট একক ও বিক্রয় মূল্য'
              : 'ডিলার অনুযায়ী পণ্য, কার্টুন/বস্তা, মোট একক ও বিক্রয় মূল্য'}
          </p>
        </div>
        <div className="no-print flex w-full flex-wrap items-end justify-end gap-2 sm:w-auto">
          {onPrint && (
            <button type="button" onClick={onPrint} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700">
              প্রিন্ট
            </button>
          )}
          {showDealerFilter && (
            <label className="text-xs font-semibold text-slate-600">
              ডিলার
              <select
                value={selectedDealer}
                onChange={(event) => setSelectedDealer(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">সব ডিলার</option>
                {dealerOptions.map((dealer) => (
                  <option key={dealer.key} value={dealer.key}>{dealer.label}</option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>
      <div className="max-h-[28rem] overflow-auto">
        <table className={`w-full ${aggregateByProduct ? 'min-w-[760px]' : 'min-w-[860px]'} text-left text-xs`}>
          <thead className="sticky top-0 bg-slate-50 text-slate-600">
            <tr>
              {!aggregateByProduct && <th className="px-4 py-3">ডিলার</th>}
              <th className="px-4 py-3">প্রোডাক্ট কোড</th>
              <th className="px-4 py-3">পণ্য</th>
              <th className="px-4 py-3">প্যাক সাইজ</th>
              <th className="px-4 py-3 text-right">কার্টুন/বস্তা</th>
              <th className="px-4 py-3 text-right">মোট একক</th>
              <th className="px-4 py-3 text-right">বিক্রয় মূল্য</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => (
              <tr key={row.key}>
                {!aggregateByProduct && <td className="px-4 py-2.5 font-semibold">{row.dealerName}</td>}
                <td className="px-4 py-2.5 font-bold">{row.productCode || '—'}</td>
                <td className="px-4 py-2.5">{row.productName}</td>
                <td className="px-4 py-2.5">{row.size || '—'}</td>
                <td className="px-4 py-2.5 text-right font-bold">{formatNumber(row.packages)} {row.quantityUnit}</td>
                <td className="px-4 py-2.5 text-right">{formatNumber(row.units)} {row.unit}</td>
                <td className="px-4 py-2.5 text-right font-semibold">৳{formatNumber(row.amount)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={aggregateByProduct ? 6 : 7} className="px-4 py-8 text-center text-slate-500">কোনো বিক্রিত পণ্যের তথ্য পাওয়া যায়নি।</td></tr>
            )}
            <tr className="bg-blue-50 font-black">
              <td colSpan={aggregateByProduct ? 3 : 4} className="px-4 py-2">মোট</td>
              <td className="px-4 py-2 text-right">{formatNumber(totals.packages)}</td>
              <td className="px-4 py-2 text-right">{formatNumber(totals.units)}</td>
              <td className="px-4 py-2 text-right">৳{formatNumber(totals.amount)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
