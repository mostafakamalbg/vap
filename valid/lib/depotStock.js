import { BusinessRecord, Invoice, Product } from './models.js';
import { getLogisticOfficerDepotId, getProductsForDepot } from '../shared/depots.js';

export async function getLogisticDepotProducts(user) {
  const depotId = getLogisticOfficerDepotId(user);
  if (!depotId) return [];
  const [products, invoices, stockInRecords] = await Promise.all([
    Product.find({}).lean(),
    Invoice.find({}).lean(),
    BusinessRecord.find({ type: 'stockInLogs' }).select('recordId data').lean()
  ]);
  const stockInLogs = stockInRecords.map((record) => ({
    ...record.data,
    id: record.data?.id || record.recordId
  }));
  return getProductsForDepot(products, invoices, stockInLogs, depotId);
}
