import { DomainError, NotFoundError } from '@shared/errors/domain.error';

import { BUSINESS_KNOWLEDGE_MAX_BYTES } from '../constants/knowledge.constants';

export class InvalidKnowledgeDocumentError extends DomainError {}

export class KnowledgeDocumentNotFoundError extends NotFoundError {
  constructor() {
    super('Knowledge document not found.');
  }
}

export class KnowledgeDocumentAlreadyDeletedError extends DomainError {
  constructor() {
    super('Knowledge document is already deleted.');
  }
}

export class KnowledgeTooLargeError extends DomainError {
  constructor() {
    super(
      `Knowledge must stay within ${BUSINESS_KNOWLEDGE_MAX_BYTES / 1024 / 1024} MB in all. Remove or shorten something first.`,
    );
  }
}
