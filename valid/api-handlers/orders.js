import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import dbConnect from '../lib/mongodb.js';
import { Invoice, Order, Product, User } from '../lib/models.js';
import { reserveNextInvoiceNumber } from '../lib/invoiceNumbering.js';
import { authorize, hasSuperAdminAccess } from '../lib/auth.js';
import { getBangladeshBusinessDate, getInvoiceSessionForDate } from '../shared/sessions.js';
import { isDealerAssignedToOfficer, normalizeOfficerCode } from '../shared/codes.js';
import { getDealersWithOfficerCodes } from '../lib/dealerAssignments.js';
import { getPackageQuantityUnit } from '../shared/quantityUnits.js';
import { STOCK_RECONCILIATION_START_DATE } from '../shared/stockReconciliation.js';
import {
  ADMIN_ROLES,
  ASM_ROLE,
  LOGISTIC_OFFICER_ROLE,
  OFFICER_ROLE,
  isLogisticOfficerRole,
  SO_ROLE,
  isSalesOfficerRole
} from '../shared/roles.js';
import { HIERARCHY_ROLE_VALUES } from '../shared/roles.js';
import { resolveHierarchyScope } from '../lib/hierarchy.js';
import { buildOfficerOwnerFilter } from '../shared/hierarchy.js';
import { sortProductsByCode, sortProductItemsByInventory } from '../shared/productSorting.js';
import {
  DEFAULT_DEPOT_ID,
  getDepotCode,
  getDepotRecordFilter,
  getLogisticOfficerDepotId,
  isValidDepotId,
  resolveRecordDepotId
} from '../shared/depots.js';

async function loadOrderItems(requestedItems, session = null) {
  if (!Array.isArray(requestedItems) || requestedItems.length < 1 || requestedItems.length > 50) {
    const error = new Error('অর্ডারে ১ থেকে ৫০টি পণ্য থাকতে হবে।');
    error.statusCode = 400;
    throw error;
  }

  const items = [];
  const loadedProducts = new Map();
  for (const requested of requestedItems) {
    const cartons = Number(requested?.cartons);
    if (!requested?.productId || !requested?.sku || !Number.isSafeInteger(cartons) || cartons < 1) {
      const error = new Error('প্রতিটি পণ্যের সঠিক কার্টুন সংখ্যা দিন।');
      error.statusCode = 400;
      throw error;
    }
    const productQuery = Product.findOne({ id: requested.productId });
    if (session) productQuery.session(session);
    const product = await productQuery.lean();
    const variant = product?.variants?.find((entry) => entry.sku === requested.sku);
    if (!variant) {
      const error = new Error('নির্বাচিত পণ্য বা প্যাক সাইজ পাওয়া যায়নি।');
      error.statusCode = 400;
      throw error;
    }
    loadedProducts.set(product.id, product);
    items.push({
      productId: product.id,
      productName: product.name,
      sku: variant.sku,
      size: variant.size,
      packPerBox: Number(variant.packPerBox) || 1,
      cartons,
      cartonPrice: Number(variant.cartonPrice) || 0,
      commission: Number(variant.commission) || 0
    });
  }
  return sortProductItemsByInventory(items, [...loadedProducts.values()]);
}

async function getAssignedDealer(user, dealerId) {
  const normalizedCode = normalizeOfficerCode(user.officerCode);
  const { officers, dealers } = await getDealersWithOfficerCodes();
  const officer = (user.officerId && officers.find((entry) => (
    String(entry.id || entry.officerId || '') === String(user.officerId || '')
  ))) || (normalizedCode && officers.find((entry) => (
    normalizeOfficerCode(entry.code, entry.designation) === normalizedCode
  )));
  const dealer = dealers.find((entry) => entry.id === String(dealerId || ''));
  return isDealerAssignedToOfficer(
    dealer,
    user.officerCode || officer?.code,
    officer?.designation
  ) ? dealer : null;
}

export default async function handler(req, res) {
  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
  const user = await authorize(
    req,
    res,
    [...ADMIN_ROLES, ...HIERARCHY_ROLE_VALUES, LOGISTIC_OFFICER_ROLE]
  );
  if (!user) return;

  try {
    if (req.method === 'GET') {
      const scope = await resolveHierarchyScope(user);
      const filter = isLogisticOfficerRole(user.role)
        ? getDepotRecordFilter(getLogisticOfficerDepotId(user))
        : buildOfficerOwnerFilter(scope);
      const [orders, products] = await Promise.all([
        Order.find(filter).sort({ createdAt: -1 }).lean(),
        Product.find({}).lean()
      ]);
      const orderedProducts = sortProductsByCode(products);
      return res.status(200).json(orders.map((order) => ({
        ...order,
        items: sortProductItemsByInventory(order.items, orderedProducts)
      })));
    }

    if (req.method === 'POST') {
      if (!isSalesOfficerRole(user.role)) return res.status(403).json({ error: 'অর্ডার কেবল অফিসার জমা দিতে পারবেন।' });
      const dealer = await getAssignedDealer(user, req.body?.dealerId);
      if (!dealer) return res.status(400).json({ error: 'আপনার কোডের সঙ্গে যুক্ত ডিলার নির্বাচন করুন।' });
      const date = getBangladeshBusinessDate();
      const invoiceSession = getInvoiceSessionForDate(date);
      if (!invoiceSession) return res.status(400).json({ error: 'এই তারিখের জন্য ইনভয়েস সেশন নির্ধারিত নেই।' });
      const requestedDepotId = req.body?.depotId || dealer.depotId || DEFAULT_DEPOT_ID;
      const depotId = resolveRecordDepotId({ depotId: requestedDepotId });
      if (!isValidDepotId(depotId)) return res.status(400).json({ error: 'সঠিক ডিপো নির্বাচন করুন।' });

      const items = await loadOrderItems(req.body?.items);
      let order;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const year = Number(date.slice(0, 4));
        const number = await reserveNextInvoiceNumber(depotId);
        try {
          order = await Order.create({
            id: `ORD-${year}-${randomUUID().slice(0, 8).toUpperCase()}`,
            invoiceNo: number.invoiceNo,
            seqNumber: number.seqNumber,
            depotId,
            depotCode: number.depotCode,
            date,
            session: invoiceSession,
            dealerId: dealer.id,
            dealerCode: dealer.code,
            dealerName: dealer.shopName,
            dealerProprietor: dealer.proprietor || '',
            dealerAddress: dealer.address || '',
            dealerPhone: dealer.phone || '',
            officerId: user.officerId,
            officerCode: user.officerCode,
            officerName: user.name,
            items,
            note: String(req.body?.note || '').slice(0, 500),
            status: 'pending_approval'
          });
          break;
        } catch (error) {
          if (error?.code !== 11000 || !error.keyPattern?.invoiceNo) throw error;
        }
      }
      if (!order) return res.status(409).json({ error: 'ইনভয়েস নম্বর তৈরি করা যায়নি; আবার চেষ্টা করুন।' });
      return res.status(201).json(order);
    }

    const { orderId, status, decisionNote } = req.body || {};
    if (!orderId || !['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid order decision.' });
    }
    const session = await mongoose.startSession();
    let updatedOrder;
    let createdInvoice;
    try {
      await session.withTransaction(async () => {
        const pendingOrderFilter = {
          id: orderId,
          status: { $in: ['pending', 'pending_approval'] }
        };
        const pendingOrder = await Order.findOne(isLogisticOfficerRole(user.role)
          ? {
            $and: [
              pendingOrderFilter,
              getDepotRecordFilter(getLogisticOfficerDepotId(user))
            ]
          }
          : pendingOrderFilter).session(session);
        if (!pendingOrder) {
          const error = new Error('Pending order not found.');
          error.statusCode = 404;
          throw error;
        }

        const isSuperAdmin = await hasSuperAdminAccess(user);
        let canApprove = isSuperAdmin || user.role === LOGISTIC_OFFICER_ROLE;
        if (!canApprove && user.role === ASM_ROLE) {
          const supervisedOfficers = await User.find({
            asmId: user._id,
            role: { $in: [SO_ROLE, OFFICER_ROLE] },
            status: { $in: ['active', 'একটিভ', 'এডমিন', 'সুপার এডমিন'] }
          }).select('officerId officerCode').session(session).lean();
          const orderOfficerCode = normalizeOfficerCode(pendingOrder.officerCode);
          canApprove = supervisedOfficers.some((officer) => {
            const officerCode = normalizeOfficerCode(officer.officerCode);
            return (officer.officerId && String(officer.officerId) === String(pendingOrder.officerId || ''))
              || (officerCode && orderOfficerCode && officerCode === orderOfficerCode);
          });
        }
        if (!canApprove) {
          const error = new Error('এই অর্ডার অনুমোদনের অনুমতি আপনার নেই।');
          error.statusCode = 403;
          throw error;
        }

        if (status === 'approved') {
          if (req.body?.items != null) {
            pendingOrder.items = await loadOrderItems(req.body.items, session);
          }
          const quantitiesByProduct = new Map();
          for (const item of pendingOrder.items) {
            const productItems = quantitiesByProduct.get(item.productId) || new Map();
            productItems.set(
              item.sku,
              (productItems.get(item.sku) || 0) + Number(item.cartons)
            );
            quantitiesByProduct.set(item.productId, productItems);
          }

          for (const [productId, quantitiesBySku] of quantitiesByProduct) {
            const product = await Product.findOne({ id: productId }).session(session);
            if (!product) {
              const error = new Error('অর্ডারের একটি পণ্য আর পাওয়া যাচ্ছে না।');
              error.statusCode = 409;
              throw error;
            }
            const variants = product.variants.map((variant) => {
              const cartons = quantitiesBySku.get(variant.sku) || 0;
              if (!cartons || pendingOrder.date < STOCK_RECONCILIATION_START_DATE) return variant;
              const available = Number(variant.stockCartons) || 0;
              const quantityUnit = getPackageQuantityUnit({
                ...variant,
                productName: product.name,
                generic: product.generic
              });
              const unitsPerPackage = quantityUnit === 'কার্টুন'
                ? (Number(variant.packPerBox) || 1)
                : 1;
              const pieces = cartons * unitsPerPackage;
              return {
                ...variant,
                stockCartons: available - cartons,
                stock: (Number(variant.stock) || 0) - pieces
              };
            });
            product.variants = variants;
            await product.save({ session });
          }

          const items = pendingOrder.items.map((item) => {
            const cartons = Number(item.cartons) || 0;
            const cartonPrice = Number(item.cartonPrice) || 0;
            return {
              ...item.toObject(),
              cartons,
              quantity: cartons,
              totalPieces: cartons * (Number(item.packPerBox) || 1),
              unitPrice: cartonPrice / (Number(item.packPerBox) || 1),
              total: cartons * cartonPrice
            };
          });
          const subtotal = items.reduce((sum, item) => sum + item.total, 0);
          const commissionAmount = items.reduce(
            (sum, item) => sum + item.total * (Number(item.commission) || 0) / 100,
            0
          );
          const totalAmount = Math.max(0, subtotal - commissionAmount);
          const invoiceValues = {
            id: pendingOrder.invoiceNo,
            invoiceNo: pendingOrder.invoiceNo,
            depotCode: pendingOrder.depotCode || getDepotCode(resolveRecordDepotId(pendingOrder)),
            seqNumber: pendingOrder.seqNumber,
            depotId: resolveRecordDepotId(pendingOrder),
            date: pendingOrder.date,
            session: pendingOrder.session,
            officerId: pendingOrder.officerId,
            officerCode: pendingOrder.officerCode,
            officerName: pendingOrder.officerName,
            dealerId: pendingOrder.dealerId,
            dealerCode: pendingOrder.dealerCode,
            dealerName: pendingOrder.dealerName,
            dealerProprietor: pendingOrder.dealerProprietor,
            dealerAddress: pendingOrder.dealerAddress,
            dealerPhone: pendingOrder.dealerPhone,
            items,
            totalCartons: items.reduce((sum, item) => sum + item.cartons, 0),
            subtotal,
            commissionAmount,
            totalAmount,
            grandTotal: totalAmount,
            paidAmount: 0,
            currentDue: totalAmount,
            dueAmount: totalAmount,
            paymentMethod: 'credit',
            invoiceType: 'regular',
            previousDue: 0,
            netPayable: totalAmount,
            note: pendingOrder.note || ''
          };
          [createdInvoice] = await Invoice.create([invoiceValues], { session, ordered: true });
        }

        pendingOrder.status = status;
        pendingOrder.decisionNote = String(decisionNote || '').slice(0, 500);
        pendingOrder.decidedAt = new Date();
        pendingOrder.decidedBy = String(user.name || '');
        pendingOrder.decidedByRole = String(user.role || '');
        if (status === 'approved') {
          pendingOrder.approvedBy = String(user.name || '');
          pendingOrder.approvedByRole = String(user.role || '');
          pendingOrder.approvedAt = new Date();
        }
        if (status === 'approved' && req.body?.items != null) {
          pendingOrder.editedBy = String(user.name || '');
          pendingOrder.editedByRole = String(user.role || '');
          pendingOrder.editedByLogistic = user.role === LOGISTIC_OFFICER_ROLE
            ? String(user.name || '')
            : '';
        }
        updatedOrder = await pendingOrder.save({ session });
      });
    } finally {
      await session.endSession();
    }
    return res.status(200).json({
      order: updatedOrder,
      invoice: createdInvoice?.toObject() || null
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    if (error?.code === 11000) return res.status(409).json({ error: 'ইনভয়েস নম্বরটি অন্য একটি অর্ডারে সংরক্ষিত হয়েছে। আবার অর্ডার দিন।' });
    console.error('Order operation failed:', error);
    return res.status(500).json({ error: 'অর্ডার সংরক্ষণ করা যায়নি।' });
  }
}
