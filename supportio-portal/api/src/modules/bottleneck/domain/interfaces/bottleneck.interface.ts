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
