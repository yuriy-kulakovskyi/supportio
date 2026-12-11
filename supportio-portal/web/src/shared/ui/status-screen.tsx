import type { ReactNode } from 'react';

import { BrandMark } from '@shared/ui/brand-mark';

type Tone = 'accent' | 'danger' | 'warning';

const toneClass: Record<Tone, string> = {
  accent: 'bg-accent-soft text-accent',
  danger: 'bg-danger-soft text-danger',
  warning: 'bg-warning-soft text-warning',
};

// The centred card the screens before the dashboard share: sign-in,
// signing in, checking the session and their failures.
export function StatusScreen({
  icon,
  title,
  children,
  live = false,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  live?: boolean;
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-surface px-4 py-10 font-sans text-ink">
      <section
        aria-live={live ? 'polite' : undefined}
        className="w-full max-w-md rounded-xl border border-line bg-white p-8 text-center sm:p-10"
      >
        <BrandMark className="justify-center" />
        <div className="mt-8 flex justify-center">{icon}</div>
        <h1 className="mt-5 text-[22px] font-bold tracking-[-0.02em]">
          {title}
        </h1>
        {children}
      </section>
    </main>
  );
}

export function IconBadge({
  tone = 'accent',
  children,
}: {
  tone?: Tone;
  children: ReactNode;
}) {
  return (
    <span
      className={`grid size-12 place-items-center rounded-xl ${toneClass[tone]}`}
    >
      {children}
    </span>
  );
}

export function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="block size-7 animate-spin rounded-full border-[3px] border-line border-t-accent"
    />
  );
}
