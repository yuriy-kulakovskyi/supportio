import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { CallerProfileService } from '@modules/caller_profile/application/services/caller-profile.service';
import { DrizzleCallerProfileRepository } from '@modules/caller_profile/infrastructure/db/repositories/drizzle-caller-profile.repository';
import { CallerProfileRepository } from '@modules/caller_profile/infrastructure/repositories/caller-profile.repository';

@Module({
  providers: [
    {
      provide: CallerProfileRepository,
      useFactory: () => new DrizzleCallerProfileRepository(db),
    },
    CallerProfileService,
  ],
  // The call module records each stored call's caller through the service.
  exports: [CallerProfileService],
})
export class CallerProfileModule {}
