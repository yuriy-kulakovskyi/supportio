import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { ApiKeyModule } from '@modules/api_key/api-key.module';
import { BusinessModule } from '@modules/business/business.module';
import { PhoneNumberModule } from '@modules/phone_number/phone-number.module';
import { PublishableKeyModule } from '@modules/publishable_key/publishable-key.module';
import { SharedComponentService } from '@modules/shared_component/application/services/shared-component.service';
import { CreateSharedComponentUseCase } from '@modules/shared_component/application/usecases/create-shared-component.usecase';
import { GetSharedComponentUseCase } from '@modules/shared_component/application/usecases/get-shared-component.usecase';
import { ListSharedComponentsUseCase } from '@modules/shared_component/application/usecases/list-shared-components.usecase';
import { ResolvePublicComponentUseCase } from '@modules/shared_component/application/usecases/resolve-public-component.usecase';
import { RevokeSharedComponentUseCase } from '@modules/shared_component/application/usecases/revoke-shared-component.usecase';
import { UpdateSharedComponentUseCase } from '@modules/shared_component/application/usecases/update-shared-component.usecase';
import { PublicComponentController } from '@modules/shared_component/controllers/public-component.controller';
import { SharedComponentController } from '@modules/shared_component/controllers/shared-component.controller';
import { DrizzleSharedComponentRepository } from '@modules/shared_component/infrastructure/db/repositories/drizzle-shared-component.repository';
import { SharedComponentRepository } from '@modules/shared_component/infrastructure/repositories/shared-component.repository';

@Module({
  // HttpModule and ApiKeyModule back the BusinessAuthGuard (session or API
  // key); PhoneNumberModule lets a component check that its number is the
  // business's and still rented; BusinessModule lets the public resolver
  // check that the business is not suspended; PublishableKeyModule checks the
  // embed's key and website.
  imports: [
    HttpModule,
    ApiKeyModule,
    PhoneNumberModule,
    BusinessModule,
    PublishableKeyModule,
  ],
  controllers: [SharedComponentController, PublicComponentController],
  providers: [
    {
      provide: SharedComponentRepository,
      useFactory: () => new DrizzleSharedComponentRepository(db),
    },
    SharedComponentService,
    CreateSharedComponentUseCase,
    ListSharedComponentsUseCase,
    GetSharedComponentUseCase,
    UpdateSharedComponentUseCase,
    RevokeSharedComponentUseCase,
    ResolvePublicComponentUseCase,
  ],
})
export class SharedComponentModule {}
