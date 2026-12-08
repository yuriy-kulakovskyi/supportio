import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';

import {
  type CreateKnowledgeDocumentDto,
  createKnowledgeDocumentSchema,
} from '@modules/knowledge/application/handlers/dto/create-knowledge-document.dto';
import {
  KnowledgeDocumentDto,
  toKnowledgeDocumentDto,
} from '@modules/knowledge/application/handlers/presenters/knowledge-document.presenter';
import { CreateKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/create-knowledge-document.usecase';
import { GetKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/get-knowledge-document.usecase';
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

  @Get(':id')
  async getDocument(
    @BusinessId() businessId: string,
    @Param('id') documentId: string,
  ): Promise<KnowledgeDocumentDto> {
    const document = await this.getKnowledgeDocumentUseCase.execute({
      businessId,
      documentId,
    });
    return toKnowledgeDocumentDto(document);
  }
}
