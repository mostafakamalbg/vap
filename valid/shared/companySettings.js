export const CUSTOM_FIELD_MODULES = Object.freeze([
  'invoice',
  'product',
  'dealer',
  'payment'
]);

export const CUSTOM_FIELD_TYPES = Object.freeze([
  'text',
  'number',
  'date',
  'dropdown'
]);

export const DEFAULT_COMPANY_SETTINGS = Object.freeze({
  customFields: [],
  paymentMethods: [
    { value: 'cash', label: 'ক্যাশ (Cash)' },
    { value: 'credit', label: 'ক্রেডিট (Credit)' },
    { value: 'bank', label: 'ব্যাংক (Bank)' },
    { value: 'mobile_banking', label: 'মোবাইল ব্যাংকিং (Mobile Banking)' }
  ],
  invoiceHeaderFields: []
});

export function normalizeCompanySettings(value) {
  const settings = value && typeof value === 'object' ? value : {};
  const paymentMethods = Array.isArray(settings.paymentMethods) && settings.paymentMethods.length
    ? [...settings.paymentMethods]
    : [...DEFAULT_COMPANY_SETTINGS.paymentMethods];
  if (!paymentMethods.some((method) => method?.value === 'credit')) {
    paymentMethods.push({ value: 'credit', label: 'ক্রেডিট (Credit)' });
  }
  return {
    customFields: Array.isArray(settings.customFields) ? settings.customFields : [],
    paymentMethods,
    invoiceHeaderFields: Array.isArray(settings.invoiceHeaderFields)
      ? settings.invoiceHeaderFields
      : []
  };
}

export function validateCompanySettings(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return 'সেটিংসের তথ্য সঠিক নয়।';
  }
  const { customFields, paymentMethods, invoiceHeaderFields } = value;
  if (!Array.isArray(customFields) || customFields.length > 100) {
    return 'সর্বোচ্চ ১০০টি কাস্টম ফিল্ড রাখা যাবে।';
  }
  const fieldIds = new Set();
  for (const field of customFields) {
    if (!field || typeof field !== 'object'
      || !String(field.id || '').trim()
      || String(field.id).length > 100
      || !String(field.label || '').trim()
      || String(field.label).length > 100
      || !CUSTOM_FIELD_TYPES.includes(field.type)
      || !CUSTOM_FIELD_MODULES.includes(field.module)
      || typeof field.required !== 'boolean'
      || typeof field.enabled !== 'boolean'
      || !Number.isInteger(Number(field.order))
      || Number(field.order) < 0
      || Number(field.order) > 10000
      || (field.type === 'dropdown'
        && (!Array.isArray(field.options)
          || field.options.length < 1
          || field.options.length > 100
          || field.options.some((option) => (
            typeof option !== 'string' || !option.trim() || option.length > 100
          ))))) {
      return 'কাস্টম ফিল্ডের তথ্য সঠিক নয়।';
    }
    if (fieldIds.has(field.id)) return 'কাস্টম ফিল্ড আইডি পুনরাবৃত্তি করা যাবে না।';
    fieldIds.add(field.id);
  }
  if (!Array.isArray(paymentMethods) || paymentMethods.length < 1 || paymentMethods.length > 20
    || paymentMethods.some((method) => (
      !method || typeof method !== 'object'
      || !/^[a-z0-9_-]{1,40}$/i.test(String(method.value || ''))
      || !String(method.label || '').trim()
      || String(method.label).length > 80
    ))
    || new Set(paymentMethods.map((method) => method.value)).size !== paymentMethods.length) {
    return 'পেমেন্ট পদ্ধতির তথ্য সঠিক নয়।';
  }
  if (!Array.isArray(invoiceHeaderFields) || invoiceHeaderFields.length > 20
    || invoiceHeaderFields.some((field) => (
      !field || typeof field !== 'object'
      || !String(field.label || '').trim()
      || String(field.label).length > 100
      || !String(field.value || '').trim()
      || String(field.value).length > 200
      || typeof field.enabled !== 'boolean'
    ))) {
    return 'ইনভয়েস হেডার ফিল্ডের তথ্য সঠিক নয়।';
  }
  return '';
}
