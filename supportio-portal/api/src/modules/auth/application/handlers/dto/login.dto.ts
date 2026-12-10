import { z } from 'zod';

export const loginSchema = z.strictObject({
  loginCode: z.string(),
});

export type LoginDto = z.infer<typeof loginSchema>;
