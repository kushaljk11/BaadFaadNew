/**
 * @fileoverview Mobile-Optimized Money Input Component
 * @description Standardized input field for financial values in BaadFaad.
 *              - Opens the mobile decimal keyboard via inputMode="decimal"
 *              - Sanitizes invalid keystrokes (no negative values, no multiple dots)
 *              - Validates on blur and displays progressive error feedback
 *              - Displays canonical "रु" currency prefix
 *
 * @module components/common/MoneyInput
 */

import React, { useState, useId } from 'react';
import { t } from '../../utills/i18n';

/**
 * @param {object} props
 * @param {string} [props.id]
 * @param {string} [props.label]
 * @param {number|string} props.value
 * @param {(val: string) => void} props.onChange
 * @param {string} [props.placeholder='0.00']
 * @param {string} [props.error]
 * @param {boolean} [props.disabled=false]
 * @param {boolean} [props.required=false]
 * @param {string} [props.helperText]
 * @param {string} [props.className]
 * @param {(val: number) => string|null} [props.validate] - Custom validator on blur
 */
export default function MoneyInput({
  id,
  label,
  value,
  onChange,
  placeholder = '0.00',
  error: externalError,
  disabled = false,
  required = false,
  helperText,
  className = '',
  validate,
}) {
  const [internalError, setInternalError] = useState('');
  const [touched, setTouched] = useState(false);
  const generatedId = useId();
  const inputId = id || generatedId;
  const displayError = externalError || (touched ? internalError : '');

  const handleRawChange = (e) => {
    let raw = e.target.value;
    // Allow digits and a single decimal dot only
    raw = raw.replace(/[^\d.]/g, '');
    const parts = raw.split('.');
    if (parts.length > 2) {
      raw = `${parts[0]}.${parts.slice(1).join('')}`;
    }
    // Limit to 2 decimal places
    if (parts.length === 2 && parts[1].length > 2) {
      raw = `${parts[0]}.${parts[1].slice(0, 2)}`;
    }

    if (internalError) setInternalError('');
    onChange(raw);
  };

  const handleBlur = () => {
    setTouched(true);
    const num = Number(value);
    if (required && (!value || num <= 0)) {
      setInternalError(t("Enter an amount greater than रु 0"));
      return;
    }
    if (validate) {
      const err = validate(num);
      setInternalError(err || '');
    }
  };

  return (
    <div className={`w-full ${className}`}>
      {label && (
        <label htmlFor={inputId} className="mb-1.5 block text-base font-bold text-ink">
          {label} {required && <span className="text-chilli">*</span>}
        </label>
      )}
      <div
        className={`relative flex min-h-13 items-center rounded-[0.875rem] border-2 ${
          displayError
            ? 'border-chilli bg-white'
            : disabled
            ? 'border-line bg-page opacity-70'
            : 'border-line bg-white focus-within:border-leaf focus-within:ring-4 focus-within:ring-mint-soft'
        }`}
      >
        <span className="pointer-events-none select-none pl-4 pr-2 text-lg font-bold text-muted">
          रु
        </span>
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          pattern="[0-9]*[.]?[0-9]*"
          autoComplete="off"
          disabled={disabled}
          value={value}
          onChange={handleRawChange}
          onBlur={handleBlur}
          placeholder={placeholder}
          className="min-h-12 w-full rounded-2xl bg-transparent py-2 pr-4 text-lg font-bold text-ink placeholder:font-normal placeholder:text-[#6a7f76] focus:outline-none"
        />
      </div>
      {displayError ? (
        <p className="mt-1.5 text-sm font-medium text-chilli" role="alert">
          {displayError}
        </p>
      ) : helperText ? (
        <p className="mt-1 text-sm text-muted">{helperText}</p>
      ) : null}
    </div>
  );
}
