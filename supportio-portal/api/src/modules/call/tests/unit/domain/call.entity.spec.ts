import { CallEntity } from '@modules/call/domain/entities/call.entity';
import { NewCall } from '@modules/call/domain/interfaces/call.interface';
import { InvalidPhoneNumberError } from '@modules/phone_number/domain/errors/phone-number.errors';

const NOW = new Date('2026-12-09T10:06:00Z');

const newCall = (overrides: Partial<NewCall> = {}): NewCall => ({
  id: '4f8a2c6e-1b3d-4e5f-8a9b-0c1d2e3f4a5b',
  businessId: 'usr_1',
  agentId: '9e2b7f40-6a1c-4d8e-b3f5-2a7c9d0e1b64',
  vapiCallId: 'c3a1e2d4-5b6f-4a7b-8c9d-0e1f2a3b4c5d',
  callerNumber: '+380509998877',
  callerName: 'Olena',
  calledAt: new Date('2026-12-09T10:05:14.204Z'),
  startedAt: new Date('2026-12-09T10:00:02.118Z'),
  endedAt: new Date('2026-12-09T10:05:14.204Z'),
  summary: 'Moved the cleaning to Friday.',
  transcript: 'AI: Hello',
  transcriptTruncated: false,
  ...overrides,
});

describe('CallEntity', () => {
  it('is created with the time it was stored', () => {
    const call = CallEntity.create(newCall(), NOW);

    expect(call.createdAt).toBe(NOW);
    expect(call.callerNumber.value).toBe('+380509998877');
  });

  it('derives the duration from its times', () => {
    expect(CallEntity.create(newCall(), NOW).durationSeconds).toBe(312.086);
  });

  it('has no duration when a time is missing', () => {
    const call = CallEntity.create(newCall({ startedAt: null }), NOW);

    expect(call.durationSeconds).toBeNull();
  });

  it('refuses a number that is not E.164', () => {
    expect(() =>
      CallEntity.create(newCall({ callerNumber: '0509998877' }), NOW),
    ).toThrow(InvalidPhoneNumberError);
  });
});
