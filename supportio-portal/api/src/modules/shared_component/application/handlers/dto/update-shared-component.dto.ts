import { z } from 'zod';

export const updateSharedComponentSchema = z
  .strictObject({
    phoneNumberId: z.string().optional(),
    label: z.string().nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'Nothing to update.',
    // Only for an otherwise valid body: an unknown key is reason enough.
    when: (payload) => payload.issues.length === 0,
  });

export type UpdateSharedComponentDto = z.infer<
  typeof updateSharedComponentSchema
>;
