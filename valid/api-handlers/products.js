import dbConnect from '../lib/mongodb.js';
import { Product } from '../lib/models.js';
import { authorize } from '../lib/auth.js';
import { getLogisticDepotProducts } from '../lib/depotStock.js';
import {
  ADMIN_ROLES,
  DEALER_ROLE,
  LOGISTIC_OFFICER_ROLE,
  isLogisticOfficerRole,
  OFFICER_ROLE
} from '../shared/roles.js';
import { sortProductsByCode } from '../shared/productSorting.js';

export default async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }
  if (!await dbConnect()) return res.status(503).json({ error: 'MongoDB is not configured.' });
  let user;
  if (req.method === 'POST') {
    user = await authorize(req, res, ADMIN_ROLES);
  } else {
    user = await authorize(req, res, [
      ...ADMIN_ROLES,
      OFFICER_ROLE,
      LOGISTIC_OFFICER_ROLE,
      DEALER_ROLE
    ]);
  }
  if (!user) return;
  if (req.method === 'GET') {
    try {
      const products = isLogisticOfficerRole(user.role)
        ? await getLogisticDepotProducts(user)
        : await Product.find({}).lean();
      return res.status(200).json(sortProductsByCode(products));
    } catch (error) {
      console.error('Product lookup failed:', error);
      return res.status(500).json({ error: 'পণ্য লোড করা যায়নি।' });
    }
  }

  if (req.method === 'POST') {
    try {
      const product = await Product.findOneAndUpdate(
        { id: req.body.id },
        req.body,
        { upsert: true, new: true }
      );
      return res.status(201).json(product);
    } catch (error) {
      console.error('Product save failed:', error);
      return res.status(500).json({ error: 'পণ্য সংরক্ষণ করা যায়নি।' });
    }
  }

  return res.status(405).json({ message: 'Method Not Allowed' });
}
