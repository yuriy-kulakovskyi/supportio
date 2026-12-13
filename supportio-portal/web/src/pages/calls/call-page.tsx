import { Link, useParams } from 'react-router';

import { getCall } from '@shared/api/activity-api';
import { getAgent } from '@shared/api/telephony-api';
import { formatDateTime, formatDuration } from '@shared/lib/format';
import { useAsync } from '@shared/lib/use-async';
import { ArrowLeftIcon } from '@shared/ui/icons';
import { MarkdownContent } from '@shared/ui/markdown-content';
import { LoadState, PageHeader, Panel } from '@shared/ui/page';

async function loadCall(callId: string) {
  const call = await getCall(callId);
  // A deleted agent still names the call; a missing one doesn't block it.
  const agent = await getAgent(call.agentId).catch(() => null);
  return { call, agentName: agent?.name ?? null };
}

export function CallPage() {
  const { callId = '' } = useParams();
  const detail = useAsync(() => loadCall(callId), [callId]);

  return (
    <>
      <Link
        className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink"
        to="/calls"
      >
        <ArrowLeftIcon size={14} /> Calls
      </Link>
      {!detail.data ? (
        <LoadState error={detail.error} onRetry={detail.reload} />
      ) : (
        <>
          <PageHeader
            description={formatDateTime(detail.data.call.calledAt)}
            title={detail.data.call.callerName ?? 'Unknown caller'}
          />
          <dl className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
            {[
              ['Number', detail.data.call.callerNumber, true],
              ['Agent', detail.data.agentName ?? '—', false],
              [
                'Duration',
                formatDuration(detail.data.call.durationSeconds),
                false,
              ],
              [
                'Started',
                detail.data.call.startedAt
                  ? formatDateTime(detail.data.call.startedAt)
                  : '—',
                false,
              ],
            ].map(([label, value, mono]) => (
              <div
                className="flex flex-col gap-1 rounded-xl border border-line px-5 py-4"
                key={String(label)}
              >
                <dt className="text-[13px] text-muted">{label}</dt>
                <dd
                  className={`text-sm font-medium ${mono ? 'font-mono' : ''}`}
                >
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          <Panel title="Summary">
            {detail.data.call.summary == null ? (
              <p className="text-sm leading-6 text-muted">
                No summary for this call.
              </p>
            ) : (
              <MarkdownContent className="call-summary text-sm leading-6 text-body">
                {detail.data.call.summary}
              </MarkdownContent>
            )}
          </Panel>
          <Panel
            description={
              detail.data.call.transcriptTruncated
                ? 'This call was long: only its beginning is kept.'
                : undefined
            }
            title="Transcript"
          >
            {detail.data.call.transcript ? (
              <pre className="max-h-[32rem] overflow-y-auto whitespace-pre-wrap rounded-lg border border-line bg-code px-4 py-3 font-sans text-sm leading-6 text-body">
                {detail.data.call.transcript}
              </pre>
            ) : (
              <p className="text-sm text-muted">No transcript for this call.</p>
            )}
          </Panel>
        </>
      )}
    </>
  );
}
