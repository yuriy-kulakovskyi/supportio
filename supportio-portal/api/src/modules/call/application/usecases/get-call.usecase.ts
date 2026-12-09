import { Injectable } from '@nestjs/common';

import { CallService } from '@modules/call/application/services/call.service';
import { CallEntity } from '@modules/call/domain/entities/call.entity';
import { CallNotFoundError } from '@modules/call/domain/errors/call.errors';

export interface GetCallQuery {
  businessId: string;
  callId: string;
}

@Injectable()
export class GetCallUseCase {
  constructor(private readonly calls: CallService) {}

  async execute(query: GetCallQuery): Promise<CallEntity> {
    const call = await this.calls.findById(query.callId, query.businessId);
    if (!call) throw new CallNotFoundError();
    return call;
  }
}
