import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { DrizzleCallerProfileRepository } from '@modules/caller_profile/infrastructure/db/repositories/drizzle-caller-profile.repository';
import { CallerProfileRepository } from '@modules/caller_profile/infrastructure/repositories/caller-profile.repository';

@Module({
  providers: [
    {
      provide: CallerProfileRepository,
      useFactory: () => new DrizzleCallerProfileRepository(db),
    },
  ],
})
export class CallerProfileModule {}
