import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';

import {
  type ListCallsDto,
  listCallsSchema,
} from '@modules/call/application/handlers/dto/list-calls.dto';
import {
  CallDto,
  CallPageDto,
  toCallDto,
  toCallPageDto,
} from '@modules/call/application/handlers/presenters/call.presenter';
import { GetCallUseCase } from '@modules/call/application/usecases/get-call.usecase';
import { ListCallsUseCase } from '@modules/call/application/usecases/list-calls.usecase';
import { BusinessId } from '@presentation/decorators/business-id.decorator';
import { AuthGuard } from '@presentation/guards/auth.guard';
import { BusinessThrottlerGuard } from '@presentation/guards/business-throttler.guard';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';

@Controller('calls')
// AuthGuard first: the throttler counts per business, which AuthGuard resolves.
@UseGuards(AuthGuard, BusinessThrottlerGuard)
export class CallController {
  constructor(
    private readonly listCallsUseCase: ListCallsUseCase,
    private readonly getCallUseCase: GetCallUseCase,
  ) {}

  @Get()
  async listCalls(
    @Query(new ZodValidationPipe(listCallsSchema)) query: ListCallsDto,
    @BusinessId() businessId: string,
  ): Promise<CallPageDto> {
    const page = await this.listCallsUseCase.execute({ ...query, businessId });
    return toCallPageDto(page);
  }

  @Get(':id')
  async getCall(
    @BusinessId() businessId: string,
    @Param('id') callId: string,
  ): Promise<CallDto> {
    const call = await this.getCallUseCase.execute({ businessId, callId });
    return toCallDto(call);
  }
}
