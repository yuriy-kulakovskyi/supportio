import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';

import {
  type ListBottlenecksDto,
  listBottlenecksSchema,
} from '@modules/bottleneck/application/handlers/dto/list-bottlenecks.dto';
import {
  BottleneckDto,
  BottleneckPageDto,
  toBottleneckDto,
  toBottleneckPageDto,
} from '@modules/bottleneck/application/handlers/presenters/bottleneck.presenter';
import { DeleteBottleneckUseCase } from '@modules/bottleneck/application/usecases/delete-bottleneck.usecase';
import { ListBottlenecksUseCase } from '@modules/bottleneck/application/usecases/list-bottlenecks.usecase';
import { GetBottleneckUseCase } from '@modules/bottleneck/application/usecases/get-bottleneck.usecase';
import { BusinessId } from '@presentation/decorators/business-id.decorator';
import { AuthGuard } from '@presentation/guards/auth.guard';
import { BusinessThrottlerGuard } from '@presentation/guards/business-throttler.guard';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';

// Cases are learned on calls only: the business can review and delete them,
// never create or edit one.
@Controller('bottlenecks')
// AuthGuard first: the throttler counts per business, which AuthGuard resolves.
@UseGuards(AuthGuard, BusinessThrottlerGuard)
export class BottleneckController {
  constructor(
    private readonly listBottlenecksUseCase: ListBottlenecksUseCase,
    private readonly deleteBottleneckUseCase: DeleteBottleneckUseCase,
    private readonly getBottleneckUseCase: GetBottleneckUseCase,
  ) {}

  @Get()
  async listBottlenecks(
    @Query(new ZodValidationPipe(listBottlenecksSchema))
    query: ListBottlenecksDto,
    @BusinessId() businessId: string,
  ): Promise<BottleneckPageDto> {
    const page = await this.listBottlenecksUseCase.execute({
      ...query,
      businessId,
    });
    return toBottleneckPageDto(page);
  }

  @Get(':id')
  async getBottleneck(
    @BusinessId() businessId: string,
    @Param('id') bottleneckId: string,
  ): Promise<BottleneckDto> {
    const bottleneck = await this.getBottleneckUseCase.execute({
      businessId,
      bottleneckId,
    });
    return toBottleneckDto(bottleneck);
  }

  // 204 every time, also when it was deleted already.
  @Delete(':id')
  @HttpCode(204)
  async deleteBottleneck(
    @BusinessId() businessId: string,
    @Param('id') bottleneckId: string,
  ): Promise<void> {
    await this.deleteBottleneckUseCase.execute({ businessId, bottleneckId });
  }
}
