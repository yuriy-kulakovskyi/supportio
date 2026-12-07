import {
  InvalidAgentPersonaError,
  InvalidCallSettingsError,
} from '@modules/agent/domain/errors/agent.errors';
import {
  AgentPersona,
  AgentPersonaData,
} from '@modules/agent/domain/value_objects/agent-persona';
import {
  CallSettings,
  CallSettingsData,
} from '@modules/agent/domain/value_objects/call-settings';

const persona = (overrides: Partial<AgentPersonaData> = {}) =>
  new AgentPersona({
    name: 'Front desk',
    systemPrompt: 'You answer calls for Acme.',
    ...overrides,
  });

const settings = (overrides: Partial<CallSettingsData> = {}) =>
  new CallSettings({
    voice: 'vapi:Elliot',
    language: 'en',
    maxCallDuration: 600,
    ...overrides,
  });

describe('AgentPersona', () => {
  it('trims every text', () => {
    const p = persona({
      name: '  Front desk ',
      systemPrompt: ' Be kind. ',
      description: ' Bookings ',
      greeting: ' Hi! ',
    });

    expect(p.name).toBe('Front desk');
    expect(p.systemPrompt).toBe('Be kind.');
    expect(p.description).toBe('Bookings');
    expect(p.greeting).toBe('Hi!');
  });

  it.each([undefined, null, '', '   '])(
    'treats %p description and greeting as absent',
    (value) => {
      const p = persona({ description: value, greeting: value });

      expect(p.description).toBeNull();
      expect(p.greeting).toBeNull();
    },
  );

  it.each(['A', 'x'.repeat(41)])('rejects the name %p', (name) => {
    expect(() => persona({ name })).toThrow(InvalidAgentPersonaError);
  });

  it('accepts a name at both length limits', () => {
    expect(persona({ name: 'AB' }).name).toBe('AB');
    expect(persona({ name: 'x'.repeat(40) }).name).toHaveLength(40);
  });

  it.each(['', '   ', 'x'.repeat(20_001)])(
    'rejects the system prompt %#',
    (systemPrompt) => {
      expect(() => persona({ systemPrompt })).toThrow(InvalidAgentPersonaError);
    },
  );

  it('accepts a system prompt of 20,000 characters', () => {
    expect(
      persona({ systemPrompt: 'x'.repeat(20_000) }).systemPrompt,
    ).toHaveLength(20_000);
  });

  it('rejects a description or greeting over 1,000 characters', () => {
    const long = 'x'.repeat(1_001);

    expect(() => persona({ description: long })).toThrow(
      InvalidAgentPersonaError,
    );
    expect(() => persona({ greeting: long })).toThrow(InvalidAgentPersonaError);
  });
});

describe('CallSettings', () => {
  it('keeps valid settings', () => {
    const s = settings({
      voice: 'vapi:Lily',
      language: 'uk',
      maxCallDuration: 60,
    });

    expect(s.voice).toBe('vapi:Lily');
    expect(s.language).toBe('uk');
    expect(s.maxCallDuration).toBe(60);
  });

  it.each(['vapi:Nobody', 'Elliot', ''])('rejects the voice %p', (voice) => {
    expect(() => settings({ voice })).toThrow(InvalidCallSettingsError);
  });

  it.each(['de', 'EN', ''])('rejects the language %p', (language) => {
    expect(() => settings({ language })).toThrow(InvalidCallSettingsError);
  });

  it.each([59, 3_601, 600.5, Number.NaN])(
    'rejects a max call duration of %p',
    (maxCallDuration) => {
      expect(() => settings({ maxCallDuration })).toThrow(
        InvalidCallSettingsError,
      );
    },
  );

  it('accepts the upper duration limit', () => {
    expect(settings({ maxCallDuration: 3_600 }).maxCallDuration).toBe(3_600);
  });
});
