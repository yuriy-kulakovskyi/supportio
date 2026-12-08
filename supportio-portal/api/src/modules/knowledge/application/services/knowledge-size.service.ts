import { Injectable } from '@nestjs/common';

import { BUSINESS_KNOWLEDGE_MAX_BYTES } from '@modules/knowledge/domain/constants/knowledge.constants';
import { KnowledgeTooLargeError } from '@modules/knowledge/domain/errors/knowledge.errors';
import { KnowledgeDocumentRepository } from '@modules/knowledge/infrastructure/repositories/knowledge-document.repository';

// Keeps a business's knowledge within what the call engine takes in one
// snapshot, so an edit is refused at once instead of the snapshot failing
// later. Two concurrent edits can both pass; the snapshot checks again.
@Injectable()
export class KnowledgeSizeService {
  constructor(private readonly documents: KnowledgeDocumentRepository) {}

  // `addedBytes` is the change in size: negative when an edit shrinks it.
  async assertFits(businessId: string, addedBytes: number): Promise<void> {
    const total = await this.documents.totalBytes(businessId);
    if (total + addedBytes > BUSINESS_KNOWLEDGE_MAX_BYTES) {
      throw new KnowledgeTooLargeError();
    }
  }
}
