import { Injectable, OnModuleInit } from '@nestjs/common';

import {
  KNOWLEDGE_SNAPSHOT,
  KnowledgeSnapshotPayload,
} from '@modules/knowledge/application/handlers/messages/knowledge-snapshot.message';
import { SendKnowledgeSnapshotUseCase } from '@modules/knowledge/application/usecases/send-knowledge-snapshot.usecase';
import { LocalMessageRegistry } from '@modules/messaging/application/registries/local-message.registry';

// The entry point for the outbox's knowledge.snapshot messages, as a
// controller is for a request: it registers with the relay at start-up and
// hands each message to the use case.
@Injectable()
export class KnowledgeSnapshotHandler implements OnModuleInit {
  constructor(
    private readonly registry: LocalMessageRegistry,
    private readonly sendSnapshot: SendKnowledgeSnapshotUseCase,
  ) {}

  onModuleInit(): void {
    this.registry.register(KNOWLEDGE_SNAPSHOT, (envelope) =>
      this.sendSnapshot.execute(
        envelope.payload as unknown as KnowledgeSnapshotPayload,
      ),
    );
  }
}
