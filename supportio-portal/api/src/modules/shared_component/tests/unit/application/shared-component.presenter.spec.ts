import { toSharedComponentDto } from '@modules/shared_component/application/handlers/presenters/shared-component.presenter';
import { SharedComponentEntity } from '@modules/shared_component/domain/entities/shared-component.entity';

describe('toSharedComponentDto', () => {
  it('returns the public id and settings, never a phone number', () => {
    const component = SharedComponentEntity.create(
      {
        id: 'component-id',
        businessId: 'usr_1',
        publicId: 'cmp_AAAAAAAAAAAAAAAAAAAAAA',
        phoneNumberId: 'pn_1',
        label: 'Call support',
      },
      new Date('2026-12-10T10:00:00.000Z'),
    );

    expect(toSharedComponentDto(component)).toEqual({
      id: 'component-id',
      publicId: 'cmp_AAAAAAAAAAAAAAAAAAAAAA',
      phoneNumberId: 'pn_1',
      label: 'Call support',
      createdAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-10T10:00:00.000Z',
      revokedAt: null,
    });
  });
});
