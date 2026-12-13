/**
 * Shared Indian Mobile Number Validator and Normalizer
 * Format: Exactly 10 ASCII digits. First digit must be 6, 7, 8 or 9.
 * Regex: ^[6-9][0-9]{9}$
 */
export const INDIAN_MOBILE_REGEX = /^[6-9][0-9]{9}$/;

export function cleanIndianMobile(val: string | null | undefined): string {
  if (!val) return '';
  let str = String(val).trim();
  // Strip common prefixes like +91, 91, or leading 0 if 10-digit payload follows
  if (str.startsWith('+91')) {
    str = str.slice(3).trim();
  } else if (str.startsWith('91') && str.length === 12) {
    str = str.slice(2).trim();
  } else if (str.startsWith('0') && str.length === 11) {
    str = str.slice(1).trim();
  }
  return str;
}

export function isIndianMobile(val: string | null | undefined): boolean {
  if (!val) return false;
  const cleaned = cleanIndianMobile(val);
  return INDIAN_MOBILE_REGEX.test(cleaned);
}
