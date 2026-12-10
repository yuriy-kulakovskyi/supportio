import { ApiKeyEntity } from '@modules/api_key/domain/entities/api-key.entity';
import {
  toApiKeyDto,
  toCreatedApiKeyDto,
} from '@modules/api_key/application/handlers/presenters/api-key.presenter';

describe('API key presenter', () => {
  const apiKey = new ApiKeyEntity(
    'key-id',
    'business-id',
    'secret-hash',
    ['component:read'],
    new Date('2026-12-10T10:00:00Z'),
    null,
    null,
  );

  it('never includes the stored hash in a regular API key DTO', () => {
    expect(toApiKeyDto(apiKey)).toEqual({
      id: 'key-id',
      scopes: ['component:read'],
      createdAt: '2026-12-10T10:00:00.000Z',
      lastUsedAt: null,
      revokedAt: null,
    });
  });

  it('includes the plaintext secret only for create or rotate responses', () => {
    expect(
      toCreatedApiKeyDto({ apiKey, secret: 'sk_one-time-secret' }),
    ).toMatchObject({ id: 'key-id', secret: 'sk_one-time-secret' });
  });
});
