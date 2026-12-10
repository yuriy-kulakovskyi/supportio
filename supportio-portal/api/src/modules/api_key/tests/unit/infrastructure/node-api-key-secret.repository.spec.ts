import { createHash } from 'node:crypto';

import { NodeApiKeySecretRepository } from '@modules/api_key/infrastructure/crypto/node-api-key-secret.repository';

describe('NodeApiKeySecretRepository', () => {
  it('creates a high-entropy secret and a one-way SHA-256 hash', () => {
    const secrets = new NodeApiKeySecretRepository();

    const generated = secrets.create();

    expect(generated.secret).toMatch(/^sk_[A-Za-z0-9_-]{43}$/);
    expect(generated.secretHash).toBe(
      createHash('sha256').update(generated.secret).digest('hex'),
    );
    expect(generated.secretHash).not.toBe(generated.secret);
  });

  it('generates a different secret each time', () => {
    const secrets = new NodeApiKeySecretRepository();

    expect(secrets.create().secret).not.toBe(secrets.create().secret);
  });

  it('hashes a presented secret to the stored hash', () => {
    const secrets = new NodeApiKeySecretRepository();
    const generated = secrets.create();

    expect(secrets.hash(generated.secret)).toBe(generated.secretHash);
    expect(secrets.hash(`${generated.secret}x`)).not.toBe(generated.secretHash);
  });
});
