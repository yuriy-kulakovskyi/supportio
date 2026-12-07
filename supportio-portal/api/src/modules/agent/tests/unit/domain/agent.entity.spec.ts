import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import {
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
});
