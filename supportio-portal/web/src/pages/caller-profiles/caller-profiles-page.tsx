import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { toast } from 'react-toastify';

import {
  deleteCallerProfile,
  listCallerProfiles,
} from '@shared/api/activity-api';
import type { CallerProfile } from '@shared/api/portal-api.interfaces';
import { errorMessage } from '@shared/lib/errors';
import { formatDateTime } from '@shared/lib/format';
import { usePagedList } from '@shared/lib/use-paged-list';
import { secondaryButton, textButton } from '@shared/ui/button';
import { ConfirmButton } from '@shared/ui/confirm-button';
import { DataGrid } from '@shared/ui/data-grid';
import type { ColDef, ICellRendererParams } from '@shared/ui/data-grid';
import { FIELD } from '@shared/ui/form';
import { SearchIcon } from '@shared/ui/icons';
import { LoadMore } from '@shared/ui/load-more';
import { EmptyState, LoadState, PageHeader, Panel } from '@shared/ui/page';

export function CallerProfilesPage() {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSearch(draft.trim());
  };

  return (
    <>
      <PageHeader
        actions={
          <form className="flex gap-2" onSubmit={submit} role="search">
            <input
              aria-label="Search callers"
              className={`${FIELD} w-64`}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Name or number"
              value={draft}
            />
            <button className={secondaryButton} type="submit">
              <SearchIcon size={16} />
              Search
            </button>
          </form>
        }
        description="Callers your agents recognise when they ring again."
        title="Caller profiles"
      />
      <Panel>
        <ProfileList key={search} search={search} />
      </Panel>
    </>
  );
}

function ProfileList({ search }: { search: string }) {
  const profiles = usePagedList((cursor) =>
    listCallerProfiles({ search: search || undefined, cursor }),
  );
  const [deleting, setDeleting] = useState<string | null>(null);

  const remove = async (profile: CallerProfile) => {
    setDeleting(profile.id);
    try {
      await deleteCallerProfile(profile.id);
      toast.success('Caller profile deleted.');
      profiles.reload();
    } catch (error) {
      toast.error(errorMessage(error, 'The profile could not be deleted.'));
    } finally {
      setDeleting(null);
    }
  };

  const columns = useMemo<ColDef<CallerProfile>[]>(
    () => [
      {
        headerName: 'Caller',
        flex: 1,
        minWidth: 180,
        cellClass: 'font-medium',
        valueGetter: ({ data }) => data?.name ?? 'Unknown caller',
      },
      {
        field: 'phoneNumber',
        headerName: 'Number',
        flex: 1,
        minWidth: 160,
        cellClass: 'font-mono',
      },
      { field: 'callsCount', headerName: 'Calls', width: 100 },
      {
        headerName: 'Last call',
        width: 190,
        valueGetter: ({ data }) =>
          data ? formatDateTime(data.lastCallAt) : '',
      },
      {
        headerName: '',
        minWidth: 240,
        flex: 1,
        sortable: false,
        cellRenderer: ({ data }: ICellRendererParams<CallerProfile>) =>
          data ? (
            <div className="flex h-full items-center gap-1">
              <Link
                className={textButton}
                to={`/calls?callerProfileId=${encodeURIComponent(data.id)}`}
              >
                View calls
              </Link>
              <ConfirmButton
                busy={deleting === data.id}
                label="Delete"
                onConfirm={() => void remove(data)}
              />
            </div>
          ) : null,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deleting],
  );

  if (!profiles.loaded) {
    return <LoadState error={profiles.error} onRetry={profiles.reload} />;
  }
  if (!profiles.items.length) {
    return (
      <EmptyState
        description={
          search
            ? 'No caller matches that name or number.'
            : 'A profile is created the first time someone calls.'
        }
        title={search ? 'No matches' : 'No callers yet'}
      />
    );
  }
  return (
    <>
      <DataGrid columns={columns} rows={profiles.items} />
      <LoadMore
        failed={profiles.moreFailed}
        hasMore={profiles.hasMore}
        loading={profiles.loadingMore}
        onLoadMore={() => void profiles.loadMore()}
      />
    </>
  );
}
