/**
 * @fileoverview Shared UI Primitives
 * @description Lightweight reusable primitives used across Dashboard, Split,
 *              Group, and Payment screens.
 *
 * @module components/common/primitives
 */

import React, { Component } from 'react';
import {
  FaExclamationTriangle,
  FaInbox,
  FaCheckCircle,
  FaHourglassHalf,
  FaTimesCircle,
  FaWifi,
} from 'react-icons/fa';
import { t } from '../../utills/i18n';

/**
 * EmptyState — shown when a list or container has no data.
 */
export function EmptyState({
  art,
  heading = 'Nothing here yet',
  description,
  action,
  icon: Icon = FaInbox,
}) {
  return (
    <div className="flex flex-col items-center gap-4 px-2 py-8 text-center">
      {art ? (
        <img src={`/art/${art}.webp`} alt="" className="h-36 w-auto max-w-full animate-pop object-contain" />
      ) : (
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-mint-soft text-leaf">
          <Icon className="text-3xl" aria-hidden="true" />
        </span>
      )}
      <div className="max-w-sm">
        <p className="font-display text-xl font-bold text-ink">{t(heading)}</p>
        {description && <p className="mt-1 text-base text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/**
 * ErrorBanner — inline alert message.
 */
export function ErrorBanner({ message, onRetry }) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-2xl border border-chilli/40 bg-chilli-soft px-4 py-3 text-base text-chilli sm:flex-row sm:items-center sm:justify-between"
    >
      <span className="flex items-center gap-2 font-medium">
        <FaExclamationTriangle className="shrink-0" />
        {message}
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-12 rounded-xl border-2 border-chilli/40 bg-white px-5 text-base font-bold text-chilli"
        >
          {t("Try again")}
        </button>
      )}
    </div>
  );
}

/**
 * StatusBadge — Canonical financial status indicators
 */
const STATUS_STYLES = {
  success: 'bg-mint-soft text-leaf-dark',
  warning: 'bg-marigold-soft text-[#6b4700]',
  danger: 'bg-chilli-soft text-chilli',
  info: 'bg-mint-soft text-leaf-dark',
  neutral: 'bg-page text-muted',
};

const STATUS_MAP = {
  paid: { label: 'Paid', tone: 'success', icon: 'check' },
  settled: { label: 'All done', tone: 'success', icon: 'check' },
  finalized: { label: 'Finished', tone: 'success', icon: 'check' },
  completed: { label: 'Completed', tone: 'success', icon: 'check' },
  partial: { label: 'Paid some', tone: 'warning', icon: 'hourglass' },
  partially_paid: { label: 'Paid some', tone: 'warning', icon: 'hourglass' },
  creditor: { label: 'Gets back', tone: 'info', icon: 'dot' },
  unpaid: { label: 'Not paid yet', tone: 'danger', icon: 'dot' },
  failed: { label: 'Failed', tone: 'danger', icon: 'cross' },
  cancelled: { label: 'Cancelled', tone: 'danger', icon: 'cross' },
  draft: { label: 'Draft', tone: 'neutral', icon: 'dot' },
  pending: { label: 'Pending', tone: 'warning', icon: 'dot' },
};

/**
 * StatusBadge — consistent pill for payment / split states.
 */
export function StatusBadge({ status = 'pending', className = '' }) {
  const meta = STATUS_MAP[String(status).toLowerCase()] || STATUS_MAP.pending;
  const icon = meta.icon === 'check'
    ? <FaCheckCircle className="text-xs" aria-hidden="true" />
    : meta.icon === 'hourglass'
      ? <FaHourglassHalf className="text-xs" aria-hidden="true" />
      : meta.icon === 'cross'
        ? <FaTimesCircle className="text-xs" aria-hidden="true" />
        : <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" aria-hidden="true" />;
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold ${STATUS_STYLES[meta.tone]} ${className}`}
    >
      {icon} {t(meta.label)}
    </span>
  );
}

/**
 * ConnectionPill — Subtle real-time synchronization indicator
 */
export function ConnectionPill({ status = 'connected' }) {
  if (status === 'connected') {
    return (
      <span className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold bg-mint-soft text-leaf-dark">
        <span className="h-2 w-2 rounded-full bg-leaf animate-pulse" />
        {t("Live")}
      </span>
    );
  }
  if (status === 'polling') {
    return (
      <span className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold bg-mint-soft text-leaf-dark">
        <span className="h-2 w-2 rounded-full bg-leaf" />
        {t("Updates by itself")}
      </span>
    );
  }
  if (status === 'reconnecting') {
    return (
      <span className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold bg-marigold-soft text-[#6b4700]">
        <span className="h-2 w-2 rounded-full bg-marigold animate-ping" />
        {t("Syncing...")}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold bg-white text-muted">
      <span className="h-2 w-2 rounded-full bg-muted" />
      {t("Offline")}
    </span>
  );
}

/**
 * OfflineBanner — Notification shown when user loses internet connectivity
 */
export function OfflineBanner({ onRetry }) {
  return (
    <div className="relative z-50 bg-marigold text-ink px-4 py-3 text-sm font-bold flex items-center justify-between shadow-xs">
      <span className="flex items-center gap-2">
        <FaWifi className="text-sm" />
        {t("No internet right now. You can look around, but splitting and paying need a connection.")}
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-12 rounded-xl bg-white px-4 text-sm font-bold text-ink"
        >
          {t("Retry")}
        </button>
      )}
    </div>
  );
}

/**
 * Contextual Skeletons
 */
export function SplitCardSkeleton() {
  return (
    <div className="animate-pulse rounded-3xl border border-line bg-white p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-2xl bg-line" />
          <div>
            <div className="h-4 w-28 rounded bg-line" />
            <div className="mt-1.5 h-3 w-16 rounded bg-page" />
          </div>
        </div>
        <div className="h-6 w-16 rounded-full bg-page" />
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
        <div className="h-3 w-20 rounded bg-page" />
        <div className="h-5 w-24 rounded bg-line" />
      </div>
    </div>
  );
}

export function SkeletonCard({ lines = 3, className = '' }) {
  return (
    <div className={`animate-pulse rounded-3xl border border-line bg-white p-5 space-y-3 ${className}`}>
      <div className="h-5 w-1/3 rounded bg-line" />
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className="h-3 rounded bg-page"
          style={{ width: `${Math.max(40, 90 - i * 15)}%` }}
        />
      ))}
    </div>
  );
}

export function BalanceCardSkeleton() {
  return (
    <div className="animate-pulse rounded-3xl border border-line bg-white p-6">
      <div className="h-3 w-24 rounded bg-line" />
      <div className="mt-3 h-8 w-36 rounded bg-line" />
      <div className="mt-2 h-3 w-20 rounded bg-page" />
    </div>
  );
}

export function ParticipantListSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <div
          key={i}
          className="animate-pulse flex items-center justify-between rounded-2xl border border-line bg-white p-3.5"
        >
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-full bg-line" />
            <div className="h-4 w-28 rounded bg-line" />
          </div>
          <div className="h-4 w-16 rounded bg-line" />
        </div>
      ))}
    </div>
  );
}

/**
 * ErrorBoundary
 */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: String(error?.message || 'An unexpected error occurred') };
  }

  componentDidCatch(error, info) {
    if (import.meta.env.DEV) {
      console.error('[ErrorBoundary]', error, info.componentStack);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-chilli-soft text-chilli">
            <FaExclamationTriangle className="text-2xl" />
          </span>
          <div>
            <p className="font-display text-2xl font-bold text-ink">{t("Something went wrong")}</p>
            <p className="mt-1 text-base text-muted">{this.state.message}</p>
          </div>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="min-h-13 rounded-2xl bg-leaf px-6 text-base font-bold text-white hover:bg-leaf-dark"
          >
            {t("Try again")}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
