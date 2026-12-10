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
  type CreateSharedComponentDto,
  createSharedComponentSchema,
} from '@modules/shared_component/application/handlers/dto/create-shared-component.dto';
import {
  type UpdateSharedComponentDto,
  updateSharedComponentSchema,
} from '@modules/shared_component/application/handlers/dto/update-shared-component.dto';
import {
  SharedComponentDto,
  toSharedComponentDto,
} from '@modules/shared_component/application/handlers/presenters/shared-component.presenter';
import { CreateSharedComponentUseCase } from '@modules/shared_component/application/usecases/create-shared-component.usecase';
import { GetSharedComponentUseCase } from '@modules/shared_component/application/usecases/get-shared-component.usecase';
import { ListSharedComponentsUseCase } from '@modules/shared_component/application/usecases/list-shared-components.usecase';
import { RevokeSharedComponentUseCase } from '@modules/shared_component/application/usecases/revoke-shared-component.usecase';
import { UpdateSharedComponentUseCase } from '@modules/shared_component/application/usecases/update-shared-component.usecase';
import { AllowApiKey } from '@presentation/decorators/allow-api-key.decorator';
import { BusinessId } from '@presentation/decorators/business-id.decorator';
import { BusinessAuthGuard } from '@presentation/guards/business-auth.guard';
import { BusinessThrottlerGuard } from '@presentation/guards/business-throttler.guard';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';

@Controller('components')
// A business's server may manage components with an API key too. The auth
// guard comes first: the throttler counts per business, which it resolves.
@UseGuards(BusinessAuthGuard, BusinessThrottlerGuard)
export class SharedComponentController {
  constructor(
    private readonly createSharedComponent: CreateSharedComponentUseCase,
    private readonly listSharedComponents: ListSharedComponentsUseCase,
    private readonly getSharedComponent: GetSharedComponentUseCase,
    private readonly updateSharedComponent: UpdateSharedComponentUseCase,
    private readonly revokeSharedComponent: RevokeSharedComponentUseCase,
  ) {}

  @Post()
  @AllowApiKey('component:manage')
  async create(
    @Body(new ZodValidationPipe(createSharedComponentSchema))
    body: CreateSharedComponentDto,
    @BusinessId() businessId: string,
  ): Promise<SharedComponentDto> {
    const component = await this.createSharedComponent.execute({
      ...body,
      businessId,
    });
    return toSharedComponentDto(component);
  }

  @Get()
  @AllowApiKey('component:read')
  async list(@BusinessId() businessId: string): Promise<SharedComponentDto[]> {
    const components = await this.listSharedComponents.execute(businessId);
    return components.map(toSharedComponentDto);
  }

  @Get(':id')
  @AllowApiKey('component:read')
  async get(
    @BusinessId() businessId: string,
    @Param('id') componentId: string,
  ): Promise<SharedComponentDto> {
    const component = await this.getSharedComponent.execute({
      businessId,
      componentId,
    });
    return toSharedComponentDto(component);
  }

  @Patch(':id')
  @AllowApiKey('component:manage')
  async update(
    @Body(new ZodValidationPipe(updateSharedComponentSchema))
    body: UpdateSharedComponentDto,
    @BusinessId() businessId: string,
    @Param('id') componentId: string,
  ): Promise<SharedComponentDto> {
    const component = await this.updateSharedComponent.execute({
      businessId,
      componentId,
      changes: body,
    });
    return toSharedComponentDto(component);
  }

  // The component as it was revoked, so the client can still show what went.
  @Delete(':id')
  @AllowApiKey('component:manage')
  async revoke(
    @BusinessId() businessId: string,
    @Param('id') componentId: string,
  ): Promise<SharedComponentDto> {
    const component = await this.revokeSharedComponent.execute({
      businessId,
      componentId,
    });
    return toSharedComponentDto(component);
  }
}
