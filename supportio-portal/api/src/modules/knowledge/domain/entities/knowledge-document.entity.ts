import { KnowledgeDocumentAlreadyDeletedError } from '@modules/knowledge/domain/errors/knowledge.errors';
import {
  KnowledgeDocumentChanges,
  NewKnowledgeDocument,
} from '@modules/knowledge/domain/interfaces/knowledge.interface';
import { DocumentBody } from '@modules/knowledge/domain/value_objects/document-body';

// A text or Markdown document the business's agents answer from. Every
// change goes to the call engine in the business's next knowledge snapshot.
export class KnowledgeDocumentEntity {
  constructor(
    public readonly id: string,
    public readonly businessId: string,
    private documentBody: DocumentBody,
    public readonly createdAt: Date,
    private updateDate: Date,
    // Deleted documents are kept, so they can be restored or audited later.
    private deletionDate: Date | null,
  ) {}

  public static create(
    data: NewKnowledgeDocument,
    now: Date,
  ): KnowledgeDocumentEntity {
    return new KnowledgeDocumentEntity(
      data.id,
      data.businessId,
      new DocumentBody(data),
      now,
      now,
      null,
    );
  }

  // The body is rebuilt from the merged values, so an update meets the same
  // rules as a create.
  public update(changes: KnowledgeDocumentChanges, now: Date): void {
    this.documentBody = new DocumentBody({
      title: changes.title ?? this.documentBody.title,
      content: changes.content ?? this.documentBody.content,
      source:
        changes.source !== undefined
          ? changes.source
          : this.documentBody.source,
    });
    this.updateDate = now;
  }

  // Once: the row stays, but the document leaves the business's knowledge
  // and its next snapshot.
  public delete(now: Date): void {
    if (this.isDeleted) {
      throw new KnowledgeDocumentAlreadyDeletedError();
    }
    this.deletionDate = now;
    this.updateDate = now;
  }

  public get body(): DocumentBody {
    return this.documentBody;
  }

  public get updatedAt(): Date {
    return this.updateDate;
  }

  public get deletedAt(): Date | null {
    return this.deletionDate;
  }

  public get isDeleted(): boolean {
    return this.deletionDate !== null;
  }
}
