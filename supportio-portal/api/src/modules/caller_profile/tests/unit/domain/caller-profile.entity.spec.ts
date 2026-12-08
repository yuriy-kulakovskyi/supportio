import { NAME_MAX_LENGTH } from '@modules/caller_profile/domain/constants/caller-profile.constants';
import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import {
  CallerProfileDeletedError,
  InvalidCallerNameError,
} from '@modules/caller_profile/domain/errors/caller-profile.errors';
import { NewCallerProfile } from '@modules/caller_profile/domain/interfaces/caller-profile.interface';
import { CallerName } from '@modules/caller_profile/domain/value_objects/caller-name';
import { InvalidPhoneNumberError } from '@modules/phone_number/domain/errors/phone-number.errors';

const FIRST_CALL = new Date('2026-12-08T09:00:00Z');
const NOW = new Date('2026-12-08T10:00:00Z');
const LATER = new Date('2026-12-08T11:00:00Z');

const create = (overrides: Partial<NewCallerProfile> = {}) =>
  CallerProfileEntity.create(
    {
      id: 'cp_1',
      businessId: 'usr_1',
      phoneNumber: '+14155550123',
      name: 'Anna',
      calledAt: FIRST_CALL,
      ...overrides,
    },
    NOW,
  );

describe('CallerName', () => {
  it('trims the name', () => {
    expect(new CallerName('  Anna  ').value).toBe('Anna');
  });

  it('cuts an overlong name instead of refusing it', () => {
    const name = new CallerName('a'.repeat(NAME_MAX_LENGTH + 20));

    expect(name.value).toHaveLength(NAME_MAX_LENGTH);
  });

  it('refuses a blank name', () => {
    expect(() => new CallerName('   ')).toThrow(InvalidCallerNameError);
  });
});

describe('CallerProfileEntity', () => {
  it('is created from the first call', () => {
    const profile = create();

    expect(profile.businessId).toBe('usr_1');
    expect(profile.getPhoneNumber()).toBe('+14155550123');
    expect(profile.getName()).toBe('Anna');
    expect(profile.callsCount).toBe(1);
    expect(profile.lastCallAt).toBe(FIRST_CALL);
    expect(profile.createdAt).toBe(NOW);
    expect(profile.updatedAt).toBe(NOW);
    expect(profile.deletedAt).toBeNull();
  });

  it('treats a blank name as no name', () => {
    expect(create({ name: '  ' }).getName()).toBeNull();
  });

  it('refuses a number that is not E.164', () => {
    expect(() => create({ phoneNumber: '0501234567' })).toThrow(
      InvalidPhoneNumberError,
    );
  });

  it('counts a repeat call and moves lastCallAt forward', () => {
    const profile = create();

    profile.recordCall(LATER, 'Anna K.', LATER);

    expect(profile.callsCount).toBe(2);
    expect(profile.lastCallAt).toBe(LATER);
    expect(profile.getName()).toBe('Anna K.');
    expect(profile.updatedAt).toBe(LATER);
  });

  it('counts an older call without moving lastCallAt back', () => {
    const profile = create({ calledAt: LATER });

    profile.recordCall(FIRST_CALL, null, NOW);

    expect(profile.callsCount).toBe(2);
    expect(profile.lastCallAt).toBe(LATER);
  });

  it('keeps the known name when a call brings none', () => {
    const profile = create();

    profile.recordCall(LATER, null, LATER);
    profile.recordCall(LATER, '  ', LATER);

    expect(profile.getName()).toBe('Anna');
  });

  it('lets the business clear the name', () => {
    const profile = create();

    profile.updateName(null, LATER);

    expect(profile.getName()).toBeNull();
    expect(profile.updatedAt).toBe(LATER);
  });

  it('is soft deleted, moving updatedAt', () => {
    const profile = create();

    profile.delete(LATER);

    expect(profile.isDeleted).toBe(true);
    expect(profile.deletedAt).toBe(LATER);
    expect(profile.updatedAt).toBe(LATER);
  });

  it('refuses any change once deleted', () => {
    const profile = create();
    profile.delete(LATER);

    expect(() => profile.delete(LATER)).toThrow(CallerProfileDeletedError);
    expect(() => profile.recordCall(LATER, null, LATER)).toThrow(
      CallerProfileDeletedError,
    );
    expect(() => profile.updateName('Anna', LATER)).toThrow(
      CallerProfileDeletedError,
    );
  });
});
