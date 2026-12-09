import { z } from 'zod';

import { ENVELOPE_VERSION } from '@modules/messaging/domain/constants/messaging.constants';

// The Phase 3 envelope as the call engine sends it. Not strict: a new
// envelope field from the engine must not dead-letter every message. The
// payload is each handler's to check.
export const inboundEnvelopeSchema = z.object({
  event_id: z.uuid(),
  type: z.string().min(1),
  version: z.literal(ENVELOPE_VERSION),
  occurred_at: z.iso.datetime({ offset: true }),
  payload: z.record(z.string(), z.unknown()),
});

export type InboundEnvelopeDto = z.infer<typeof inboundEnvelopeSchema>;
