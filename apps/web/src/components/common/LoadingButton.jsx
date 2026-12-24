/**
 * @fileoverview Standardized Button System & Double-Submission Prevention
 * @description Provides a consistent button component across all BaadFaad screens.
 *              Guarantees:
 *              - Prevents double-clicking during pending asynchronous actions
 *              - Accessible focus, hover, active, and disabled states
 *              - Shows inline spinner and loading text during submission
 *
 * @module components/common/LoadingButton
 */

import React from 'react';
import { FaSpinner } from 'react-icons/fa';

const VARIANTS = {
  primary: 'bg-leaf text-white hover:bg-leaf-dark',
  secondary: 'bg-ink text-white hover:bg-leaf-dark',
  outline: 'border-2 border-line bg-white text-ink hover:border-leaf',
  ghost: 'bg-transparent text-leaf-dark hover:bg-mint-soft',
  danger: 'bg-chilli text-white hover:brightness-90',
};

const SIZES = {
  sm: 'px-4 py-2 text-sm rounded-xl min-h-12',
  md: 'px-5 py-2.5 text-base rounded-2xl min-h-13',
  lg: 'px-6 py-3 text-lg rounded-2xl min-h-15',
};

/**
 * @param {object} props
 * @param {'primary'|'secondary'|'outline'|'ghost'|'danger'} [props.variant='primary']
 * @param {'sm'|'md'|'lg'} [props.size='md']
 * @param {boolean} [props.loading=false]
 * @param {string} [props.loadingText]
 * @param {boolean} [props.disabled=false]
 * @param {React.ReactNode} [props.icon]
 * @param {boolean} [props.fullWidth=false]
 * @param {string} [props.className]
 * @param {() => void} [props.onClick]
 * @param {'button'|'submit'|'reset'} [props.type='button']
 * @param {React.ReactNode} props.children
 */
export default function LoadingButton({
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingText,
  disabled = false,
  icon,
  fullWidth = false,
  className = '',
  onClick,
  type = 'button',
  children,
  ...rest
}) {
  const isDisabled = disabled || loading;

  const handleClick = (e) => {
    if (isDisabled) {
      e.preventDefault();
      return;
    }
    if (onClick) onClick(e);
  };

  return (
    <button
      type={type}
      disabled={isDisabled}
      onClick={handleClick}
      className={`inline-flex items-center justify-center gap-2.5 text-center font-bold leading-tight transition-colors select-none ${
        VARIANTS[variant] || VARIANTS.primary
      } ${SIZES[size] || SIZES.md} ${fullWidth ? 'w-full' : ''} ${
        isDisabled ? 'cursor-not-allowed opacity-60' : ''
      } ${className}`}
      {...rest}
    >
      {loading ? (
        <>
          <FaSpinner className="animate-spin text-current" />
          <span>{loadingText || children}</span>
        </>
      ) : (
        <>
          {icon && <span className="shrink-0">{icon}</span>}
          <span>{children}</span>
        </>
      )}
    </button>
  );
}
