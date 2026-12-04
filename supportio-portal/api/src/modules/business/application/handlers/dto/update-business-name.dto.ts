import { z } from 'zod';

// Length rules live in BusinessName; this only guarantees a string arrives.
export const updateBusinessNameSchema = z.strictObject({
  name: z.string(),
});

export type UpdateBusinessNameDto = z.infer<typeof updateBusinessNameSchema>;
