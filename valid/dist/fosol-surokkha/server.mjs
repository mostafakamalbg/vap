import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { createReadStream, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(ROOT, 'data');
const DATABASE_FILE = join(DATA_DIR, 'fosol-surokkha.sqlite');
const PORT = Number(process.env.PORT) || 5190;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 16 * 1024;
const MAX_AMOUNT_PAISE = 999_999_999_999;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const COOKIE_NAME = 'fs_dealer_session';
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 12;

mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DATABASE_FILE);
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = FULL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS dealers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dealer_code TEXT UNIQUE,
    business_name TEXT NOT NULL,
    proprietor_name TEXT NOT NULL,
    address TEXT NOT NULL,
    mobile TEXT NOT NULL UNIQUE,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS dealer_sessions (
    token_hash TEXT PRIMARY KEY,
    dealer_id INTEGER NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_dealer_expiry
    ON dealer_sessions(dealer_id, expires_at);

  CREATE TABLE IF NOT EXISTS dealer_products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dealer_id INTEGER NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL,
    unit TEXT NOT NULL,
    stock_milli INTEGER NOT NULL DEFAULT 0 CHECK(stock_milli >= 0),
    low_threshold_milli INTEGER NOT NULL DEFAULT 5000 CHECK(low_threshold_milli >= 0),
    unit_cost_paisa INTEGER NOT NULL DEFAULT 0 CHECK(unit_cost_paisa >= 0),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(dealer_id, normalized_name)
  );

  CREATE INDEX IF NOT EXISTS idx_products_dealer_name
    ON dealer_products(dealer_id, name);

  CREATE TABLE IF NOT EXISTS dealer_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dealer_id INTEGER NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('sale', 'purchase', 'expense', 'collection')),
    item_name TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    amount_paisa INTEGER NOT NULL CHECK(amount_paisa > 0),
    quantity_milli INTEGER NOT NULL DEFAULT 0 CHECK(quantity_milli >= 0),
    paid_paisa INTEGER NOT NULL DEFAULT 0 CHECK(paid_paisa >= 0),
    cost_paisa INTEGER NOT NULL DEFAULT 0 CHECK(cost_paisa >= 0),
    related_entry_id INTEGER REFERENCES dealer_entries(id) ON DELETE RESTRICT,
    product_id INTEGER REFERENCES dealer_products(id) ON DELETE RESTRICT,
    stock_delta_milli INTEGER NOT NULL DEFAULT 0,
    occurred_on TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_entries_dealer_date
    ON dealer_entries(dealer_id, occurred_on DESC, id DESC);

  CREATE INDEX IF NOT EXISTS idx_entries_dealer_kind_date
    ON dealer_entries(dealer_id, kind, occurred_on);

  CREATE INDEX IF NOT EXISTS idx_entries_dealer_related
    ON dealer_entries(dealer_id, related_entry_id);

  CREATE INDEX IF NOT EXISTS idx_entries_dealer_product
    ON dealer_entries(dealer_id, product_id);
`);

const rateBuckets = new Map();
const dummySalt = randomBytes(16);
const dummyHash = scryptSync('not-a-real-password', dummySalt, 32);

class ApiError extends Error {
  constructor(status, message, code = 'request_failed') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function nowIso() {
  return new Date().toISOString();
}

function inTransaction(callback) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = callback();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function timingSafeHashMatches(password, saltHex, hashHex) {
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function normalizeMobile(value) {
  if (typeof value !== 'string') throw new ApiError(400, 'সঠিক মোবাইল নাম্বার দিন।', 'invalid_mobile');
  const mobile = value.trim();
  if (!/^\+?[\d\s()-]+$/.test(mobile)) {
    throw new ApiError(400, 'মোবাইল নাম্বারে শুধু সংখ্যা ও সাধারণ চিহ্ন ব্যবহার করুন।', 'invalid_mobile');
  }
  const digits = mobile.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    throw new ApiError(400, 'মোবাইল নাম্বারে ১০ থেকে ১৫টি সংখ্যা থাকতে হবে।', 'invalid_mobile');
  }
  return digits;
}

function textValue(value, label, maxLength, required = true) {
  if (typeof value !== 'string') {
    if (!required && (value == null || value === '')) return '';
    throw new ApiError(400, `${label} সঠিকভাবে লিখুন।`, 'invalid_text');
  }
  const text = value.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!required && !text) return '';
  if (!text && required) throw new ApiError(400, `${label} লিখুন।`, 'missing_field');
  if (text.length > maxLength || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text)) {
    throw new ApiError(400, `${label} ${maxLength} অক্ষরের মধ্যে লিখুন।`, 'invalid_text');
  }
  return text;
}

function parsePassword(value, registration = false) {
  if (typeof value !== 'string') throw new ApiError(400, 'পাসওয়ার্ড দিন।', 'invalid_password');
  const password = value;
  const length = [...password].length;
  if (registration && length < 10) {
    throw new ApiError(400, 'পাসওয়ার্ড কমপক্ষে ১০ অক্ষরের হতে হবে।', 'weak_password');
  }
  if (!length || Buffer.byteLength(password, 'utf8') > 128) {
    throw new ApiError(400, 'পাসওয়ার্ড ১ থেকে ১২৮ বাইটের মধ্যে দিন।', 'invalid_password');
  }
  return password;
}

function parseMoney(value, label, optional = false) {
  if (optional && (value == null || value === '')) return 0;
  const raw = typeof value === 'number' ? String(value) : value;
  if (typeof raw !== 'string' || !/^\d{1,10}(?:\.\d{1,2})?$/.test(raw.trim())) {
    throw new ApiError(400, `${label} সঠিকভাবে লিখুন (সর্বোচ্চ ২ দশমিক)।`, 'invalid_amount');
  }
  const amount = Math.round(Number(raw) * 100);
  if (!Number.isSafeInteger(amount) || amount > MAX_AMOUNT_PAISE) {
    throw new ApiError(400, `${label} সীমার বাইরে।`, 'invalid_amount');
  }
  return amount;
}

function parseQuantity(value, label, optional = false) {
  if (optional && (value == null || value === '')) return 0;
  const raw = typeof value === 'number' ? String(value) : value;
  if (typeof raw !== 'string' || !/^\d{1,9}(?:\.\d{1,3})?$/.test(raw.trim())) {
    throw new ApiError(400, `${label} সঠিকভাবে লিখুন (সর্বোচ্চ ৩ দশমিক)।`, 'invalid_quantity');
  }
  const quantity = Math.round(Number(raw) * 1000);
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new ApiError(400, `${label} শূন্যের বেশি হতে হবে।`, 'invalid_quantity');
  }
  return quantity;
}

function parseLowThreshold(value, fallback = 5000) {
  if (value == null || value === '') return fallback;
  const raw = typeof value === 'number' ? String(value) : value;
  if (raw === '0') return 0;
  return parseQuantity(raw, 'কম স্টক সতর্কতা');
}

function parseDate(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, `${label} সঠিকভাবে নির্বাচন করুন।`, 'invalid_date');
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, `${label} বৈধ তারিখ নয়।`, 'invalid_date');
  }
  return value;
}

function parseDateRange(url) {
  const from = parseDate(url.searchParams.get('from'), 'শুরুর তারিখ');
  const to = parseDate(url.searchParams.get('to'), 'শেষ তারিখ');
  if (from > to) throw new ApiError(400, 'শুরুর তারিখ শেষ তারিখের পরে হতে পারে না।', 'invalid_date_range');
  return { from, to };
}

function checkRateLimit(request, action) {
  const key = `${action}:${request.socket.remoteAddress || 'unknown'}`;
  const now = Date.now();
  let bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.startedAt >= RATE_WINDOW_MS) {
    bucket = { startedAt: now, count: 0 };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;
  if (rateBuckets.size > 2000) {
    for (const [existingKey, existing] of rateBuckets) {
      if (now - existing.startedAt >= RATE_WINDOW_MS) rateBuckets.delete(existingKey);
    }
  }
  if (bucket.count > RATE_MAX_ATTEMPTS) {
    throw new ApiError(429, 'অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।', 'rate_limited');
  }
}

function enforceSameOrigin(request) {
  const origin = request.headers.origin;
  const host = request.headers.host;
  if (typeof origin !== 'string' || typeof host !== 'string') {
    throw new ApiError(403, 'এই অনুরোধ গ্রহণ করা হয়নি। পেজ রিফ্রেশ করে আবার চেষ্টা করুন।', 'origin_required');
  }
  let parsedOrigin;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    throw new ApiError(403, 'এই অনুরোধ গ্রহণ করা হয়নি।', 'invalid_origin');
  }
  if (parsedOrigin.host.toLowerCase() !== host.toLowerCase()) {
    throw new ApiError(403, 'এই অনুরোধ গ্রহণ করা হয়নি।', 'cross_origin_request');
  }
  if (request.headers['sec-fetch-site'] === 'cross-site') {
    throw new ApiError(403, 'এই অনুরোধ গ্রহণ করা হয়নি।', 'cross_site_request');
  }
}

function parseCookies(header = '') {
  const cookies = new Map();
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator <= 0) continue;
    cookies.set(part.slice(0, separator).trim(), part.slice(separator + 1).trim());
  }
  return cookies;
}

function sessionCookie(token, clear = false) {
  const secure = IS_PRODUCTION ? '; Secure' : '';
  if (clear) return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure}`;
}

function getDealerForRequest(request) {
  const token = parseCookies(request.headers.cookie).get(COOKIE_NAME);
  if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const row = db.prepare(`
    SELECT d.id, d.dealer_code, d.business_name, d.proprietor_name, d.address, d.mobile, s.expires_at
    FROM dealer_sessions s
    JOIN dealers d ON d.id = s.dealer_id
    WHERE s.token_hash = ?
  `).get(sha256(token));
  if (!row || row.expires_at <= nowIso()) return null;
  return {
    id: Number(row.id),
    dealerCode: row.dealer_code,
    businessName: row.business_name,
    proprietorName: row.proprietor_name,
    address: row.address,
    mobile: row.mobile
  };
}

function requireDealer(request) {
  const dealer = getDealerForRequest(request);
  if (!dealer) throw new ApiError(401, 'অনুমতি নেই। আগে লগইন করুন।', 'not_authenticated');
  return dealer;
}

function createSession(dealerId) {
  const token = randomBytes(32).toString('base64url');
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare(`
    INSERT INTO dealer_sessions(token_hash, dealer_id, expires_at, created_at)
    VALUES(?, ?, ?, ?)
  `).run(sha256(token), dealerId, expiresAt, createdAt);
  return token;
}

function safeDealer(dealerId) {
  const row = db.prepare(`
    SELECT dealer_code, business_name, proprietor_name, address, mobile
    FROM dealers
    WHERE id = ?
  `).get(dealerId);
  if (!row) throw new ApiError(500, 'ডিলার হিসাব পাওয়া যায়নি।', 'dealer_not_found');
  return {
    dealerCode: row.dealer_code,
    businessName: row.business_name,
    proprietorName: row.proprietor_name,
    address: row.address,
    mobile: row.mobile
  };
}

async function readJsonBody(request) {
  const contentType = request.headers['content-type'] || '';
  if (!contentType.toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'JSON অনুরোধ প্রয়োজন।', 'unsupported_media_type');
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) throw new ApiError(413, 'অনুরোধের তথ্য খুব বড়।', 'body_too_large');
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ApiError(400, 'অনুরোধের তথ্য সঠিক JSON নয়।', 'invalid_json');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'অনুরোধের তথ্য সঠিক নয়।', 'invalid_body');
  }
  return body;
}

function sendJson(response, status, payload, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  });
  response.end(JSON.stringify(payload));
}

function beginSessionResponse(response, dealerId, status = 200) {
  const token = createSession(dealerId);
  sendJson(response, status, { dealer: safeDealer(dealerId) }, { 'Set-Cookie': sessionCookie(token) });
}

function registerDealer(body, request, response) {
  checkRateLimit(request, 'register');
  const businessName = textValue(body.businessName, 'প্রতিষ্ঠানের নাম', 120);
  const proprietorName = textValue(body.proprietorName, 'প্রোপাইটার নাম', 100);
  const address = textValue(body.address, 'ঠিকানা', 240);
  const mobile = normalizeMobile(body.mobile);
  const password = parsePassword(body.password, true);
  const salt = randomBytes(16).toString('hex');
  const passwordHash = scryptSync(password, Buffer.from(salt, 'hex'), 32).toString('hex');
  const token = randomBytes(32).toString('base64url');
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

  try {
    const dealerId = inTransaction(() => {
      const insert = db.prepare(`
        INSERT INTO dealers(
          business_name, proprietor_name, address, mobile, password_salt, password_hash, created_at
        ) VALUES(?, ?, ?, ?, ?, ?, ?)
      `).run(businessName, proprietorName, address, mobile, salt, passwordHash, createdAt);
      const id = Number(insert.lastInsertRowid);
      const code = `FS-DL-${String(id).padStart(4, '0')}`;
      db.prepare('UPDATE dealers SET dealer_code = ? WHERE id = ?').run(code, id);
      db.prepare(`
        INSERT INTO dealer_sessions(token_hash, dealer_id, expires_at, created_at)
        VALUES(?, ?, ?, ?)
      `).run(sha256(token), id, expiresAt, createdAt);
      return id;
    });
    sendJson(response, 201, { dealer: safeDealer(dealerId) }, { 'Set-Cookie': sessionCookie(token) });
  } catch (error) {
    if (String(error.message).includes('dealers.mobile')) {
      throw new ApiError(409, 'এই মোবাইল নাম্বারে ডিলার হিসাব আছে। লগইন করুন।', 'mobile_already_registered');
    }
    throw error;
  }
}

function loginDealer(body, request, response) {
  checkRateLimit(request, 'login');
  const mobile = normalizeMobile(body.mobile);
  const password = parsePassword(body.password);
  const row = db.prepare(`
    SELECT id, password_salt, password_hash
    FROM dealers
    WHERE mobile = ?
  `).get(mobile);
  const valid = row
    ? timingSafeHashMatches(password, row.password_salt, row.password_hash)
    : timingSafeEqual(
      scryptSync(password, dummySalt, dummyHash.length),
      dummyHash
    );
  if (!row || !valid) {
    throw new ApiError(401, 'মোবাইল নাম্বার বা পাসওয়ার্ড সঠিক নয়।', 'invalid_credentials');
  }
  beginSessionResponse(response, Number(row.id));
}

function findDealerProduct(dealerId, productName) {
  const normalizedName = productName.normalize('NFKC').toLocaleLowerCase('bn-BD').trim().replace(/\s+/g, ' ');
  return db.prepare(`
    SELECT id, name, normalized_name, unit, stock_milli, low_threshold_milli, unit_cost_paisa
    FROM dealer_products
    WHERE dealer_id = ? AND normalized_name = ?
  `).get(dealerId, normalizedName);
}

function getProductById(dealerId, productId) {
  return db.prepare(`
    SELECT id, name, normalized_name, unit, stock_milli, low_threshold_milli, unit_cost_paisa
    FROM dealer_products
    WHERE dealer_id = ? AND id = ?
  `).get(dealerId, productId);
}

function reverseStockEffect(dealerId, entry) {
  if (!entry || !entry.stock_delta_milli || !entry.product_id) return;
  const product = getProductById(dealerId, Number(entry.product_id));
  if (!product) throw new ApiError(409, 'এই স্টক এন্ট্রি আর পাওয়া যাচ্ছে না।', 'stock_product_missing');
  const restoredStock = Number(product.stock_milli) - Number(entry.stock_delta_milli);
  if (restoredStock < 0) {
    throw new ApiError(
      409,
      'এই কেনার স্টকের কিছু অংশ বিক্রি হয়ে গেছে। আগে সংশ্লিষ্ট বিক্রির স্টক সংশোধন করুন।',
      'stock_already_sold'
    );
  }
  db.prepare(`
    UPDATE dealer_products
    SET stock_milli = ?, updated_at = ?
    WHERE dealer_id = ? AND id = ?
  `).run(restoredStock, nowIso(), dealerId, Number(product.id));
}

function collectionTotalForSale(dealerId, saleId, excludingEntryId = 0) {
  const row = db.prepare(`
    SELECT COALESCE(SUM(amount_paisa), 0) AS total
    FROM dealer_entries
    WHERE dealer_id = ?
      AND kind = 'collection'
      AND related_entry_id = ?
      AND id != ?
  `).get(dealerId, saleId, excludingEntryId);
  return Number(row.total);
}

function prepareEntry(dealerId, body, kind, existingId = 0) {
  if (!['sale', 'purchase', 'expense', 'collection'].includes(kind)) {
    throw new ApiError(400, 'এন্ট্রির ধরন নির্বাচন করুন।', 'invalid_entry_kind');
  }
  const amountPaisa = parseMoney(body.amount, 'টাকার পরিমাণ');
  if (amountPaisa <= 0) throw new ApiError(400, 'টাকার পরিমাণ শূন্যের বেশি হতে হবে।', 'invalid_amount');
  const occurredOn = parseDate(body.occurredOn, 'তারিখ');
  const note = textValue(body.note ?? '', 'নোট', 300, false);
  let itemName = textValue(body.itemName ?? '', 'পণ্য / বিবরণ', 120, false);
  const trackStock = body.trackStock === true || body.trackStock === 'true';
  const quantityMilli = body.quantity == null || body.quantity === ''
    ? 0
    : parseQuantity(body.quantity, 'পণ্যের পরিমাণ');

  if (kind === 'collection') {
    const relatedSaleId = Number(body.relatedEntryId);
    if (!Number.isSafeInteger(relatedSaleId) || relatedSaleId <= 0) {
      throw new ApiError(400, 'যে বিক্রির বাকি আদায় করবেন সেটি নির্বাচন করুন।', 'sale_required');
    }
    const sale = db.prepare(`
      SELECT id, item_name, amount_paisa, paid_paisa, occurred_on
      FROM dealer_entries
      WHERE dealer_id = ? AND id = ? AND kind = 'sale'
    `).get(dealerId, relatedSaleId);
    if (!sale) throw new ApiError(404, 'এই ডিলারের বিক্রির এন্ট্রি পাওয়া যায়নি।', 'sale_not_found');
    const existing = existingId
      ? db.prepare('SELECT related_entry_id FROM dealer_entries WHERE dealer_id = ? AND id = ?').get(dealerId, existingId)
      : null;
    const oldRelatedId = existing ? Number(existing.related_entry_id || 0) : 0;
    if (occurredOn < sale.occurred_on) {
      throw new ApiError(400, 'বাকি আদায়ের তারিখ মূল বিক্রির তারিখের আগে হতে পারে না।', 'collection_before_sale');
    }
    itemName = sale.item_name;
    return {
      kind,
      itemName,
      note,
      amountPaisa,
      quantityMilli: 0,
      paidPaisa: 0,
      costPaisa: 0,
      relatedEntryId: relatedSaleId,
      trackStock: false,
      occurredOn
    };
  }

  if (!itemName) itemName = note;
  if (!itemName) throw new ApiError(400, 'পণ্যের নাম বা একটি ছোট নোট লিখুন।', 'item_or_note_required');

  const paidPaisa = kind === 'sale'
    ? (body.paidAmount == null || body.paidAmount === ''
      ? amountPaisa
      : parseMoney(body.paidAmount, 'জমার পরিমাণ'))
    : 0;
  if (kind === 'sale' && paidPaisa > amountPaisa) {
    throw new ApiError(400, 'জমার পরিমাণ বিক্রির টাকার চেয়ে বেশি হতে পারে না।', 'paid_exceeds_sale');
  }
  if (kind === 'sale' && trackStock && quantityMilli <= 0) {
    throw new ApiError(400, 'স্টক থেকে বিক্রি হলে পণ্যের পরিমাণ লিখুন।', 'quantity_required');
  }
  if (kind === 'purchase' && trackStock && quantityMilli <= 0) {
    throw new ApiError(400, 'স্টকে যোগ করতে পণ্যের পরিমাণ লিখুন।', 'quantity_required');
  }

  let productName = '';
  let unit = '';
  let lowThresholdMilli = 5000;
  if (kind === 'purchase' && trackStock) {
    productName = textValue(itemName, 'পণ্যের নাম', 120);
    const previous = existingId
      ? db.prepare(`
        SELECT p.unit, p.low_threshold_milli
        FROM dealer_entries e
        JOIN dealer_products p ON p.dealer_id = e.dealer_id AND p.id = e.product_id
        WHERE e.dealer_id = ? AND e.id = ?
      `).get(dealerId, existingId)
      : null;
    unit = textValue(body.unit || previous?.unit || 'টি', 'একক', 16);
    lowThresholdMilli = parseLowThreshold(body.lowThreshold, Number(previous?.low_threshold_milli ?? 5000));
  }

  const costPaisa = kind === 'sale' && !trackStock
    ? parseMoney(body.costAmount, 'পণ্যের ক্রয়মূল্য', true)
    : 0;

  return {
    kind,
    itemName,
    note,
    amountPaisa,
    quantityMilli,
    paidPaisa,
    costPaisa,
    relatedEntryId: null,
    trackStock: trackStock && (kind === 'sale' || kind === 'purchase'),
    productName,
    normalizedName: productName
      ? productName.normalize('NFKC').toLocaleLowerCase('bn-BD').trim().replace(/\s+/g, ' ')
      : itemName.normalize('NFKC').toLocaleLowerCase('bn-BD').trim().replace(/\s+/g, ' '),
    unit,
    lowThresholdMilli,
    occurredOn
  };
}

function formatMoneyText(paisa) {
  return new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 }).format(Math.max(0, paisa) / 100);
}

function applyStockAndCost(dealerId, entry, existing = null) {
  let productId = null;
  let stockDeltaMilli = 0;
  let costPaisa = entry.costPaisa;
  if (!entry.trackStock) return { productId, stockDeltaMilli, costPaisa };

  if (entry.kind === 'purchase') {
    let product = findDealerProduct(dealerId, entry.productName);
    if (product && product.unit !== entry.unit) {
      throw new ApiError(409, `এই পণ্যটি আগে “${product.unit}” এককে রাখা হয়েছে। একই একক ব্যবহার করুন।`, 'product_unit_mismatch');
    }
    if (!product) {
      const result = db.prepare(`
        INSERT INTO dealer_products(
          dealer_id, name, normalized_name, unit, stock_milli, low_threshold_milli,
          unit_cost_paisa, created_at, updated_at
        ) VALUES(?, ?, ?, ?, 0, ?, 0, ?, ?)
      `).run(
        dealerId,
        entry.productName,
        entry.normalizedName,
        entry.unit,
        entry.lowThresholdMilli,
        nowIso(),
        nowIso()
      );
      product = getProductById(dealerId, Number(result.lastInsertRowid));
    }
    const newStock = Number(product.stock_milli) + entry.quantityMilli;
    const unitCostPaisa = Math.round(entry.amountPaisa * 1000 / entry.quantityMilli);
    const threshold = entry.lowThresholdMilli == null
      ? Number(product.low_threshold_milli)
      : entry.lowThresholdMilli;
    db.prepare(`
      UPDATE dealer_products
      SET name = ?, stock_milli = ?, low_threshold_milli = ?, unit_cost_paisa = ?, updated_at = ?
      WHERE dealer_id = ? AND id = ?
    `).run(entry.productName, newStock, threshold, unitCostPaisa, nowIso(), dealerId, Number(product.id));
    productId = Number(product.id);
    stockDeltaMilli = entry.quantityMilli;
  } else if (entry.kind === 'sale') {
    const product = findDealerProduct(dealerId, entry.itemName);
    if (!product) {
      throw new ApiError(409, 'এই পণ্য স্টকে নেই। দ্রুত বিক্রির জন্য স্টক ট্র্যাক বন্ধ করুন, অথবা আগে কেনার এন্ট্রি দিয়ে স্টক যোগ করুন।', 'stock_product_missing');
    }
    if (Number(product.stock_milli) < entry.quantityMilli) {
      throw new ApiError(409, `স্টকে আছে ${formatQuantityText(Number(product.stock_milli))} ${product.unit}। দ্রুত বিক্রির জন্য স্টক ট্র্যাক বন্ধ করুন।`, 'insufficient_stock');
    }
    db.prepare(`
      UPDATE dealer_products
      SET stock_milli = stock_milli - ?, updated_at = ?
      WHERE dealer_id = ? AND id = ?
    `).run(entry.quantityMilli, nowIso(), dealerId, Number(product.id));
    productId = Number(product.id);
    stockDeltaMilli = -entry.quantityMilli;
    costPaisa = Math.round(entry.quantityMilli * Number(product.unit_cost_paisa) / 1000);
  }
  if (existing?.product_id && Number(existing.product_id) !== productId) {
    recalculateProductCost(dealerId, Number(existing.product_id), existing.id);
  }
  return { productId, stockDeltaMilli, costPaisa };
}

function formatQuantityText(milli) {
  return new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 3 }).format(milli / 1000);
}

function recalculateProductCost(dealerId, productId, excludingEntryId = 0) {
  const purchase = db.prepare(`
    SELECT amount_paisa, quantity_milli
    FROM dealer_entries
    WHERE dealer_id = ? AND product_id = ? AND kind = 'purchase'
      AND stock_delta_milli > 0 AND id != ?
    ORDER BY occurred_on DESC, id DESC
    LIMIT 1
  `).get(dealerId, productId, excludingEntryId);
  const unitCost = purchase
    ? Math.round(Number(purchase.amount_paisa) * 1000 / Number(purchase.quantity_milli))
    : 0;
  db.prepare(`
    UPDATE dealer_products
    SET unit_cost_paisa = ?, updated_at = ?
    WHERE dealer_id = ? AND id = ?
  `).run(unitCost, nowIso(), dealerId, productId);
}

function validateSaleCollections(dealerId, entry, entryId = 0) {
  if (entry.kind !== 'sale') return;
  const collections = collectionTotalForSale(dealerId, entryId, 0);
  if (entry.paidPaisa + collections > entry.amountPaisa) {
    throw new ApiError(400, 'বিক্রির প্রাথমিক জমা ও আগের বাকি আদায় মিলিয়ে বিক্রির মোট টাকার বেশি হচ্ছে।', 'sale_below_collections');
  }
}

function validateCollectionRemaining(dealerId, entry, excludingCollectionId = 0) {
  if (entry.kind !== 'collection') return;
  const sale = db.prepare(`
    SELECT id, item_name, amount_paisa, paid_paisa, occurred_on
    FROM dealer_entries
    WHERE dealer_id = ? AND id = ? AND kind = 'sale'
  `).get(dealerId, entry.relatedEntryId);
  if (!sale) throw new ApiError(404, 'এই ডিলারের বিক্রির এন্ট্রি পাওয়া যায়নি।', 'sale_not_found');
  if (entry.occurredOn < sale.occurred_on) {
    throw new ApiError(400, 'বাকি আদায়ের তারিখ মূল বিক্রির তারিখের আগে হতে পারে না।', 'collection_before_sale');
  }
  const alreadyCollected = collectionTotalForSale(dealerId, entry.relatedEntryId, excludingCollectionId);
  const remaining = Number(sale.amount_paisa) - Number(sale.paid_paisa) - alreadyCollected;
  if (entry.amountPaisa > remaining) {
    throw new ApiError(400, `এই বিক্রির বাকি ${formatMoneyText(remaining)}-এর বেশি জমা হতে পারে না।`, 'collection_exceeds_due');
  }
}

function createEntry(dealer, body) {
  const entry = prepareEntry(dealer.id, body, body.kind);
  return inTransaction(() => {
    validateCollectionRemaining(dealer.id, entry);
    const stock = applyStockAndCost(dealer.id, entry);
    entry.costPaisa = stock.costPaisa;
    const result = db.prepare(`
      INSERT INTO dealer_entries(
        dealer_id, kind, item_name, note, amount_paisa, quantity_milli, paid_paisa,
        cost_paisa, related_entry_id, product_id, stock_delta_milli, occurred_on, created_at, updated_at
      ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      dealer.id, entry.kind, entry.itemName, entry.note, entry.amountPaisa,
      entry.quantityMilli, entry.paidPaisa, entry.costPaisa, entry.relatedEntryId,
      stock.productId, stock.stockDeltaMilli, entry.occurredOn, nowIso(), nowIso()
    );
    const id = Number(result.lastInsertRowid);
    validateSaleCollections(dealer.id, entry, id);
    if (stock.productId && entry.kind === 'purchase') recalculateProductCost(dealer.id, stock.productId);
    return id;
  });
}

function getEntryForDealer(dealerId, entryId) {
  return db.prepare(`
    SELECT *
    FROM dealer_entries
    WHERE dealer_id = ? AND id = ?
  `).get(dealerId, entryId);
}

function updateEntry(dealer, entryId, body) {
  const current = getEntryForDealer(dealer.id, entryId);
  if (!current) throw new ApiError(404, 'এই ডিলারের এন্ট্রি পাওয়া যায়নি।', 'entry_not_found');
  const collectionCount = current.kind === 'sale'
    ? collectionTotalForSale(dealer.id, entryId)
    : 0;
  const entry = prepareEntry(dealer.id, body, current.kind, entryId);

  return inTransaction(() => {
    validateCollectionRemaining(dealer.id, entry, current.kind === 'collection' ? entryId : 0);
    if (current.kind === 'sale' && collectionCount > 0) {
      if (entry.amountPaisa < Number(current.paid_paisa) + collectionCount) {
        throw new ApiError(409, 'এই বিক্রিতে বাকি আদায় আছে। আগে বাকি জমার এন্ট্রি সংশোধন করুন।', 'sale_has_collections');
      }
    }
    reverseStockEffect(dealer.id, current);
    const stock = applyStockAndCost(dealer.id, entry, current);
    entry.costPaisa = stock.costPaisa;
    db.prepare(`
      UPDATE dealer_entries
      SET item_name = ?, note = ?, amount_paisa = ?, quantity_milli = ?, paid_paisa = ?,
          cost_paisa = ?, related_entry_id = ?, product_id = ?, stock_delta_milli = ?,
          occurred_on = ?, updated_at = ?
      WHERE dealer_id = ? AND id = ?
    `).run(
      entry.itemName, entry.note, entry.amountPaisa, entry.quantityMilli, entry.paidPaisa,
      entry.costPaisa, entry.relatedEntryId, stock.productId, stock.stockDeltaMilli,
      entry.occurredOn, nowIso(), dealer.id, entryId
    );
    validateSaleCollections(dealer.id, entry, entryId);
    const productIds = new Set([Number(current.product_id || 0), Number(stock.productId || 0)].filter(Boolean));
    for (const productId of productIds) recalculateProductCost(dealer.id, productId);
    return entryId;
  });
}

function deleteEntry(dealer, entryId) {
  const current = getEntryForDealer(dealer.id, entryId);
  if (!current) throw new ApiError(404, 'এই ডিলারের এন্ট্রি পাওয়া যায়নি।', 'entry_not_found');
  if (current.kind === 'sale' && collectionTotalForSale(dealer.id, entryId) > 0) {
    throw new ApiError(409, 'এই বিক্রির বাকি আদায়ের এন্ট্রি আছে। আগে সেগুলো সংশোধন/মুছে নিন।', 'sale_has_collections');
  }
  inTransaction(() => {
    reverseStockEffect(dealer.id, current);
    db.prepare('DELETE FROM dealer_entries WHERE dealer_id = ? AND id = ?').run(dealer.id, entryId);
    if (current.product_id) recalculateProductCost(dealer.id, Number(current.product_id));
  });
}

function readEntries(dealerId, { from, to }) {
  const rows = db.prepare(`
    SELECT e.id, e.kind, e.item_name, e.note, e.amount_paisa, e.quantity_milli,
      e.paid_paisa, e.cost_paisa, e.related_entry_id, e.product_id,
      e.stock_delta_milli, e.occurred_on,
      CASE WHEN e.kind = 'sale' THEN
        e.amount_paisa - e.paid_paisa - COALESCE((
          SELECT SUM(c.amount_paisa)
          FROM dealer_entries c
          WHERE c.dealer_id = e.dealer_id AND c.kind = 'collection'
            AND c.related_entry_id = e.id AND c.occurred_on <= ?
        ), 0)
      ELSE 0 END AS due_paisa
    FROM dealer_entries e
    WHERE e.dealer_id = ? AND e.occurred_on BETWEEN ? AND ?
    ORDER BY e.occurred_on DESC, e.id DESC
    LIMIT 500
  `).all(to, dealerId, from, to);
  return rows.map((row) => ({
    id: Number(row.id),
    kind: row.kind,
    itemName: row.item_name,
    note: row.note,
    amountPaisa: Number(row.amount_paisa),
    quantityMilli: Number(row.quantity_milli),
    paidPaisa: Number(row.paid_paisa),
    costPaisa: Number(row.cost_paisa),
    relatedEntryId: row.related_entry_id == null ? null : Number(row.related_entry_id),
    productId: row.product_id == null ? null : Number(row.product_id),
    stockDeltaMilli: Number(row.stock_delta_milli),
    occurredOn: row.occurred_on,
    duePaisa: Math.max(0, Number(row.due_paisa))
  }));
}

function readDashboard(dealerId, { from, to }) {
  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN kind = 'sale' THEN amount_paisa ELSE 0 END), 0) AS sales,
      COALESCE(SUM(CASE WHEN kind = 'collection' THEN amount_paisa ELSE 0 END), 0) AS collections,
      COALESCE(SUM(CASE WHEN kind = 'expense' THEN amount_paisa ELSE 0 END), 0)
        + COALESCE(SUM(CASE WHEN kind = 'purchase' AND stock_delta_milli = 0 THEN amount_paisa ELSE 0 END), 0) AS expenses,
      COALESCE(SUM(CASE WHEN kind = 'sale' THEN cost_paisa ELSE 0 END), 0) AS cost_of_goods
    FROM dealer_entries
    WHERE dealer_id = ? AND occurred_on BETWEEN ? AND ?
  `).get(dealerId, from, to);

  const newDues = db.prepare(`
    SELECT COALESCE(SUM(
      s.amount_paisa - s.paid_paisa - COALESCE((
        SELECT SUM(c.amount_paisa)
        FROM dealer_entries c
        WHERE c.dealer_id = s.dealer_id AND c.kind = 'collection'
          AND c.related_entry_id = s.id AND c.occurred_on <= ?
      ), 0)
    ), 0) AS total
    FROM dealer_entries s
    WHERE s.dealer_id = ? AND s.kind = 'sale' AND s.occurred_on BETWEEN ? AND ?
  `).get(to, dealerId, from, to);

  const outstanding = db.prepare(`
    SELECT COALESCE(SUM(
      s.amount_paisa - s.paid_paisa - COALESCE((
        SELECT SUM(c.amount_paisa)
        FROM dealer_entries c
        WHERE c.dealer_id = s.dealer_id AND c.kind = 'collection'
          AND c.related_entry_id = s.id AND c.occurred_on <= ?
      ), 0)
    ), 0) AS total
    FROM dealer_entries s
    WHERE s.dealer_id = ? AND s.kind = 'sale' AND s.occurred_on <= ?
  `).get(to, dealerId, to);

  const outstandingRows = db.prepare(`
    SELECT s.id, s.item_name, s.amount_paisa, s.paid_paisa, s.occurred_on,
      s.amount_paisa - s.paid_paisa - COALESCE((
        SELECT SUM(c.amount_paisa)
        FROM dealer_entries c
        WHERE c.dealer_id = s.dealer_id AND c.kind = 'collection'
          AND c.related_entry_id = s.id AND c.occurred_on <= ?
      ), 0) AS due_paisa
    FROM dealer_entries s
    WHERE s.dealer_id = ? AND s.kind = 'sale' AND s.occurred_on <= ?
      AND s.amount_paisa - s.paid_paisa - COALESCE((
        SELECT SUM(c.amount_paisa)
        FROM dealer_entries c
        WHERE c.dealer_id = s.dealer_id AND c.kind = 'collection'
          AND c.related_entry_id = s.id AND c.occurred_on <= ?
      ), 0) > 0
    ORDER BY s.occurred_on ASC, s.id ASC
    LIMIT 500
  `).all(to, dealerId, to, to);

  const soldRows = db.prepare(`
    SELECT item_name, COALESCE(SUM(quantity_milli), 0) AS quantity,
      COALESCE(SUM(amount_paisa), 0) AS amount
    FROM dealer_entries
    WHERE dealer_id = ? AND kind = 'sale' AND occurred_on BETWEEN ? AND ?
    GROUP BY item_name
    ORDER BY amount DESC, item_name COLLATE NOCASE
    LIMIT 100
  `).all(dealerId, from, to);

  const productRows = db.prepare(`
    SELECT id, name, unit, stock_milli, low_threshold_milli
    FROM dealer_products
    WHERE dealer_id = ? AND stock_milli > 0
    ORDER BY name COLLATE NOCASE
    LIMIT 500
  `).all(dealerId);

  const lowRows = db.prepare(`
    SELECT id, name, unit, stock_milli, low_threshold_milli
    FROM dealer_products
    WHERE dealer_id = ? AND stock_milli <= low_threshold_milli
    ORDER BY stock_milli ASC, name COLLATE NOCASE
    LIMIT 500
  `).all(dealerId);

  const salesPaisa = Number(totals.sales);
  const expensesPaisa = Number(totals.expenses);
  const costOfGoodsPaisa = Number(totals.cost_of_goods);
  return {
    period: { from, to },
    totals: {
      salesPaisa,
      collectionsPaisa: Number(totals.collections),
      newDuesPaisa: Math.max(0, Number(newDues.total)),
      outstandingPaisa: Math.max(0, Number(outstanding.total)),
      expensesPaisa,
      costOfGoodsPaisa,
      profitPaisa: salesPaisa - expensesPaisa - costOfGoodsPaisa
    },
    soldProducts: soldRows.map((row) => ({
      itemName: row.item_name || 'বিবরণ নেই',
      quantityMilli: Number(row.quantity),
      amountPaisa: Number(row.amount)
    })),
    products: productRows.map((row) => ({
      id: Number(row.id),
      name: row.name,
      unit: row.unit,
      stockMilli: Number(row.stock_milli),
      lowThresholdMilli: Number(row.low_threshold_milli)
    })),
    lowStock: lowRows.map((row) => ({
      id: Number(row.id),
      name: row.name,
      unit: row.unit,
      stockMilli: Number(row.stock_milli),
      lowThresholdMilli: Number(row.low_threshold_milli)
    })),
    outstandingItems: outstandingRows.map((row) => ({
      id: Number(row.id),
      itemName: row.item_name,
      amountPaisa: Number(row.amount_paisa),
      paidPaisa: Number(row.paid_paisa),
      duePaisa: Math.max(0, Number(row.due_paisa)),
      occurredOn: row.occurred_on
    }))
  };
}

async function handleApi(request, response, url) {
  const { pathname } = url;
  if (request.method === 'GET' && pathname === '/api/session') {
    const dealer = getDealerForRequest(request);
    sendJson(response, 200, { dealer: dealer ? safeDealer(dealer.id) : null });
    return;
  }

  if (request.method === 'POST' && ['/api/register', '/api/login', '/api/logout', '/api/entries'].includes(pathname)) {
    enforceSameOrigin(request);
    const body = await readJsonBody(request);
    if (pathname === '/api/register') {
      registerDealer(body, request, response);
      return;
    }
    if (pathname === '/api/login') {
      loginDealer(body, request, response);
      return;
    }
    if (pathname === '/api/logout') {
      const token = parseCookies(request.headers.cookie).get(COOKIE_NAME);
      if (token && /^[A-Za-z0-9_-]{40,60}$/.test(token)) {
        db.prepare('DELETE FROM dealer_sessions WHERE token_hash = ?').run(sha256(token));
      }
      sendJson(response, 200, { message: 'নিরাপদে লগআউট হয়েছে।' }, { 'Set-Cookie': sessionCookie('', true) });
      return;
    }
    const dealer = requireDealer(request);
    const id = createEntry(dealer, body);
    sendJson(response, 201, { id, message: 'এন্ট্রি সংরক্ষিত হয়েছে।' });
    return;
  }

  const entryMatch = pathname.match(/^\/api\/entries\/(\d+)$/);
  const entryId = entryMatch ? Number(entryMatch[1]) : 0;
  if (Number.isSafeInteger(entryId) && entryId > 0 && request.method === 'PUT') {
    enforceSameOrigin(request);
    const dealer = requireDealer(request);
    const body = await readJsonBody(request);
    updateEntry(dealer, entryId, body);
    sendJson(response, 200, { message: 'সংশোধন সংরক্ষিত হয়েছে।' });
    return;
  }
  if (Number.isSafeInteger(entryId) && entryId > 0 && request.method === 'DELETE') {
    enforceSameOrigin(request);
    const dealer = requireDealer(request);
    deleteEntry(dealer, entryId);
    sendJson(response, 200, { message: 'এন্ট্রি মুছে দেওয়া হয়েছে।' });
    return;
  }

  if (request.method === 'GET' && pathname === '/api/dashboard') {
    const dealer = requireDealer(request);
    const range = parseDateRange(url);
    sendJson(response, 200, readDashboard(dealer.id, range));
    return;
  }
  if (request.method === 'GET' && pathname === '/api/entries') {
    const dealer = requireDealer(request);
    const range = parseDateRange(url);
    sendJson(response, 200, { entries: readEntries(dealer.id, range) });
    return;
  }
  throw new ApiError(404, 'এই API ঠিকানা পাওয়া যায়নি।', 'not_found');
}

const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/dealer.html', ['dealer.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/dealer.css', ['dealer.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/dealer.js', ['dealer.js', 'text/javascript; charset=utf-8']],
  ['/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json; charset=utf-8']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']],
  ['/sw.js', ['sw.js', 'text/javascript; charset=utf-8']],
  ['/icons/fosol-surokkha.svg', ['icons/fosol-surokkha.svg', 'image/svg+xml']],
  ['/icons/fosol-surokkha-192.png', ['icons/fosol-surokkha-192.png', 'image/png']],
  ['/icons/fosol-surokkha-512.png', ['icons/fosol-surokkha-512.png', 'image/png']]
]);

function setSecurityHeaders(response) {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; font-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
  );
}

function serveStatic(request, response, pathname) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    sendJson(response, 405, { code: 'method_not_allowed', message: 'এই পদ্ধতি সমর্থিত নয়।' }, { Allow: 'GET, HEAD' });
    return;
  }
  const asset = staticFiles.get(pathname);
  if (!asset) {
    sendJson(response, 404, { code: 'not_found', message: 'পেজ পাওয়া যায়নি।' });
    return;
  }
  const [relativePath, contentType] = asset;
  response.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  const stream = createReadStream(join(ROOT, relativePath));
  stream.on('error', () => {
    if (!response.headersSent) sendJson(response, 500, { code: 'asset_read_failed', message: 'পেজ লোড করা যায়নি।' });
    else response.destroy();
  });
  stream.pipe(response);
}

async function handleRequest(request, response) {
  setSecurityHeaders(response);
  response.setHeader('X-Request-Id', randomBytes(8).toString('hex'));
  let url;
  try {
    url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  } catch {
    sendJson(response, 400, { code: 'invalid_url', message: 'অনুরোধের ঠিকানা সঠিক নয়।' });
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    await handleApi(request, response, url);
    return;
  }
  serveStatic(request, response, url.pathname);
}

const server = createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    if (response.headersSent) {
      response.destroy();
      return;
    }
    if (error instanceof ApiError) {
      sendJson(response, error.status, { code: error.code, message: error.message });
      return;
    }
    console.error('Dealer service request failed:', error instanceof Error ? error.name : 'UnknownError');
    sendJson(response, 500, { code: 'internal_error', message: 'সার্ভারে সমস্যা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।' });
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Fosol Surokkha dealer service listening on port ${PORT}`);
  console.log(`Dealer database: ${DATABASE_FILE}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
