import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import { PhoneNumberNotFoundError } from '@modules/phone_number/domain/errors/phone-number.errors';
import { InMemoryPhoneNumberRepository } from '@modules/phone_number/tests/fakes/in-memory-phone-number.repository';
import { SharedComponentService } from '@modules/shared_component/application/services/shared-component.service';
import { CreateSharedComponentUseCase } from '@modules/shared_component/application/usecases/create-shared-component.usecase';
import { GetSharedComponentUseCase } from '@modules/shared_component/application/usecases/get-shared-component.usecase';
import { ListSharedComponentsUseCase } from '@modules/shared_component/application/usecases/list-shared-components.usecase';
import { RevokeSharedComponentUseCase } from '@modules/shared_component/application/usecases/revoke-shared-component.usecase';
import { UpdateSharedComponentUseCase } from '@modules/shared_component/application/usecases/update-shared-component.usecase';
import { PUBLIC_ID_PATTERN } from '@modules/shared_component/domain/constants/shared-component.constants';
import { SharedComponentNotFoundError } from '@modules/shared_component/domain/errors/shared-component.errors';
import { InMemorySharedComponentRepository } from '@modules/shared_component/tests/fakes/in-memory-shared-component.repository';

const BUSINESS = 'usr_1';
const OTHER_BUSINESS = 'usr_2';
const NOW = new Date('2026-12-10T10:00:00.000Z');
const LATER = new Date('2026-12-10T11:00:00.000Z');

describe('shared component use cases', () => {
  let components: InMemorySharedComponentRepository;
  let phoneNumbers: InMemoryPhoneNumberRepository;
  let create: CreateSharedComponentUseCase;
  let list: ListSharedComponentsUseCase;
  let get: GetSharedComponentUseCase;
  let update: UpdateSharedComponentUseCase;
  let revoke: RevokeSharedComponentUseCase;

  const rent = async (id: string, number: string, businessId = BUSINESS) => {
    const phoneNumber = PhoneNumberEntity.create(
      {
        id,
        businessId,
        number,
        twilioSid: `PN_${id}`,
        vapiPhoneNumberId: `vapi_${id}`,
      },
      NOW,
    );
    await phoneNumbers.save(phoneNumber);
    return phoneNumber;
  };

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    components = new InMemorySharedComponentRepository();
    phoneNumbers = new InMemoryPhoneNumberRepository();
    const service = new SharedComponentService(components);
    const numbers = new PhoneNumberService(phoneNumbers);
    create = new CreateSharedComponentUseCase(service, numbers);
    list = new ListSharedComponentsUseCase(service);
    get = new GetSharedComponentUseCase(service);
    update = new UpdateSharedComponentUseCase(service, numbers);
    revoke = new RevokeSharedComponentUseCase(service);

    await rent('pn_1', '+14155550001');
    await rent('pn_2', '+14155550002');
    await rent('pn_foreign', '+14155550003', OTHER_BUSINESS);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('creates a component on the business’s active number', async () => {
    const component = await create.execute({
      businessId: BUSINESS,
      phoneNumberId: 'pn_1',
      label: 'Call support',
    });

    expect(components.rows.get(component.id)).toBe(component);
    expect(component.publicId).toMatch(PUBLIC_ID_PATTERN);
    expect(component.phoneNumberId).toBe('pn_1');
    expect(component.label).toBe('Call support');
    expect(component.createdAt).toEqual(NOW);
  });

  it('gives every component its own public id', async () => {
    const first = await create.execute({
      businessId: BUSINESS,
      phoneNumberId: 'pn_1',
    });
    const second = await create.execute({
      businessId: BUSINESS,
      phoneNumberId: 'pn_1',
    });

    expect(first.publicId).not.toBe(second.publicId);
  });

  it('refuses another business’s or a released number', async () => {
    const released = await rent('pn_released', '+14155550004');
    released.release(NOW);

    for (const phoneNumberId of ['pn_foreign', 'pn_released', 'pn_unknown']) {
      await expect(
        create.execute({ businessId: BUSINESS, phoneNumberId }),
      ).rejects.toThrow(PhoneNumberNotFoundError);
    }
    expect(components.rows.size).toBe(0);
  });

  it('lists and gets only the business’s live components', async () => {
    const own = await create.execute({
      businessId: BUSINESS,
      phoneNumberId: 'pn_1',
    });
    await create.execute({
      businessId: OTHER_BUSINESS,
      phoneNumberId: 'pn_foreign',
    });

    expect(await list.execute(BUSINESS)).toEqual([own]);
    await expect(
      get.execute({ businessId: BUSINESS, componentId: own.id }),
    ).resolves.toBe(own);
    await expect(
      get.execute({ businessId: OTHER_BUSINESS, componentId: own.id }),
    ).rejects.toThrow(SharedComponentNotFoundError);
  });

  it('moves a component to another of the business’s numbers', async () => {
    const component = await create.execute({
      businessId: BUSINESS,
      phoneNumberId: 'pn_1',
      label: 'Call support',
    });
    jest.setSystemTime(LATER);

    const updated = await update.execute({
      businessId: BUSINESS,
      componentId: component.id,
      changes: { phoneNumberId: 'pn_2', label: null },
    });

    expect(updated.phoneNumberId).toBe('pn_2');
    expect(updated.label).toBeNull();
    expect(updated.createdAt).toEqual(NOW);
    expect(updated.updatedAt).toEqual(LATER);
  });

  it('refuses to move a component to a foreign number', async () => {
    const component = await create.execute({
      businessId: BUSINESS,
      phoneNumberId: 'pn_1',
    });

    await expect(
      update.execute({
        businessId: BUSINESS,
        componentId: component.id,
        changes: { phoneNumberId: 'pn_foreign' },
      }),
    ).rejects.toThrow(PhoneNumberNotFoundError);
    expect(component.phoneNumberId).toBe('pn_1');
  });

  it('revokes a component, which is then gone for the business', async () => {
    const component = await create.execute({
      businessId: BUSINESS,
      phoneNumberId: 'pn_1',
    });
    jest.setSystemTime(LATER);

    const revoked = await revoke.execute({
      businessId: BUSINESS,
      componentId: component.id,
    });

    expect(revoked.revokedAt).toEqual(LATER);
    expect(await list.execute(BUSINESS)).toEqual([]);
    await expect(
      revoke.execute({ businessId: BUSINESS, componentId: component.id }),
    ).rejects.toThrow(SharedComponentNotFoundError);
    await expect(
      update.execute({
        businessId: BUSINESS,
        componentId: component.id,
        changes: { label: 'Again' },
      }),
    ).rejects.toThrow(SharedComponentNotFoundError);
  });

  it('does not let another business revoke a component', async () => {
    const component = await create.execute({
      businessId: BUSINESS,
      phoneNumberId: 'pn_1',
    });

    await expect(
      revoke.execute({ businessId: OTHER_BUSINESS, componentId: component.id }),
    ).rejects.toThrow(SharedComponentNotFoundError);
    expect(component.isRevoked).toBe(false);
  });
});
