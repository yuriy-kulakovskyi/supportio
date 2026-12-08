import { z } from 'zod';

export const listCallerProfilesSchema = z.strictObject({
  search: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().optional(),
});

export type ListCallerProfilesDto = z.infer<typeof listCallerProfilesSchema>;
