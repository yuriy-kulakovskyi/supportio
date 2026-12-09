import { z } from 'zod';

const isoTime = z.iso.datetime({ offset: true });

export const listCallsSchema = z.strictObject({
  agentId: z.uuid().optional(),
  // A caller profile's calls: the profile page lists them through here.
  callerProfileId: z.uuid().optional(),
  // calledAt from (inclusive) and to (exclusive).
  from: isoTime.optional(),
  to: isoTime.optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().optional(),
});

export type ListCallsDto = z.infer<typeof listCallsSchema>;
