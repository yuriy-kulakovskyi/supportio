import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import {
  type CreateKnowledgeDocumentDto,
  createKnowledgeDocumentSchema,
} from '@modules/knowledge/application/handlers/dto/create-knowledge-document.dto';
import {
  type UpdateKnowledgeDocumentDto,
  updateKnowledgeDocumentSchema,
} from '@modules/knowledge/application/handlers/dto/update-knowledge-document.dto';
import {
  KnowledgeDocumentDto,
  toKnowledgeDocumentDto,
} from '@modules/knowledge/application/handlers/presenters/knowledge-document.presenter';
import { CreateKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/create-knowledge-document.usecase';
import { DeleteKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/delete-knowledge-document.usecase';
import { GetKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/get-knowledge-document.usecase';
import { ListKnowledgeDocumentsUseCase } from '@modules/knowledge/application/usecases/list-knowledge-documents.usecase';
import { UpdateKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/update-knowledge-document.usecase';
import { BusinessId } from '@presentation/decorators/business-id.decorator';
import { AuthGuard } from '@presentation/guards/auth.guard';
import { BusinessThrottlerGuard } from '@presentation/guards/business-throttler.guard';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';

@Controller('knowledge/documents')
// AuthGuard first: the throttler counts per business, which AuthGuard resolves.
@UseGuards(AuthGuard, BusinessThrottlerGuard)
export class KnowledgeDocumentController {
  constructor(
    private readonly createKnowledgeDocumentUseCase: CreateKnowledgeDocumentUseCase,
    private readonly getKnowledgeDocumentUseCase: GetKnowledgeDocumentUseCase,
    private readonly listKnowledgeDocumentsUseCase: ListKnowledgeDocumentsUseCase,
    private readonly updateKnowledgeDocumentUseCase: UpdateKnowledgeDocumentUseCase,
    private readonly deleteKnowledgeDocumentUseCase: DeleteKnowledgeDocumentUseCase,
  ) {}

  @Post()
  async createDocument(
    @Body(new ZodValidationPipe(createKnowledgeDocumentSchema))
    body: CreateKnowledgeDocumentDto,
    @BusinessId() businessId: string,
  ): Promise<KnowledgeDocumentDto> {
    const document = await this.createKnowledgeDocumentUseCase.execute({
      ...body,
      businessId,
    });
    return toKnowledgeDocumentDto(document);
  }

  @Get()
  async listDocuments(
    @BusinessId() businessId: string,
  ): Promise<KnowledgeDocumentDto[]> {
    const views = await this.listKnowledgeDocumentsUseCase.execute(businessId);
    return views.map(({ document, syncStatus }) =>
      toKnowledgeDocumentDto(document, syncStatus),
    );
  }

  @Get(':id')
  async getDocument(
    @BusinessId() businessId: string,
    @Param('id') documentId: string,
  ): Promise<KnowledgeDocumentDto> {
    const { document, syncStatus } =
      await this.getKnowledgeDocumentUseCase.execute({
        businessId,
        documentId,
      });
    return toKnowledgeDocumentDto(document, syncStatus);
  }

  @Patch(':id')
  async updateDocument(
    @Body(new ZodValidationPipe(updateKnowledgeDocumentSchema))
    body: UpdateKnowledgeDocumentDto,
    @BusinessId() businessId: string,
    @Param('id') documentId: string,
  ): Promise<KnowledgeDocumentDto> {
    const document = await this.updateKnowledgeDocumentUseCase.execute({
      businessId,
      documentId,
      changes: body,
    });
    return toKnowledgeDocumentDto(document);
  }

  // The document as it was deleted, so the client can still show what went.
  @Delete(':id')
  async deleteDocument(
    @BusinessId() businessId: string,
    @Param('id') documentId: string,
  ): Promise<KnowledgeDocumentDto> {
    const document = await this.deleteKnowledgeDocumentUseCase.execute({
      businessId,
      documentId,
    });
    return toKnowledgeDocumentDto(document);
  }
}
