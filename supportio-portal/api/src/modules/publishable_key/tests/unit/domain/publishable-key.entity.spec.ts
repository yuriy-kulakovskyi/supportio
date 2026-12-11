import { PublishableKeyEntity } from '@modules/publishable_key/domain/entities/publishable-key.entity';
import {
  InvalidAllowedOriginError,
  InvalidAllowedOriginsError,
  PublishableKeyRevokedError,
} from '@modules/publishable_key/domain/errors/publishable-key.errors';
import { AllowedOrigin } from '@modules/publishable_key/domain/value_objects/allowed-origin';

const CREATED_AT = new Date('2026-12-11T10:00:00.000Z');
const LATER = new Date('2026-12-11T11:00:00.000Z');

const key = (allowedOrigins: string[] = ['https://acme.com']) =>
  PublishableKeyEntity.create(
    {
      id: 'key-id',
      businessId: 'usr_1',
      key: 'pk_live_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      allowedOrigins,
    },
    CREATED_AT,
  );

describe('AllowedOrigin', () => {
  it.each([
    ['https://acme.com', 'https://acme.com'],
    ['  HTTPS://Acme.com/ ', 'https://acme.com'],
    ['https://shop.acme.com:8443', 'https://shop.acme.com:8443'],
    ['http://localhost:3000', 'http://localhost:3000'],
    ['http://127.0.0.1:5173', 'http://127.0.0.1:5173'],
  ])('accepts %p as %p', (input, origin) => {
    expect(new AllowedOrigin(input).value).toBe(origin);
  });

  it.each([
    'acme.com',
    'http://acme.com',
    'https://acme.com/contact',
    'https://acme.com?ref=1',
    'https://*.acme.com',
    'https://user:pass@acme.com',
    'ftp://acme.com',
    '',
  ])('rejects %p', (input) => {
    expect(() => new AllowedOrigin(input)).toThrow(InvalidAllowedOriginError);
  });
});

describe('PublishableKeyEntity', () => {
  it('is created live with its origins, de-duplicated', () => {
    const created = key(['https://acme.com', 'https://acme.com/']);

    expect(created.allowedOrigins).toEqual(['https://acme.com']);
    expect(created.createdAt).toEqual(CREATED_AT);
    expect(created.isRevoked).toBe(false);
    expect(created.lastUsedAt).toBeNull();
  });

  it('allows only an exact origin match', () => {
    const created = key(['https://acme.com', 'http://localhost:3000']);

    expect(created.allows('https://acme.com')).toBe(true);
    expect(created.allows('http://localhost:3000')).toBe(true);
    expect(created.allows('https://evil.com')).toBe(false);
    expect(created.allows('https://shop.acme.com')).toBe(false);
    expect(created.allows('http://acme.com')).toBe(false);
    expect(created.allows(null)).toBe(false);
  });

  it('needs between 1 and 10 origins', () => {
    expect(() => key([])).toThrow(InvalidAllowedOriginsError);
    expect(() =>
      key(Array.from({ length: 11 }, (_, i) => `https://site${i}.com`)),
    ).toThrow(InvalidAllowedOriginsError);
  });

  it('replaces its origins, but not once revoked', () => {
    const changed = key();

    changed.updateOrigins(['https://new.acme.com']);
    expect(changed.allowedOrigins).toEqual(['https://new.acme.com']);

    changed.revoke(LATER);
    expect(() => changed.updateOrigins(['https://acme.com'])).toThrow(
      PublishableKeyRevokedError,
    );
  });

  it('records use while live, and keeps its first revocation', () => {
    const used = key();

    used.markUsed(LATER);
    expect(used.lastUsedAt).toEqual(LATER);

    used.revoke(LATER);
    used.revoke(new Date('2026-12-12T00:00:00.000Z'));
    used.markUsed(new Date('2026-12-12T00:00:00.000Z'));
    expect(used.revokedAt).toEqual(LATER);
    expect(used.lastUsedAt).toEqual(LATER);
  });
});
