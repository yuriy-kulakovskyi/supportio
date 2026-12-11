import { useState } from 'react';
import type { FormEvent } from 'react';
import { toast } from 'react-toastify';

import {
  createComponent,
  listComponents,
  listPhoneNumbers,
  revokeComponent,
  updateComponent,
} from '@shared/api/portal-api';
import type {
  PhoneNumber,
  SharedComponent,
} from '@shared/api/portal-api.interfaces';
import { copyText } from '@shared/lib/clipboard';
import { errorMessage } from '@shared/lib/errors';
import { useAsync } from '@shared/lib/use-async';
import {
  primaryButton,
  smallSecondaryButton,
  textButton,
} from '@shared/ui/button';
import { ConfirmButton } from '@shared/ui/confirm-button';
import { FIELD, FIELD_LABEL } from '@shared/ui/form';
import { CopyIcon, InfoIcon } from '@shared/ui/icons';
import {
  EmptyState,
  LoadState,
  PageHeader,
  Panel,
  Pill,
} from '@shared/ui/page';

async function loadEmbeds(): Promise<{
  numbers: PhoneNumber[];
  components: SharedComponent[];
}> {
  const [numbers, components] = await Promise.all([
    listPhoneNumbers(),
    listComponents(),
  ]);
  return {
    numbers: numbers.filter((number) => !number.releasedAt),
    components: components.filter((component) => !component.revokedAt),
  };
}

function snippetFor(publicId: string): string {
  return (
    `<script src="${window.location.origin}/widget/v1/widget.js" defer></script>\n` +
    `<supportio-phone-number component-id="${publicId}"></supportio-phone-number>`
  );
}

export function EmbedComponentsPage() {
  const embeds = useAsync(loadEmbeds, []);

  return (
    <>
      <PageHeader
        description="A tap-to-call button for your website, showing one of your numbers."
        title="Embed components"
      />
      {!embeds.data ? (
        <LoadState error={embeds.error} onRetry={embeds.reload} />
      ) : (
        <>
          <CreateComponent
            numbers={embeds.data.numbers}
            onCreated={embeds.reload}
          />
          <Panel
            badge={`${embeds.data.components.length} active`}
            title="Your components"
          >
            {embeds.data.components.length ? (
              <div className="grid gap-4 xl:grid-cols-2">
                {embeds.data.components.map((component) => (
                  <ComponentCard
                    component={component}
                    key={component.id}
                    numbers={embeds.data?.numbers ?? []}
                    onChanged={embeds.reload}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                description="Choose one of your numbers above to create your first website component."
                title="No embed components"
              />
            )}
          </Panel>
          <div className="flex gap-3 rounded-lg border border-accent/15 bg-accent-soft p-4">
            <InfoIcon className="mt-0.5 shrink-0 text-accent" size={16} />
            <div>
              <strong className="text-[13px] font-semibold text-ink">
                Developer instructions
              </strong>
              <p className="mt-1 text-[13px] leading-5 text-body">
                Add the script and custom element snippet to your site. It
                contains only a public component ID. API keys are server-side
                credentials—never paste an API key into browser code or a
                website.
              </p>
            </div>
          </div>
        </>
      )}
    </>
  );
}

function CreateComponent({
  numbers,
  onCreated,
}: {
  numbers: PhoneNumber[];
  onCreated: () => void;
}) {
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [label, setLabel] = useState('');
  const [creating, setCreating] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!phoneNumberId) return;
    setCreating(true);
    try {
      await createComponent({
        phoneNumberId,
        ...(label.trim() ? { label: label.trim() } : {}),
      });
      toast.success('Embed component created.');
      setLabel('');
      onCreated();
    } catch (error) {
      toast.error(errorMessage(error, 'The component could not be created.'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Panel title="New component">
      <form
        className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end"
        onSubmit={(event) => void submit(event)}
      >
        <label className={FIELD_LABEL}>
          Active phone number
          <select
            className={FIELD}
            onChange={(event) => setPhoneNumberId(event.target.value)}
            required
            value={phoneNumberId}
          >
            <option value="">Choose a number</option>
            {numbers.map((number) => (
              <option key={number.id} value={number.id}>
                {number.number}
              </option>
            ))}
          </select>
        </label>
        <label className={FIELD_LABEL}>
          <span>
            Component label{' '}
            <span className="font-normal text-muted">(optional)</span>
          </span>
          <input
            className={FIELD}
            maxLength={40}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="e.g. Contact our team"
            value={label}
          />
        </label>
        <button
          className={primaryButton}
          disabled={!numbers.length || creating}
          type="submit"
        >
          {creating ? 'Creating…' : 'Create component'}
        </button>
      </form>
    </Panel>
  );
}

function ComponentCard({
  component,
  numbers,
  onChanged,
}: {
  component: SharedComponent;
  numbers: PhoneNumber[];
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(component.label ?? '');
  const [busy, setBusy] = useState(false);
  const linked = numbers.find((n) => n.id === component.phoneNumberId);
  const snippet = snippetFor(component.publicId);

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
    <article className="rounded-xl border border-line p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <strong className="block truncate text-sm font-semibold">
            {component.label || 'Phone support component'}
          </strong>
          <code className="mt-1 block truncate font-mono text-xs text-muted">
            {component.publicId}
          </code>
        </div>
        <Pill tone="success">Published</Pill>
      </div>
      {editing ? (
        <form
          className="mt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void run(
              () =>
                updateComponent(component.id, {
                  label: label.trim() || null,
                }),
              'Embed component updated.',
            );
          }}
        >
          <label className={FIELD_LABEL}>
            Component label
            <input
              className={FIELD}
              maxLength={40}
              onChange={(event) => setLabel(event.target.value)}
              value={label}
            />
          </label>
          <div className="mt-3 flex gap-2">
            <button className={primaryButton} disabled={busy} type="submit">
              Save changes
            </button>
            <button
              className={textButton}
              onClick={() => setEditing(false)}
              type="button"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="mt-3 text-[13px] text-muted">
            Linked number:{' '}
            <strong className="font-mono font-medium text-ink">
              {linked?.number ?? 'Unavailable'}
            </strong>
          </p>
          <pre className="mt-3 whitespace-pre-wrap break-all rounded-lg border border-line bg-code px-3.5 py-3 font-mono text-xs leading-[1.6] text-[#374151]">
            {snippet}
          </pre>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className={smallSecondaryButton}
              onClick={() =>
                void copyText(snippet, 'Embed snippet copied to clipboard.')
              }
              type="button"
            >
              <CopyIcon size={14} />
              Copy embed snippet
            </button>
            <button
              className={textButton}
              onClick={() => {
                setLabel(component.label ?? '');
                setEditing(true);
              }}
              type="button"
            >
              Edit label
            </button>
            <ConfirmButton
              busy={busy}
              label="Revoke"
              onConfirm={() =>
                void run(
                  () => revokeComponent(component.id),
                  'Embed component revoked.',
                )
              }
            />
          </div>
        </>
      )}
    </article>
  );
}
