import { z } from 'zod';

import { API_KEY_SCOPES } from '@modules/api_key/domain/entities/api-key.entity';

export const createApiKeySchema = z.strictObject({
  scopes: z.array(z.enum(API_KEY_SCOPES)).min(1),
});

export type CreateApiKeyDto = z.infer<typeof createApiKeySchema>;
