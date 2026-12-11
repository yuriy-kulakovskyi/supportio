import { useState } from 'react';

import { dangerTextButton, textButton } from '@shared/ui/button';

// A destructive action that asks once more in place, instead of a browser
// dialog: the first click arms it, the second does it.
export function ConfirmButton({
  label,
  confirmLabel = `Confirm ${label.toLowerCase()}`,
  busy = false,
  onConfirm,
}: {
  label: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
}) {
  const [armed, setArmed] = useState(false);

  if (!armed) {
    return (
      <button
        className={dangerTextButton}
        disabled={busy}
        onClick={() => setArmed(true)}
        type="button"
      >
        {label}
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <button
        className={dangerTextButton}
        disabled={busy}
        onClick={() => {
          setArmed(false);
          onConfirm();
        }}
        type="button"
      >
        {confirmLabel}
      </button>
      <button
        className={textButton}
        onClick={() => setArmed(false)}
        type="button"
      >
        Cancel
      </button>
    </span>
  );
}
