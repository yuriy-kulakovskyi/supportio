import { createHash, randomBytes } from 'node:crypto';

import {
  ApiKeySecret,
  ApiKeySecretRepository,
} from '@modules/api_key/infrastructure/repositories/api-key-secret.repository';

const SECRET_BYTES = 32;

export class NodeApiKeySecretRepository extends ApiKeySecretRepository {
  create(): ApiKeySecret {
    const secret = `sk_${randomBytes(SECRET_BYTES).toString('base64url')}`;
    return { secret, secretHash: this.hash(secret) };
  }

  hash(secret: string): string {
    return createHash('sha256').update(secret).digest('hex');
  }
}
