import { Controller, Get, UseGuards } from '@nestjs/common';

import {
  KnowledgeStatusDto,
  toKnowledgeStatusDto,
} from '@modules/knowledge/application/handlers/presenters/knowledge-status.presenter';
import { GetKnowledgeStatusUseCase } from '@modules/knowledge/application/usecases/get-knowledge-status.usecase';
import { BusinessId } from '@presentation/decorators/business-id.decorator';
import { AuthGuard } from '@presentation/guards/auth.guard';
import { BusinessThrottlerGuard } from '@presentation/guards/business-throttler.guard';

@Controller('knowledge')
// AuthGuard first: the throttler counts per business, which AuthGuard resolves.
@UseGuards(AuthGuard, BusinessThrottlerGuard)
export class KnowledgeStatusController {
  constructor(
    private readonly getKnowledgeStatusUseCase: GetKnowledgeStatusUseCase,
  ) {}

  @Get('status')
  async getStatus(
    @BusinessId() businessId: string,
  ): Promise<KnowledgeStatusDto> {
    const status = await this.getKnowledgeStatusUseCase.execute(businessId);
    return toKnowledgeStatusDto(status);
  }
}
