import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'react-toastify';

import { listPhoneNumbers } from '@shared/api/portal-api';
import type { Agent, SyncStatus } from '@shared/api/portal-api.interfaces';
import { deleteAgent, listAgents, syncAgent } from '@shared/api/telephony-api';
import { AGENT_LANGUAGES, voiceLabel } from '@shared/config/agent.constants';
import { errorMessage } from '@shared/lib/errors';
import { useAsync } from '@shared/lib/use-async';
import { primaryButton, textButton } from '@shared/ui/button';
import { ConfirmButton } from '@shared/ui/confirm-button';
import { DataGrid } from '@shared/ui/data-grid';
import type { ColDef, ICellRendererParams } from '@shared/ui/data-grid';
import { PlusIcon } from '@shared/ui/icons';
import {
  EmptyState,
  LoadState,
  PageHeader,
  Panel,
  Pill,
} from '@shared/ui/page';

interface AgentRow extends Agent {
  number: string | null;
}

export const SYNC_PILL: Record<
  SyncStatus,
  { tone: 'success' | 'warning' | 'danger'; label: string }
> = {
  synced: { tone: 'success', label: 'Live' },
  pending: { tone: 'warning', label: 'Syncing' },
  failed: { tone: 'danger', label: 'Sync failed' },
};

async function loadAgents(): Promise<AgentRow[]> {
  const [agents, numbers] = await Promise.all([
    listAgents(),
    listPhoneNumbers(),
  ]);
  const byId = new Map(numbers.map((number) => [number.id, number.number]));
  return agents.map((agent) => ({
    ...agent,
    number: byId.get(agent.phoneNumberId) ?? null,
  }));
}

export function AgentsPage() {
  const agents = useAsync(loadAgents, []);
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (
    id: string,
    action: () => Promise<unknown>,
    done: string,
    failed: string,
  ) => {
    setBusy(id);
    try {
      await action();
      toast.success(done);
      agents.reload();
    } catch (error) {
      toast.error(errorMessage(error, failed));
    } finally {
      setBusy(null);
    }
  };

  const columns = useMemo<ColDef<AgentRow>[]>(
    () => [
      {
        field: 'name',
        headerName: 'Agent',
        flex: 1.4,
        minWidth: 200,
        cellRenderer: ({ data }: ICellRendererParams<AgentRow>) =>
          data ? (
            <div className="flex h-full flex-col justify-center leading-5">
              <span className="font-medium">{data.name}</span>
              {data.description && (
                <span className="truncate text-xs text-muted">
                  {data.description}
                </span>
              )}
            </div>
          ) : null,
      },
      {
        headerName: 'Number',
        flex: 1,
        minWidth: 150,
        cellClass: 'font-mono',
        valueGetter: ({ data }) => data?.number ?? '—',
      },
      {
        headerName: 'Voice',
        width: 120,
        valueGetter: ({ data }) => (data ? voiceLabel(data.voice) : ''),
      },
      {
        headerName: 'Language',
        width: 120,
        valueGetter: ({ data }) =>
          AGENT_LANGUAGES.find((option) => option.value === data?.language)
            ?.label ?? data?.language,
      },
      {
        headerName: 'Status',
        width: 130,
        cellRenderer: ({ data }: ICellRendererParams<AgentRow>) =>
          data ? (
            <Pill tone={SYNC_PILL[data.syncStatus].tone}>
              {SYNC_PILL[data.syncStatus].label}
            </Pill>
          ) : null,
      },
      {
        headerName: '',
        minWidth: 260,
        flex: 1,
        sortable: false,
        cellRenderer: ({ data }: ICellRendererParams<AgentRow>) =>
          data ? (
            <div className="flex h-full items-center gap-1">
              <Link className={textButton} to={`/agents/${data.id}`}>
                Edit
              </Link>
              {data.syncStatus !== 'synced' && (
                <button
                  className={textButton}
                  disabled={busy === data.id}
                  onClick={() =>
                    void act(
                      data.id,
                      () => syncAgent(data.id),
                      `${data.name} is live.`,
                      'The agent could not be synced.',
                    )
                  }
                  type="button"
                >
                  Retry sync
                </button>
              )}
              <ConfirmButton
                busy={busy === data.id}
                label="Delete"
                onConfirm={() =>
                  void act(
                    data.id,
                    () => deleteAgent(data.id),
                    `${data.name} deleted.`,
                    'The agent could not be deleted.',
                  )
                }
              />
            </div>
          ) : null,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy],
  );

  const newAgent = (
    <Link className={primaryButton} to="/agents/new">
      <PlusIcon size={16} />
      New agent
    </Link>
  );

  return (
    <>
      <PageHeader
        actions={newAgent}
        description="Each agent answers one of your numbers, in its own voice and language."
        title="Agents"
      />
      <Panel>
        {!agents.data ? (
          <LoadState error={agents.error} onRetry={agents.reload} />
        ) : agents.data.length ? (
          <DataGrid
            columns={columns}
            onRowClick={(row) => void navigate(`/agents/${row.id}`)}
            rowHeight={60}
            rows={agents.data}
          />
        ) : (
          <EmptyState
            action={newAgent}
            description="Create an agent for one of your numbers; it starts answering calls once it is live."
            title="No agents yet"
          />
        )}
      </Panel>
    </>
  );
}
