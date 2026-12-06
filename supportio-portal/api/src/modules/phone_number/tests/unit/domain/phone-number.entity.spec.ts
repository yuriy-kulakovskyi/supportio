import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import {
  InvalidPhoneNumberError,
  PhoneNumberAlreadyReleasedError,
} from '@modules/phone_number/domain/errors/phone-number.errors';

const NOW = new Date('2026-12-06T10:00:00Z');
const LATER = new Date('2026-12-20T10:00:00Z');

const rent = (number = '+14155550123') =>
  PhoneNumberEntity.create(
    {
      id: 'pn_1',
      businessId: 'usr_1',
      number,
      twilioSid: 'PN123',
      vapiPhoneNumberId: 'vapi_1',
    },
    NOW,
  );

describe('PhoneNumberEntity', () => {
  it('is created rented, with rentedAt and createdAt set to now', () => {
    const phoneNumber = rent();

    expect(phoneNumber.number).toBe('+14155550123');
    expect(phoneNumber.businessId).toBe('usr_1');
    expect(phoneNumber.rentedAt).toBe(NOW);
    expect(phoneNumber.createdAt).toBe(NOW);
    expect(phoneNumber.releasedAt).toBeNull();
    expect(phoneNumber.isReleased).toBe(false);
  });

  it('rejects a number that is not E.164', () => {
    expect(() => rent('4155550123')).toThrow(InvalidPhoneNumberError);
  });

  it('is released once and keeps its original dates', () => {
    const phoneNumber = rent();

    phoneNumber.release(LATER);

    expect(phoneNumber.releasedAt).toBe(LATER);
    expect(phoneNumber.isReleased).toBe(true);
    expect(phoneNumber.rentedAt).toBe(NOW);
    expect(phoneNumber.createdAt).toBe(NOW);
  });

  it('refuses a second release and keeps the first date', () => {
    const phoneNumber = rent();
    phoneNumber.release(LATER);

    expect(() => phoneNumber.release(new Date())).toThrow(
      PhoneNumberAlreadyReleasedError,
    );
    expect(phoneNumber.releasedAt).toBe(LATER);
  });
});
