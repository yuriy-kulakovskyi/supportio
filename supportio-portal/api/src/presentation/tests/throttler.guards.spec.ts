import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ThrottlerException,
  ThrottlerRequest,
  ThrottlerStorageService,
} from '@nestjs/throttler';

import {
  BUSINESS_THROTTLER,
  IP_THROTTLER,
} from '@presentation/constants/rate-limit.constants';
import { BusinessThrottlerGuard } from '@presentation/guards/business-throttler.guard';
import { IpThrottlerGuard } from '@presentation/guards/ip-throttler.guard';

type Request = { ip?: string; ips?: string[]; user?: { user_id: string } };

// Exposes the protected steps the guards override.
class TestBusinessGuard extends BusinessThrottlerGuard {
  track(req: Request) {
    return this.getTracker(req as never);
  }
  handle(props: ThrottlerRequest) {
    return this.handleRequest(props);
  }
}

class TestIpGuard extends IpThrottlerGuard {
  track(req: Request) {
    return this.getTracker(req);
  }
  handle(props: ThrottlerRequest) {
    return this.handleRequest(props);
  }
}

type Response = { header: jest.Mock };

const contextFor = (req: Request, res: Response): ExecutionContext =>
  ({
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
    getClass: () => class PhoneNumberController {},
    getHandler: () => function rentNumber() {},
  }) as unknown as ExecutionContext;

describe('rate limit guards', () => {
  let storage: ThrottlerStorageService;
  let business: TestBusinessGuard;
  let ip: TestIpGuard;

  // The props ThrottlerGuard passes per throttler, for one request.
  const props = (
    guard: TestBusinessGuard | TestIpGuard,
    name: string,
    req: Request,
    limit = 2,
    res: Response = { header: jest.fn() },
  ): ThrottlerRequest => ({
    context: contextFor(req, res),
    limit,
    ttl: 60_000,
    blockDuration: 60_000,
    throttler: { name, limit, ttl: 60_000 },
    getTracker: (r) => guard.track(r as Request),
    generateKey: (context, suffix, throttlerName) =>
      `${context.getClass().name}-${context.getHandler().name}-${throttlerName}-${suffix}`,
  });

  beforeEach(async () => {
    storage = new ThrottlerStorageService();
    business = new TestBusinessGuard([], storage, new Reflector());
    ip = new TestIpGuard([], storage, new Reflector());
    // Where ThrottlerGuard reads its options; Nest calls it at boot.
    await business.onModuleInit();
    await ip.onModuleInit();
  });

  afterEach(() => {
    storage.onApplicationShutdown();
  });

  it('counts a business by its id, not its IP', async () => {
    await expect(
      business.track({ ip: '1.2.3.4', user: { user_id: 'usr_1' } }),
    ).resolves.toBe('usr_1');
  });

  it('refuses to run without AuthGuard in front', async () => {
    await expect(business.track({ ip: '1.2.3.4' })).rejects.toThrow(
      'must run after AuthGuard',
    );
  });

  it('counts a client by IP before authentication', async () => {
    await expect(ip.track({ ip: '1.2.3.4', ips: [] })).resolves.toBe('1.2.3.4');
  });

  it('stops a business over its limit without affecting another business', async () => {
    const first = { user: { user_id: 'usr_1' } };
    const second = { user: { user_id: 'usr_2' } };

    await business.handle(props(business, BUSINESS_THROTTLER, first));
    await business.handle(props(business, BUSINESS_THROTTLER, first));

    const res = { header: jest.fn() };
    await expect(
      business.handle(props(business, BUSINESS_THROTTLER, first, 2, res)),
    ).rejects.toThrow(ThrottlerException);
    // The standard header, not only the library's Retry-After-business.
    expect(res.header).toHaveBeenCalledWith('Retry-After', 60);
    await expect(
      business.handle(props(business, BUSINESS_THROTTLER, second)),
    ).resolves.toBe(true);
  });

  it('lets each guard count only against its own throttler', async () => {
    const req = { ip: '1.2.3.4', ips: [], user: { user_id: 'usr_1' } };

    for (let i = 0; i < 5; i++) {
      await expect(
        business.handle(props(business, IP_THROTTLER, req, 1)),
      ).resolves.toBe(true);
      await expect(
        ip.handle(props(ip, BUSINESS_THROTTLER, req, 1)),
      ).resolves.toBe(true);
    }
    expect(storage.storage.size).toBe(0);
  });
});
