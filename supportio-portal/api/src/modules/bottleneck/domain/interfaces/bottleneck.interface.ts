import type { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';
import { BottleneckCursor } from '@modules/bottleneck/domain/value_objects/bottleneck-cursor';

// One resolved case from a call, as the call module hands it over.
export interface NewBottleneck {
  // The engine's id for the case.
  id: string;
  businessId: string;
  agentId: string;
  callId: string;
  problem: string;
  resolution: string;
  learnedAt: Date;
}

// One case of a call, as the engine reported it.
export interface ResolvedCase {
  id: string;
  problem: string;
  resolution: string;
}

// The cases an agent resolved on one call, as the call module hands them over.
export interface ResolvedCases {
  businessId: string;
  agentId: string;
  callId: string;
  learnedAt: Date;
  cases: ResolvedCase[];
}

// One page of the business's visible cases, newest first. search is matched
// against the problem, literally and ignoring case; null when blank.
export interface BottleneckPageQuery {
  businessId: string;
  agentId: string | null;
  search: string | null;
  after: BottleneckCursor | null;
  limit: number;
}

export interface BottleneckPage {
  bottlenecks: BottleneckEntity[];
  // Null on the last page.
  nextCursor: string | null;
}
