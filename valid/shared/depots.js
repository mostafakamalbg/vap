import { getInvoiceStockChanges } from './invoiceStock.js';
import { STOCK_RECONCILIATION_START_DATE } from './stockReconciliation.js';
import { isSuperAdminRole, normalizeRole } from './roles.js';

export const DEFAULT_DEPOT_ID = 'rangpur';
export const HEAD_OFFICE_DEPOT_ID = 'head-office';

export const DEPOTS = Object.freeze([
  { id: HEAD_OFFICE_DEPOT_ID, name: 'হেড অফিস' },
  { id: DEFAULT_DEPOT_ID, name: 'রংপুর ডিপো' },
  { id: 'dhaka', name: 'ঢাকা ডিপো' },
  { id: 'chattogram', name: 'চট্টগ্রাম ডিপো' },
  { id: 'rajshahi', name: 'রাজশাহী ডিপো' },
  { id: 'khulna', name: 'খুলনা ডিপো' },
  { id: 'sylhet', name: 'সিলেট ডিপো' },
  { id: 'barishal', name: 'বরিশাল ডিপো' },
  { id: 'mymensingh', name: 'ময়মনসিংহ ডিপো' }
]);

export const DEPOT_CODES = Object.freeze({
  rangpur: 'RNG',
  dhaka: 'DHK',
  chattogram: 'CTG',
  rajshahi: 'RAJ',
  khulna: 'KHL',
  sylhet: 'SYL',
  barishal: 'BAR',
  mymensingh: 'MYM'
});

const DEPOT_IDS = new Set(DEPOTS.map(({ id }) => id));

export function getDepotCode(depotId) {
  const depotKey = String(depotId || '').trim();
  return DEPOT_CODES[depotKey] || DEPOT_CODES[DEFAULT_DEPOT_ID] || 'RNG';
}

export function isValidDepotId(depotId) {
  return DEPOT_IDS.has(String(depotId || '').trim());
}

export function resolveRecordDepotId(record) {
  const depotId = record?.depotId;
  return depotId == null || String(depotId).trim() === ''
    ? DEFAULT_DEPOT_ID
    : String(depotId).trim();
}

export function canAccessHeadOfficeStock(role) {
  const normalizedRole = normalizeRole(role);
  return ['Admin', 'General Admin'].includes(normalizedRole)
    || isSuperAdminRole(normalizedRole);
}

function addMovement(movements, productId, sku, change) {
  const key = `${productId}\u0000${sku}`;
  const current = movements.get(key) || { productId, sku, cartons: 0, pieces: 0, damagePieces: 0 };
  current.cartons += Number(change.cartons) || 0;
  current.pieces += Number(change.pieces) || 0;
  current.damagePieces += Number(change.damagePieces) || 0;
  movements.set(key, current);
}

function getDepotMovements(invoices, stockInLogs, depotId, includeOtherDepots = false) {
  const includesDepot = (record) => (
    includeOtherDepots
      ? resolveRecordDepotId(record) !== depotId
      : resolveRecordDepotId(record) === depotId
  );
  const movements = new Map();
  stockInLogs.forEach((entry) => {
    if (
      entry?.deletedAt
      || entry?.date < STOCK_RECONCILIATION_START_DATE
      || !includesDepot(entry)
    ) return;
    const cartons = Math.trunc(Number(entry.cartons ?? entry.quantity) || 0);
    const pieces = Number(entry.quantityPieces)
      || cartons * (Number(entry.packPerBox) || 1);
    addMovement(movements, entry.productId, entry.sku, {
      cartons,
      pieces,
      damagePieces: 0
    });
  });

  invoices.forEach((invoice) => {
    if (
      invoice?.date < STOCK_RECONCILIATION_START_DATE
      || !includesDepot(invoice)
    ) return;
    getInvoiceStockChanges(null, invoice).forEach((change) => {
      addMovement(movements, change.productId, change.sku, change);
    });
  });
  return movements;
}

export function getProductsForDepot(products, invoices = [], stockInLogs = [], depotId = DEFAULT_DEPOT_ID) {
  const isLegacyDepot = depotId === DEFAULT_DEPOT_ID;
  const otherDepotMovements = isLegacyDepot
    ? getDepotMovements(invoices, stockInLogs, DEFAULT_DEPOT_ID, true)
    : getDepotMovements(invoices, stockInLogs, depotId);

  return products.map((product) => ({
    ...product,
    variants: (product.variants || []).map((variant) => {
      const key = `${product.id}\u0000${variant.sku}`;
      const movement = otherDepotMovements.get(key);
      if (!movement) {
        return isLegacyDepot
          ? variant
          : { ...variant, stock: 0, stockCartons: 0, damageStock: 0 };
      }
      const currentStock = Number(variant.stock) || 0;
      const currentStockCartons = variant.stockCartons == null
        ? Math.floor(currentStock / (Number(variant.packPerBox) || 1))
        : Number(variant.stockCartons) || 0;
      return {
        ...variant,
        stockCartons: isLegacyDepot
          ? currentStockCartons - movement.cartons
          : movement.cartons,
        stock: isLegacyDepot
          ? currentStock - movement.pieces
          : movement.pieces,
        damageStock: isLegacyDepot
          ? (Number(variant.damageStock) || 0) - movement.damagePieces
          : movement.damagePieces
      };
    })
  }));
}
