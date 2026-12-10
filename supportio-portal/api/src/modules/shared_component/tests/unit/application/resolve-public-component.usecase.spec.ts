import { BusinessService } from '@modules/business/application/services/business.service';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import { InMemoryBusinessRepository } from '@modules/business/tests/fakes/in-memory-business.repository';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import { InMemoryPhoneNumberRepository } from '@modules/phone_number/tests/fakes/in-memory-phone-number.repository';
import { toPublicComponentDto } from '@modules/shared_component/application/handlers/presenters/public-component.presenter';
import { SharedComponentService } from '@modules/shared_component/application/services/shared-component.service';
import { ResolvePublicComponentUseCase } from '@modules/shared_component/application/usecases/resolve-public-component.usecase';
import { SharedComponentEntity } from '@modules/shared_component/domain/entities/shared-component.entity';
import { InvalidComponentPublicIdError } from '@modules/shared_component/domain/errors/shared-component.errors';
import { InMemorySharedComponentRepository } from '@modules/shared_component/tests/fakes/in-memory-shared-component.repository';

const NOW = new Date('2026-12-10T10:00:00.000Z');
const PUBLIC_ID = 'cmp_AAAAAAAAAAAAAAAAAAAAAA';
const UNKNOWN_ID = 'cmp_BBBBBBBBBBBBBBBBBBBBBB';

describe('ResolvePublicComponentUseCase', () => {
  let business: BusinessEntity;
  let phoneNumber: PhoneNumberEntity;
  let component: SharedComponentEntity;
  let phoneNumbers: InMemoryPhoneNumberRepository;
  let useCase: ResolvePublicComponentUseCase;

  beforeEach(async () => {
    const businesses = new InMemoryBusinessRepository();
    phoneNumbers = new InMemoryPhoneNumberRepository();
    const components = new InMemorySharedComponentRepository();

    business = BusinessEntity.create('usr_1', 'owner@acme.test', NOW);
    await businesses.insertIfAbsent(business);
    phoneNumber = PhoneNumberEntity.create(
      {
        id: 'pn_1',
        businessId: 'usr_1',
        number: '+14155550001',
        twilioSid: 'PN_1',
        vapiPhoneNumberId: 'vapi_1',
      },
      NOW,
    );
    await phoneNumbers.save(phoneNumber);
    component = SharedComponentEntity.create(
      {
        id: 'component-id',
        businessId: 'usr_1',
        publicId: PUBLIC_ID,
        phoneNumberId: 'pn_1',
        label: 'Call support',
      },
      NOW,
    );
    await components.save(component);

    useCase = new ResolvePublicComponentUseCase(
      new SharedComponentService(components),
      new BusinessService(businesses),
      new PhoneNumberService(phoneNumbers),
    );
  });

  it('returns the active number and label, nothing internal', async () => {
    const dto = toPublicComponentDto(await useCase.execute(PUBLIC_ID));

    expect(dto).toEqual({
      status: 'available',
      number: '+14155550001',
      label: 'Call support',
    });
  });

  it('is unavailable for an unknown id', async () => {
    await expect(useCase.execute(UNKNOWN_ID)).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('is unavailable while the business is suspended, and back after', async () => {
    business.suspend();
    await expect(useCase.execute(PUBLIC_ID)).resolves.toEqual({
      status: 'unavailable',
    });

    business.restore();
    await expect(useCase.execute(PUBLIC_ID)).resolves.toMatchObject({
      status: 'available',
    });

    business.suspend();
    await expect(useCase.execute(PUBLIC_ID)).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('is unavailable once the component is revoked', async () => {
    component.revoke(NOW);

    await expect(useCase.execute(PUBLIC_ID)).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('is unavailable once the number is released', async () => {
    phoneNumber.release(NOW);

    await expect(useCase.execute(PUBLIC_ID)).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('never shows a number the business no longer owns', async () => {
    phoneNumbers.rows.delete('pn_1');
    await phoneNumbers.save(
      PhoneNumberEntity.create(
        {
          id: 'pn_1',
          businessId: 'usr_2',
          number: '+14155550009',
          twilioSid: 'PN_9',
          vapiPhoneNumberId: 'vapi_9',
        },
        NOW,
      ),
    );

    await expect(useCase.execute(PUBLIC_ID)).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it.each(['', 'not-an-id', `${PUBLIC_ID}A`, "cmp_' OR 1=1 --"])(
    'rejects the malformed id %p before any lookup',
    async (publicId) => {
      await expect(useCase.execute(publicId)).rejects.toThrow(
        InvalidComponentPublicIdError,
      );
    },
  );

  it('fails rather than answering when a lookup errors', async () => {
    jest
      .spyOn(phoneNumbers, 'findActiveById')
      .mockRejectedValue(new Error('database down'));

    await expect(useCase.execute(PUBLIC_ID)).rejects.toThrow('database down');
  });
});
