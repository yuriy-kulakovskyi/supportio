import { z } from 'zod';

export const createSharedComponentSchema = z.strictObject({
  phoneNumberId: z.string(),
  label: z.string().nullable().optional(),
});

export type CreateSharedComponentDto = z.infer<
  typeof createSharedComponentSchema
>;
