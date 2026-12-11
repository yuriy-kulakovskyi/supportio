import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { toast } from 'react-toastify';

import {
  deleteResolvedCase,
  listResolvedCases,
} from '@shared/api/activity-api';
import type { Agent, ResolvedCase } from '@shared/api/portal-api.interfaces';
import { listAgents } from '@shared/api/telephony-api';
import { errorMessage } from '@shared/lib/errors';
import { formatDate } from '@shared/lib/format';
import { useAsync } from '@shared/lib/use-async';
import { usePagedList } from '@shared/lib/use-paged-list';
import { secondaryButton } from '@shared/ui/button';
import { ConfirmButton } from '@shared/ui/confirm-button';
import { FIELD } from '@shared/ui/form';
import { SearchIcon } from '@shared/ui/icons';
import { LoadMore } from '@shared/ui/load-more';
import { EmptyState, LoadState, PageHeader, Panel } from '@shared/ui/page';

export function ResolvedCasesPage() {
  const agents = useAsync(listAgents, []);
  const [agentId, setAgentId] = useState('');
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
          <form
            className="flex flex-wrap gap-2"
            onSubmit={submit}
            role="search"
          >
            <select
              aria-label="Filter by agent"
              className={`${FIELD} w-48`}
              onChange={(event) => setAgentId(event.target.value)}
              value={agentId}
            >
              <option value="">All agents</option>
              {agents.data?.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
            </select>
            <input
              aria-label="Search problems"
              className={`${FIELD} w-56`}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Search problems"
              value={draft}
            />
            <button className={secondaryButton} type="submit">
              <SearchIcon size={16} />
              Search
            </button>
          </form>
        }
        description="Problems your agents solved on calls. Every agent can reuse them."
        title="Resolved cases"
      />
      <Panel>
        <CaseList
          agentId={agentId}
          agents={agents.data ?? []}
          key={`${agentId}|${search}`}
          search={search}
        />
      </Panel>
    </>
  );
}

function CaseList({
  agentId,
  search,
  agents,
}: {
  agentId: string;
  search: string;
  agents: Agent[];
}) {
  const cases = usePagedList((cursor) =>
    listResolvedCases({
      agentId: agentId || undefined,
      search: search || undefined,
      cursor,
    }),
  );
  const names = useMemo(
    () => new Map(agents.map((agent) => [agent.id, agent.name])),
    [agents],
  );
  const [deleting, setDeleting] = useState<string | null>(null);

  const remove = async (item: ResolvedCase) => {
    setDeleting(item.id);
    try {
      await deleteResolvedCase(item.id);
      toast.success('Case deleted. Agents stop using it.');
      cases.reload();
    } catch (error) {
      toast.error(errorMessage(error, 'The case could not be deleted.'));
    } finally {
      setDeleting(null);
    }
  };

  if (!cases.loaded) {
    return <LoadState error={cases.error} onRetry={cases.reload} />;
  }
  if (!cases.items.length) {
    return (
      <EmptyState
        description={
          search || agentId
            ? 'No case matches these filters.'
            : 'Agents add a case when they solve a new problem on a call.'
        }
        title={search || agentId ? 'No matches' : 'No resolved cases yet'}
      />
    );
  }
  return (
    <>
      <ul className="divide-y divide-line">
        {cases.items.map((item) => (
          <li
            className="flex flex-wrap items-start justify-between gap-4 py-4 first:pt-1"
            key={item.id}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-sm font-medium">{item.problem}</span>
              <span className="text-[13px] leading-[1.45] text-body">
                {item.resolution}
              </span>
              <span className="mt-1 text-xs text-muted">
                {names.get(item.agentId) ?? 'An agent'} ·{' '}
                {formatDate(item.learnedAt)} ·{' '}
                <Link className="text-accent" to={`/calls/${item.callId}`}>
                  View call
                </Link>
              </span>
            </div>
            <ConfirmButton
              busy={deleting === item.id}
              label="Delete"
              onConfirm={() => void remove(item)}
            />
          </li>
        ))}
      </ul>
      <LoadMore
        failed={cases.moreFailed}
        hasMore={cases.hasMore}
        loading={cases.loadingMore}
        onLoadMore={() => void cases.loadMore()}
      />
    </>
  );
}
