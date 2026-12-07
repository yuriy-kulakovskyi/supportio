import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { ListPhoneNumbersUseCase } from '@modules/phone_number/application/usecases/list-phone-numbers.usecase';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import { InMemoryPhoneNumberRepository } from '@modules/phone_number/tests/fakes/in-memory-phone-number.repository';

const rented = (
  id: string,
  businessId: string,
  number: string,
  rentedAt: string,
): PhoneNumberEntity =>
  PhoneNumberEntity.create(
    {
      id,
      businessId,
      number,
      twilioSid: `PN_${id}`,
      vapiPhoneNumberId: `vapi_${id}`,
    },
    new Date(rentedAt),
  );

describe('ListPhoneNumbersUseCase', () => {
  let repository: InMemoryPhoneNumberRepository;
  let useCase: ListPhoneNumbersUseCase;

  beforeEach(() => {
    repository = new InMemoryPhoneNumberRepository();
    useCase = new ListPhoneNumbersUseCase(new PhoneNumberService(repository));
  });

  it('lists the business numbers, newest rent first', async () => {
    await repository.save(
      rented('pn_1', 'usr_1', '+14155550101', '2026-12-01T10:00:00Z'),
    );
    await repository.save(
      rented('pn_2', 'usr_1', '+14155550102', '2026-12-05T10:00:00Z'),
    );

    const numbers = await useCase.execute('usr_1');

    expect(numbers.map((n) => n.phoneNumber.id)).toEqual(['pn_2', 'pn_1']);
  });

  it('shows the agent on each number, and null on a free one', async () => {
    await repository.save(
      rented('pn_1', 'usr_1', '+14155550101', '2026-12-01T10:00:00Z'),
    );
    await repository.save(
      rented('pn_2', 'usr_1', '+14155550102', '2026-12-05T10:00:00Z'),
    );
    repository.agentIds.set('pn_1', 'agent_1');

    const numbers = await useCase.execute('usr_1');

    expect(numbers.map((n) => [n.phoneNumber.id, n.agentId])).toEqual([
      ['pn_2', null],
      ['pn_1', 'agent_1'],
    ]);
  });

  it('shows null on a number whose agent was deleted', async () => {
    await repository.save(
      rented('pn_1', 'usr_1', '+14155550101', '2026-12-01T10:00:00Z'),
    );
    // Deleted agents are not returned by the lookup, so the map has no entry.

    const [listed] = await useCase.execute('usr_1');

    expect(listed.agentId).toBeNull();
  });

  it('leaves out released numbers', async () => {
    const released = rented(
      'pn_1',
      'usr_1',
      '+14155550101',
      '2026-12-01T10:00:00Z',
    );
    released.release(new Date('2026-12-03T10:00:00Z'));
    await repository.save(released);

    await expect(useCase.execute('usr_1')).resolves.toEqual([]);
  });

  it('never lists another business numbers', async () => {
    await repository.save(
      rented('pn_1', 'usr_2', '+14155550101', '2026-12-01T10:00:00Z'),
    );

    await expect(useCase.execute('usr_1')).resolves.toEqual([]);
  });
});
