import { useState } from 'react';
import type { FormEvent } from 'react';
import { toast } from 'react-toastify';

import type { PublishableKey } from '@shared/api/portal-api.interfaces';
import {
  createPublishableKey,
  listPublishableKeys,
  revokePublishableKey,
  updatePublishableKeyOrigins,
} from '@shared/api/publishable-keys-api';
import { copyText } from '@shared/lib/clipboard';
import { errorMessage } from '@shared/lib/errors';
import { formatDate } from '@shared/lib/format';
import { useAsync } from '@shared/lib/use-async';
import {
  primaryButton,
  smallSecondaryButton,
  textButton,
} from '@shared/ui/button';
import { ConfirmButton } from '@shared/ui/confirm-button';
import { FIELD_LABEL, HINT, TEXTAREA } from '@shared/ui/form';
import { CopyIcon, PlusIcon } from '@shared/ui/icons';
import { EmptyState, LoadState, Panel, Pill } from '@shared/ui/page';

// One website per line (or comma-separated), as typed; the API decides
// what a valid origin is and says why one isn't.
function parseOrigins(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((line) => line.trim())
    .filter(Boolean);
}

async function loadKeys(): Promise<PublishableKey[]> {
  return (await listPublishableKeys()).filter((key) => !key.revokedAt);
}

export function PublishableKeysPanel() {
  const keys = useAsync(loadKeys, []);
  const [origins, setOrigins] = useState('');
  const [creating, setCreating] = useState(false);

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreating(true);
    try {
      await createPublishableKey(parseOrigins(origins));
      toast.success('Publishable key created.');
      setOrigins('');
      keys.reload();
    } catch (error) {
      toast.error(errorMessage(error, 'The key could not be created.'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Panel
      badge={keys.data ? `${keys.data.length} active` : undefined}
      description="For your website's embed. Public by design: it only shows your numbers, and only on the websites you list."
      title="Publishable keys"
    >
      <form
        className="mb-4 grid gap-3 rounded-lg border border-line bg-surface p-4 md:grid-cols-[1fr_auto] md:items-end"
        onSubmit={(event) => void create(event)}
      >
        <div className="grid gap-1.5">
          <label className={FIELD_LABEL}>
            Allowed websites
            <textarea
              aria-describedby="origins-hint"
              className={`${TEXTAREA} min-h-20`}
              onChange={(event) => setOrigins(event.target.value)}
              placeholder={'https://acme.com\nhttps://shop.acme.com'}
              required
              value={origins}
            />
          </label>
          <span className={HINT} id="origins-hint">
            One per line, like https://acme.com — no paths. Use
            http://localhost:3000 while developing.
          </span>
        </div>
        <button
          className={primaryButton}
          disabled={creating || !parseOrigins(origins).length}
          type="submit"
        >
          <PlusIcon size={16} />
          {creating ? 'Creating…' : 'Create publishable key'}
        </button>
      </form>

      {!keys.data ? (
        <LoadState error={keys.error} onRetry={keys.reload} />
      ) : keys.data.length ? (
        <ul className="grid gap-3">
          {keys.data.map((key) => (
            <PublishableKeyCard
              item={key}
              key={key.id}
              onChanged={keys.reload}
            />
          ))}
        </ul>
      ) : (
        <EmptyState
          description="Create one to show your number on your website with @supportio/embed."
          title="No publishable keys"
        />
      )}
    </Panel>
  );
}

function PublishableKeyCard({
  item,
  onChanged,
}: {
  item: PublishableKey;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [origins, setOrigins] = useState(item.allowedOrigins.join('\n'));
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await action();
      toast.success(done);
      setEditing(false);
      onChanged();
    } catch (error) {
      toast.error(errorMessage(error, 'That change could not be saved.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <code className="min-w-0 break-all font-mono text-[13px] text-ink">
          {item.key}
        </code>
        <button
          className={smallSecondaryButton}
          onClick={() =>
            void copyText(item.key, 'Publishable key copied to clipboard.')
          }
          type="button"
        >
          <CopyIcon size={14} />
          Copy key
        </button>
      </div>

      {editing ? (
        <form
          className="mt-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(
              () => updatePublishableKeyOrigins(item.id, parseOrigins(origins)),
              'Allowed websites saved.',
            );
          }}
        >
          <label className={FIELD_LABEL}>
            Allowed websites
            <textarea
              className={`${TEXTAREA} min-h-20`}
              onChange={(event) => setOrigins(event.target.value)}
              value={origins}
            />
          </label>
          <div className="mt-3 flex gap-2">
            <button className={primaryButton} disabled={busy} type="submit">
              Save websites
            </button>
            <button
              className={textButton}
              onClick={() => {
                setOrigins(item.allowedOrigins.join('\n'));
                setEditing(false);
              }}
              type="button"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {item.allowedOrigins.map((origin) => (
              <Pill key={origin}>{origin}</Pill>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted">
              Created {formatDate(item.createdAt)} ·{' '}
              {item.lastUsedAt
                ? `last used ${formatDate(item.lastUsedAt)}`
                : 'not used yet'}
            </span>
            <span className="flex gap-1">
              <button
                className={textButton}
                onClick={() => setEditing(true)}
                type="button"
              >
                Edit websites
              </button>
              <ConfirmButton
                busy={busy}
                label="Revoke"
                onConfirm={() =>
                  void run(
                    () => revokePublishableKey(item.id),
                    'Publishable key revoked. Embeds using it stop at once.',
                  )
                }
              />
            </span>
          </div>
        </>
      )}
    </li>
  );
}
