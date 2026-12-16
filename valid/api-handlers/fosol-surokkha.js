import {
  createHash,
  randomBytes,
  scrypt as nodeScrypt,
  timingSafeEqual
} from 'node:crypto';
import { promisify } from 'node:util';
import mongoose from 'mongoose';
import dbConnect from '../lib/mongodb.js';

const scrypt = promisify(nodeScrypt);
const FOSOL_DATABASE_NAME = 'fosol_surokkha';
const SESSION_DURATION = 30 * 24 * 60 * 60 * 1000;
const OFFICER_SESSION_DURATION = 8 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 64 * 1024;
const PRODUCT_TYPES = {
  insecticide: 'কীটনাশক',
  fungicide: 'ছত্রাকনাশক',
  herbicide: 'আগাছানাশক',
  'other-agrochemical': 'অন্যান্য কৃষি উপকরণ',
  seed: 'বীজ',
  fertilizer: 'সার / মাইক্রোনিউট্রিয়েন্ট'
};
const rateLimits = new Map();
let indexesPromise = null;

class RequestError extends Error {
  constructor(status, message, code = 'request_failed') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function requestPath(req) {
  const forwarded = Array.isArray(req.query?.__path)
    ? req.query.__path[0]
    : req.query?.__path;
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return `/${forwarded.trim().replace(/^\/+/, '').split(/[?#]/, 1)[0]}`.replace(/\/+$/, '').toLowerCase();
  }
  const url = new URL(req.url || '/', 'http://localhost');
  const prefix = '/api/fosol-surokkha';
  return url.pathname.startsWith(prefix)
    ? url.pathname.slice(prefix.length).replace(/\/+$/, '').toLowerCase()
    : '';
}

function parseBody(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      throw new RequestError(400, 'অনুরোধের তথ্য সঠিক JSON নয়।', 'invalid_json');
    }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new RequestError(400, 'অনুরোধের তথ্য সঠিক নয়।', 'invalid_body');
  }
  if (Buffer.byteLength(JSON.stringify(body), 'utf8') > MAX_BODY_BYTES) {
    throw new RequestError(413, 'অনুরোধের তথ্য খুব বড়।', 'body_too_large');
  }
  return body;
}

function requireSameOrigin(req) {
  const origin = req.headers?.origin;
  const host = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!origin || !host) throw new RequestError(403, 'এই অনুরোধ গ্রহণ করা হয়নি।', 'origin_required');
  let originHost = '';
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    throw new RequestError(403, 'এই অনুরোধ গ্রহণ করা হয়নি।', 'invalid_origin');
  }
  if (originHost !== host) throw new RequestError(403, 'এই অনুরোধ গ্রহণ করা হয়নি।', 'cross_origin_request');
  if (req.headers?.['sec-fetch-site'] === 'cross-site') {
    throw new RequestError(403, 'এই অনুরোধ গ্রহণ করা হয়নি।', 'cross_site_request');
  }
}

function applyRateLimit(req, bucket, limit = 12) {
  const address = String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown')
    .split(',')[0]
    .trim();
  const key = `${bucket}:${address}`;
  const now = Date.now();
  const current = rateLimits.get(key);
  if (!current || current.resetAt <= now) {
    rateLimits.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return;
  }
  current.count += 1;
  if (current.count > limit) throw new RequestError(429, 'অনেকবার চেষ্টা হয়েছে। পরে আবার চেষ্টা করুন।', 'rate_limited');
}

function readCookies(header = '') {
  return Object.fromEntries(header.split(';').map((part) => {
    const index = part.indexOf('=');
    return index < 0 ? ['', ''] : [part.slice(0, index).trim(), part.slice(index + 1).trim()];
  }).filter(([key]) => key));
}

function sessionCookieName(type) {
  return type === 'officer' ? 'fs_officer_session' : 'fs_dealer_session';
}

export function resolveSessionCookiePath(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  return host === 'fosolsurokkha.vercel.app' || host === 'www.fosolsurokkha.vercel.app'
    ? '/'
    : '/fosol-surokkha';
}

function requestHostname(req) {
  const forwardedHost = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '')
    .split(',')[0]
    .trim();
  try {
    return new URL(`http://${forwardedHost}`).hostname;
  } catch {
    return forwardedHost.toLowerCase();
  }
}

function writeSessionCookie(res, token, type, clear = false, req) {
  const name = sessionCookieName(type);
  const maxAge = clear ? 0 : Math.floor((type === 'officer'
    ? OFFICER_SESSION_DURATION
    : SESSION_DURATION) / 1000);
  const secure = process.env.NODE_ENV === 'production' || reqIsHttps(req) ? '; Secure' : '';
  const value = clear ? '' : token;
  const path = resolveSessionCookiePath(requestHostname(req));
  res.setHeader(
    'Set-Cookie',
    `${name}=${value}; HttpOnly; SameSite=Lax; Path=${path}; Max-Age=${maxAge}${secure}`
  );
}

function reqIsHttps(req) {
  return String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function timingSafeStringEqual(actual, expected) {
  const actualBytes = Buffer.from(String(actual || ''));
  const expectedBytes = Buffer.from(String(expected || ''));
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64);
  return `${salt}:${Buffer.from(derived).toString('hex')}`;
}

async function verifyPassword(password, storedHash) {
  const [salt, expectedHex] = String(storedHash || '').split(':');
  if (!salt || !/^[a-f0-9]{128}$/i.test(expectedHex || '')) return false;
  const actual = Buffer.from(await scrypt(password, salt, 64));
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function normalizeEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new RequestError(400, 'সঠিক ইমেইল লিখুন।', 'invalid_email');
  }
  return email;
}

function normalizeMobile(value) {
  const input = String(value || '').trim();
  if (!/^[\d+()\s-]+$/.test(input)) {
    throw new RequestError(400, 'সঠিক মোবাইল নাম্বার দিন।', 'invalid_mobile');
  }
  const mobile = input.replace(/\D/g, '');
  if (mobile.length < 10 || mobile.length > 15) {
    throw new RequestError(400, 'মোবাইল নাম্বারে ১০ থেকে ১৫টি সংখ্যা থাকতে হবে।', 'invalid_mobile');
  }
  return mobile;
}

function text(value, label, maxLength, required = true) {
  if (typeof value !== 'string') {
    if (!required) return '';
    throw new RequestError(400, `${label} লিখুন।`, 'missing_field');
  }
  const result = value.trim();
  if (required && !result) throw new RequestError(400, `${label} লিখুন।`, 'missing_field');
  if (result.length > maxLength) throw new RequestError(400, `${label} ${maxLength} অক্ষরের মধ্যে লিখুন।`, 'invalid_text');
  return result;
}

function parsePassword(value, registration = false) {
  if (typeof value !== 'string') throw new RequestError(400, 'পাসওয়ার্ড দিন।', 'invalid_password');
  if (registration && [...value].length < 10) {
    throw new RequestError(400, 'পাসওয়ার্ড কমপক্ষে ১০ অক্ষরের হতে হবে।', 'weak_password');
  }
  if (Buffer.byteLength(value, 'utf8') > 128) {
    throw new RequestError(400, 'পাসওয়ার্ড ১২৮ বাইটের মধ্যে দিন।', 'invalid_password');
  }
  return value;
}

export function parseMoneyPaisa(value, label = 'টাকার পরিমাণ', optional = false) {
  if (optional && (value === '' || value === null || value === undefined)) return 0;
  const amount = String(value ?? '').trim();
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(amount)) {
    throw new RequestError(400, `${label} সঠিকভাবে লিখুন (সর্বোচ্চ ২ দশমিক)।`, 'invalid_amount');
  }
  const paisa = Math.round(Number(amount) * 100);
  if (!Number.isSafeInteger(paisa) || paisa <= 0) {
    throw new RequestError(400, `${label} শূন্যের বেশি হতে হবে।`, 'invalid_amount');
  }
  return paisa;
}

export function parseQuantityMilli(value, label = 'পণ্যের পরিমাণ', optional = false) {
  if (optional && (value === '' || value === null || value === undefined)) return 0;
  const quantity = String(value ?? '').trim();
  if (!/^\d{1,10}(?:\.\d{1,3})?$/.test(quantity)) {
    throw new RequestError(400, `${label} সঠিকভাবে লিখুন (সর্বোচ্চ ৩ দশমিক)।`, 'invalid_quantity');
  }
  const milli = Math.round(Number(quantity) * 1000);
  if (!Number.isSafeInteger(milli) || milli <= 0) {
    throw new RequestError(400, `${label} শূন্যের বেশি হতে হবে।`, 'invalid_quantity');
  }
  return milli;
}

export function parseValidDate(value, label = 'তারিখ') {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RequestError(400, `${label} সঠিকভাবে নির্বাচন করুন।`, 'invalid_date');
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new RequestError(400, `${label} বৈধ তারিখ নয়।`, 'invalid_date');
  }
  return value;
}

export function formatDealerCode(sequence) {
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new RequestError(400, 'ডিলার কোড ক্রম সঠিক নয়।', 'invalid_dealer_sequence');
  }
  return `FS-DL-${String(sequence).padStart(4, '0')}`;
}

function parseDateRange(req) {
  const url = new URL(req.url || '/', 'http://localhost');
  const today = new Date().toISOString().slice(0, 10);
  const defaultFrom = `${today.slice(0, 7)}-01`;
  const from = parseValidDate(url.searchParams.get('from') || defaultFrom, 'শুরুর তারিখ');
  const to = parseValidDate(url.searchParams.get('to') || today, 'শেষ তারিখ');
  if (from > to) throw new RequestError(400, 'শুরুর তারিখ শেষ তারিখের পরে হতে পারে না।', 'invalid_date_range');
  return { from, to };
}

async function getCollections() {
  if (!(await dbConnect())) {
    throw new RequestError(503, 'ফসল সুরক্ষা ডেটাবেস কনফিগার করা নেই।', 'database_unavailable');
  }
  const database = mongoose.connection.useDb(FOSOL_DATABASE_NAME, { useCache: true }).db;
  if (!database) throw new RequestError(503, 'ফসল সুরক্ষা ডেটাবেস পাওয়া যায়নি।', 'database_unavailable');

  if (!indexesPromise) {
    indexesPromise = Promise.all([
      database.collection('dealers').createIndex({ mobile: 1 }, { unique: true }),
      database.collection('dealers').createIndex({ dealerCode: 1 }, { unique: true }),
      database.collection('dealer_sessions').createIndex({ tokenHash: 1 }, { unique: true }),
      database.collection('dealer_sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      database.collection('dealer_products').createIndex({ dealerId: 1, nameKey: 1 }, { unique: true }),
      database.collection('ledger_entries').createIndex({ dealerId: 1, occurredOn: 1, createdAt: -1 }),
      database.collection('ledger_entries').createIndex({ dealerId: 1, stockProductId: 1, occurredOn: 1 }),
      database.collection('officers').createIndex({ email: 1 }, { unique: true }),
      database.collection('officer_sessions').createIndex({ tokenHash: 1 }, { unique: true }),
      database.collection('officer_sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      database.collection('catalog_products').createIndex({ supplierCompany: 1, productName: 1 }),
      database.collection('catalog_products').createIndex({ targetIssues: 1, crops: 1 })
    ]).catch((error) => {
      indexesPromise = null;
      throw error;
    });
  }
  await indexesPromise;
  return {
    dealers: database.collection('dealers'),
    dealerSessions: database.collection('dealer_sessions'),
    dealerProducts: database.collection('dealer_products'),
    entries: database.collection('ledger_entries'),
    officers: database.collection('officers'),
    officerSessions: database.collection('officer_sessions'),
    catalog: database.collection('catalog_products'),
    counters: database.collection('counters')
  };
}

async function runTransaction(work) {
  const session = mongoose.connection.getClient().startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

function safeDealer(dealer) {
  return {
    id: String(dealer._id),
    dealerCode: dealer.dealerCode,
    businessName: dealer.businessName,
    proprietorName: dealer.proprietorName
  };
}

function safeOfficer(officer) {
  return {
    id: String(officer._id),
    name: officer.name,
    organizationName: officer.organizationName,
    email: officer.email
  };
}

async function createSession(collection, accountId, type, res, req) {
  const token = randomBytes(32).toString('base64url');
  const duration = type === 'officer' ? OFFICER_SESSION_DURATION : SESSION_DURATION;
  await collection.insertOne({
    tokenHash: hashToken(token),
    accountId: String(accountId),
    type,
    expiresAt: new Date(Date.now() + duration),
    createdAt: new Date()
  });
  writeSessionCookie(res, token, type, false, req);
}

async function getAccount(req, collections, type) {
  const cookies = readCookies(req.headers?.cookie || '');
  const token = cookies[sessionCookieName(type)];
  if (!token) return null;
  const sessions = type === 'officer' ? collections.officerSessions : collections.dealerSessions;
  const accounts = type === 'officer' ? collections.officers : collections.dealers;
  const session = await sessions.findOne({
    tokenHash: hashToken(token),
    type,
    expiresAt: { $gt: new Date() }
  });
  if (!session) return null;
  const accountId = mongoose.isValidObjectId(session.accountId)
    ? new mongoose.Types.ObjectId(session.accountId)
    : null;
  if (!accountId) return null;
  return accounts.findOne({ _id: accountId });
}

function assertAuthenticated(account, type) {
  if (!account) throw new RequestError(401, type === 'officer'
    ? 'অফিসার হিসেবে লগইন করুন।'
    : 'ডিলার হিসেবে লগইন করুন।', 'not_authenticated');
}

function normalizedName(value) {
  return String(value || '').trim().toLocaleLowerCase('bn-BD').replace(/\s+/g, ' ');
}

function objectId(value) {
  if (!mongoose.isValidObjectId(value)) throw new RequestError(404, 'এন্ট্রি পাওয়া যায়নি।', 'not_found');
  return new mongoose.Types.ObjectId(value);
}

async function createDealer(body, collections, req, res) {
  applyRateLimit(req, 'dealer-register', 8);
  const businessName = text(body.businessName, 'প্রতিষ্ঠানের নাম', 120);
  const proprietorName = text(body.proprietorName, 'প্রোপাইটার নাম', 100);
  const address = text(body.address, 'ঠিকানা', 240);
  const mobile = normalizeMobile(body.mobile);
  const password = parsePassword(body.password, true);
  if (await collections.dealers.findOne({ mobile })) {
    throw new RequestError(409, 'এই মোবাইল নাম্বারে ডিলার হিসাব আছে। লগইন করুন।', 'mobile_already_registered');
  }
  const sequenceResult = await collections.counters.findOneAndUpdate(
    { _id: 'dealer-code' },
    { $inc: { sequence: 1 } },
    { upsert: true, returnDocument: 'after' }
  );
  const sequence = Number(sequenceResult?.sequence ?? sequenceResult?.value?.sequence);
  const dealer = {
    dealerCode: formatDealerCode(sequence),
    businessName,
    proprietorName,
    address,
    mobile,
    passwordHash: await hashPassword(password),
    createdAt: new Date()
  };
  const inserted = await collections.dealers.insertOne(dealer);
  dealer._id = inserted.insertedId;
  await createSession(collections.dealerSessions, dealer._id, 'dealer', res, req);
  return safeDealer(dealer);
}

async function loginDealer(body, collections, req, res) {
  applyRateLimit(req, 'dealer-login', 10);
  const mobile = normalizeMobile(body.mobile);
  const password = parsePassword(body.password);
  const dealer = await collections.dealers.findOne({ mobile });
  if (!dealer || !(await verifyPassword(password, dealer.passwordHash))) {
    throw new RequestError(401, 'মোবাইল নাম্বার বা পাসওয়ার্ড সঠিক নয়।', 'invalid_credentials');
  }
  await createSession(collections.dealerSessions, dealer._id, 'dealer', res, req);
  return safeDealer(dealer);
}

function moneyOrDefault(value, fallback, label) {
  return value === '' || value === undefined || value === null
    ? fallback
    : parseMoneyPaisa(value, label);
}

function quantityOrZero(value) {
  return value === '' || value === undefined || value === null
    ? 0
    : parseQuantityMilli(value);
}

async function findOrCreateStockProduct(collections, dealerId, name, unit, threshold, session) {
  const nameKey = normalizedName(name);
  let product = await collections.dealerProducts.findOne({ dealerId, nameKey }, { session });
  if (product && product.unit !== unit) {
    throw new RequestError(409, `এই পণ্যটি আগে “${product.unit}” এককে রাখা হয়েছে। একই একক ব্যবহার করুন।`, 'product_unit_mismatch');
  }
  if (!product) {
    const inserted = await collections.dealerProducts.insertOne({
      dealerId,
      name,
      nameKey,
      unit,
      stockMilli: 0,
      averageCostPaisaPerMilli: 0,
      lowThresholdMilli: threshold,
      createdAt: new Date(),
      updatedAt: new Date()
    }, { session });
    product = await collections.dealerProducts.findOne({ _id: inserted.insertedId }, { session });
  } else {
    await collections.dealerProducts.updateOne(
      { _id: product._id, dealerId },
      { $set: { name, lowThresholdMilli: threshold, updatedAt: new Date() } },
      { session }
    );
    product.name = name;
  }
  return product;
}

async function rebuildProductInventory(collections, dealerId, productId, session) {
  if (!productId) return;
  const product = await collections.dealerProducts.findOne({ _id: productId, dealerId }, { session });
  if (!product) throw new RequestError(409, 'স্টকের পণ্য আর পাওয়া যাচ্ছে না।', 'stock_product_missing');
  const movements = await collections.entries.find({
    dealerId,
    stockProductId: productId,
    trackStock: true,
    kind: { $in: ['purchase', 'sale'] }
  }, { session }).sort({ occurredOn: 1, createdAt: 1, _id: 1 }).toArray();
  let stockMilli = 0;
  let averageCostPaisaPerMilli = 0;
  const saleCostUpdates = [];
  for (const entry of movements) {
    const quantity = Number(entry.quantityMilli || 0);
    if (entry.kind === 'purchase') {
      if (!quantity) throw new RequestError(409, 'স্টক কেনার পরিমাণ সঠিক নয়।', 'invalid_stock_movement');
      averageCostPaisaPerMilli = (
        stockMilli * averageCostPaisaPerMilli + Number(entry.amountPaisa)
      ) / (stockMilli + quantity);
      stockMilli += quantity;
    } else {
      if (!quantity || quantity > stockMilli) {
        throw new RequestError(409, 'এই সংশোধনে বিক্রির পরিমাণ বর্তমান স্টকের চেয়ে বেশি হচ্ছে।', 'insufficient_stock');
      }
      const costPaisa = Math.max(0, Math.round(quantity * averageCostPaisaPerMilli));
      saleCostUpdates.push({ updateOne: { filter: { _id: entry._id, dealerId }, update: { $set: { costPaisa } } } });
      stockMilli -= quantity;
    }
  }
  if (saleCostUpdates.length) {
    await collections.entries.bulkWrite(saleCostUpdates, { session, ordered: true });
  }
  await collections.dealerProducts.updateOne(
    { _id: productId, dealerId },
    { $set: { stockMilli, averageCostPaisaPerMilli, updatedAt: new Date() } },
    { session }
  );
}

function commonEntryFields(body, kind) {
  const amountPaisa = parseMoneyPaisa(body.amount);
  const occurredOn = parseValidDate(body.occurredOn);
  const itemName = text(body.itemName || '', 'পণ্যের নাম', 160, false);
  const note = text(body.note || '', 'নোট', 500, false);
  if (!itemName && !note && kind !== 'collection') {
    throw new RequestError(400, 'পণ্যের নাম বা একটি ছোট নোট লিখুন।', 'item_or_note_required');
  }
  return { amountPaisa, occurredOn, itemName, note };
}

async function buildStockFields(collections, dealerId, body, kind, session) {
  const trackStock = body.trackStock === true || body.trackStock === 'true';
  const quantityMilli = quantityOrZero(body.quantity);
  if (!trackStock) {
    return {
      trackStock: false,
      quantityMilli,
      stockProductId: null,
      unit: text(body.unit || '', 'একক', 40, false),
      lowThresholdMilli: 5000
    };
  }
  if (!quantityMilli) throw new RequestError(400, 'স্টক ট্র্যাক করতে পণ্যের পরিমাণ লিখুন।', 'quantity_required');
  const itemName = text(body.itemName || '', 'পণ্যের নাম', 160);
  let unit;
  if (kind === 'purchase') {
    unit = text(body.unit || '', 'একক', 40);
  } else {
    const existing = await collections.dealerProducts.findOne(
      { dealerId, nameKey: normalizedName(itemName) },
      { session }
    );
    if (!existing) {
      throw new RequestError(409, 'এই পণ্য স্টকে নেই। দ্রুত বিক্রির জন্য স্টক ট্র্যাক বন্ধ করুন, অথবা আগে কেনার এন্ট্রি দিয়ে স্টক যোগ করুন।', 'stock_product_missing');
    }
    unit = existing.unit;
  }
  const threshold = kind === 'purchase' && body.lowThreshold !== ''
    && body.lowThreshold !== undefined
    ? parseQuantityMilli(body.lowThreshold, 'কম স্টক সতর্কতা')
    : 5000;
  const product = await findOrCreateStockProduct(
    collections,
    dealerId,
    itemName,
    unit,
    threshold,
    session
  );
  return { trackStock: true, quantityMilli, stockProductId: product._id, unit, lowThresholdMilli: threshold };
}

async function createEntry(body, dealer, collections) {
  const kind = body.kind;
  if (!['sale', 'purchase', 'expense', 'collection'].includes(kind)) {
    throw new RequestError(400, 'এন্ট্রির ধরন নির্বাচন করুন।', 'invalid_entry_kind');
  }
  return runTransaction(async (session) => {
    const dealerId = String(dealer._id);
    if (kind === 'collection') {
      const relatedEntryId = objectId(body.relatedEntryId);
      const sale = await collections.entries.findOne(
        { _id: relatedEntryId, dealerId, kind: 'sale' },
        { session }
      );
      if (!sale) throw new RequestError(404, 'এই ডিলারের বিক্রির এন্ট্রি পাওয়া যায়নি।', 'sale_not_found');
      const amountPaisa = parseMoneyPaisa(body.amount);
      const occurredOn = parseValidDate(body.occurredOn);
      if (occurredOn < sale.occurredOn) throw new RequestError(400, 'বাকি আদায়ের তারিখ মূল বিক্রির তারিখের আগে হতে পারে না।', 'collection_before_sale');
      const previous = await collections.entries.aggregate([
        { $match: { dealerId, kind: 'collection', relatedEntryId, occurredOn: { $lte: occurredOn } } },
        { $group: { _id: null, total: { $sum: '$amountPaisa' } } }
      ], { session }).toArray();
      const collected = Number(previous[0]?.total || 0);
      if (Number(sale.paidPaisa || 0) + collected + amountPaisa > Number(sale.amountPaisa)) {
        throw new RequestError(400, 'এই বিক্রির বাকি টাকার বেশি জমা হতে পারে না।', 'collection_exceeds_due');
      }
      const result = await collections.entries.insertOne({
        dealerId,
        kind,
        itemName: sale.itemName,
        note: text(body.note || '', 'নোট', 500, false),
        amountPaisa,
        paidPaisa: amountPaisa,
        duePaisa: 0,
        costPaisa: 0,
        quantityMilli: 0,
        trackStock: false,
        stockProductId: null,
        relatedEntryId,
        occurredOn,
        createdAt: new Date(),
        updatedAt: new Date()
      }, { session });
      return String(result.insertedId);
    }

    const fields = commonEntryFields(body, kind);
    const amountPaisa = fields.amountPaisa;
    const paidPaisa = kind === 'sale'
      ? moneyOrDefault(body.paidAmount, amountPaisa, 'জমার পরিমাণ')
      : 0;
    if (paidPaisa > amountPaisa) {
      throw new RequestError(400, 'জমার পরিমাণ বিক্রির টাকার চেয়ে বেশি হতে পারে না।', 'paid_exceeds_sale');
    }
    const stockFields = ['sale', 'purchase'].includes(kind)
      ? await buildStockFields(collections, String(dealer._id), body, kind, session)
      : { trackStock: false, quantityMilli: 0, stockProductId: null, unit: '', lowThresholdMilli: 0 };
    const costPaisa = kind === 'sale' && !stockFields.trackStock
      ? parseMoneyPaisa(body.costAmount, 'পণ্যের ক্রয়মূল্য', true)
      : 0;
    const entry = {
      dealerId: String(dealer._id),
      kind,
      ...fields,
      paidPaisa,
      duePaisa: kind === 'sale' ? amountPaisa - paidPaisa : 0,
      costPaisa,
      ...stockFields,
      relatedEntryId: null,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    const inserted = await collections.entries.insertOne(entry, { session });
    if (entry.trackStock) {
      await rebuildProductInventory(collections, String(dealer._id), entry.stockProductId, session);
    }
    return String(inserted.insertedId);
  });
}

async function updateEntry(entryId, body, dealer, collections) {
  const id = objectId(entryId);
  return runTransaction(async (session) => {
    const dealerId = String(dealer._id);
    const current = await collections.entries.findOne({ _id: id, dealerId }, { session });
    if (!current) throw new RequestError(404, 'এই ডিলারের এন্ট্রি পাওয়া যায়নি।', 'entry_not_found');
    if (current.kind === 'collection') {
      const sale = await collections.entries.findOne(
        { _id: current.relatedEntryId, dealerId, kind: 'sale' },
        { session }
      );
      if (!sale) throw new RequestError(409, 'মূল বিক্রির এন্ট্রি পাওয়া যাচ্ছে না।', 'sale_not_found');
      const amountPaisa = parseMoneyPaisa(body.amount);
      const occurredOn = parseValidDate(body.occurredOn);
      if (occurredOn < sale.occurredOn) throw new RequestError(400, 'বাকি আদায়ের তারিখ মূল বিক্রির তারিখের আগে হতে পারে না।', 'collection_before_sale');
      const otherCollections = await collections.entries.aggregate([
        { $match: { dealerId, kind: 'collection', relatedEntryId: sale._id, _id: { $ne: current._id } } },
        { $group: { _id: null, total: { $sum: '$amountPaisa' } } }
      ], { session }).toArray();
      if (Number(sale.paidPaisa || 0) + Number(otherCollections[0]?.total || 0) + amountPaisa > sale.amountPaisa) {
        throw new RequestError(400, 'এই বিক্রির বাকি টাকার বেশি জমা হতে পারে না।', 'collection_exceeds_due');
      }
      await collections.entries.updateOne(
        { _id: id, dealerId },
        { $set: { amountPaisa, paidPaisa: amountPaisa, occurredOn, note: text(body.note || '', 'নোট', 500, false), updatedAt: new Date() } },
        { session }
      );
      return;
    }
    const fields = commonEntryFields(body, current.kind);
    let stockFields = { trackStock: false, quantityMilli: 0, stockProductId: null, unit: '', lowThresholdMilli: 0 };
    if (['sale', 'purchase'].includes(current.kind)) {
      stockFields = await buildStockFields(collections, dealerId, body, current.kind, session);
    }
    const paidPaisa = current.kind === 'sale'
      ? moneyOrDefault(body.paidAmount, fields.amountPaisa, 'জমার পরিমাণ')
      : 0;
    if (paidPaisa > fields.amountPaisa) throw new RequestError(400, 'জমার পরিমাণ বিক্রির টাকার চেয়ে বেশি হতে পারে না।', 'paid_exceeds_sale');
    if (current.kind === 'sale') {
      const collectionsForSale = await collections.entries.aggregate([
        { $match: { dealerId, kind: 'collection', relatedEntryId: id } },
        { $group: { _id: null, total: { $sum: '$amountPaisa' } } }
      ], { session }).toArray();
      if (paidPaisa + Number(collectionsForSale[0]?.total || 0) > fields.amountPaisa) {
        throw new RequestError(400, 'বিক্রির নতুন টাকার পরিমাণ আগের জমার চেয়ে কম হতে পারে না।', 'sale_below_collections');
      }
    }
    const costPaisa = current.kind === 'sale' && !stockFields.trackStock
      ? parseMoneyPaisa(body.costAmount, 'পণ্যের ক্রয়মূল্য', true)
      : 0;
    const updated = {
      ...fields,
      paidPaisa,
      duePaisa: current.kind === 'sale' ? fields.amountPaisa - paidPaisa : 0,
      costPaisa,
      ...stockFields,
      updatedAt: new Date()
    };
    await collections.entries.updateOne({ _id: id, dealerId }, { $set: updated }, { session });
    const productsToRebuild = new Map();
    if (current.stockProductId) productsToRebuild.set(String(current.stockProductId), current.stockProductId);
    if (stockFields.stockProductId) productsToRebuild.set(String(stockFields.stockProductId), stockFields.stockProductId);
    for (const productId of productsToRebuild.values()) {
      await rebuildProductInventory(collections, dealerId, productId, session);
    }
  });
}

async function deleteEntry(entryId, dealer, collections) {
  const id = objectId(entryId);
  return runTransaction(async (session) => {
    const dealerId = String(dealer._id);
    const current = await collections.entries.findOne({ _id: id, dealerId }, { session });
    if (!current) throw new RequestError(404, 'এই ডিলারের এন্ট্রি পাওয়া যায়নি।', 'entry_not_found');
    if (current.kind === 'sale') {
      const dependent = await collections.entries.findOne({ dealerId, kind: 'collection', relatedEntryId: id }, { session, projection: { _id: 1 } });
      if (dependent) throw new RequestError(409, 'এই বিক্রির বাকি আদায়ের এন্ট্রি আছে। আগে সেগুলো সংশোধন/মুছে নিন।', 'sale_has_collections');
    }
    await collections.entries.deleteOne({ _id: id, dealerId }, { session });
    if (current.stockProductId) {
      await rebuildProductInventory(collections, dealerId, current.stockProductId, session);
    }
  });
}

function entryDto(entry, collectionTotal = 0) {
  const quantityMilli = Number(entry.quantityMilli || 0);
  const stockDeltaMilli = entry.trackStock
    ? entry.kind === 'purchase' ? quantityMilli : entry.kind === 'sale' ? -quantityMilli : 0
    : 0;
  const duePaisa = entry.kind === 'sale'
    ? Math.max(0, Number(entry.amountPaisa) - Number(entry.paidPaisa || 0) - collectionTotal)
    : 0;
  return {
    id: String(entry._id),
    kind: entry.kind,
    itemName: entry.itemName || '',
    note: entry.note || '',
    amountPaisa: Number(entry.amountPaisa || 0),
    paidPaisa: Number(entry.paidPaisa || 0),
    duePaisa,
    costPaisa: Number(entry.costPaisa || 0),
    quantityMilli,
    stockDeltaMilli,
    trackStock: Boolean(entry.trackStock),
    unit: entry.unit || '',
    occurredOn: entry.occurredOn,
    relatedEntryId: entry.relatedEntryId ? String(entry.relatedEntryId) : ''
  };
}

async function readEntries(dealer, range, collections) {
  const dealerId = String(dealer._id);
  const rows = await collections.entries.find({
    dealerId,
    occurredOn: { $gte: range.from, $lte: range.to }
  }).sort({ occurredOn: -1, createdAt: -1, _id: -1 }).toArray();
  const sales = rows.filter((entry) => entry.kind === 'sale');
  const saleIds = sales.map((entry) => entry._id);
  const collectionTotals = new Map();
  if (saleIds.length) {
    const sums = await collections.entries.aggregate([
      { $match: { dealerId, kind: 'collection', relatedEntryId: { $in: saleIds } } },
      { $group: { _id: '$relatedEntryId', total: { $sum: '$amountPaisa' } } }
    ]).toArray();
    for (const sum of sums) collectionTotals.set(String(sum._id), Number(sum.total));
  }
  return rows.map((entry) => entryDto(entry, collectionTotals.get(String(entry._id)) || 0));
}

async function readDashboard(dealer, range, collections) {
  const dealerId = String(dealer._id);
  const periodRows = await collections.entries.find({
    dealerId,
    occurredOn: { $gte: range.from, $lte: range.to }
  }).toArray();
  const sales = periodRows.filter((entry) => entry.kind === 'sale');
  const periodCollections = periodRows.filter((entry) => entry.kind === 'collection');
  const expenses = periodRows.filter((entry) => entry.kind === 'expense');
  const total = (rows, key) => rows.reduce((sum, row) => sum + Number(row[key] || 0), 0);

  const allSales = await collections.entries.find({
    dealerId,
    kind: 'sale',
    occurredOn: { $lte: range.to }
  }).toArray();
  const collectionsBySale = new Map();
  if (allSales.length) {
    const collectionRows = await collections.entries.find({
      dealerId,
      kind: 'collection',
      occurredOn: { $lte: range.to },
      relatedEntryId: { $in: allSales.map((sale) => sale._id) }
    }).toArray();
    for (const collection of collectionRows) {
      const key = String(collection.relatedEntryId);
      collectionsBySale.set(key, (collectionsBySale.get(key) || 0) + Number(collection.amountPaisa));
    }
  }
  const outstandingItems = allSales.map((sale) => {
    const duePaisa = Math.max(0, Number(sale.amountPaisa) - Number(sale.paidPaisa || 0) - (collectionsBySale.get(String(sale._id)) || 0));
    return { itemName: sale.itemName, occurredOn: sale.occurredOn, duePaisa, id: String(sale._id) };
  }).filter((sale) => sale.duePaisa > 0).sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));

  const sold = new Map();
  for (const sale of sales) {
    const key = normalizedName(sale.itemName);
    const item = sold.get(key) || { itemName: sale.itemName, quantityMilli: 0, amountPaisa: 0 };
    item.quantityMilli += Number(sale.quantityMilli || 0);
    item.amountPaisa += Number(sale.amountPaisa || 0);
    sold.set(key, item);
  }
  const products = await collections.dealerProducts.find({ dealerId }).sort({ nameKey: 1 }).toArray();
  const soldProducts = [...sold.values()].filter((item) => item.quantityMilli > 0);
  const currentProducts = products.filter((product) => Number(product.stockMilli) > 0).map((product) => ({
    name: product.name,
    unit: product.unit,
    stockMilli: Number(product.stockMilli)
  }));
  const lowStock = products.filter((product) => Number(product.stockMilli) <= Number(product.lowThresholdMilli || 5000)).map((product) => ({
    name: product.name,
    unit: product.unit,
    stockMilli: Number(product.stockMilli),
    lowThresholdMilli: Number(product.lowThresholdMilli || 5000)
  }));
  const salesPaisa = total(sales, 'amountPaisa');
  const costOfGoodsPaisa = total(sales, 'costPaisa');
  const expensesPaisa = total(expenses, 'amountPaisa');
  return {
    range,
    totals: {
      salesPaisa,
      collectionsPaisa: total(periodCollections, 'amountPaisa'),
      newDuesPaisa: sales.reduce((sum, sale) => sum + Math.max(0, Number(sale.amountPaisa) - Number(sale.paidPaisa || 0)), 0),
      outstandingPaisa: outstandingItems.reduce((sum, sale) => sum + sale.duePaisa, 0),
      expensesPaisa,
      profitPaisa: salesPaisa - costOfGoodsPaisa - expensesPaisa
    },
    soldProducts,
    products: currentProducts,
    lowStock,
    outstandingItems
  };
}

function parseList(value, label, maxItems = 40) {
  const values = Array.isArray(value) ? value : [];
  const cleaned = [...new Set(values.map((item) => text(item, label, 100)).filter(Boolean))];
  if (!cleaned.length || cleaned.length > maxItems) throw new RequestError(400, `${label} তালিকা সঠিক নয়।`, 'invalid_list');
  return cleaned;
}

function parseCatalogProduct(body) {
  const productType = String(body.productType || '');
  if (!Object.hasOwn(PRODUCT_TYPES, productType)) throw new RequestError(400, 'পণ্যের ধরন নির্বাচন করুন।', 'invalid_product_type');
  return {
    supplierCompany: text(body.supplierCompany, 'কোম্পানি / সরবরাহকারী', 120),
    productName: text(body.productName, 'পণ্যের নাম', 120),
    productType,
    productTypeLabel: PRODUCT_TYPES[productType],
    activeIngredient: text(body.activeIngredient, 'সক্রিয় উপাদান / জাত', 160),
    formulation: text(body.formulation || '', 'ফর্মুলেশন', 100, false),
    crops: parseList(body.crops, 'ফসল'),
    targetIssues: parseList(body.targetIssues, 'লক্ষ্য রোগ / পোকা'),
    dosage: text(body.dosage, 'লেবেল অনুযায়ী মাত্রা', 600),
    usageInstructions: text(body.usageInstructions, 'ব্যবহার নির্দেশনা', 1200),
    safetyNotes: text(body.safetyNotes, 'সুরক্ষা / সতর্কতা', 800),
    labelSource: text(body.labelSource, 'লেবেল / সরকারি উৎস', 300)
  };
}

function catalogDto(product) {
  return {
    _id: String(product._id),
    supplierCompany: product.supplierCompany,
    productName: product.productName,
    productType: product.productType,
    productTypeLabel: product.productTypeLabel,
    activeIngredient: product.activeIngredient,
    formulation: product.formulation || '',
    crops: product.crops,
    targetIssues: product.targetIssues,
    dosage: product.dosage,
    usageInstructions: product.usageInstructions,
    safetyNotes: product.safetyNotes,
    labelSource: product.labelSource,
    createdAt: product.createdAt
  };
}

async function registerOfficer(body, collections, req, res) {
  applyRateLimit(req, 'officer-register', 5);
  const configuredInvite = process.env.FOSOL_SUROKKHA_OFFICER_INVITE_CODE || '';
  if (configuredInvite.length < 16) {
    throw new RequestError(503, 'অফিসার নিবন্ধনের আমন্ত্রণ কোড সার্ভারে কনফিগার করা নেই।', 'officer_registration_unavailable');
  }
  if (!timingSafeStringEqual(body.inviteCode, configuredInvite)) {
    throw new RequestError(403, 'অফিসার আমন্ত্রণ কোড সঠিক নয়।', 'invalid_invite_code');
  }
  const email = normalizeEmail(body.email);
  if (await collections.officers.findOne({ email })) {
    throw new RequestError(409, 'এই ইমেইলে অফিসার অ্যাকাউন্ট আছে। লগইন করুন।', 'email_already_registered');
  }
  const officer = {
    name: text(body.name, 'নাম', 100),
    organizationName: text(body.organizationName, 'প্রতিষ্ঠান / অফিস', 120),
    email,
    passwordHash: await hashPassword(parsePassword(body.password, true)),
    createdAt: new Date()
  };
  const result = await collections.officers.insertOne(officer);
  officer._id = result.insertedId;
  await createSession(collections.officerSessions, officer._id, 'officer', res, req);
  return safeOfficer(officer);
}

async function loginOfficer(body, collections, req, res) {
  applyRateLimit(req, 'officer-login', 10);
  const email = normalizeEmail(body.email);
  const password = parsePassword(body.password);
  const officer = await collections.officers.findOne({ email });
  if (!officer || !(await verifyPassword(password, officer.passwordHash))) {
    throw new RequestError(401, 'ইমেইল বা পাসওয়ার্ড সঠিক নয়।', 'invalid_credentials');
  }
  await createSession(collections.officerSessions, officer._id, 'officer', res, req);
  return safeOfficer(officer);
}

async function handleCatalog(req, res, path, body, officer, collections) {
  if (path === '/catalog' && req.method === 'GET') {
    const products = await collections.catalog.find({}).sort({ supplierCompany: 1, productName: 1 }).toArray();
    return res.status(200).json({ products: products.map(catalogDto) });
  }
  if (path === '/catalog' && req.method === 'POST') {
    requireSameOrigin(req);
    const product = parseCatalogProduct(body);
    const record = {
      ...product,
      enteredBy: String(officer._id),
      enteredByOrganization: officer.organizationName,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    const result = await collections.catalog.insertOne(record);
    record._id = result.insertedId;
    return res.status(201).json({ product: catalogDto(record) });
  }
  throw new RequestError(404, 'ক্যাটালগের ঠিকানা পাওয়া যায়নি।', 'not_found');
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const path = requestPath(req);
  try {
    const publicRoute = path === '/dealer/register'
      || path === '/dealer/login'
      || path === '/dealer/session'
      || path === '/officer/register'
      || path === '/officer/login'
      || path === '/officer/session';
    const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    const hasBody = ['POST', 'PUT', 'PATCH'].includes(req.method);
    if (write) {
      requireSameOrigin(req);
      if (hasBody && !String(req.headers?.['content-type'] || '').toLowerCase().includes('application/json')) {
        throw new RequestError(415, 'JSON অনুরোধ প্রয়োজন।', 'unsupported_media_type');
      }
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (!publicRoute && !path.startsWith('/dealer/') && !path.startsWith('/officer/')) {
      throw new RequestError(404, 'ফসল সুরক্ষা API ঠিকানা পাওয়া যায়নি।', 'not_found');
    }

    const collections = await getCollections();
    const body = hasBody ? parseBody(req) : {};
    if (path.startsWith('/dealer/')) {
      if (req.method === 'POST' && path === '/dealer/register') {
        return res.status(201).json({ dealer: await createDealer(body, collections, req, res) });
      }
      if (req.method === 'POST' && path === '/dealer/login') {
        return res.status(200).json({ dealer: await loginDealer(body, collections, req, res) });
      }
      if (req.method === 'GET' && path === '/dealer/session') {
        const dealer = await getAccount(req, collections, 'dealer');
        return res.status(200).json({ dealer: dealer ? safeDealer(dealer) : null });
      }
      if (req.method === 'POST' && path === '/dealer/logout') {
        const cookies = readCookies(req.headers?.cookie || '');
        const token = cookies[sessionCookieName('dealer')];
        if (token) await collections.dealerSessions.deleteOne({ tokenHash: hashToken(token), type: 'dealer' });
        writeSessionCookie(res, '', 'dealer', true, req);
        return res.status(200).json({ message: 'নিরাপদে লগআউট হয়েছে।' });
      }
      const dealer = await getAccount(req, collections, 'dealer');
      assertAuthenticated(dealer, 'dealer');
      if (req.method === 'GET' && path === '/dealer/dashboard') {
        return res.status(200).json(await readDashboard(dealer, parseDateRange(req), collections));
      }
      if (req.method === 'GET' && path === '/dealer/entries') {
        return res.status(200).json({ entries: await readEntries(dealer, parseDateRange(req), collections) });
      }
      if (req.method === 'POST' && path === '/dealer/entries') {
        const id = await createEntry(body, dealer, collections);
        return res.status(201).json({ id, message: 'এন্ট্রি সংরক্ষিত হয়েছে।' });
      }
      const entryMatch = path.match(/^\/dealer\/entries\/([a-f0-9]{24})$/i);
      if (entryMatch && req.method === 'PUT') {
        await updateEntry(entryMatch[1], body, dealer, collections);
        return res.status(200).json({ message: 'সংশোধন সংরক্ষিত হয়েছে।' });
      }
      if (entryMatch && req.method === 'DELETE') {
        await deleteEntry(entryMatch[1], dealer, collections);
        return res.status(200).json({ message: 'এন্ট্রি মুছে দেওয়া হয়েছে।' });
      }
      throw new RequestError(404, 'ডিলার API ঠিকানা পাওয়া যায়নি।', 'not_found');
    }

    if (path.startsWith('/officer/')) {
      if (req.method === 'POST' && path === '/officer/register') {
        return res.status(201).json({ officer: await registerOfficer(body, collections, req, res) });
      }
      if (req.method === 'POST' && path === '/officer/login') {
        return res.status(200).json({ officer: await loginOfficer(body, collections, req, res) });
      }
      if (req.method === 'GET' && path === '/officer/session') {
        const officer = await getAccount(req, collections, 'officer');
        return res.status(200).json({ officer: officer ? safeOfficer(officer) : null });
      }
      if (req.method === 'POST' && path === '/officer/logout') {
        const cookies = readCookies(req.headers?.cookie || '');
        const token = cookies[sessionCookieName('officer')];
        if (token) await collections.officerSessions.deleteOne({ tokenHash: hashToken(token), type: 'officer' });
        writeSessionCookie(res, '', 'officer', true, req);
        return res.status(200).json({ message: 'নিরাপদে লগআউট হয়েছে।' });
      }
      const officer = await getAccount(req, collections, 'officer');
      assertAuthenticated(officer, 'officer');
      return await handleCatalog(req, res, path.slice('/officer'.length), body, officer, collections);
    }

    if (!publicRoute) throw new RequestError(404, 'ফসল সুরক্ষা API ঠিকানা পাওয়া যায়নি।', 'not_found');
    throw new RequestError(404, 'ফসল সুরক্ষা API ঠিকানা পাওয়া যায়নি।', 'not_found');
  } catch (error) {
    if (res.headersSent || res.writableEnded) return;
    if (error instanceof RequestError) {
      return res.status(error.status).json({ success: false, code: error.code, message: error.message });
    }
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, code: 'duplicate_record', message: 'এই তথ্য দিয়ে আগে থেকেই রেকর্ড আছে।' });
    }
    console.error(`Fosol Surokkha API failure (${path || 'unknown'}):`, error);
    return res.status(500).json({ success: false, code: 'internal_error', message: 'সার্ভারে সমস্যা হয়েছে। পরে আবার চেষ্টা করুন।' });
  }
}
