import { z } from 'zod';

export const createKnowledgeDocumentSchema = z.strictObject({
  title: z.string(),
  content: z.string(),
  source: z.string().nullable().optional(),
});

export type CreateKnowledgeDocumentDto = z.infer<
  typeof createKnowledgeDocumentSchema
>;
