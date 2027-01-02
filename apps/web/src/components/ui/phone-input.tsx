'use client';

import { useT } from '@/lib/i18n';
import React from 'react';
import { AlertCircle } from 'lucide-react';
import {
  ETHIOPIAN_PHONE_FORMAT_MESSAGE,
  ethiopianNationalDigits,
  isValidEthiopianPhone,
} from '@mafed/shared';
import { cn } from '../../lib/utils';

/**
 * Ethiopian phone number input: a fixed 🇪🇹 +251 prefix and the 9-digit national number typed by the user.
 *
 * `value` / `onChange` always carry the international form (+2519XXXXXXXX or +2517XXXXXXXX). While the user is
 * still typing an incomplete number, onChange receives '+251' + the digits typed so far (which fails
 * isValidEthiopianPhone), and '' when the field is empty, so forms validate with the shared validator.
 * Pasted numbers in any common form (0911…, 251911…, +251 911 …) are accepted.
 */
export interface PhoneInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'size'> {
  value: string | null | undefined;
  onChange: (value: string) => void;
  label?: string;
  helperText?: string;
  errorMessage?: string;
  /** Show the format error on blur when the value is incomplete (default true). */
  validateOnBlur?: boolean;
  /** Compact styling for dense staff forms. */
  size?: 'sm' | 'md';
  containerClassName?: string;
}

/** National digits (up to 9) to show in the input for a stored or typed value. */
export function phoneInputDigits(value: string | null | undefined): string {
  if (!value) return '';
  const exact = ethiopianNationalDigits(value);
  if (exact) return exact;
  let digits = String(value).replace(/\D+/g, '');
  if (digits.startsWith('00251')) digits = digits.slice(5);
  else if (digits.startsWith('251')) digits = digits.slice(3);
  digits = digits.replace(/^0+/, '');
  return digits.slice(0, 9);
}

/** The value emitted for the typed digits. */
export function phoneValueFromDigits(digits: string): string {
  return digits ? `+251${digits}` : '';
}

export const PhoneInput = React.forwardRef<HTMLInputElement, PhoneInputProps>(
  (
    {
      value,
      onChange,
      label,
      helperText,
      errorMessage,
      validateOnBlur = true,
      size = 'md',
      required,
      disabled,
      id,
      className,
      containerClassName,
      onBlur,
      placeholder,
      ...rest
    },
    ref,
  ) => {
  const tr = useT();
    const autoId = React.useId();
    const inputId = id || `phone-${autoId}`;
    const [touched, setTouched] = React.useState(false);
    const digits = phoneInputDigits(value);

    const blurError =
      validateOnBlur && touched && digits.length > 0 && !isValidEthiopianPhone(phoneValueFromDigits(digits))
        ? ETHIOPIAN_PHONE_FORMAT_MESSAGE
        : undefined;
    const shownError = errorMessage || blurError;
    const isSm = size === 'sm';

    return (
      <div className={cn('w-full space-y-1.5', containerClassName)}>
        {label && (
          <label
            htmlFor={inputId}
            className={cn(
              'block font-semibold tracking-wide',
              isSm ? 'text-xs text-slate-700' : 'text-sm text-stitch-slate-dark',
            )}
          >
            {tr(label)}
            {required && <span className="text-red-500 ml-1">*</span>}
          </label>
        )}
        <div
          className={cn(
            'flex items-stretch rounded-lg border bg-white shadow-sm transition-colors focus-within:ring-2 focus-within:ring-offset-1',
            shownError
              ? 'border-red-500 focus-within:ring-red-400 bg-red-50/20'
              : 'border-stitch-border hover:border-stitch-border-strong focus-within:border-stitch-primary focus-within:ring-stitch-gold',
            disabled && 'bg-slate-100 border-slate-200 cursor-not-allowed',
          )}
        >
          <span
            className={cn(
              'flex items-center gap-1.5 border-r border-slate-200 bg-slate-50 rounded-l-lg font-semibold text-slate-700 select-none',
              isSm ? 'px-2 text-xs' : 'px-3 text-sm',
            )}
            aria-hidden="true"
          >
            <span role="img" aria-label={tr('Ethiopia')}>
              🇪🇹
            </span>
            +251
          </span>
          <input
            ref={ref}
            id={inputId}
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            disabled={disabled}
            required={required}
            aria-invalid={Boolean(shownError)}
            aria-describedby={shownError ? `${inputId}-error` : helperText ? `${inputId}-helper` : undefined}
            placeholder={placeholder ?? '911 234 567'}
            value={digits}
            onChange={(e) => {
              const raw = e.target.value;
              // A pasted full number in any accepted spelling is taken as a whole.
              const exact = ethiopianNationalDigits(raw);
              const next = exact ?? phoneInputDigits(raw);
              onChange(phoneValueFromDigits(next));
            }}
            onBlur={(e) => {
              setTouched(true);
              onBlur?.(e);
            }}
            className={cn(
              'block w-full min-w-0 rounded-r-lg bg-transparent text-stitch-slate-dark placeholder:text-slate-500 focus:outline-none tracking-wide',
              isSm ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2.5 text-sm',
              disabled && 'text-slate-500 cursor-not-allowed',
              className,
            )}
            {...rest}
          />
        </div>
        {shownError ? (
          <p id={`${inputId}-error`} className="flex items-center gap-1 text-xs text-red-600 font-medium mt-1">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{tr(shownError)}</span>
          </p>
        ) : helperText ? (
          <p id={`${inputId}-helper`} className="text-xs text-stitch-slate-muted mt-1">
            {tr(helperText)}
          </p>
        ) : null}
      </div>
    );
  },
);
PhoneInput.displayName = 'PhoneInput';
