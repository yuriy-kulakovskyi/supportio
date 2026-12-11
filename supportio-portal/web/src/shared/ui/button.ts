// The design's three button looks, shared so every screen matches.
const base =
  'inline-flex items-center justify-center gap-2 rounded-lg font-sans font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';

export const primaryButton = `${base} h-10 bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-hover`;

export const secondaryButton = `${base} h-10 border border-line-strong bg-white px-4 text-sm text-ink hover:bg-subtle`;

export const smallSecondaryButton = `${base} h-8 border border-line-strong bg-white px-3 text-[13px] text-ink hover:bg-subtle`;

export const textButton = `${base} h-8 px-2.5 text-[13px] text-body hover:bg-subtle hover:text-ink`;

export const dangerTextButton = `${base} h-8 px-2.5 text-[13px] text-danger hover:bg-danger-soft`;
