import { ETHIOPIAN_PHONE_FORMAT_MESSAGE, Errors, normalizeEthiopianPhone } from '@mafed/shared';

/**
 * Normalizes a phone number written by a staff or public form to the stored international form
 * (+2519XXXXXXXX / +2517XXXXXXXX).
 *
 * - Empty input: '' when optional, a validation error when required.
 * - Non-empty input that is not a valid Ethiopian mobile number: always a validation error.
 */
export function normalizePhoneOnWrite(
  raw: string | null | undefined,
  options: { required?: boolean; label?: string } = {},
): string {
  const value = String(raw ?? '').trim();
  const label = options.label ?? 'Phone number';
  if (!value) {
    if (options.required) throw Errors.validation(`${label} is required. ${ETHIOPIAN_PHONE_FORMAT_MESSAGE}`);
    return '';
  }
  const normalized = normalizeEthiopianPhone(value);
  if (!normalized) throw Errors.validation(`${label}: ${ETHIOPIAN_PHONE_FORMAT_MESSAGE}`);
  return normalized;
}
