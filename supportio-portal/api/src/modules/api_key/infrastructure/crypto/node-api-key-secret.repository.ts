import { createHash, randomBytes } from 'node:crypto';

import {
  ApiKeySecret,
  ApiKeySecretRepository,
} from '@modules/api_key/infrastructure/repositories/api-key-secret.repository';

const SECRET_BYTES = 32;

export class NodeApiKeySecretRepository extends ApiKeySecretRepository {
  create(): ApiKeySecret {
    const secret = `sk_${randomBytes(SECRET_BYTES).toString('base64url')}`;
    const secretHash = createHash('sha256').update(secret).digest('hex');
    return { secret, secretHash };
  }
}
