import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeSizeService } from '@modules/knowledge/application/services/knowledge-size.service';
import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import { CreateKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/create-knowledge-document.usecase';
import { DeleteKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/delete-knowledge-document.usecase';
import { GetKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/get-knowledge-document.usecase';
import { GetKnowledgeStatusUseCase } from '@modules/knowledge/application/usecases/get-knowledge-status.usecase';
import { ListKnowledgeDocumentsUseCase } from '@modules/knowledge/application/usecases/list-knowledge-documents.usecase';
import { SendKnowledgeSnapshotUseCase } from '@modules/knowledge/application/usecases/send-knowledge-snapshot.usecase';
import { UpdateKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/update-knowledge-document.usecase';
import { KnowledgeDocumentController } from '@modules/knowledge/controllers/knowledge-document.controller';
import { KnowledgeSnapshotHandler } from '@modules/knowledge/controllers/knowledge-snapshot.handler';
import { KnowledgeStatusController } from '@modules/knowledge/controllers/knowledge-status.controller';
import { DrizzleKnowledgeDocumentRepository } from '@modules/knowledge/infrastructure/db/repositories/drizzle-knowledge-document.repository';
import { DrizzleKnowledgeSnapshotRepository } from '@modules/knowledge/infrastructure/db/repositories/drizzle-knowledge-snapshot.repository';
import { KnowledgeDocumentRepository } from '@modules/knowledge/infrastructure/repositories/knowledge-document.repository';
import { KnowledgeSnapshotRepository } from '@modules/knowledge/infrastructure/repositories/knowledge-snapshot.repository';
import { MessagingModule } from '@modules/messaging/messaging.module';

@Module({
  // HttpModule backs the AuthGuard; MessagingModule runs the snapshot
  // messages, stores the documents in S3 and carries knowledge.updated.
  imports: [HttpModule, MessagingModule],
  controllers: [KnowledgeDocumentController, KnowledgeStatusController],
  providers: [
    {
      provide: KnowledgeDocumentRepository,
      useFactory: () => new DrizzleKnowledgeDocumentRepository(db),
    },
    {
      provide: KnowledgeSnapshotRepository,
      useFactory: () => new DrizzleKnowledgeSnapshotRepository(db),
    },
    KnowledgeDocumentService,
    KnowledgeSizeService,
    KnowledgeSnapshotService,
    CreateKnowledgeDocumentUseCase,
    GetKnowledgeDocumentUseCase,
    ListKnowledgeDocumentsUseCase,
    UpdateKnowledgeDocumentUseCase,
    DeleteKnowledgeDocumentUseCase,
    SendKnowledgeSnapshotUseCase,
    GetKnowledgeStatusUseCase,
    KnowledgeSnapshotHandler,
  ],
  // A new agent requests the business's knowledge for the call engine.
  exports: [KnowledgeSnapshotService],
})
export class KnowledgeModule {}
