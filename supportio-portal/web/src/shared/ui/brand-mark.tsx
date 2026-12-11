import { PhoneIcon } from '@shared/ui/icons';

export function BrandMark({
  className = '',
  labelClassName = '',
}: {
  className?: string;
  // Lets the collapsed sidebar hide the name and keep the mark.
  labelClassName?: string;
}) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-white">
        <PhoneIcon size={18} />
      </span>
      <span
        className={`text-lg font-bold tracking-[-0.01em] text-ink ${labelClassName}`}
      >
        Supportio
      </span>
    </div>
  );
}
