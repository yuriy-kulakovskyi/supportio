import { Injectable } from '@nestjs/common';

import {
  PAGE_SIZE_DEFAULT,
  PAGE_SIZE_MAX,
} from '@modules/call/domain/constants/call.constants';
import { CallEntity } from '@modules/call/domain/entities/call.entity';
import {
  CallPage,
  NewCall,
} from '@modules/call/domain/interfaces/call.interface';
import {
  CallCursor,
  toCallCursorToken,
} from '@modules/call/domain/value_objects/call-cursor';
import { CallRepository } from '@modules/call/infrastructure/repositories/call.repository';

// The history as the business asks for it; everything but the business is
// optional.
export interface CallListRequest {
  businessId: string;
  agentId?: string;
  callerNumber?: string;
  from?: Date;
  to?: Date;
  cursor?: string;
  limit?: number;
}

@Injectable()
export class CallService {
  constructor(private readonly calls: CallRepository) {}

  // False when the call was stored already: a redelivery, which the caller
  // stops at, so the caller profile isn't counted twice.
  record(call: NewCall, now: Date): Promise<boolean> {
    return this.calls.insertNew(CallEntity.create(call, now));
  }

  findById(id: string, businessId: string): Promise<CallEntity | null> {
    return this.calls.findById(id, businessId);
  }

  // One row more than the page tells whether another page follows, without
  // counting the whole history.
  async findPage(request: CallListRequest): Promise<CallPage> {
    const limit = Math.min(
      Math.max(request.limit ?? PAGE_SIZE_DEFAULT, 1),
      PAGE_SIZE_MAX,
    );
    const rows = await this.calls.findPage({
      businessId: request.businessId,
      agentId: request.agentId ?? null,
      callerNumber: request.callerNumber ?? null,
      from: request.from ?? null,
      to: request.to ?? null,
      after: request.cursor ? new CallCursor(request.cursor) : null,
      limit: limit + 1,
    });

    const calls = rows.slice(0, limit);
    const hasMore = rows.length > limit;
    return {
      calls,
      nextCursor: hasMore ? toCallCursorToken(calls[calls.length - 1]) : null,
    };
  }
}
