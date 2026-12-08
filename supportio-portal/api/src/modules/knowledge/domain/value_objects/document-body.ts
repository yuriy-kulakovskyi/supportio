import {
  DOCUMENT_MAX_BYTES,
  SOURCE_MAX_LENGTH,
  TITLE_MAX_LENGTH,
} from '../constants/knowledge.constants';
import { InvalidKnowledgeDocumentError } from '../errors/knowledge.errors';

export interface DocumentBodyData {
  title: string;
  content: string;
  source?: string | null;
}

// What a document says and where it came from. The content is kept exactly as
// written, since Markdown whitespace can carry meaning; only a blank one is
// refused.
export class DocumentBody {
  public readonly title: string;
  public readonly content: string;
  public readonly source: string | null;
  public readonly sizeBytes: number;

  constructor(data: DocumentBodyData) {
    const title = data.title.trim();
    if (!title || title.length > TITLE_MAX_LENGTH) {
      throw new InvalidKnowledgeDocumentError(
        `Title must be between 1 and ${TITLE_MAX_LENGTH} characters.`,
      );
    }

    if (!data.content.trim()) {
      throw new InvalidKnowledgeDocumentError('Content must not be empty.');
    }
    const sizeBytes = Buffer.byteLength(data.content, 'utf8');
    if (sizeBytes > DOCUMENT_MAX_BYTES) {
      throw new InvalidKnowledgeDocumentError(
        `Content must be at most ${DOCUMENT_MAX_BYTES / 1024 / 1024} MB.`,
      );
    }

    // Blank counts as absent, so the engine never gets an empty source.
    const source = data.source?.trim() || null;
    if (source && source.length > SOURCE_MAX_LENGTH) {
      throw new InvalidKnowledgeDocumentError(
        `Source must be at most ${SOURCE_MAX_LENGTH} characters.`,
      );
    }

    this.title = title;
    this.content = data.content;
    this.source = source;
    this.sizeBytes = sizeBytes;
  }
}
