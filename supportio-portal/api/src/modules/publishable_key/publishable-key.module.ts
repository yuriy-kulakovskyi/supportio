import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { PublishableKeyService } from '@modules/publishable_key/application/services/publishable-key.service';
import { CreatePublishableKeyUseCase } from '@modules/publishable_key/application/usecases/create-publishable-key.usecase';
import { ListPublishableKeysUseCase } from '@modules/publishable_key/application/usecases/list-publishable-keys.usecase';
import { RevokePublishableKeyUseCase } from '@modules/publishable_key/application/usecases/revoke-publishable-key.usecase';
import { UpdatePublishableKeyOriginsUseCase } from '@modules/publishable_key/application/usecases/update-publishable-key-origins.usecase';
import { PublishableKeyController } from '@modules/publishable_key/controllers/publishable-key.controller';
import { DrizzlePublishableKeyRepository } from '@modules/publishable_key/infrastructure/db/repositories/drizzle-publishable-key.repository';
import { PublishableKeyRepository } from '@modules/publishable_key/infrastructure/repositories/publishable-key.repository';

@Module({
  // HttpModule backs the AuthGuard.
  imports: [HttpModule],
  controllers: [PublishableKeyController],
  providers: [
    {
      provide: PublishableKeyRepository,
      useFactory: () => new DrizzlePublishableKeyRepository(db),
    },
    PublishableKeyService,
    CreatePublishableKeyUseCase,
    ListPublishableKeysUseCase,
    UpdatePublishableKeyOriginsUseCase,
    RevokePublishableKeyUseCase,
  ],
  // The public component resolver checks embeds' keys through it.
  exports: [PublishableKeyService],
})
export class PublishableKeyModule {}
