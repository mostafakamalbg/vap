import { isMainAppHost, normalizeHost } from './domains.js';

export function normalizeCompanySlug(value) {
  return String(value || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function validationError(field, reason, error) {
  return { field, reason, error };
}

export function normalizePortalCompanyCreate(body) {
  const companyName = String(body?.companyName || '').trim();
  const secondaryName = String(body?.secondaryName || '').trim();
  const tagline = String(body?.tagline || '').trim();
  const address = String(body?.address || '').trim();
  const hotline = String(body?.hotline || '').trim();
  const logoUrl = String(body?.logoUrl || '').trim();
  const ownerName = String(body?.ownerName || '').trim();
  const ownerEmail = String(body?.ownerEmail || '').trim().toLowerCase();
  const password = String(body?.password || '');
  const requestedSlug = normalizeCompanySlug(body?.slug);
  const primaryHost = normalizeHost(body?.primaryDomain);

  if (companyName.length < 2 || companyName.length > 160) {
    return validationError('companyName', 'invalidLength', 'কোম্পানির নাম ২ থেকে ১৬০ অক্ষরের মধ্যে হতে হবে।');
  }
  if (secondaryName.length > 160) {
    return validationError('secondaryName', 'invalidLength', 'সাব-নাম ১৬০ অক্ষরের বেশি হতে পারবে না।');
  }
  if (tagline.length > 240) {
    return validationError('tagline', 'invalidLength', 'ট্যাগলাইন ২৪০ অক্ষরের বেশি হতে পারবে না।');
  }
  if (address.length > 500) {
    return validationError('address', 'invalidLength', 'ঠিকানা ৫০০ অক্ষরের বেশি হতে পারবে না।');
  }
  if (hotline.length > 64) {
    return validationError('hotline', 'invalidLength', 'হটলাইন ৬৪ অক্ষরের বেশি হতে পারবে না।');
  }
  if (ownerName.length < 2 || ownerName.length > 120) {
    return validationError('ownerName', 'invalidLength', 'প্রাথমিক অ্যাডমিনের নাম ২ থেকে ১২০ অক্ষরের মধ্যে হতে হবে।');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
    return validationError('ownerEmail', 'invalidEmail', 'প্রাথমিক অ্যাডমিনের সঠিক ইমেইল দিন।');
  }
  if (password.length < 10) {
    return validationError('password', 'passwordTooShort', 'পাসওয়ার্ড কমপক্ষে ১০ অক্ষরের হতে হবে।');
  }
  if (password.length > 128) {
    return validationError('password', 'passwordTooLong', 'পাসওয়ার্ড ১২৮ অক্ষরের বেশি হতে পারবে না।');
  }
  if (logoUrl.length > 2048) {
    return validationError('logoUrl', 'invalidLength', 'লোগোর URL ২০৪৮ অক্ষরের বেশি হতে পারবে না।');
  }
  if (logoUrl && !/^https:\/\//i.test(logoUrl)) {
    return validationError('logoUrl', 'invalidHttpsUrl', 'লোগোর URL অবশ্যই HTTPS হতে হবে।');
  }
  if (body?.primaryDomain && !primaryHost) {
    return validationError('primaryDomain', 'invalidDomain', 'সঠিক প্রাথমিক ডোমেইন দিন।');
  }
  if (primaryHost && isMainAppHost(primaryHost)) {
    return validationError('primaryDomain', 'platformDomain', 'মূল অ্যাপ ডোমেইন কোম্পানির প্রাথমিক ডোমেইন হিসাবে ব্যবহার করা যাবে না।');
  }

  return {
    companyName,
    secondaryName,
    tagline,
    address,
    hotline,
    logoUrl,
    ownerName,
    ownerEmail,
    password,
    requestedSlug,
    primaryHost
  };
}
