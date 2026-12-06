import { InvalidPhoneNumberError } from '@modules/phone_number/domain/errors/phone-number.errors';
import { E164Number } from '@modules/phone_number/domain/value_objects/e164-number';

describe('E164Number', () => {
  it('keeps a valid number, trimmed', () => {
    expect(new E164Number(' +14155550123 ').value).toBe('+14155550123');
  });

  it('compares by value', () => {
    expect(
      new E164Number('+14155550123').equals(new E164Number('+14155550123')),
    ).toBe(true);
    expect(
      new E164Number('+14155550123').equals(new E164Number('+14155550124')),
    ).toBe(false);
  });

  it.each([
    '14155550123',
    '+04155550123',
    '+1415555',
    '+1234567890123456',
    '+1 415 555 0123',
    '',
  ])('rejects %p', (number) => {
    expect(() => new E164Number(number)).toThrow(InvalidPhoneNumberError);
  });
});
