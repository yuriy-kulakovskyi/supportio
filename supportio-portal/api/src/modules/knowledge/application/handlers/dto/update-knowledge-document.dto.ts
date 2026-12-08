import { z } from 'zod';

export const updateKnowledgeDocumentSchema = z
  .strictObject({
    title: z.string().optional(),
    content: z.string().optional(),
    source: z.string().nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'Nothing to update.',
    // Only for an otherwise valid body: an unknown key is reason enough.
    when: (payload) => payload.issues.length === 0,
  });

export type UpdateKnowledgeDocumentDto = z.infer<
  typeof updateKnowledgeDocumentSchema
>;
