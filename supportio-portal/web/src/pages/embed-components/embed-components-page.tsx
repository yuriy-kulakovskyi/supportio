import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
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
  PublishableKey,
  SharedComponent,
} from '@shared/api/portal-api.interfaces';
import { listPublishableKeys } from '@shared/api/publishable-keys-api';
import { copyText } from '@shared/lib/clipboard';
import { errorMessage } from '@shared/lib/errors';
import { useAsync } from '@shared/lib/use-async';
import {
  primaryButton,
  smallSecondaryButton,
  textButton,
} from '@shared/ui/button';
import { ConfirmButton } from '@shared/ui/confirm-button';
import { FIELD, FIELD_LABEL, HINT } from '@shared/ui/form';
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
  keys: PublishableKey[];
}> {
  const [numbers, components, keys] = await Promise.all([
    listPhoneNumbers(),
    listComponents(),
    listPublishableKeys(),
  ]);
  return {
    numbers: numbers.filter((number) => !number.releasedAt),
    components: components.filter((component) => !component.revokedAt),
    keys: keys.filter((key) => !key.revokedAt),
  };
}

type Framework = 'react' | 'javascript';

const INSTALL = 'npm install @supportio/embed';
// Shown until the business has a publishable key, so the snippet's shape
// is clear; it never works as is.
const KEY_PLACEHOLDER = 'pk_live_YOUR_PUBLISHABLE_KEY';

// Only public values: the publishable key and the component's public id.
// A secret key never appears here.
function snippetFor(
  framework: Framework,
  apiKey: string,
  publicId: string,
): string {
  if (framework === 'react') {
    return [
      "import { SupportioPhoneNumber } from '@supportio/embed/react';",
      '',
      `<SupportioPhoneNumber apiKey="${apiKey}" componentId="${publicId}" />`,
    ].join('\n');
  }
  // A bare import like this needs a bundler; the plain-HTML route is in the
  // instructions below the snippets.
  return [
    '// In your site’s JavaScript (bundled with Vite, webpack or similar):',
    "import { defineSupportioPhoneNumber } from '@supportio/embed';",
    'defineSupportioPhoneNumber();',
    '',
    '<!-- In your HTML, where the number should appear: -->',
    `<supportio-phone-number api-key="${apiKey}" component-id="${publicId}"></supportio-phone-number>`,
  ].join('\n');
}

export function EmbedComponentsPage() {
  const embeds = useAsync(loadEmbeds, []);
  const [chosenKey, setChosenKey] = useState('');
  const keys = embeds.data?.keys ?? [];
  // The chosen key while it is still live, else the newest one.
  const apiKey =
    keys.find((key) => key.key === chosenKey)?.key ?? keys[0]?.key ?? null;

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
            action={
              keys.length > 0 && (
                <select
                  aria-label="Publishable key for the snippets"
                  className={`${FIELD} w-auto max-w-72 font-mono text-xs`}
                  onChange={(event) => setChosenKey(event.target.value)}
                  value={apiKey ?? ''}
                >
                  {keys.map((key) => (
                    <option key={key.id} value={key.key}>
                      {key.key.slice(0, 16)}… · {key.allowedOrigins[0]}
                      {key.allowedOrigins.length > 1
                        ? ` +${key.allowedOrigins.length - 1}`
                        : ''}
                    </option>
                  ))}
                </select>
              )
            }
            badge={`${embeds.data.components.length} active`}
            title="Your components"
          >
            {!keys.length && (
              <p className="mb-4 rounded-lg border border-warning/20 bg-warning-soft p-3 text-[13px] text-warning">
                The snippets need a publishable key.{' '}
                <Link className="font-medium underline" to="/api-keys">
                  Create one on API keys
                </Link>{' '}
                with your website’s address.
              </p>
            )}
            {embeds.data.components.length ? (
              <div className="grid gap-4 xl:grid-cols-2">
                {embeds.data.components.map((component) => (
                  <ComponentCard
                    apiKey={apiKey ?? KEY_PLACEHOLDER}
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
              <ol className="mt-1 list-decimal space-y-1 pl-4 text-[13px] leading-5 text-body">
                <li>
                  Install the package:{' '}
                  <code className="font-mono text-xs text-ink">{INSTALL}</code>
                </li>
                <li>
                  Paste a component’s React or JavaScript snippet where the
                  number should appear. Both need a bundler (Vite, webpack,
                  Next.js…). A plain HTML page can load the package from a CDN
                  such as jsDelivr with an import map, once it is published to
                  npm.
                </li>
                <li>
                  The snippet holds a <strong>publishable</strong> key, which is
                  safe in website code: it only shows your numbers, and only on
                  the websites listed for it. Never paste a{' '}
                  <strong>secret</strong> key into a website.
                </li>
              </ol>
              <p className={`${HINT} mt-2`}>
                If your account is suspended, embeds show no number until it is
                restored.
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
  apiKey,
  component,
  numbers,
  onChanged,
}: {
  apiKey: string;
  component: SharedComponent;
  numbers: PhoneNumber[];
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(component.label ?? '');
  const [busy, setBusy] = useState(false);
  const [framework, setFramework] = useState<Framework>('react');
  const linked = numbers.find((n) => n.id === component.phoneNumberId);
  const snippet = snippetFor(framework, apiKey, component.publicId);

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
          <div
            aria-label="Snippet for"
            className="mt-3 inline-flex rounded-lg border border-line-strong p-0.5"
            role="group"
          >
            {(['react', 'javascript'] as const).map((option) => (
              <button
                aria-pressed={framework === option}
                className={`h-7 rounded-md px-2.5 text-xs font-medium transition ${
                  framework === option
                    ? 'bg-accent-soft text-accent'
                    : 'text-body hover:bg-subtle hover:text-ink'
                }`}
                key={option}
                onClick={() => setFramework(option)}
                type="button"
              >
                {option === 'react' ? 'React' : 'JavaScript'}
              </button>
            ))}
          </div>
          <pre className="mt-2 overflow-x-auto whitespace-pre rounded-lg border border-line bg-code px-3.5 py-3 font-mono text-xs leading-[1.6] text-[#374151]">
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
