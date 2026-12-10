import { toEntity } from '@modules/api_key/infrastructure/db/mappers/api-key.mapper';
import type { ApiKeyRow } from '@modules/api_key/infrastructure/db/mappers/api-key.mapper';

const row: ApiKeyRow = {
  id: 'key-id',
  businessId: 'business-id',
  secretHash: 'secret-hash',
  scopes: ['component:read'],
  createdAt: new Date('2026-12-10T10:00:00Z'),
  lastUsedAt: null,
  revokedAt: null,
};

describe('API key mapper', () => {
  it('maps supported scopes from the database row', () => {
    expect(toEntity(row).scopes).toEqual(['component:read']);
  });

  it('fails loudly on an unknown persisted scope', () => {
    expect(() => toEntity({ ...row, scopes: ['unknown'] })).toThrow(
      'API key row contains an unknown scope.',
    );
  });
});
