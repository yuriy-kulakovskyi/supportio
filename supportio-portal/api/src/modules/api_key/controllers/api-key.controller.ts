import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';

import { createApiKeySchema } from '@modules/api_key/application/handlers/dto/create-api-key.dto';
import type { CreateApiKeyDto } from '@modules/api_key/application/handlers/dto/create-api-key.dto';
import {
  toApiKeyDto,
  toCreatedApiKeyDto,
} from '@modules/api_key/application/handlers/presenters/api-key.presenter';
import type { ApiKeyDto } from '@modules/api_key/application/handlers/presenters/api-key.presenter';
import { CreateApiKeyUseCase } from '@modules/api_key/application/usecases/create-api-key.usecase';
import { ListApiKeysUseCase } from '@modules/api_key/application/usecases/list-api-keys.usecase';
import { RevokeApiKeyUseCase } from '@modules/api_key/application/usecases/revoke-api-key.usecase';
import { RotateApiKeyUseCase } from '@modules/api_key/application/usecases/rotate-api-key.usecase';
import { BusinessId } from '@presentation/decorators/business-id.decorator';
import { AuthGuard } from '@presentation/guards/auth.guard';
import { BusinessThrottlerGuard } from '@presentation/guards/business-throttler.guard';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';

@Controller('api-keys')
@UseGuards(AuthGuard, BusinessThrottlerGuard)
export class ApiKeyController {
  constructor(
    private readonly createApiKey: CreateApiKeyUseCase,
    private readonly listApiKeys: ListApiKeysUseCase,
    private readonly revokeApiKey: RevokeApiKeyUseCase,
    private readonly rotateApiKey: RotateApiKeyUseCase,
  ) {}

  @Post()
  async create(
    @BusinessId() businessId: string,
    @Body(new ZodValidationPipe(createApiKeySchema)) body: CreateApiKeyDto,
  ) {
    const created = await this.createApiKey.execute(businessId, body.scopes);
    return toCreatedApiKeyDto(created);
  }

  @Get()
  async list(@BusinessId() businessId: string): Promise<ApiKeyDto[]> {
    const apiKeys = await this.listApiKeys.execute(businessId);
    return apiKeys.map(toApiKeyDto);
  }

  @Delete(':id')
  async revoke(
    @BusinessId() businessId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ApiKeyDto> {
    const apiKey = await this.revokeApiKey.execute(id, businessId);
    return toApiKeyDto(apiKey);
  }

  @Post(':id/rotate')
  @HttpCode(200)
  async rotate(
    @BusinessId() businessId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const rotated = await this.rotateApiKey.execute(id, businessId);
    return toCreatedApiKeyDto(rotated);
  }
}
