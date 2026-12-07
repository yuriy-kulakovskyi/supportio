import { z } from 'zod';

export const updateAgentSchema = z
  .strictObject({
    phoneNumberId: z.string().optional(),
    name: z.string().optional(),
    systemPrompt: z.string().optional(),
    description: z.string().nullable().optional(),
    greeting: z.string().nullable().optional(),
    voice: z.string().optional(),
    language: z.string().optional(),
    maxCallDuration: z.number().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'Nothing to update.',
    // Only for an otherwise valid body: an unknown key is reason enough.
    when: (payload) => payload.issues.length === 0,
  });

export type UpdateAgentDto = z.infer<typeof updateAgentSchema>;
