import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeSizeService } from '@modules/knowledge/application/services/knowledge-size.service';
import { CreateKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/create-knowledge-document.usecase';
import { DeleteKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/delete-knowledge-document.usecase';
import { GetKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/get-knowledge-document.usecase';
import { ListKnowledgeDocumentsUseCase } from '@modules/knowledge/application/usecases/list-knowledge-documents.usecase';
import { UpdateKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/update-knowledge-document.usecase';
import { KnowledgeDocumentController } from '@modules/knowledge/controllers/knowledge-document.controller';
import { DrizzleKnowledgeDocumentRepository } from '@modules/knowledge/infrastructure/db/repositories/drizzle-knowledge-document.repository';
import { KnowledgeDocumentRepository } from '@modules/knowledge/infrastructure/repositories/knowledge-document.repository';

@Module({
  // HttpModule backs the AuthGuard.
  imports: [HttpModule],
  controllers: [KnowledgeDocumentController],
  providers: [
    {
      provide: KnowledgeDocumentRepository,
      useFactory: () => new DrizzleKnowledgeDocumentRepository(db),
    },
    KnowledgeDocumentService,
    KnowledgeSizeService,
    CreateKnowledgeDocumentUseCase,
    GetKnowledgeDocumentUseCase,
    ListKnowledgeDocumentsUseCase,
    UpdateKnowledgeDocumentUseCase,
    DeleteKnowledgeDocumentUseCase,
  ],
})
export class KnowledgeModule {}
