import { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';
import { BottleneckPage } from '@modules/bottleneck/domain/interfaces/bottleneck.interface';

export interface BottleneckDto {
  id: string;
  agentId: string;
  // The call it was learned on: GET /calls/:callId.
  callId: string;
  problem: string;
  resolution: string;
  learnedAt: string;
}

export interface BottleneckPageDto {
  items: BottleneckDto[];
  // Pass back as ?cursor= for the next page; null on the last one.
  nextCursor: string | null;
}

export function toBottleneckDto(bottleneck: BottleneckEntity): BottleneckDto {
  return {
    id: bottleneck.id,
    agentId: bottleneck.agentId,
    callId: bottleneck.callId,
    problem: bottleneck.problem,
    resolution: bottleneck.resolution,
    learnedAt: bottleneck.learnedAt.toISOString(),
  };
}

export function toBottleneckPageDto(page: BottleneckPage): BottleneckPageDto {
  return {
    items: page.bottlenecks.map(toBottleneckDto),
    nextCursor: page.nextCursor,
  };
}
