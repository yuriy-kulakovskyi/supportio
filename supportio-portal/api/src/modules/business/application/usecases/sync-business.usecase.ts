import { Injectable } from '@nestjs/common';

import { BusinessService } from '@modules/business/application/services/business.service';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';

export interface SyncBusinessCommand {
  authUserId: string;
  email: string;
}

// Takes the snapshot of the Alt Auth user on first login only. Later logins
// return the stored business untouched: local edits are never overwritten.
@Injectable()
export class SyncBusinessUseCase {
  constructor(private readonly businesses: BusinessService) {}

  async execute(command: SyncBusinessCommand): Promise<BusinessEntity> {
    const existing = await this.businesses.findById(command.authUserId);
    if (existing) return existing;

    return this.businesses.createIfAbsent(
      BusinessEntity.create(command.authUserId, command.email, new Date()),
    );
  }
}
