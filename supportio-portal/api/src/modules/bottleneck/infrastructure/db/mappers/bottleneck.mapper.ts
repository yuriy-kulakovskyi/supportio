import { bottlenecks } from '@drizzle/db/schema';

import { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';

export type BottleneckRow = typeof bottlenecks.$inferSelect;

export function toEntity(row: BottleneckRow): BottleneckEntity {
  return new BottleneckEntity(
    row.id,
    row.businessId,
    row.agentId,
    row.callId,
    row.problem,
    row.resolution,
    row.learnedAt,
    row.createdAt,
    row.deletedAt,
  );
}

export function toRow(bottleneck: BottleneckEntity): BottleneckRow {
  return {
    id: bottleneck.id,
    businessId: bottleneck.businessId,
    agentId: bottleneck.agentId,
    callId: bottleneck.callId,
    problem: bottleneck.problem,
    resolution: bottleneck.resolution,
    learnedAt: bottleneck.learnedAt,
    createdAt: bottleneck.createdAt,
    deletedAt: bottleneck.deletedAt,
  };
}
