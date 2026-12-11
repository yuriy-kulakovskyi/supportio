import { BusinessService } from '@modules/business/application/services/business.service';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import { InMemoryBusinessRepository } from '@modules/business/tests/fakes/in-memory-business.repository';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import { InMemoryPhoneNumberRepository } from '@modules/phone_number/tests/fakes/in-memory-phone-number.repository';
import { PublishableKeyService } from '@modules/publishable_key/application/services/publishable-key.service';
import { PublishableKeyEntity } from '@modules/publishable_key/domain/entities/publishable-key.entity';
import {
  InvalidPublishableKeyError,
  OriginNotAllowedError,
} from '@modules/publishable_key/domain/errors/publishable-key.errors';
import { InMemoryPublishableKeyRepository } from '@modules/publishable_key/tests/fakes/in-memory-publishable-key.repository';
import { toPublicComponentDto } from '@modules/shared_component/application/handlers/presenters/public-component.presenter';
import { SharedComponentService } from '@modules/shared_component/application/services/shared-component.service';
import { ResolvePublicComponentUseCase } from '@modules/shared_component/application/usecases/resolve-public-component.usecase';
import { SharedComponentEntity } from '@modules/shared_component/domain/entities/shared-component.entity';
import { InvalidComponentPublicIdError } from '@modules/shared_component/domain/errors/shared-component.errors';
import { InMemorySharedComponentRepository } from '@modules/shared_component/tests/fakes/in-memory-shared-component.repository';

const NOW = new Date('2026-12-11T10:00:00.000Z');
const PUBLIC_ID = 'cmp_AAAAAAAAAAAAAAAAAAAAAA';
const OTHER_ID = 'cmp_CCCCCCCCCCCCCCCCCCCCCC';
const KEY = 'pk_live_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const OTHER_KEY = 'pk_live_BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const SITE = 'https://acme.com';

describe('ResolvePublicComponentUseCase', () => {
  let business: BusinessEntity;
  let phoneNumber: PhoneNumberEntity;
  let component: SharedComponentEntity;
  let key: PublishableKeyEntity;
  let keys: InMemoryPublishableKeyRepository;
  let phoneNumbers: InMemoryPhoneNumberRepository;
  let components: InMemorySharedComponentRepository;
  let useCase: ResolvePublicComponentUseCase;

  const resolve = (
    overrides: Partial<{
      publicId: string;
      key: string | null;
      origin: string | null;
    }> = {},
  ) =>
    useCase.execute({
      publicId: PUBLIC_ID,
      key: KEY,
      origin: SITE,
      ...overrides,
    });

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    const businesses = new InMemoryBusinessRepository();
    phoneNumbers = new InMemoryPhoneNumberRepository();
    components = new InMemorySharedComponentRepository();
    keys = new InMemoryPublishableKeyRepository();

    business = BusinessEntity.create('usr_1', 'owner@acme.test', NOW);
    await businesses.insertIfAbsent(business);
    await businesses.insertIfAbsent(
      BusinessEntity.create('usr_2', 'owner@other.test', NOW),
    );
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
        id: 'component-1',
        businessId: 'usr_1',
        publicId: PUBLIC_ID,
        phoneNumberId: 'pn_1',
        label: 'Call support',
      },
      NOW,
    );
    await components.save(component);
    key = PublishableKeyEntity.create(
      { id: 'key-1', businessId: 'usr_1', key: KEY, allowedOrigins: [SITE] },
      NOW,
    );
    await keys.save(key);
    await keys.save(
      PublishableKeyEntity.create(
        {
          id: 'key-2',
          businessId: 'usr_2',
          key: OTHER_KEY,
          allowedOrigins: ['https://other.com'],
        },
        NOW,
      ),
    );

    useCase = new ResolvePublicComponentUseCase(
      new SharedComponentService(components),
      new PublishableKeyService(keys),
      new BusinessService(businesses),
      new PhoneNumberService(phoneNumbers),
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows the number on an allowed site, and nothing internal', async () => {
    expect(toPublicComponentDto(await resolve())).toEqual({
      status: 'available',
      number: '+14155550001',
      label: 'Call support',
    });
    expect(key.lastUsedAt).toEqual(NOW);
  });

  it.each([
    ['no key', null],
    ['a malformed key', 'pk_live_short'],
    ['a secret API key', 'sk_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'],
    ['an unknown key', 'pk_live_ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ'],
  ])('refuses %s', async (_case, value) => {
    await expect(resolve({ key: value })).rejects.toThrow(
      InvalidPublishableKeyError,
    );
  });

  it('refuses a revoked key the same way as an unknown one', async () => {
    key.revoke(NOW);

    await expect(resolve()).rejects.toThrow(InvalidPublishableKeyError);
  });

  it.each([
    ['another site', 'https://evil.com'],
    ['a subdomain', 'https://shop.acme.com'],
    ['plain http', 'http://acme.com'],
    ['no Origin header', null],
  ])('refuses %s', async (_case, origin) => {
    await expect(resolve({ origin })).rejects.toThrow(OriginNotAllowedError);
    expect(key.lastUsedAt).toBeNull();
  });

  it('never shows another business’s component, even with a valid key', async () => {
    await components.save(
      SharedComponentEntity.create(
        {
          id: 'component-2',
          businessId: 'usr_2',
          publicId: OTHER_ID,
          phoneNumberId: 'pn_2',
        },
        NOW,
      ),
    );

    await expect(resolve({ publicId: OTHER_ID })).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('is unavailable while the business is suspended, and back after', async () => {
    business.suspend();
    await expect(resolve()).resolves.toEqual({ status: 'unavailable' });

    business.restore();
    await expect(resolve()).resolves.toMatchObject({ status: 'available' });
  });

  it.each([
    ['the component is revoked', () => component.revoke(NOW)],
    ['the number is released', () => phoneNumber.release(NOW)],
  ])('is unavailable once %s', async (_case, change) => {
    change();

    await expect(resolve()).resolves.toEqual({ status: 'unavailable' });
  });

  it('is unavailable for an unknown component', async () => {
    await expect(
      resolve({ publicId: 'cmp_BBBBBBBBBBBBBBBBBBBBBB' }),
    ).resolves.toEqual({ status: 'unavailable' });
  });

  it('rejects a malformed component id before checking the key', async () => {
    await expect(resolve({ publicId: 'not-an-id', key: null })).rejects.toThrow(
      InvalidComponentPublicIdError,
    );
  });

  it('records the key’s use at most once a minute', async () => {
    const save = jest.spyOn(keys, 'save');

    await resolve();
    jest.setSystemTime(new Date(NOW.getTime() + 30_000));
    await resolve();
    expect(save).toHaveBeenCalledTimes(1);

    jest.setSystemTime(new Date(NOW.getTime() + 61_000));
    await resolve();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('fails rather than answering when a lookup errors', async () => {
    jest
      .spyOn(phoneNumbers, 'findActiveById')
      .mockRejectedValue(new Error('database down'));

    await expect(resolve()).rejects.toThrow('database down');
  });
});
