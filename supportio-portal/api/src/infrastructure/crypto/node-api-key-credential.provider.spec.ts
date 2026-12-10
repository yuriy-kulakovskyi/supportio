import { createHash } from 'node:crypto';

import { NodeApiKeyCredentialProvider } from '@infrastructure/crypto/node-api-key-credential.provider';

describe('NodeApiKeyCredentialProvider', () => {
  it('creates a high-entropy secret and a one-way SHA-256 hash', () => {
    const provider = new NodeApiKeyCredentialProvider();

    const credentials = provider.create();

    expect(credentials.secret).toMatch(/^sk_[A-Za-z0-9_-]{43}$/);
    expect(credentials.secretHash).toBe(
      createHash('sha256').update(credentials.secret).digest('hex'),
    );
    expect(credentials.secretHash).not.toBe(credentials.secret);
  });

  it('generates a different secret each time', () => {
    const provider = new NodeApiKeyCredentialProvider();

    expect(provider.create().secret).not.toBe(provider.create().secret);
  });
});
