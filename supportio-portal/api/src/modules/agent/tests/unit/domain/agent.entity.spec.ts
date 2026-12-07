import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import {
  AgentAlreadyDeletedError,
  InvalidAgentPersonaError,
  InvalidCallSettingsError,
} from '@modules/agent/domain/errors/agent.errors';
import { NewAgent } from '@modules/agent/domain/interfaces/agent.interface';

const NOW = new Date('2026-12-07T10:00:00Z');

const create = (overrides: Partial<NewAgent> = {}) =>
  AgentEntity.create(
    {
      id: 'agent_1',
      businessId: 'usr_1',
      phoneNumberId: 'pn_1',
      name: 'Front desk',
      systemPrompt: 'You answer calls for Acme.',
      ...overrides,
    },
    NOW,
  );

describe('AgentEntity', () => {
  it('is created active and pending, with both dates set to now', () => {
    const agent = create();

    expect(agent.businessId).toBe('usr_1');
    expect(agent.phoneNumberId).toBe('pn_1');
    expect(agent.isActive).toBe(true);
    expect(agent.syncStatus).toBe('pending');
    expect(agent.vapiAssistantId).toBeNull();
    expect(agent.createdAt).toBe(NOW);
    expect(agent.updatedAt).toBe(NOW);
    expect(agent.deletedAt).toBeNull();
  });

  it('applies the default call settings', () => {
    const { callSettings } = create();

    expect(callSettings.voice).toBe('vapi:Elliot');
    expect(callSettings.language).toBe('en');
    expect(callSettings.maxCallDuration).toBe(600);
  });

  it('keeps the given persona and call settings', () => {
    const agent = create({
      description: 'Bookings for Acme dental clinic',
      greeting: 'Hi, Acme here.',
      voice: 'vapi:Lily',
      language: 'uk',
      maxCallDuration: 300,
    });

    expect(agent.persona.name).toBe('Front desk');
    expect(agent.persona.description).toBe('Bookings for Acme dental clinic');
    expect(agent.persona.greeting).toBe('Hi, Acme here.');
    expect(agent.callSettings.voice).toBe('vapi:Lily');
    expect(agent.callSettings.language).toBe('uk');
    expect(agent.callSettings.maxCallDuration).toBe(300);
  });

  it('rejects an invalid persona', () => {
    expect(() => create({ name: ' ' })).toThrow(InvalidAgentPersonaError);
  });

  it('rejects invalid call settings', () => {
    expect(() => create({ voice: 'vapi:Nobody' })).toThrow(
      InvalidCallSettingsError,
    );
  });

  describe('sync', () => {
    it('keeps the assistant id and is synced, without moving updatedAt', () => {
      const agent = create();

      agent.linkAssistant('asst_1');
      agent.markSynced();

      expect(agent.vapiAssistantId).toBe('asst_1');
      expect(agent.syncStatus).toBe('synced');
      expect(agent.updatedAt).toBe(NOW);
    });

    it('moves updatedAt when its secret is rotated, and nothing else', () => {
      const agent = create();
      agent.linkAssistant('asst_1');
      agent.markSynced();
      const later = new Date('2026-12-08T10:00:00Z');

      agent.secretRotated(later);

      expect(agent.updatedAt).toBe(later);
      expect(agent.createdAt).toBe(NOW);
      expect(agent.syncStatus).toBe('synced');
    });

    it('can be marked failed and keeps its assistant', () => {
      const agent = create();
      agent.linkAssistant('asst_1');

      agent.markFailed();

      expect(agent.syncStatus).toBe('failed');
      expect(agent.vapiAssistantId).toBe('asst_1');
      expect(agent.updatedAt).toBe(NOW);
    });
  });

  describe('update', () => {
    const LATER = new Date('2026-12-08T10:00:00Z');

    it('changes only the given fields and keeps createdAt', () => {
      const agent = create({ description: 'Bookings', greeting: 'Hi!' });

      agent.update({ name: 'Reception', maxCallDuration: 300 }, LATER);

      expect(agent.persona.name).toBe('Reception');
      expect(agent.persona.systemPrompt).toBe('You answer calls for Acme.');
      expect(agent.persona.description).toBe('Bookings');
      expect(agent.persona.greeting).toBe('Hi!');
      expect(agent.callSettings.maxCallDuration).toBe(300);
      expect(agent.callSettings.voice).toBe('vapi:Elliot');
      expect(agent.phoneNumberId).toBe('pn_1');
      expect(agent.createdAt).toBe(NOW);
      expect(agent.updatedAt).toBe(LATER);
    });

    it('clears an optional text with null', () => {
      const agent = create({ description: 'Bookings', greeting: 'Hi!' });

      agent.update({ description: null }, LATER);

      expect(agent.persona.description).toBeNull();
      expect(agent.persona.greeting).toBe('Hi!');
    });

    it('moves the agent to another number', () => {
      const agent = create();

      agent.update({ phoneNumberId: 'pn_2' }, LATER);

      expect(agent.phoneNumberId).toBe('pn_2');
    });

    it('is pending again after a synced agent changes', () => {
      const synced = create();
      const agent = new AgentEntity(
        synced.id,
        synced.businessId,
        synced.phoneNumberId,
        synced.persona,
        synced.callSettings,
        true,
        'asst_1',
        'synced',
        NOW,
        NOW,
        null,
      );

      agent.update({ greeting: 'Hello' }, LATER);

      expect(agent.syncStatus).toBe('pending');
      expect(agent.vapiAssistantId).toBe('asst_1');
    });

    it('changes nothing when a change breaks a rule', () => {
      const agent = create();

      expect(() =>
        agent.update({ name: 'Reception', language: 'de' }, LATER),
      ).toThrow(InvalidCallSettingsError);
      expect(agent.persona.name).toBe('Front desk');
      expect(agent.updatedAt).toBe(NOW);
    });
  });

  describe('delete', () => {
    const LATER = new Date('2026-12-09T10:00:00Z');

    it('sets deletedAt and updatedAt, and keeps the rest', () => {
      const agent = create();

      agent.delete(LATER);

      expect(agent.deletedAt).toBe(LATER);
      expect(agent.updatedAt).toBe(LATER);
      expect(agent.createdAt).toBe(NOW);
      expect(agent.phoneNumberId).toBe('pn_1');
    });

    it('happens once and keeps the first date', () => {
      const agent = create();
      agent.delete(LATER);

      expect(() => agent.delete(new Date())).toThrow(AgentAlreadyDeletedError);
      expect(agent.deletedAt).toBe(LATER);
    });
  });
});
