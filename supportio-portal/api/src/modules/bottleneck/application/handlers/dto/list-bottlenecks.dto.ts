import { z } from 'zod';

export const listBottlenecksSchema = z.strictObject({
  agentId: z.uuid().optional(),
  // Matched against the problem, literally and ignoring case.
  search: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().optional(),
});

export type ListBottlenecksDto = z.infer<typeof listBottlenecksSchema>;
