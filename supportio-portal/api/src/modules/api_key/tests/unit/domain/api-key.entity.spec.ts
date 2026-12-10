import { ApiKeyEntity } from '@modules/api_key/domain/entities/api-key.entity';

const CREATED = new Date('2026-12-10T10:00:00Z');
const USED = new Date('2026-12-10T11:00:00Z');
const REVOKED = new Date('2026-12-10T12:00:00Z');

const create = () =>
  new ApiKeyEntity(
    'key-id',
    'business-id',
    'secret-hash',
    ['component:read'],
    CREATED,
    null,
    null,
  );

describe('ApiKeyEntity', () => {
  it('exposes granted scopes without allowing callers to mutate them', () => {
    const key = create();
    const scopes = key.scopes as string[];

    scopes.push('component:manage');

    expect(key.hasScope('component:read')).toBe(true);
    expect(key.hasScope('component:manage')).toBe(false);
  });

  it('records last use while active', () => {
    const key = create();

    key.markUsed(USED);

    expect(key.lastUsedAt).toBe(USED);
  });

  it('keeps revocation time fixed and ignores later use', () => {
    const key = create();

    key.revoke(REVOKED);
    key.revoke(USED);
    key.markUsed(USED);

    expect(key.isRevoked).toBe(true);
    expect(key.revokedAt).toBe(REVOKED);
    expect(key.lastUsedAt).toBeNull();
  });
});
