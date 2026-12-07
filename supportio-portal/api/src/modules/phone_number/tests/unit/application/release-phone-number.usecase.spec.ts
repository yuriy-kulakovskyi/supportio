import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { TelephonyService } from '@modules/phone_number/application/services/telephony.service';
import { VoiceService } from '@modules/phone_number/application/services/voice.service';
import { ReleasePhoneNumberUseCase } from '@modules/phone_number/application/usecases/release-phone-number.usecase';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import {
  PhoneNumberBusyError,
  PhoneNumberHasAgentError,
  PhoneNumberNotFoundError,
} from '@modules/phone_number/domain/errors/phone-number.errors';
import { FakeTelephonyRepository } from '@modules/phone_number/tests/fakes/fake-telephony.repository';
import { FakeVoiceRepository } from '@modules/phone_number/tests/fakes/fake-voice.repository';
import { InMemoryPhoneNumberRepository } from '@modules/phone_number/tests/fakes/in-memory-phone-number.repository';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

const RENTED_AT = new Date('2026-12-01T10:00:00Z');
const NOW = new Date('2026-12-06T10:00:00Z');

describe('ReleasePhoneNumberUseCase', () => {
  let phoneNumbers: InMemoryPhoneNumberRepository;
  let telephony: FakeTelephonyRepository;
  let voice: FakeVoiceRepository;
  let useCase: ReleasePhoneNumberUseCase;
  let rented: PhoneNumberEntity;

  const release = (phoneNumberId = 'pn_1', businessId = 'usr_1') =>
    useCase.execute({ businessId, phoneNumberId });

  const stored = () => phoneNumbers.rows.get('pn_1');

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    phoneNumbers = new InMemoryPhoneNumberRepository();
    telephony = new FakeTelephonyRepository();
    voice = new FakeVoiceRepository();
    useCase = new ReleasePhoneNumberUseCase(
      new PhoneNumberService(phoneNumbers),
      new TelephonyService(telephony),
      new VoiceService(voice),
    );
    rented = PhoneNumberEntity.create(
      {
        id: 'pn_1',
        businessId: 'usr_1',
        number: '+14155550123',
        twilioSid: 'PN1',
        vapiPhoneNumberId: 'vapi_1',
      },
      RENTED_AT,
    );
    await phoneNumbers.save(rented);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('removes the number from Vapi, releases it on Twilio and keeps the row', async () => {
    await release();

    expect(voice.removed).toEqual(['vapi_1']);
    expect(telephony.released).toEqual(['PN1']);
    expect(stored()?.releasedAt).toEqual(NOW);
    expect(stored()?.rentedAt).toEqual(RENTED_AT);
    await expect(phoneNumbers.findActiveByBusiness('usr_1')).resolves.toEqual(
      [],
    );
  });

  it.each([
    ['an unknown number', 'pn_unknown', 'usr_1'],
    ['another business number', 'pn_1', 'usr_2'],
  ])('answers 404 for %s and touches nothing', async (_, id, businessId) => {
    await expect(release(id, businessId)).rejects.toThrow(
      PhoneNumberNotFoundError,
    );
    expect(voice.removed).toEqual([]);
    expect(telephony.released).toEqual([]);
    expect(stored()?.releasedAt).toBeNull();
  });

  it('answers 409 while the number is being changed, and touches nothing', async () => {
    phoneNumbers.locked.add('+14155550123');

    await expect(release()).rejects.toThrow(PhoneNumberBusyError);
    expect(voice.removed).toEqual([]);
    expect(telephony.released).toEqual([]);
    expect(stored()?.releasedAt).toBeNull();
  });

  it('releases the lock after a release, and after a failed one', async () => {
    voice.failRemove = true;
    await expect(release()).rejects.toThrow(UpstreamUnavailableError);
    expect(phoneNumbers.locked.size).toBe(0);

    voice.failRemove = false;
    await release();
    expect(phoneNumbers.locked.size).toBe(0);
  });

  it('answers 409 for a number with an agent and touches nothing', async () => {
    phoneNumbers.agentIds.set('pn_1', 'agent_1');

    await expect(release()).rejects.toThrow(PhoneNumberHasAgentError);
    expect(voice.removed).toEqual([]);
    expect(telephony.released).toEqual([]);
    expect(stored()?.releasedAt).toBeNull();
  });

  it('releases a number whose agent was deleted', async () => {
    // Deleted agents are not returned by the lookup, so another number's
    // live agent is all the map holds.
    phoneNumbers.agentIds.set('pn_other', 'agent_1');

    await release();

    expect(stored()?.releasedAt).toEqual(NOW);
  });

  it('answers 404 for a number already released', async () => {
    await release();

    await expect(release()).rejects.toThrow(PhoneNumberNotFoundError);
    expect(telephony.released).toEqual(['PN1']);
  });

  it('keeps the number active when Vapi fails', async () => {
    voice.failRemove = true;

    await expect(release()).rejects.toThrow(UpstreamUnavailableError);
    expect(telephony.released).toEqual([]);
    expect(stored()?.releasedAt).toBeNull();
  });

  it('keeps the number active when Twilio fails, and a retry finishes the release', async () => {
    telephony.failRelease = true;

    await expect(release()).rejects.toThrow(UpstreamUnavailableError);
    expect(voice.removed).toEqual(['vapi_1']);
    expect(stored()?.releasedAt).toBeNull();

    telephony.failRelease = false;
    await release();

    expect(telephony.released).toEqual(['PN1']);
    expect(stored()?.releasedAt).toEqual(NOW);
  });
});
