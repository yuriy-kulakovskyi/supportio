import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'react-toastify';

import {
  deleteKnowledgeDocument,
  getKnowledgeStatus,
  listKnowledgeDocuments,
} from '@shared/api/knowledge-api';
import type {
  KnowledgeDocument,
  KnowledgeStatus,
} from '@shared/api/portal-api.interfaces';
import { KNOWLEDGE_MAX_BYTES } from '@shared/config/agent.constants';
import { errorMessage } from '@shared/lib/errors';
import { formatBytes, formatDate, formatDateTime } from '@shared/lib/format';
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

const DOC_PILL = {
  synced: { tone: 'success', label: 'Synced' },
  pending: { tone: 'warning', label: 'Syncing' },
  failed: { tone: 'danger', label: 'Sync failed' },
} as const;

async function loadKnowledge(): Promise<{
  documents: KnowledgeDocument[];
  status: KnowledgeStatus;
}> {
  const [documents, status] = await Promise.all([
    listKnowledgeDocuments(),
    getKnowledgeStatus(),
  ]);
  return { documents, status };
}

export function KnowledgePage() {
  const knowledge = useAsync(loadKnowledge, []);
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState<string | null>(null);

  const remove = async (doc: KnowledgeDocument) => {
    setDeleting(doc.id);
    try {
      await deleteKnowledgeDocument(doc.id);
      toast.success(`“${doc.title}” deleted.`);
      knowledge.reload();
    } catch (error) {
      toast.error(errorMessage(error, 'The document could not be deleted.'));
    } finally {
      setDeleting(null);
    }
  };

  const columns = useMemo<ColDef<KnowledgeDocument>[]>(
    () => [
      {
        field: 'title',
        headerName: 'Document',
        flex: 2,
        minWidth: 220,
        cellRenderer: ({ data }: ICellRendererParams<KnowledgeDocument>) =>
          data ? (
            <div className="flex h-full flex-col justify-center leading-5">
              <span className="truncate font-medium">{data.title}</span>
              {data.source && (
                <span className="truncate text-xs text-muted">
                  {data.source}
                </span>
              )}
            </div>
          ) : null,
      },
      {
        headerName: 'Size',
        width: 110,
        valueGetter: ({ data }) => (data ? formatBytes(data.sizeBytes) : ''),
      },
      {
        headerName: 'Status',
        width: 130,
        cellRenderer: ({ data }: ICellRendererParams<KnowledgeDocument>) =>
          data ? (
            <Pill tone={DOC_PILL[data.syncStatus].tone}>
              {DOC_PILL[data.syncStatus].label}
            </Pill>
          ) : null,
      },
      {
        headerName: 'Updated',
        width: 140,
        valueGetter: ({ data }) => (data ? formatDate(data.updatedAt) : ''),
      },
      {
        headerName: '',
        minWidth: 200,
        flex: 1,
        sortable: false,
        cellRenderer: ({ data }: ICellRendererParams<KnowledgeDocument>) =>
          data ? (
            <div className="flex h-full items-center gap-1">
              <Link className={textButton} to={`/knowledge/${data.id}`}>
                Edit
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

  const addDocument = (
    <Link className={primaryButton} to="/knowledge/new">
      <PlusIcon size={16} />
      Add document
    </Link>
  );

  return (
    <>
      <PageHeader
        actions={addDocument}
        description="What your agents answer from. Every agent gets all of it."
        title="Knowledge"
      />
      {!knowledge.data ? (
        <LoadState error={knowledge.error} onRetry={knowledge.reload} />
      ) : (
        <>
          <SyncPanel
            documents={knowledge.data.documents}
            status={knowledge.data.status}
          />
          <Panel title="Documents">
            {knowledge.data.documents.length ? (
              <DataGrid
                columns={columns}
                onRowClick={(doc) => void navigate(`/knowledge/${doc.id}`)}
                rowHeight={60}
                rows={knowledge.data.documents}
              />
            ) : (
              <EmptyState
                action={addDocument}
                description="Add your FAQs, policies and prices; agents use them on their next call."
                title="No documents yet"
              />
            )}
          </Panel>
        </>
      )}
    </>
  );
}

function SyncPanel({
  documents,
  status,
}: {
  documents: KnowledgeDocument[];
  status: KnowledgeStatus;
}) {
  const used = documents.reduce((sum, doc) => sum + doc.sizeBytes, 0);
  const share = Math.min(100, (used / KNOWLEDGE_MAX_BYTES) * 100);

  return (
    <Panel>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap justify-between gap-2 text-[13px] text-body">
          <span>
            {documents.length}{' '}
            {documents.length === 1 ? 'document' : 'documents'}
          </span>
          <span>
            {formatBytes(used)} of {formatBytes(KNOWLEDGE_MAX_BYTES)}
          </span>
        </div>
        <div
          aria-label="Knowledge storage used"
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={Math.round(share)}
          className="h-2 overflow-hidden rounded-full bg-subtle"
          role="progressbar"
        >
          <div
            className="h-full rounded-full bg-accent"
            style={{ width: `${share}%` }}
          />
        </div>
        <span
          className={`text-xs ${status.lastError ? 'text-danger' : 'text-muted'}`}
        >
          {status.pending
            ? 'Syncing the latest changes to your agents…'
            : status.lastError
              ? `The last sync failed: ${status.lastError}`
              : status.lastSnapshotAt
                ? `Synced to agents ${formatDateTime(status.lastSnapshotAt)}`
                : 'Not synced yet'}
        </span>
      </div>
    </Panel>
  );
}
