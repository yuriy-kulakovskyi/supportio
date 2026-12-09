import { Injectable } from '@nestjs/common';

import { type ListCallsDto } from '@modules/call/application/handlers/dto/list-calls.dto';
import { CallService } from '@modules/call/application/services/call.service';
import { CallPage } from '@modules/call/domain/interfaces/call.interface';
import { CallerProfileService } from '@modules/caller_profile/application/services/caller-profile.service';
import { CallerProfileNotFoundError } from '@modules/caller_profile/domain/errors/caller-profile.errors';

export interface ListCallsQuery extends ListCallsDto {
  businessId: string;
}

@Injectable()
export class ListCallsUseCase {
  constructor(
    private readonly calls: CallService,
    private readonly callerProfiles: CallerProfileService,
  ) {}

  async execute(query: ListCallsQuery): Promise<CallPage> {
    // A profile's calls are its number's calls. Another business's (or a
    // deleted) profile is not found, rather than an empty list.
    let callerNumber: string | undefined;
    if (query.callerProfileId) {
      const profile = await this.callerProfiles.findById(
        query.callerProfileId,
        query.businessId,
      );
      if (!profile) throw new CallerProfileNotFoundError();
      callerNumber = profile.getPhoneNumber();
    }

    return this.calls.findPage({
      businessId: query.businessId,
      agentId: query.agentId,
      callerNumber,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
      cursor: query.cursor,
      limit: query.limit,
    });
  }
}
