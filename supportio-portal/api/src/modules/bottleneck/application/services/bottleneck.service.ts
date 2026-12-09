import { Injectable } from '@nestjs/common';

import { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';
import { ResolvedCases } from '@modules/bottleneck/domain/interfaces/bottleneck.interface';
import { BottleneckRepository } from '@modules/bottleneck/infrastructure/repositories/bottleneck.repository';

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
}
