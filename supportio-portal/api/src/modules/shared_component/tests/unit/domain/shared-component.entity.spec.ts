import { SharedComponentEntity } from '@modules/shared_component/domain/entities/shared-component.entity';
import {
  InvalidComponentLabelError,
  InvalidComponentPublicIdError,
  SharedComponentRevokedError,
} from '@modules/shared_component/domain/errors/shared-component.errors';

const CREATED_AT = new Date('2026-12-01T10:00:00.000Z');
const UPDATED_AT = new Date('2026-12-02T10:00:00.000Z');
const PUBLIC_ID = 'cmp_AAAAAAAAAAAAAAAAAAAAAA';

function component(label?: string | null): SharedComponentEntity {
  return SharedComponentEntity.create(
    {
      id: 'component-id',
      businessId: 'business-id',
      publicId: PUBLIC_ID,
      phoneNumberId: 'number-1',
      label,
    },
    CREATED_AT,
  );
}

describe('SharedComponentEntity', () => {
  it('is created live with a trimmed label', () => {
    const created = component('  Call support  ');

    expect(created.publicId).toBe(PUBLIC_ID);
    expect(created.label).toBe('Call support');
    expect(created.createdAt).toEqual(CREATED_AT);
    expect(created.updatedAt).toEqual(CREATED_AT);
    expect(created.isRevoked).toBe(false);
  });

  it.each([undefined, null, '   '])('has no label for %p', (label) => {
    expect(component(label).label).toBeNull();
  });

  it('rejects a label over 40 characters', () => {
    expect(() => component('x'.repeat(41))).toThrow(InvalidComponentLabelError);
  });

  it.each(['', 'cmp_short', 'key_AAAAAAAAAAAAAAAAAAAAAA', `${PUBLIC_ID}A`])(
    'rejects the malformed public id %p',
    (publicId) => {
      expect(() =>
        SharedComponentEntity.create(
          {
            id: 'component-id',
            businessId: 'business-id',
            publicId,
            phoneNumberId: 'number-1',
          },
          CREATED_AT,
        ),
      ).toThrow(InvalidComponentPublicIdError);
    },
  );

  it('updates only the given fields and keeps its creation time', () => {
    const updated = component('Call support');

    updated.update({ phoneNumberId: 'number-2' }, UPDATED_AT);

    expect(updated.phoneNumberId).toBe('number-2');
    expect(updated.label).toBe('Call support');
    expect(updated.createdAt).toEqual(CREATED_AT);
    expect(updated.updatedAt).toEqual(UPDATED_AT);

    updated.update({ label: null }, UPDATED_AT);
    expect(updated.label).toBeNull();
  });

  it('is revoked once and then refuses changes', () => {
    const revoked = component();

    revoked.revoke(UPDATED_AT);

    expect(revoked.revokedAt).toEqual(UPDATED_AT);
    expect(() => revoked.revoke(UPDATED_AT)).toThrow(
      SharedComponentRevokedError,
    );
    expect(() => revoked.update({ label: 'New' }, UPDATED_AT)).toThrow(
      SharedComponentRevokedError,
    );
  });
});
