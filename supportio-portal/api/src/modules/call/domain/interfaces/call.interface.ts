// A finished call, as the call engine reported it.
export interface NewCall {
  // The engine's call id.
  id: string;
  businessId: string;
  agentId: string;
  vapiCallId: string;
  callerNumber: string;
  callerName: string | null;
  // ended_at, else started_at, else when the engine reported the call.
  calledAt: Date;
  startedAt: Date | null;
  endedAt: Date | null;
  summary: string | null;
  transcript: string | null;
  transcriptTruncated: boolean;
}
