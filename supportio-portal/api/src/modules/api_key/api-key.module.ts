import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { NodeApiKeyCredentialProvider } from '@infrastructure/crypto/node-api-key-credential.provider';
import { ApiKeyController } from '@modules/api_key/controllers/api-key.controller';
import { ApiKeyService } from '@modules/api_key/application/services/api-key.service';
import { CreateApiKeyUseCase } from '@modules/api_key/application/usecases/create-api-key.usecase';
import { ListApiKeysUseCase } from '@modules/api_key/application/usecases/list-api-keys.usecase';
import { RevokeApiKeyUseCase } from '@modules/api_key/application/usecases/revoke-api-key.usecase';
import { RotateApiKeyUseCase } from '@modules/api_key/application/usecases/rotate-api-key.usecase';
import { DrizzleApiKeyRepository } from '@modules/api_key/infrastructure/db/repositories/drizzle-api-key.repository';
import { ApiKeyCredentialProvider } from '@modules/api_key/infrastructure/repositories/api-key-credential.provider';
import { ApiKeyRepository } from '@modules/api_key/infrastructure/repositories/api-key.repository';

@Module({
  imports: [HttpModule],
  controllers: [ApiKeyController],
  providers: [
    {
      provide: ApiKeyRepository,
      useFactory: () => new DrizzleApiKeyRepository(db),
    },
    {
      provide: ApiKeyCredentialProvider,
      useClass: NodeApiKeyCredentialProvider,
    },
    {
      provide: ApiKeyService,
      inject: [ApiKeyRepository, ApiKeyCredentialProvider],
      useFactory: (
        repository: ApiKeyRepository,
        credentials: ApiKeyCredentialProvider,
      ) => new ApiKeyService(repository, credentials),
    },
    {
      provide: CreateApiKeyUseCase,
      inject: [ApiKeyService],
      useFactory: (service: ApiKeyService) => new CreateApiKeyUseCase(service),
    },
    {
      provide: ListApiKeysUseCase,
      inject: [ApiKeyService],
      useFactory: (service: ApiKeyService) => new ListApiKeysUseCase(service),
    },
    {
      provide: RevokeApiKeyUseCase,
      inject: [ApiKeyService],
      useFactory: (service: ApiKeyService) => new RevokeApiKeyUseCase(service),
    },
    {
      provide: RotateApiKeyUseCase,
      inject: [ApiKeyService],
      useFactory: (service: ApiKeyService) => new RotateApiKeyUseCase(service),
    },
  ],
})
export class ApiKeyModule {}
