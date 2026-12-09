import { Injectable } from '@nestjs/common';

import { CallEntity } from '@modules/call/domain/entities/call.entity';
import { NewCall } from '@modules/call/domain/interfaces/call.interface';
import { CallRepository } from '@modules/call/infrastructure/repositories/call.repository';

@Injectable()
export class CallService {
  constructor(private readonly calls: CallRepository) {}

  // False when the call was stored already: a redelivery, which the caller
  // stops at, so the caller profile isn't counted twice.
  record(call: NewCall, now: Date): Promise<boolean> {
    return this.calls.insertNew(CallEntity.create(call, now));
  }
}
