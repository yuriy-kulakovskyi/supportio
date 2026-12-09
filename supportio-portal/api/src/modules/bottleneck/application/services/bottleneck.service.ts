import { Injectable } from '@nestjs/common';

import {
  PAGE_SIZE_DEFAULT,
  PAGE_SIZE_MAX,
} from '@modules/bottleneck/domain/constants/bottleneck.constants';
import { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';
import {
  BottleneckPage,
  ResolvedCases,
} from '@modules/bottleneck/domain/interfaces/bottleneck.interface';
import {
  BottleneckCursor,
  toBottleneckCursorToken,
} from '@modules/bottleneck/domain/value_objects/bottleneck-cursor';
import { BottleneckRepository } from '@modules/bottleneck/infrastructure/repositories/bottleneck.repository';

// The list as the business asks for it; everything but the business is
// optional.
export interface BottleneckListRequest {
  businessId: string;
  agentId?: string;
  search?: string;
  cursor?: string;
  limit?: number;
}

@Injectable()
export class BottleneckService {
  constructor(private readonly bottlenecks: BottleneckRepository) {}

  // Called inside the call's transaction. Safe to repeat: a redelivered call
  // finds its cases stored and changes nothing, so a case the business
  // deleted stays deleted.
  recordFromCall(call: ResolvedCases, now: Date): Promise<void> {
    return this.bottlenecks.insertNew(
      call.cases.map((resolved) =>
        BottleneckEntity.create(
          {
            id: resolved.id,
            businessId: call.businessId,
            agentId: call.agentId,
            callId: call.callId,
            problem: resolved.problem,
            resolution: resolved.resolution,
            learnedAt: call.learnedAt,
          },
          now,
        ),
      ),
    );
  }

  findById(id: string, businessId: string): Promise<BottleneckEntity | null> {
    return this.bottlenecks.findById(id, businessId);
  }

  saveDeletion(bottleneck: BottleneckEntity): Promise<boolean> {
    return this.bottlenecks.saveDeletion(bottleneck);
  }

  // One row more than the page tells whether another page follows, without
  // counting the whole list.
  async findPage(request: BottleneckListRequest): Promise<BottleneckPage> {
    const limit = Math.min(
      Math.max(request.limit ?? PAGE_SIZE_DEFAULT, 1),
      PAGE_SIZE_MAX,
    );
    const rows = await this.bottlenecks.findPage({
      businessId: request.businessId,
      agentId: request.agentId ?? null,
      search: request.search?.trim() || null,
      after: request.cursor ? new BottleneckCursor(request.cursor) : null,
      limit: limit + 1,
    });

    const bottlenecks = rows.slice(0, limit);
    const hasMore = rows.length > limit;
    return {
      bottlenecks,
      nextCursor: hasMore
        ? toBottleneckCursorToken(bottlenecks[bottlenecks.length - 1])
        : null,
    };
  }
}
