import { z } from 'zod';

const isoTime = z.iso.datetime({ offset: true });

// The call.recorded payload as the engine's contract defines it. Not strict:
// the contract lets the engine add fields, which are ignored.
export const callRecordedSchema = z.object({
  call_id: z.uuid(),
  vapi_call_id: z.string(),
  // The portal's agent id, which the portal gave the engine.
  agent_external_id: z.uuid(),
  business_id: z.string(),
  // Withheld numbers aren't accepted, so there is always a caller.
  caller: z.object({ number: z.string(), name: z.string().nullable() }),
  started_at: isoTime.nullable(),
  ended_at: isoTime.nullable(),
  summary: z.string().nullable(),
  transcript: z.string().nullable(),
  transcript_truncated: z.boolean(),
  resolved_cases: z.array(
    z.object({ id: z.uuid(), problem: z.string(), resolution: z.string() }),
  ),
});

export type CallRecordedDto = z.infer<typeof callRecordedSchema>;
