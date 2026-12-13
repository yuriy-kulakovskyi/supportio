import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { listCalls } from '@shared/api/activity-api';
import type { Agent, CallSummary } from '@shared/api/portal-api.interfaces';
import { listAgents } from '@shared/api/telephony-api';
import { formatDateTime, formatDuration } from '@shared/lib/format';
import { useAsync } from '@shared/lib/use-async';
import { usePagedList } from '@shared/lib/use-paged-list';
import { DataGrid } from '@shared/ui/data-grid';
import type { ColDef, ICellRendererParams } from '@shared/ui/data-grid';
import { FIELD } from '@shared/ui/form';
import { LoadMore } from '@shared/ui/load-more';
import { MarkdownContent } from '@shared/ui/markdown-content';
import {
  EmptyState,
  LoadState,
  PageHeader,
  Panel,
  Pill,
} from '@shared/ui/page';

export function CallsPage() {
  const [params, setParams] = useSearchParams();
  const agentId = params.get('agentId') ?? '';
  const callerProfileId = params.get('callerProfileId') ?? '';
  const agents = useAsync(listAgents, []);

  const setAgent = (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set('agentId', value);
    else next.delete('agentId');
    setParams(next);
  };

  return (
    <>
      <PageHeader
        actions={
          <select
            aria-label="Filter by agent"
            className={`${FIELD} w-56`}
            onChange={(event) => setAgent(event.target.value)}
            value={agentId}
          >
            <option value="">All agents</option>
            {agents.data?.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>
        }
        description="Every call your agents answered, newest first."
        title="Calls"
      />
      {callerProfileId && (
        <div className="flex items-center gap-2 text-[13px] text-body">
          <Pill tone="accent">One caller’s calls</Pill>
          <Link className="font-medium text-accent" to="/calls">
            Show all calls
          </Link>
        </div>
      )}
      <Panel>
        {/* Keyed by its filters, so a new filter starts from page one. */}
        <CallList
          agentId={agentId}
          agents={agents.data ?? []}
          callerProfileId={callerProfileId}
          key={`${agentId}|${callerProfileId}`}
        />
      </Panel>
    </>
  );
}

function CallList({
  agentId,
  callerProfileId,
  agents,
}: {
  agentId: string;
  callerProfileId: string;
  agents: Agent[];
}) {
  const navigate = useNavigate();
  const calls = usePagedList((cursor) =>
    listCalls({
      agentId: agentId || undefined,
      callerProfileId: callerProfileId || undefined,
      cursor,
    }),
  );
  const names = useMemo(
    () => new Map(agents.map((agent) => [agent.id, agent.name])),
    [agents],
  );

  const columns = useMemo<ColDef<CallSummary>[]>(
    () => [
      {
        headerName: 'Caller',
        flex: 1,
        minWidth: 190,
        cellRenderer: ({ data }: ICellRendererParams<CallSummary>) =>
          data ? (
            <div className="flex h-full flex-col justify-center leading-5">
              <span className="font-medium">
                {data.callerName ?? 'Unknown caller'}
              </span>
              <span className="font-mono text-xs text-muted">
                {data.callerNumber}
              </span>
            </div>
          ) : null,
      },
      {
        headerName: 'Agent',
        width: 160,
        valueGetter: ({ data }) =>
          data ? (names.get(data.agentId) ?? '—') : '',
      },
      {
        headerName: 'Summary',
        flex: 2,
        minWidth: 240,
        cellClass: 'text-body',
        cellRenderer: ({ data }: ICellRendererParams<CallSummary>) =>
          data ? (
            data.summary == null ? (
              <span className="text-sm text-muted">No summary</span>
            ) : (
              <MarkdownContent className="call-summary-compact line-clamp-2 text-sm leading-5 text-body">
                {data.summary}
              </MarkdownContent>
            )
          ) : null,
        valueGetter: ({ data }) => data?.summary ?? 'No summary',
        tooltipValueGetter: ({ data }) => data?.summary ?? undefined,
      },
      {
        headerName: 'Duration',
        width: 110,
        valueGetter: ({ data }) =>
          data ? formatDuration(data.durationSeconds) : '',
      },
      {
        headerName: 'When',
        width: 190,
        valueGetter: ({ data }) => (data ? formatDateTime(data.calledAt) : ''),
      },
    ],
    [names],
  );

  if (!calls.loaded) {
    return <LoadState error={calls.error} onRetry={calls.reload} />;
  }
  if (!calls.items.length) {
    return (
      <EmptyState
        description="Calls show up here once an agent has answered one."
        title="No calls yet"
      />
    );
  }
  return (
    <>
      <DataGrid
        columns={columns}
        onRowClick={(call) => void navigate(`/calls/${call.id}`)}
        rowHeight={60}
        rows={calls.items}
      />
      <LoadMore
        failed={calls.moreFailed}
        hasMore={calls.hasMore}
        loading={calls.loadingMore}
        onLoadMore={() => void calls.loadMore()}
      />
    </>
  );
}
