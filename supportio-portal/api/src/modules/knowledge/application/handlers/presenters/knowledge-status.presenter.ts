import { KnowledgeStatus } from '@modules/knowledge/domain/interfaces/knowledge.interface';

export interface KnowledgeStatusDto {
  lastSnapshotAt: string | null;
  lastError: string | null;
  pending: boolean;
}

export function toKnowledgeStatusDto(
  status: KnowledgeStatus,
): KnowledgeStatusDto {
  return {
    lastSnapshotAt: status.lastSnapshotAt?.toISOString() ?? null,
    lastError: status.lastError,
    pending: status.pending,
  };
}
