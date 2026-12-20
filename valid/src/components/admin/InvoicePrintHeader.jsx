import React from 'react';
import { toBn, toBnDate } from '../../utils/bengali';
import { formatDealerCode, formatInvoiceNumber, formatOfficerCode } from '../../../shared/codes';
import { getBanglaPaymentMethodLabel } from '../../../shared/paymentMethods';
import { LEGACY_INVOICE_SESSION } from '../../../shared/sessions';
import { getInvoiceQuantityParts, getPackageQuantityUnit } from '../../../shared/quantityUnits';
import { getItemCartons } from '../../../shared/invoiceCartons';
import { getInvoiceItemAmounts, getInvoiceSalesAmount, roundCurrency } from '../../../shared/invoiceTotals';
import { sortInvoiceItems } from '../../../shared/invoiceSorting';
import { normalizeHotlineNumber } from '../../../shared/companyContact';
import { resolveRecordDepotId } from '../../../shared/depots';
import { useAgro } from '../../context/AgroContext';
import { formatBDNumber } from '../../utils/bengali';
import CompanyLetterhead from './CompanyLetterhead';
import { getDealerSessionNetDue } from '../../../shared/dealerLedger';
import { normalizeSessionText } from '../../../shared/sessions';
import useCompanySettings from '../../hooks/useCompanySettings';

const INVOICE_COPY_LABELS = ['ডিলার কপি', 'অফিস/হিসাব কপি', 'ডিপো/ডেলিভারি কপি'];

const money = (value) => {
  return `৳${toBn(formatBDNumber(roundCurrency(value)))}`;
};

function getItemValues(item) {
  const cartonCount = Number(item.cartons ?? item.quantity) || 0;
  const retailPieces = Number(item.retailPieces) || 0;
  const amounts = getInvoiceItemAmounts(item);
  const quantityUnit = getPackageQuantityUnit(item);
  const quantityLabel = getInvoiceQuantityParts(item)
    .map(({ quantity, unit }) => `${toBn(quantity)}${unit ? ` ${unit}` : ''}`)
    .join(' + ');
  return {
    cartons: getItemCartons(item),
    quantityLabel: quantityLabel || `০ ${quantityUnit}`,
    unitTradePrice: retailPieces > 0 && cartonCount === 0
      ? roundCurrency(item.piecePrice ?? item.unitPrice)
      : Number(item.cartonPrice) || Number(item.unitPrice) * (Number(item.packPerBox) || 1),
    priceUnit: retailPieces > 0 && cartonCount === 0 ? `/${item.unit || 'পিস'}` : '',
    tradePrice: amounts.total,
    commissionPercent: Number(item.commission) || 0,
    commission: amounts.commissionAmount,
    net: amounts.netTotal
  };
}

function getReturnValues(item) {
  const quantity = Number(item.quantity ?? item.quantityPieces) || 0;
  const packPerBox = Number(item.packPerBox) || 1;
  const price = Number(item.price ?? item.unitPrice) || 0;
  return {
    quantity,
    cartons: Math.floor(quantity / packPerBox),
    loosePieces: quantity % packPerBox,
    price,
    total: roundCurrency(Number(item.total) || quantity * price)
  };
}

function getProductDescription(item) {
  const size = String(item.size || '').trim();
  const packPerBox = Number(item.packPerBox) || 1;
  const packageSize = size && packPerBox > 1 && !/[×x]/i.test(size)
    ? `${size} × ${toBn(packPerBox)}`
    : size;
  return `${toBn(item.productName || 'পণ্য')}${packageSize ? ` (${toBn(packageSize)})` : ''}`;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export default function InvoicePrintHeader({ invoice: invoiceValue }) {
  const { dealers: dealerValues, products: productValues, depots, getDealerSummary, currentUser } = useAgro();
  const { settings: companySettings } = useCompanySettings(currentUser?.companyId || 'valid-agro');
  const invoice = isRecord(invoiceValue) ? invoiceValue : null;
  if (!invoice) return null;
  const isDepotFactoryReturn = invoice.invoiceType === 'depot_factory_return';
  const transport = String(invoice.transport || '').trim();
  const transportNumber = String(invoice.transportNumber || '').trim();
  const transportLabel = isDepotFactoryReturn
    ? 'কভার্ড ভ্যান / যানবাহন:'
    : transport && transportNumber
      ? 'পরিবহনের মাধ্যম / নাম্বার:'
      : 'পরিবহনের মাধ্যম:';
  const transportValue = isDepotFactoryReturn
    ? [
      transport,
      transportNumber ? `গাড়ির নং: ${transportNumber}` : ''
    ].filter(Boolean).join(' • ') || '—'
    : transport
      ? `${transport}${transportNumber ? ` (গাড়ির নং: ${transportNumber})` : ''}`
      : '—';

  const dealers = Array.isArray(dealerValues) ? dealerValues.filter(isRecord) : [];
  const products = Array.isArray(productValues) ? productValues.filter(isRecord) : [];
  const invoiceDealerCode = formatDealerCode(invoice.dealerCode || invoice.dealerId);
  const dealer = dealers.find((entry) => (
    entry.id === invoice.dealerId
    || formatDealerCode(entry.code || entry.id) === invoiceDealerCode
  ));
  const isDealerReturn = invoice.invoiceType === 'dealer_return';
  const depot = (Array.isArray(depots) ? depots : []).find((entry) => (
    entry.id === resolveRecordDepotId(invoice)
  ));
  const items = sortInvoiceItems(
    Array.isArray(invoice.items) ? invoice.items.filter(isRecord) : [],
    products
  );
  const returns = sortInvoiceItems(
    Array.isArray(invoice.returnAdjustments) ? invoice.returnAdjustments.filter(isRecord) : [],
    products
  );
  const itemTotals = items.reduce((totals, item) => {
    const values = getItemValues(item);
    totals.cartons += values.cartons;
    totals.tradePrice += values.tradePrice;
    totals.commission += values.commission;
    totals.net += values.net;
    return totals;
  }, { cartons: 0, tradePrice: 0, commission: 0, net: 0 });
  const returnTotal = roundCurrency(
    returns.reduce((sum, item) => sum + getReturnValues(item).total, 0)
      || Number(invoice.returnAdjustmentTotal) || 0
  );
  const transportCost = roundCurrency(invoice.transportCost);
  const invoiceNet = getInvoiceSalesAmount(invoice)
    || itemTotals.net + transportCost - returnTotal;
  const invoiceSession = normalizeSessionText(invoice.session);
  const dealerSummary = isDealerReturn && dealer
    ? getDealerSummary(dealer.id)
    : null;
  const sessionDue = dealerSummary
    ? getDealerSessionNetDue(
      dealerSummary,
      invoiceSession,
      String(invoice.id || invoice.invoiceNo || '')
    )
    : 0;
  const previousDue = isDealerReturn
    ? roundCurrency(
      Number(invoice.previousDue) || roundCurrency(sessionDue + getInvoiceSalesAmount(invoice))
    )
    : roundCurrency(invoice.previousDue);
  const paidAmount = roundCurrency(invoice.paidAmount);
  const storedDue = invoice.currentDue ?? invoice.dueAmount;
  const currentDue = isDealerReturn
    ? roundCurrency(previousDue - Math.abs(invoiceNet))
    : storedDue == null
      ? Math.max(0, invoiceNet + previousDue - paidAmount)
      : roundCurrency(storedDue);
  const paymentMethod = companySettings.paymentMethods.find((method) => (
    method?.value === invoice.paymentMethod
  ))?.label || getBanglaPaymentMethodLabel(invoice.paymentMethod);
  const visibleInvoiceCustomFields = (Array.isArray(companySettings.customFields)
    ? companySettings.customFields
    : [])
    .filter((field) => field?.module === 'invoice' && field?.enabled
      && String(invoice.customValues?.[field.id] ?? '').trim())
    .sort((left, right) => Number(left?.order || 0) - Number(right?.order || 0));
  const visiblePaymentCustomFields = (Array.isArray(companySettings.customFields)
    ? companySettings.customFields
    : [])
    .filter((field) => field?.module === 'payment' && field?.enabled
      && String(invoice.paymentCustomValues?.[field.id] ?? '').trim())
    .sort((left, right) => Number(left?.order || 0) - Number(right?.order || 0));
  const visibleHeaderFields = (Array.isArray(companySettings.invoiceHeaderFields)
    ? companySettings.invoiceHeaderFields
    : []).filter((field) => field?.enabled && String(field?.label || '').trim()
      && String(field?.value || '').trim());
  const isFactoryReturn = ['depot_factory_return', 'factory_damage'].includes(invoice.invoiceType);
  const isReturnInvoice = isDealerReturn || isFactoryReturn;
  const copyLabels = isDepotFactoryReturn
    ? ['ডিপো কপি', 'ফ্যাক্টরি/অফিস কপি', 'রেকর্ড কপি']
    : INVOICE_COPY_LABELS;
  const defaultComment = isDealerReturn
    ? 'ডিলারের ফেরত পণ্য সঠিকভাবে বুঝে গ্রহণ করা হলো।'
    : isFactoryReturn
      ? 'ডিপো থেকে ফেরত পণ্য সঠিকভাবে বুঝে গ্রহণ করা হলো।'
      : 'চালানের পণ্য সঠিক পরিমাণে বুঝে দেওয়া হলো।';
  const defaultNote = 'ইনভয়েস মোতাবেক পণ্য বুঝিয়া পাইলাম।';

  const invoiceSheet = (
    <article className="invoice-print-sheet invoice-copy mx-auto w-full max-w-4xl bg-white p-4 text-slate-900 sm:p-8">
      <header className="invoice-company-header">
        <CompanyLetterhead className="invoice-print-letterhead" />
        {visibleHeaderFields.length > 0 && (
          <div className="mt-1 flex flex-wrap justify-center gap-x-3 text-xs">
            {visibleHeaderFields.map((field, index) => (
              <span key={`${field.label}-${index}`}><strong>{toBn(field.label)}:</strong> {toBn(field.value)}</span>
            ))}
          </div>
        )}
        <div className="invoice-session-badge">সেশন: {toBn(invoice.session || LEGACY_INVOICE_SESSION)}</div>
        <h2 className="invoice-title-bar">
          {isDepotFactoryReturn
            ? 'ডিপো থেকে ফ্যাক্টরিতে/অফিসে (ড্যামেজ/এক্সপায়ারি) ফেরত'
            : invoice.invoiceType === 'factory_damage'
              ? 'ডিপো থেকে ফ্যাক্টরি/ওয়্যারহাউসে ফেরত'
            : invoice.invoiceType === 'dealer_return'
              ? 'ডিলার কর্তৃক পণ্য ফেরত'
              : 'ডিলার ইনভয়েস কপি'}
        </h2>
      </header>

      <section className="invoice-parties-grid">
        {isDepotFactoryReturn ? (
          <div className="invoice-party">
            <h2>ডিপো তথ্য</h2>
            <p><strong>ডিপো:</strong> {toBn(depot?.name || invoice.depotId || '—')}</p>
            <p><strong>ড্যামেজ রিটার্ন সিরিয়াল:</strong> {toBn(invoice.damageReturnNo || invoice.invoiceNo || invoice.id || '—')}</p>
          </div>
        ) : (
          <div className="invoice-party">
            <h2>ডিলার তথ্য</h2>
            <p><strong>ডিলার কোড:</strong> {toBn(formatDealerCode(invoice.dealerCode || invoice.dealerId || '—'))}</p>
            <p><strong>প্রতিষ্ঠান:</strong> {toBn(invoice.dealerName || dealer?.shopName || '—')}</p>
            <p><strong>প্রোপাইটর:</strong> {toBn(invoice.dealerProprietor || dealer?.proprietor || '—')}</p>
            <p><strong>ঠিকানা:</strong> {toBn(invoice.dealerAddress || dealer?.address || dealer?.businessAddress || '—')}</p>
            <p><strong>মোবাইল:</strong> {toBn(normalizeHotlineNumber(invoice.dealerPhone || dealer?.phone || dealer?.mobile || dealer?.phoneNumber || '—'))}</p>
          </div>
        )}
        <div className="invoice-party invoice-party-invoice">
          <h2>{isDepotFactoryReturn ? 'ফেরত তথ্য' : 'চালান তথ্য'}</h2>
          <p><strong>চালান নং:</strong> {toBn(invoice.challanNo || '—')}</p>
          {!isDepotFactoryReturn && (
            <p><strong>ইনভয়েস নং:</strong> {toBn(formatInvoiceNumber(invoice.invoiceNo || invoice.id || 'সংরক্ষণের পর নির্ধারিত হবে'))}</p>
          )}
          <p><strong>তারিখ:</strong> {toBnDate(invoice.date)}</p>
          {!isDepotFactoryReturn && (
            <p className="invoice-officer-code"><strong>অফিসার কোড:</strong> {toBn(formatOfficerCode(invoice.officerCode, invoice.officerDesignation) || invoice.officerId || '—')}</p>
          )}
          <p><strong>{transportLabel}</strong> {toBn(transportValue)}</p>
        </div>
      </section>

      {visibleInvoiceCustomFields.length > 0 && (
        <section className="invoice-parties-grid">
          <div className="invoice-party">
            <h2>অতিরিক্ত ইনভয়েস তথ্য</h2>
            {visibleInvoiceCustomFields.map((field) => (
              <p key={field.id}><strong>{toBn(field.label)}:</strong> {toBn(String(invoice.customValues?.[field.id] ?? ''))}</p>
            ))}
          </div>
        </section>
      )}

      <section className="invoice-table-section">
        <h2 className="invoice-section-heading">
          {isDepotFactoryReturn ? 'ফেরত পণ্য ও পরিমাণের তালিকা' : 'সরবরাহকৃত পণ্য ও পরিমাণের তালিকা'}
        </h2>
        <div className="invoice-table-scroll">
          <table className="invoice-items-table">
            <colgroup>
              <col className="invoice-col-index" />
              <col className="invoice-col-product" />
              <col className="invoice-col-cartons" />
              <col className="invoice-col-unit-price" />
              <col className="invoice-col-trade" />
              <col className="invoice-col-commission-percent" />
              <col className="invoice-col-commission" />
              <col className="invoice-col-net" />
            </colgroup>
            <thead>
              <tr>
                <th>নং</th>
                <th>পণ্যের নাম ও প্যাক সাইজ</th>
                <th>পরিমাণ</th>
                <th>ট্রেড প্রাইজ</th>
                <th>মোট ট্রেড প্রাইজ</th>
                <th>কমিশন (%)</th>
                <th>কমিশন এ্যামাউন্ট</th>
                <th>নীট মূল্য</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => {
                const values = getItemValues(item);
                return (
                  <tr key={`${item.sku || item.productId}-${index}`}>
                    <td className="invoice-number-cell">{toBn(index + 1)}</td>
                    <td className="invoice-product-name">
                      {getProductDescription(item)}
                    </td>
                    <td>{toBn(values.quantityLabel)}</td>
                    <td>{money(values.unitTradePrice)}{toBn(values.priceUnit)}</td>
                    <td>{money(values.tradePrice)}</td>
                    <td>{toBn(values.commissionPercent)}%</td>
                    <td>{money(values.commission)}</td>
                    <td>{money(values.net)}</td>
                  </tr>
                );
              })}
              {!items.length && (
                <tr><td colSpan="8" className="invoice-empty-row">কোনো পণ্য নেই</td></tr>
              )}
              <tr className="invoice-table-total">
                <th colSpan="2">মোট কার্টুন/বস্তা (সমতুল্য)</th>
                <th>{toBn(itemTotals.cartons)}</th>
                <th>—</th>
                <th>{money(itemTotals.tradePrice)}</th>
                <th>—</th>
                <th>{money(itemTotals.commission)}</th>
                <th>{money(itemTotals.net)}</th>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {returns.length > 0 && (
        <section className="invoice-table-section">
          <h2 className="invoice-section-heading">মেয়াদ উত্তীর্ণ / ফেরত পণ্য সমন্বয় (বিল কর্তন):</h2>
          <div className="invoice-table-scroll">
            <table className="invoice-returns-table">
              <colgroup>
                <col className="invoice-return-product" />
                <col className="invoice-return-quantity" />
                <col className="invoice-return-price" />
                <col className="invoice-return-total" />
              </colgroup>
              <thead>
                <tr>
                  <th>ফেরত পণ্য ও সাইজ</th>
                  <th>সংখ্যা</th>
                  <th>দর (ট)</th>
                  <th>সমন্বয় কর্তন (ট)</th>
                </tr>
              </thead>
              <tbody>
                {returns.map((item, index) => {
                  const values = getReturnValues(item);
                  const quantityUnit = getPackageQuantityUnit(item);
                  return (
                    <tr key={`${item.sku || item.productId}-return-${index}`}>
                      <td className="invoice-product-name">{getProductDescription({ ...item, productName: item.productName || 'ফেরত পণ্য' })}</td>
                      <td>{quantityUnit === 'কার্টুন'
                          ? <>{toBn(values.cartons)} কার্টুন{values.loosePieces > 0 && toBn(` ${values.loosePieces} ${item.unit || 'পিস/বোতল'}`)}</>
                          : <>{toBn(values.quantity)} {toBn(quantityUnit)}</>}</td>
                      <td>{money(values.price)}</td>
                      <td className="invoice-return-deduction">− {money(values.total)}</td>
                    </tr>
                  );
                })}
                <tr className="invoice-table-total">
                  <th colSpan="3">মোট ফেরত সমন্বয়</th>
                  <th className="invoice-return-deduction">− {money(returnTotal)}</th>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="invoice-summary-grid">
        <div className="invoice-notes">
          <h2 className="invoice-section-heading">বিতরণ ও পরিশোধের বিবরণ</h2>
          <p>
            <strong>{isDepotFactoryReturn ? 'ফেরতের কারণ / মন্তব্য:' : 'চালান মন্তব্য:'}</strong>{' '}
            {toBn(isDepotFactoryReturn
              ? invoice.note || invoice.returnReason || 'ড্যামেজ / এক্সপায়ারি পণ্য ফেরত'
              : invoice.deliveryComment || defaultComment)}
          </p>
          <p><strong>পরিশোধের মাধ্যম:</strong> {paymentMethod}</p>
          {visiblePaymentCustomFields.map((field) => (
            <p key={field.id}><strong>{toBn(field.label)}:</strong> {toBn(String(invoice.paymentCustomValues?.[field.id] ?? ''))}</p>
          ))}
          <p><strong>পরিবেশক ঘোষণা:</strong> {toBn(invoice.note || defaultNote)}</p>
        </div>
        <div className="invoice-totals">
          <div><span>মোট কার্টুন/বস্তা</span><strong>{toBn(itemTotals.cartons)}</strong></div>
          <div><span>মোট ট্রেড প্রাইজ</span><strong>{money(itemTotals.tradePrice)}</strong></div>
          <div><span>ট্রেড কমিশন</span><strong>− {money(itemTotals.commission)}</strong></div>
          {transportCost > 0 && <div><span>পরিবহন খরচ</span><strong>+ {money(transportCost)}</strong></div>}
          {returns.length > 0 && <div><span>ফেরত মাল সমন্বয় কর্তন</span><strong>− {money(returnTotal)}</strong></div>}
          <div className="invoice-total-emphasis"><span>চালানের নীট বিল</span><strong>{money(invoiceNet)}</strong></div>
          <div><span>পূর্বের বকেয়া</span><strong>+ {money(previousDue)}</strong></div>
          <div><span>নগদ / চেক জমা</span><strong>− {money(paidAmount)}</strong></div>
          <div className="invoice-due-total"><span>বর্তমান অবশিষ্ট বকেয়া</span><strong>{money(currentDue)}</strong></div>
        </div>
      </section>

      <footer className="invoice-signatures">
        {isDepotFactoryReturn ? (
          <>
            <div>ডিপো কর্তৃপক্ষের স্বাক্ষর ও সিল</div>
            <div>ফ্যাক্টরি / অফিসে গ্রহণকারীর স্বাক্ষর ও তারিখ</div>
            <div>যাচাইকারীর স্বাক্ষর ও তারিখ</div>
          </>
        ) : (
          <>
            <div>{isReturnInvoice ? 'ফেরত প্রদানকারী পরিবেশকের স্বাক্ষর ও সিল' : 'পরিবেশকের স্বাক্ষর ও সীল'}</div>
            <div>সেলস অফিসারের স্বাক্ষর ও তারিখ</div>
            <div>কোম্পানির পক্ষে লজিস্টিক অফিসারের স্বাক্ষর ও তারিখ</div>
          </>
        )}
      </footer>
    </article>
  );

  return (
    <div className="invoice-print-copies">
      {copyLabels.map((copyLabel) => React.cloneElement(invoiceSheet, {
        key: copyLabel,
        children: [
          <div key="copy-label" className="invoice-copy-label">{copyLabel}</div>,
          ...React.Children.toArray(invoiceSheet.props.children)
        ]
      }))}
    </div>
  );
}
