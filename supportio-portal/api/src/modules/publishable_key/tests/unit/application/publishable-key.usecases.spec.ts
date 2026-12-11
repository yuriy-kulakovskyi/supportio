import { PublishableKeyService } from '@modules/publishable_key/application/services/publishable-key.service';
import { CreatePublishableKeyUseCase } from '@modules/publishable_key/application/usecases/create-publishable-key.usecase';
import { ListPublishableKeysUseCase } from '@modules/publishable_key/application/usecases/list-publishable-keys.usecase';
import { RevokePublishableKeyUseCase } from '@modules/publishable_key/application/usecases/revoke-publishable-key.usecase';
import { UpdatePublishableKeyOriginsUseCase } from '@modules/publishable_key/application/usecases/update-publishable-key-origins.usecase';
import { PUBLISHABLE_KEY_PATTERN } from '@modules/publishable_key/domain/constants/publishable-key.constants';
import {
  InvalidAllowedOriginError,
  PublishableKeyNotFoundError,
  PublishableKeyRevokedError,
} from '@modules/publishable_key/domain/errors/publishable-key.errors';
import { InMemoryPublishableKeyRepository } from '@modules/publishable_key/tests/fakes/in-memory-publishable-key.repository';

const NOW = new Date('2026-12-11T10:00:00.000Z');
const LATER = new Date('2026-12-11T11:00:00.000Z');

describe('publishable key use cases', () => {
  let keys: InMemoryPublishableKeyRepository;
  let create: CreatePublishableKeyUseCase;
  let list: ListPublishableKeysUseCase;
  let update: UpdatePublishableKeyOriginsUseCase;
  let revoke: RevokePublishableKeyUseCase;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
    keys = new InMemoryPublishableKeyRepository();
    const service = new PublishableKeyService(keys);
    create = new CreatePublishableKeyUseCase(service);
    list = new ListPublishableKeysUseCase(service);
    update = new UpdatePublishableKeyOriginsUseCase(service);
    revoke = new RevokePublishableKeyUseCase(service);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('creates an unguessable key for the business’s origins', async () => {
    const first = await create.execute({
      businessId: 'usr_1',
      allowedOrigins: ['https://acme.com'],
    });
    const second = await create.execute({
      businessId: 'usr_1',
      allowedOrigins: ['https://acme.com'],
    });

    expect(first.key).toMatch(PUBLISHABLE_KEY_PATTERN);
    expect(first.key).not.toBe(second.key);
    expect(first.allowedOrigins).toEqual(['https://acme.com']);
    expect(first.createdAt).toEqual(NOW);
    expect(keys.rows.get(first.id)).toBe(first);
  });

  it('refuses an origin that is not a bare https site', async () => {
    await expect(
      create.execute({
        businessId: 'usr_1',
        allowedOrigins: ['https://acme.com/contact'],
      }),
    ).rejects.toThrow(InvalidAllowedOriginError);
    expect(keys.rows.size).toBe(0);
  });

  it('lists only the business’s own keys', async () => {
    const own = await create.execute({
      businessId: 'usr_1',
      allowedOrigins: ['https://acme.com'],
    });
    await create.execute({
      businessId: 'usr_2',
      allowedOrigins: ['https://other.com'],
    });

    expect(await list.execute('usr_1')).toEqual([own]);
  });

  it('changes the origins and keeps the key', async () => {
    const key = await create.execute({
      businessId: 'usr_1',
      allowedOrigins: ['https://acme.com'],
    });

    const updated = await update.execute({
      businessId: 'usr_1',
      keyId: key.id,
      allowedOrigins: ['https://acme.com', 'https://shop.acme.com'],
    });

    expect(updated.key).toBe(key.key);
    expect(updated.allowedOrigins).toEqual([
      'https://acme.com',
      'https://shop.acme.com',
    ]);
  });

  it('revokes a key, which then cannot change', async () => {
    const key = await create.execute({
      businessId: 'usr_1',
      allowedOrigins: ['https://acme.com'],
    });
    jest.setSystemTime(LATER);

    const revoked = await revoke.execute(key.id, 'usr_1');

    expect(revoked.revokedAt).toEqual(LATER);
    await expect(
      update.execute({
        businessId: 'usr_1',
        keyId: key.id,
        allowedOrigins: ['https://acme.com'],
      }),
    ).rejects.toThrow(PublishableKeyRevokedError);
  });

  it('treats another business’s key as missing', async () => {
    const key = await create.execute({
      businessId: 'usr_1',
      allowedOrigins: ['https://acme.com'],
    });

    await expect(revoke.execute(key.id, 'usr_2')).rejects.toThrow(
      PublishableKeyNotFoundError,
    );
    await expect(
      update.execute({
        businessId: 'usr_2',
        keyId: key.id,
        allowedOrigins: ['https://evil.com'],
      }),
    ).rejects.toThrow(PublishableKeyNotFoundError);
    expect(key.isRevoked).toBe(false);
    expect(key.allowedOrigins).toEqual(['https://acme.com']);
  });
});
