import type { ReactNode } from 'react';

import { PlusIcon } from '@shared/ui/icons';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-[26px] font-bold tracking-[-0.02em]">{title}</h1>
        {description && <p className="text-sm text-muted">{description}</p>}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-3">{actions}</div>
      )}
    </header>
  );
}

export function Panel({
  title,
  description,
  badge,
  action,
  children,
  id,
}: {
  title?: string;
  description?: string;
  badge?: string;
  action?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section
      className="min-w-0 rounded-xl border border-line bg-white px-5 py-4"
      id={id}
    >
      {title && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">{title}</h2>
            {description && (
              <p className="mt-0.5 text-[13px] text-muted">{description}</p>
            )}
          </div>
          <div className="flex items-center gap-3">
            {badge && <Pill>{badge}</Pill>}
            {action}
          </div>
        </div>
      )}
      {children}
    </section>
  );
}

type PillTone = 'neutral' | 'success' | 'warning' | 'danger' | 'accent';

const pillTone: Record<PillTone, string> = {
  neutral: 'bg-subtle text-body',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  accent: 'bg-accent-soft text-accent',
};

export function Pill({
  tone = 'neutral',
  children,
}: {
  tone?: PillTone;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${pillTone[tone]}`}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="grid justify-items-center rounded-xl border border-dashed border-line-strong px-5 py-8 text-center">
      <span className="mb-3 grid size-9 place-items-center rounded-full bg-subtle text-muted">
        <PlusIcon size={18} />
      </span>
      <strong className="text-sm font-semibold text-ink">{title}</strong>
      <p className="mt-1 max-w-md text-[13px] leading-5 text-muted">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// Loading and failure inside a page, so the shell stays usable.
export function LoadState({
  error,
  onRetry,
}: {
  error?: unknown;
  onRetry?: () => void;
}) {
  if (!error) {
    return (
      <p className="py-10 text-center text-sm text-muted" role="status">
        Loading…
      </p>
    );
  }
  return (
    <div className="py-10 text-center" role="alert">
      <p className="text-sm text-body">This could not be loaded.</p>
      {onRetry && (
        <button
          className="mt-3 text-[13px] font-medium text-accent hover:text-accent-hover"
          onClick={onRetry}
          type="button"
        >
          Try again
        </button>
      )}
    </div>
  );
}
