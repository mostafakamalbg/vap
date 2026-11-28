// Bengali Number, Currency, and Date Formatting Helpers
const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

const fallbackIndianGrouping = (value) => {
  const [coefficient, exponentText] = String(value).toLowerCase().split('e');
  const sign = coefficient.startsWith('-') ? '-' : '';
  const unsignedCoefficient = sign ? coefficient.slice(1) : coefficient;
  const [whole, fraction = ''] = unsignedCoefficient.split('.');
  const digits = `${whole}${fraction}`;
  const decimalPosition = whole.length + Number(exponentText || 0);
  const integer = decimalPosition <= 0
    ? '0'
    : digits.slice(0, decimalPosition).padEnd(decimalPosition, '0');
  const decimal = decimalPosition <= 0
    ? `${'0'.repeat(-decimalPosition)}${digits}`
    : digits.slice(decimalPosition);
  const groupedLastThree = integer.slice(-3);
  const preceding = integer.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${sign}${preceding ? `${preceding},` : ''}${groupedLastThree}${decimal ? `.${decimal}` : ''}`;
};

export function formatBDNumber(value, options = {}) {
  const number = value === null || value === undefined || value === ''
    ? 0
    : Number(value);
  if (!Number.isFinite(number)) return '0';
  if (number === 0) return '0';

  try {
    return new Intl.NumberFormat('en-IN', {
      maximumFractionDigits: 20,
      ...options
    }).format(number);
  } catch {
    return fallbackIndianGrouping(number);
  }
}

export function formatBDT(value, options) {
  return `৳${formatBDNumber(value, options)}`;
}

/**
 * Converts any number or string with digits to Bengali numerals
 * Example: toBn('VAP-2026-0005') => 'VAP-২০২৬-০০০৫'
 * Example: toBn(15) => '১৫'
 */
export function toBn(val) {
  if (val === null || val === undefined || val === '') return '';
  return String(val).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}

/**
 * Formats a currency number with Bangladeshi grouping in Bengali numerals
 * Example: toBnCurrency(150000) => '১,৫০,০০০'
 */
export function toBnCurrency(val) {
  return toBn(formatBDNumber(val));
}

/**
 * Formats a date string (YYYY-MM-DD) to standard Bangladeshi date (DD-MM-YYYY) in Bengali digits
 * Example: toBnDate('2026-10-30') => '৩০-১০-২০২৬'
 */
export function toBnDate(val) {
  if (!val) return '';
  const parts = String(val).split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return toBn(`${parts[2]}-${parts[1]}-${parts[0]}`);
  }
  return toBn(val);
}
