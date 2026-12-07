import { z } from 'zod';

export const createAgentSchema = z.strictObject({
  phoneNumberId: z.string(),
  name: z.string(),
  systemPrompt: z.string(),
  description: z.string().nullable().optional(),
  greeting: z.string().nullable().optional(),
  voice: z.string().optional(),
  language: z.string().optional(),
  maxCallDuration: z.number().optional(),
});

export type CreateAgentDto = z.infer<typeof createAgentSchema>;
