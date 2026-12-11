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
  type CreatePublishableKeyDto,
  createPublishableKeySchema,
  type UpdatePublishableKeyDto,
  updatePublishableKeySchema,
} from '@modules/publishable_key/application/handlers/dto/publishable-key.dto';
import {
  type PublishableKeyDto,
  toPublishableKeyDto,
} from '@modules/publishable_key/application/handlers/presenters/publishable-key.presenter';
import { CreatePublishableKeyUseCase } from '@modules/publishable_key/application/usecases/create-publishable-key.usecase';
import { ListPublishableKeysUseCase } from '@modules/publishable_key/application/usecases/list-publishable-keys.usecase';
import { RevokePublishableKeyUseCase } from '@modules/publishable_key/application/usecases/revoke-publishable-key.usecase';
import { UpdatePublishableKeyOriginsUseCase } from '@modules/publishable_key/application/usecases/update-publishable-key-origins.usecase';
import { BusinessId } from '@presentation/decorators/business-id.decorator';
import { AuthGuard } from '@presentation/guards/auth.guard';
import { BusinessThrottlerGuard } from '@presentation/guards/business-throttler.guard';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';

// Managed from the dashboard only: a login session, never an API key.
@Controller('publishable-keys')
@UseGuards(AuthGuard, BusinessThrottlerGuard)
export class PublishableKeyController {
  constructor(
    private readonly createPublishableKey: CreatePublishableKeyUseCase,
    private readonly listPublishableKeys: ListPublishableKeysUseCase,
    private readonly updatePublishableKeyOrigins: UpdatePublishableKeyOriginsUseCase,
    private readonly revokePublishableKey: RevokePublishableKeyUseCase,
  ) {}

  @Post()
  async create(
    @BusinessId() businessId: string,
    @Body(new ZodValidationPipe(createPublishableKeySchema))
    body: CreatePublishableKeyDto,
  ): Promise<PublishableKeyDto> {
    const key = await this.createPublishableKey.execute({
      businessId,
      allowedOrigins: body.allowedOrigins,
    });
    return toPublishableKeyDto(key);
  }

  @Get()
  async list(@BusinessId() businessId: string): Promise<PublishableKeyDto[]> {
    const keys = await this.listPublishableKeys.execute(businessId);
    return keys.map(toPublishableKeyDto);
  }

  @Patch(':id')
  async update(
    @BusinessId() businessId: string,
    @Param('id') keyId: string,
    @Body(new ZodValidationPipe(updatePublishableKeySchema))
    body: UpdatePublishableKeyDto,
  ): Promise<PublishableKeyDto> {
    const key = await this.updatePublishableKeyOrigins.execute({
      businessId,
      keyId,
      allowedOrigins: body.allowedOrigins,
    });
    return toPublishableKeyDto(key);
  }

  @Delete(':id')
  async revoke(
    @BusinessId() businessId: string,
    @Param('id') keyId: string,
  ): Promise<PublishableKeyDto> {
    const key = await this.revokePublishableKey.execute(keyId, businessId);
    return toPublishableKeyDto(key);
  }
}
