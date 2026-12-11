import { useMemo, useState } from 'react';
import { toast } from 'react-toastify';

import {
  createApiKey,
  listApiKeys,
  revokeApiKey,
  rotateApiKey,
} from '@shared/api/portal-api';
import type {
  ApiKey,
  ApiKeyScope,
  CreatedApiKey,
} from '@shared/api/portal-api.interfaces';
import { copyText } from '@shared/lib/clipboard';
import { errorMessage } from '@shared/lib/errors';
import { formatDate } from '@shared/lib/format';
import { useAsync } from '@shared/lib/use-async';
import { primaryButton, textButton } from '@shared/ui/button';
import { ConfirmButton } from '@shared/ui/confirm-button';
import { DataGrid } from '@shared/ui/data-grid';
import type { ColDef, ICellRendererParams } from '@shared/ui/data-grid';
import { CopyIcon, PlusIcon } from '@shared/ui/icons';
import { EmptyState, LoadState, PageHeader, Panel } from '@shared/ui/page';

import { PublishableKeysPanel } from '@pages/api-keys/ui/publishable-keys-panel';

const SCOPES: { value: ApiKeyScope; label: string }[] = [
  { value: 'component:read', label: 'Read components' },
  { value: 'component:manage', label: 'Manage components' },
];

async function loadKeys(): Promise<ApiKey[]> {
  return (await listApiKeys()).filter((key) => !key.revokedAt);
}

export function ApiKeysPage() {
  const keys = useAsync(loadKeys, []);
  const [scopes, setScopes] = useState<ApiKeyScope[]>(['component:read']);
  const [revealed, setRevealed] = useState<CreatedApiKey | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const reveal = async (
    action: string,
    request: () => Promise<CreatedApiKey>,
    done: string,
  ) => {
    setBusy(action);
    try {
      setRevealed(await request());
      toast.success(done);
      keys.reload();
    } catch (error) {
      toast.error(errorMessage(error, 'The API key could not be issued.'));
    } finally {
      setBusy(null);
    }
  };

  const revoke = async (id: string) => {
    setBusy(`revoke-${id}`);
    try {
      await revokeApiKey(id);
      toast.success('API key revoked.');
      if (revealed?.id === id) setRevealed(null);
      keys.reload();
    } catch (error) {
      toast.error(errorMessage(error, 'The API key could not be revoked.'));
    } finally {
      setBusy(null);
    }
  };

  const columns = useMemo<ColDef<ApiKey>[]>(
    () => [
      {
        field: 'id',
        headerName: 'API key',
        flex: 1,
        minWidth: 150,
        cellClass: 'font-mono',
        valueFormatter: ({ value }) => `key_${String(value).slice(0, 8)}`,
      },
      {
        headerName: 'Scopes',
        flex: 1,
        minWidth: 200,
        cellClass: 'font-mono text-[13px]',
        valueGetter: ({ data }) => data?.scopes.join(', ') ?? '',
      },
      {
        headerName: 'Created',
        width: 140,
        valueGetter: ({ data }) => (data ? formatDate(data.createdAt) : ''),
      },
      {
        headerName: 'Last used',
        width: 140,
        valueGetter: ({ data }) =>
          data?.lastUsedAt ? formatDate(data.lastUsedAt) : 'Not used',
      },
      {
        headerName: '',
        minWidth: 240,
        flex: 1,
        sortable: false,
        cellRenderer: ({ data }: ICellRendererParams<ApiKey>) =>
          data ? (
            <div className="flex h-full items-center gap-1">
              <button
                className={textButton}
                disabled={busy !== null}
                onClick={() =>
                  void reveal(
                    `rotate-${data.id}`,
                    () => rotateApiKey(data.id),
                    'API key rotated. Copy the new secret now; it will not be shown again.',
                  )
                }
                type="button"
              >
                {busy === `rotate-${data.id}` ? 'Rotating…' : 'Rotate'}
              </button>
              <ConfirmButton
                busy={busy === `revoke-${data.id}`}
                label="Revoke"
                onConfirm={() => void revoke(data.id)}
              />
            </div>
          ) : null,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy],
  );

  return (
    <>
      <PageHeader
        description="Publishable keys let your website show your number. Secret keys let your own servers manage components."
        title="API keys"
      />
      <PublishableKeysPanel />
      <Panel
        action={
          <button
            className={primaryButton}
            disabled={busy === 'create' || scopes.length === 0}
            onClick={() =>
              void reveal(
                'create',
                () => createApiKey(scopes),
                'API key created. Copy the secret now; it will not be shown again.',
              )
            }
            type="button"
          >
            <PlusIcon size={16} />
            {busy === 'create' ? 'Creating…' : 'Create API key'}
          </button>
        }
        badge={keys.data ? `${keys.data.length} active` : undefined}
        description="For your own servers only. Never put a secret key in a website or app."
        title="Secret keys"
      >
        <fieldset className="mb-4 flex flex-wrap gap-x-5 gap-y-2">
          <legend className="sr-only">Scopes for a new key</legend>
          {SCOPES.map((scope) => (
            <label
              className="flex items-center gap-2 text-[13px] text-body"
              key={scope.value}
            >
              <input
                checked={scopes.includes(scope.value)}
                className="size-4 accent-accent"
                onChange={(event) =>
                  setScopes((current) =>
                    event.target.checked
                      ? [...current, scope.value]
                      : current.filter((value) => value !== scope.value),
                  )
                }
                type="checkbox"
              />
              {scope.label}
              <code className="font-mono text-xs text-muted">
                {scope.value}
              </code>
            </label>
          ))}
        </fieldset>

        {revealed && (
          <div className="mb-4 flex flex-col gap-4 rounded-lg border border-warning/20 bg-warning-soft p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <strong className="text-sm font-semibold text-ink">
                Copy this secret now
              </strong>
              <p className="mt-1 text-[13px] text-warning">
                It will not be shown again. Keep it on your server and out of
                browser code.
              </p>
              <code className="mt-3 block break-all rounded-lg border border-line bg-white px-3 py-2.5 font-mono text-xs text-ink">
                {revealed.secret}
              </code>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                className={primaryButton}
                onClick={() =>
                  void copyText(
                    revealed.secret,
                    'API key secret copied to clipboard.',
                  )
                }
                type="button"
              >
                <CopyIcon size={16} />
                Copy secret
              </button>
              <button
                aria-label="Hide API key secret"
                className={textButton}
                onClick={() => setRevealed(null)}
                type="button"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {!keys.data ? (
          <LoadState error={keys.error} onRetry={keys.reload} />
        ) : keys.data.length ? (
          <DataGrid columns={columns} rows={keys.data} />
        ) : (
          <EmptyState
            description="Create a key for trusted backend integrations. The secret is shown only once."
            title="No active API keys"
          />
        )}
      </Panel>
    </>
  );
}
