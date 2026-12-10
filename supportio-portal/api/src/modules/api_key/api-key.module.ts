import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { ApiKeyController } from '@modules/api_key/controllers/api-key.controller';
import { ApiKeyService } from '@modules/api_key/application/services/api-key.service';
import { AuthenticateApiKeyUseCase } from '@modules/api_key/application/usecases/authenticate-api-key.usecase';
import { CreateApiKeyUseCase } from '@modules/api_key/application/usecases/create-api-key.usecase';
import { ListApiKeysUseCase } from '@modules/api_key/application/usecases/list-api-keys.usecase';
import { RevokeApiKeyUseCase } from '@modules/api_key/application/usecases/revoke-api-key.usecase';
import { RotateApiKeyUseCase } from '@modules/api_key/application/usecases/rotate-api-key.usecase';
import { NodeApiKeySecretRepository } from '@modules/api_key/infrastructure/crypto/node-api-key-secret.repository';
import { DrizzleApiKeyRepository } from '@modules/api_key/infrastructure/db/repositories/drizzle-api-key.repository';
import { ApiKeySecretRepository } from '@modules/api_key/infrastructure/repositories/api-key-secret.repository';
import { ApiKeyRepository } from '@modules/api_key/infrastructure/repositories/api-key.repository';

@Module({
  // HttpModule backs the AuthGuard.
  imports: [HttpModule],
  controllers: [ApiKeyController],
  providers: [
    {
      provide: ApiKeyRepository,
      useFactory: () => new DrizzleApiKeyRepository(db),
    },
    {
      provide: ApiKeySecretRepository,
      useFactory: () => new NodeApiKeySecretRepository(),
    },
    ApiKeyService,
    AuthenticateApiKeyUseCase,
    CreateApiKeyUseCase,
    ListApiKeysUseCase,
    RevokeApiKeyUseCase,
    RotateApiKeyUseCase,
  ],
  // Routes in other modules that accept API keys check them through it.
  exports: [AuthenticateApiKeyUseCase],
})
export class ApiKeyModule {}
