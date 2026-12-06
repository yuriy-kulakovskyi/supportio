import { BusinessService } from '@modules/business/application/services/business.service';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import { BusinessNotFoundError } from '@modules/business/domain/errors/business.errors';
import { InMemoryBusinessRepository } from '@modules/business/tests/fakes/in-memory-business.repository';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { TelephonyService } from '@modules/phone_number/application/services/telephony.service';
import { VoiceService } from '@modules/phone_number/application/services/voice.service';
import { RentPhoneNumberUseCase } from '@modules/phone_number/application/usecases/rent-phone-number.usecase';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import {
  InvalidPhoneNumberError,
  PhoneNumberUnavailableError,
} from '@modules/phone_number/domain/errors/phone-number.errors';
import { FakeTelephonyRepository } from '@modules/phone_number/tests/fakes/fake-telephony.repository';
import { FakeVoiceRepository } from '@modules/phone_number/tests/fakes/fake-voice.repository';
import { InMemoryPhoneNumberRepository } from '@modules/phone_number/tests/fakes/in-memory-phone-number.repository';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

const NOW = new Date('2026-12-06T10:00:00Z');
const NUMBER = '+14155550123';

describe('RentPhoneNumberUseCase', () => {
  let businesses: InMemoryBusinessRepository;
  let phoneNumbers: InMemoryPhoneNumberRepository;
  let telephony: FakeTelephonyRepository;
  let voice: FakeVoiceRepository;
  let useCase: RentPhoneNumberUseCase;

  const rent = (number = NUMBER, businessId = 'usr_1') =>
    useCase.execute({ businessId, number });

  // Nothing bought, nothing imported, nothing stored, and the lock is free.
  const expectNothingRented = () => {
    expect(telephony.owned.size).toBe(0);
    expect(voice.imported.size).toBe(0);
    expect(phoneNumbers.rows.size).toBe(0);
    expect(phoneNumbers.locked.size).toBe(0);
  };

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    businesses = new InMemoryBusinessRepository();
    phoneNumbers = new InMemoryPhoneNumberRepository();
    telephony = new FakeTelephonyRepository();
    voice = new FakeVoiceRepository();
    useCase = new RentPhoneNumberUseCase(
      new BusinessService(businesses),
      new PhoneNumberService(phoneNumbers),
      new TelephonyService(telephony),
      new VoiceService(voice),
    );
    await businesses.insertIfAbsent(
      BusinessEntity.create('usr_1', 'owner@acme.com', NOW),
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('buys, imports and stores the number for the business', async () => {
    const rented = await rent(' +14155550123 ');

    expect(rented.businessId).toBe('usr_1');
    expect(rented.number).toBe(NUMBER);
    expect(rented.twilioSid).toBe('PN1');
    expect(rented.vapiPhoneNumberId).toBe('vapi_1');
    expect(rented.rentedAt).toEqual(NOW);
    expect(rented.createdAt).toEqual(NOW);
    expect(rented.releasedAt).toBeNull();
    expect(telephony.owned.get('PN1')).toBe(NUMBER);
    expect(voice.imported.get('vapi_1')).toBe(NUMBER);
    expect(phoneNumbers.rows.get(rented.id)).toBe(rented);
    expect(phoneNumbers.locked.size).toBe(0);
  });

  it('rejects a business that has not been synced before buying anything', async () => {
    await expect(rent(NUMBER, 'usr_unknown')).rejects.toThrow(
      BusinessNotFoundError,
    );
    expectNothingRented();
  });

  it('rejects a number that is not E.164 before buying anything', async () => {
    await expect(rent('4155550123')).rejects.toThrow(InvalidPhoneNumberError);
    expectNothingRented();
  });

  it('refuses a number another rent is buying right now', async () => {
    const otherRent = await phoneNumbers.tryLockNumber(NUMBER);

    await expect(rent()).rejects.toThrow(PhoneNumberUnavailableError);
    expect(telephony.owned.size).toBe(0);

    await otherRent?.release();
  });

  it('refuses a number that is already rented and frees the lock', async () => {
    await phoneNumbers.save(
      PhoneNumberEntity.create(
        {
          id: 'pn_other',
          businessId: 'usr_2',
          number: NUMBER,
          twilioSid: 'PN_OTHER',
          vapiPhoneNumberId: 'vapi_other',
        },
        NOW,
      ),
    );

    await expect(rent()).rejects.toThrow(PhoneNumberUnavailableError);
    expect(telephony.owned.size).toBe(0);
    expect(phoneNumbers.locked.size).toBe(0);
  });

  it('rents a number again once its previous rent was released', async () => {
    const previous = PhoneNumberEntity.create(
      {
        id: 'pn_old',
        businessId: 'usr_2',
        number: NUMBER,
        twilioSid: 'PN_OLD',
        vapiPhoneNumberId: 'vapi_old',
      },
      NOW,
    );
    previous.release(NOW);
    await phoneNumbers.save(previous);

    const rented = await rent();

    expect(rented.number).toBe(NUMBER);
  });

  it('answers 409 when someone outside the platform bought it first', async () => {
    telephony.soldOut.add(NUMBER);

    await expect(rent()).rejects.toThrow(PhoneNumberUnavailableError);
    expectNothingRented();
  });

  it('stores nothing when Twilio is down', async () => {
    telephony.failPurchase = true;

    await expect(rent()).rejects.toThrow(UpstreamUnavailableError);
    expectNothingRented();
  });

  it('releases the Twilio number when the Vapi import fails', async () => {
    voice.failImport = true;

    await expect(rent()).rejects.toThrow('Vapi is down.');
    expect(telephony.released).toEqual(['PN1']);
    expectNothingRented();
  });

  it('removes the number from Vapi and releases it on Twilio when storing fails', async () => {
    jest
      .spyOn(phoneNumbers, 'save')
      .mockRejectedValue(new Error('database down'));

    await expect(rent()).rejects.toThrow('database down');
    expect(voice.removed).toEqual(['vapi_1']);
    expect(telephony.released).toEqual(['PN1']);
    expectNothingRented();
  });

  it('keeps the original error when the cleanup fails too', async () => {
    jest
      .spyOn(phoneNumbers, 'save')
      .mockRejectedValue(new Error('database down'));
    voice.failRemove = true;
    telephony.failRelease = true;

    await expect(rent()).rejects.toThrow('database down');
    expect(phoneNumbers.locked.size).toBe(0);
  });
});
