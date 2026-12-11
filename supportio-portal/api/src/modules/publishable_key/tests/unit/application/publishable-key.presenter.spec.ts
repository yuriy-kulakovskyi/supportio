import { toPublishableKeyDto } from '@modules/publishable_key/application/handlers/presenters/publishable-key.presenter';
import { PublishableKeyEntity } from '@modules/publishable_key/domain/entities/publishable-key.entity';

describe('toPublishableKeyDto', () => {
  it('returns the key itself, which is public by design', () => {
    const key = PublishableKeyEntity.create(
      {
        id: 'key-id',
        businessId: 'usr_1',
        key: 'pk_live_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        allowedOrigins: ['https://acme.com'],
      },
      new Date('2026-12-11T10:00:00.000Z'),
    );

    expect(toPublishableKeyDto(key)).toEqual({
      id: 'key-id',
      key: 'pk_live_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      allowedOrigins: ['https://acme.com'],
      createdAt: '2026-12-11T10:00:00.000Z',
      lastUsedAt: null,
      revokedAt: null,
    });
  });
});
