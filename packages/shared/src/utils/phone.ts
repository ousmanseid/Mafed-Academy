/**
 * Ethiopian phone numbers: one normalizer/validator shared by the web forms and the API.
 *
 * Stored format is international (E.164): +251 followed by 9 national digits, where the first
 * national digit is 9 (Ethio Telecom mobile) or 7 (Safaricom Ethiopia mobile), e.g. +251911234567.
 *
 * Accepted input forms (spaces, dashes, dots and parentheses are ignored):
 *   +251911234567, 251911234567, 00251911234567, 0911234567, 911234567
 */

export const ETHIOPIA_COUNTRY_CODE = '+251';
export const ETHIOPIAN_PHONE_REGEX = /^\+251[79]\d{8}$/;
export const ETHIOPIAN_PHONE_FORMAT_MESSAGE =
  'Enter a valid Ethiopian mobile number: 9 digits starting with 9 or 7 after +251 (e.g. +251 911 234 567).';

/** Strips formatting characters, keeping digits and a leading '+'. */
function compact(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  const plus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D+/g, '');
  return plus ? `+${digits}` : digits;
}

/** The 9 national digits (e.g. '911234567') of an Ethiopian mobile number, or null when the input is not one. */
export function ethiopianNationalDigits(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  let v = compact(raw);
  if (!v) return null;
  if (v.startsWith('+251')) v = v.slice(4);
  else if (v.startsWith('00251')) v = v.slice(5);
  else if (v.startsWith('251') && v.length === 12) v = v.slice(3);
  else if (v.startsWith('0') && v.length === 10) v = v.slice(1);
  else if (v.startsWith('+')) return null; // another country code
  return /^[79]\d{8}$/.test(v) ? v : null;
}

/** International form (+2519XXXXXXXX / +2517XXXXXXXX), or null when the input is not a valid Ethiopian mobile number. */
export function normalizeEthiopianPhone(raw: string | null | undefined): string | null {
  const national = ethiopianNationalDigits(raw);
  return national ? `${ETHIOPIA_COUNTRY_CODE}${national}` : null;
}

export function isValidEthiopianPhone(raw: string | null | undefined): boolean {
  return normalizeEthiopianPhone(raw) !== null;
}

/**
 * Every stored spelling of the same Ethiopian number, for matching rows written before numbers were normalized
 * (e.g. '0911234567' and '+251911234567' are the same person). Empty when the input is not a valid number.
 */
export function ethiopianPhoneVariants(raw: string | null | undefined): string[] {
  const national = ethiopianNationalDigits(raw);
  if (!national) return [];
  return [`+251${national}`, `251${national}`, `0${national}`, national];
}

/** Display form: +251 911 234 567. Returns the input unchanged when it is not a valid Ethiopian number. */
export function formatEthiopianPhone(raw: string | null | undefined): string {
  const national = ethiopianNationalDigits(raw);
  if (!national) return String(raw ?? '');
  return `+251 ${national.slice(0, 3)} ${national.slice(3, 6)} ${national.slice(6)}`;
}

/** Simple, strict-enough email format check shared by web and API. */
export const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

export function isValidEmailFormat(raw: string | null | undefined): boolean {
  const v = String(raw ?? '').trim();
  return v.length <= 254 && EMAIL_FORMAT_REGEX.test(v);
}
