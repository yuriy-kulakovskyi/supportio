import { useState } from 'react';
import type { FormEvent } from 'react';
import { toast } from 'react-toastify';

import { useBusinessStore } from '@features/business/model/business-store';
import { updateBusinessName } from '@shared/api/portal-api';
import { errorMessage } from '@shared/lib/errors';
import { formatDate } from '@shared/lib/format';
import { primaryButton } from '@shared/ui/button';
import { FIELD, FIELD_LABEL, HINT } from '@shared/ui/form';
import { LoadState, PageHeader, Panel, Pill } from '@shared/ui/page';

export function ProfilePage() {
  const business = useBusinessStore((state) => state.business);
  const failed = useBusinessStore((state) => state.failed);
  const load = useBusinessStore((state) => state.load);
  const setBusiness = useBusinessStore((state) => state.set);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!business) {
    return (
      <>
        <PageHeader title="Business profile" />
        <LoadState error={failed} onRetry={() => void load()} />
      </>
    );
  }

  const name = draft ?? business.name ?? '';

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      setBusiness(await updateBusinessName(name.trim()));
      setDraft(null);
      toast.success('Business profile updated.');
    } catch (error) {
      toast.error(errorMessage(error, 'The profile could not be updated.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        actions={
          <Pill tone={business.isOnboarded ? 'success' : 'warning'}>
            {business.isOnboarded ? 'Profile complete' : 'Set up profile'}
          </Pill>
        }
        description="How your business appears in the portal."
        title="Business profile"
      />
      <Panel>
        <form onSubmit={(event) => void save(event)}>
          <div className="grid gap-4 md:grid-cols-2">
            <label className={FIELD_LABEL}>
              Business name
              <input
                className={FIELD}
                maxLength={80}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Your business name"
                value={name}
              />
            </label>
            <div className="grid gap-1.5">
              <label className={FIELD_LABEL}>
                Account email
                <input
                  aria-describedby="email-hint"
                  className={FIELD}
                  disabled
                  readOnly
                  value={business.email}
                />
              </label>
              <span className={HINT} id="email-hint">
                Change it in your Alternative Auth account.
              </span>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <span className="text-xs text-muted">
              Member since {formatDate(business.createdAt)} ·{' '}
              {business.balance.toLocaleString()} credits
            </span>
            <button
              className={primaryButton}
              disabled={
                saving || !name.trim() || name.trim() === (business.name ?? '')
              }
              type="submit"
            >
              {saving ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </form>
      </Panel>
    </>
  );
}
