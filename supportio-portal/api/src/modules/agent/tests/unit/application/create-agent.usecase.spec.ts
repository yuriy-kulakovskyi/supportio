import { AgentService } from '@modules/agent/application/services/agent.service';
import {
  CreateAgentCommand,
  CreateAgentUseCase,
} from '@modules/agent/application/usecases/create-agent.usecase';
import {
  InvalidAgentPersonaError,
  PhoneNumberTakenError,
} from '@modules/agent/domain/errors/agent.errors';
import { InMemoryAgentRepository } from '@modules/agent/tests/fakes/in-memory-agent.repository';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import {
  PhoneNumberBusyError,
  PhoneNumberNotFoundError,
} from '@modules/phone_number/domain/errors/phone-number.errors';
import { InMemoryPhoneNumberRepository } from '@modules/phone_number/tests/fakes/in-memory-phone-number.repository';

const NOW = new Date('2026-12-07T10:00:00Z');

describe('CreateAgentUseCase', () => {
  let agents: InMemoryAgentRepository;
  let phoneNumbers: InMemoryPhoneNumberRepository;
  let useCase: CreateAgentUseCase;

  const rent = (id: string, number: string, businessId = 'usr_1') =>
    phoneNumbers.save(
      PhoneNumberEntity.create(
        {
          id,
          businessId,
          number,
          twilioSid: `PN_${id}`,
          vapiPhoneNumberId: `vapi_${id}`,
        },
        NOW,
      ),
    );

  const create = (overrides: Partial<CreateAgentCommand> = {}) =>
    useCase.execute({
      businessId: 'usr_1',
      phoneNumberId: 'pn_1',
      name: 'Front desk',
      systemPrompt: 'You answer calls for Acme.',
      ...overrides,
    });

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    agents = new InMemoryAgentRepository();
    phoneNumbers = new InMemoryPhoneNumberRepository();
    useCase = new CreateAgentUseCase(
      new AgentService(agents),
      new PhoneNumberService(phoneNumbers),
    );
    await rent('pn_1', '+14155550001');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('stores a pending agent on the business’s number', async () => {
    const agent = await create({ description: 'Bookings for Acme' });

    expect(agents.rows.get(agent.id)).toBe(agent);
    expect(agent.businessId).toBe('usr_1');
    expect(agent.phoneNumberId).toBe('pn_1');
    expect(agent.persona.description).toBe('Bookings for Acme');
    expect(agent.syncStatus).toBe('pending');
    expect(agent.createdAt).toEqual(NOW);
    expect(agent.updatedAt).toEqual(NOW);
  });

  it('gives every agent its own id', async () => {
    await rent('pn_2', '+14155550002');

    const first = await create();
    const second = await create({ phoneNumberId: 'pn_2' });

    expect(first.id).not.toBe(second.id);
  });

  it('refuses a second agent on the same number', async () => {
    await create();

    await expect(create({ name: 'Another' })).rejects.toThrow(
      PhoneNumberTakenError,
    );
    expect(agents.rows.size).toBe(1);
    // Released on failure too, so the number never stays locked.
    expect(phoneNumbers.locked.size).toBe(0);
  });

  it('refuses while the number is being changed, and stores nothing', async () => {
    phoneNumbers.locked.add('+14155550001');

    await expect(create()).rejects.toThrow(PhoneNumberBusyError);
    expect(agents.rows.size).toBe(0);
  });

  it('releases the number’s lock after a create', async () => {
    await create();

    expect(phoneNumbers.locked.size).toBe(0);
  });

  it('answers 404 for another business’s number', async () => {
    await rent('pn_2', '+14155550002', 'usr_2');

    await expect(create({ phoneNumberId: 'pn_2' })).rejects.toThrow(
      PhoneNumberNotFoundError,
    );
    expect(agents.rows.size).toBe(0);
  });

  it('answers 404 for a released number', async () => {
    const number = await phoneNumbers.findActiveById('pn_1', 'usr_1');
    number!.release(NOW);
    await phoneNumbers.save(number!);

    await expect(create()).rejects.toThrow(PhoneNumberNotFoundError);
  });

  it('stores nothing when the settings are invalid', async () => {
    await expect(create({ systemPrompt: ' ' })).rejects.toThrow(
      InvalidAgentPersonaError,
    );
    expect(agents.rows.size).toBe(0);
  });
});
