import { z } from 'zod';

// Shape only: what an origin may be is the AllowedOrigin value object's call.
export const createPublishableKeySchema = z.strictObject({
  allowedOrigins: z.array(z.string()),
});

export type CreatePublishableKeyDto = z.infer<
  typeof createPublishableKeySchema
>;

export const updatePublishableKeySchema = z.strictObject({
  allowedOrigins: z.array(z.string()),
});

export type UpdatePublishableKeyDto = z.infer<
  typeof updatePublishableKeySchema
>;
