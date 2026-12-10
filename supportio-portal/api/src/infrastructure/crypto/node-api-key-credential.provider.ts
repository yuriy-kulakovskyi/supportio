import { createHash, randomBytes } from 'node:crypto';

import { ApiKeyCredentialProvider } from '@modules/api_key/infrastructure/repositories/api-key-credential.provider';

const SECRET_BYTES = 32;

export class NodeApiKeyCredentialProvider extends ApiKeyCredentialProvider {
  create(): { secret: string; secretHash: string } {
    const secret = `sk_${randomBytes(SECRET_BYTES).toString('base64url')}`;
    const secretHash = createHash('sha256').update(secret).digest('hex');
    return { secret, secretHash };
  }
}
