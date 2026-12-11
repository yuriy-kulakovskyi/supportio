import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'react-toastify';

import {
  createKnowledgeDocument,
  getKnowledgeDocument,
  updateKnowledgeDocument,
} from '@shared/api/knowledge-api';
import type { KnowledgeDocument } from '@shared/api/portal-api.interfaces';
import { errorMessage } from '@shared/lib/errors';
import { formatBytes } from '@shared/lib/format';
import { useAsync } from '@shared/lib/use-async';
import { primaryButton, secondaryButton } from '@shared/ui/button';
import { FIELD, FIELD_LABEL, HINT, TEXTAREA } from '@shared/ui/form';
import { ArrowLeftIcon } from '@shared/ui/icons';
import { LoadState, PageHeader, Panel } from '@shared/ui/page';

// The API's limits (knowledge.constants.ts there).
const TITLE_MAX_LENGTH = 200;
const SOURCE_MAX_LENGTH = 255;
const DOCUMENT_MAX_BYTES = 2 * 1024 * 1024;

export function KnowledgeDocumentPage() {
  const { documentId } = useParams();
  const document = useAsync(
    () =>
      documentId ? getKnowledgeDocument(documentId) : Promise.resolve(null),
    [documentId],
  );
  // A new document has nothing to load; useAsync still resolves to null.
  const ready = !documentId || document.data !== null;

  return (
    <>
      <Link
        className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink"
        to="/knowledge"
      >
        <ArrowLeftIcon size={14} /> Knowledge
      </Link>
      {ready && !document.loading ? (
        <DocumentForm
          document={document.data}
          key={document.data?.id ?? 'new'}
        />
      ) : (
        <LoadState error={document.error} onRetry={document.reload} />
      )}
    </>
  );
}

function DocumentForm({ document }: { document: KnowledgeDocument | null }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState(document?.title ?? '');
  const [source, setSource] = useState(document?.source ?? '');
  const [content, setContent] = useState(document?.content ?? '');
  const [saving, setSaving] = useState(false);
  // UTF-8 bytes, as the API counts them.
  const size = new Blob([content]).size;
  const tooLarge = size > DOCUMENT_MAX_BYTES;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      const input = { title, content, source: source.trim() || null };
      if (document) await updateKnowledgeDocument(document.id, input);
      else await createKnowledgeDocument(input);
      toast.success(document ? 'Document saved.' : 'Document added.');
      void navigate('/knowledge');
    } catch (error) {
      toast.error(errorMessage(error, 'The document could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        description="Agents use it from their next call, once it has synced."
        title={document ? document.title : 'New document'}
      />
      <form onSubmit={(event) => void submit(event)}>
        <Panel>
          <div className="grid gap-4">
            <div className="grid gap-4 md:grid-cols-2">
              <label className={FIELD_LABEL}>
                Title
                <input
                  className={FIELD}
                  maxLength={TITLE_MAX_LENGTH}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="e.g. Refund policy"
                  required
                  value={title}
                />
              </label>
              <label className={FIELD_LABEL}>
                <span>
                  Source{' '}
                  <span className="font-normal text-muted">(optional)</span>
                </span>
                <input
                  className={FIELD}
                  maxLength={SOURCE_MAX_LENGTH}
                  onChange={(event) => setSource(event.target.value)}
                  placeholder="Where it comes from, e.g. a URL"
                  value={source}
                />
              </label>
            </div>
            <div className="grid gap-1.5">
              <label className={FIELD_LABEL}>
                Content
                <textarea
                  aria-describedby="document-size"
                  className={`${TEXTAREA} min-h-80`}
                  onChange={(event) => setContent(event.target.value)}
                  required
                  value={content}
                />
              </label>
              <span
                className={tooLarge ? 'text-xs text-danger' : HINT}
                id="document-size"
              >
                {formatBytes(size)} of {formatBytes(DOCUMENT_MAX_BYTES)}
                {tooLarge && ' — shorten it or split it into two documents.'}
              </span>
            </div>
          </div>
        </Panel>
        <div className="mt-6 flex gap-3">
          <button
            className={primaryButton}
            disabled={saving || tooLarge}
            type="submit"
          >
            {saving ? 'Saving…' : document ? 'Save document' : 'Add document'}
          </button>
          <Link className={secondaryButton} to="/knowledge">
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
