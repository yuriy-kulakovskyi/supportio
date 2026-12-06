import { Injectable } from '@nestjs/common';

import { IP_THROTTLER } from '@presentation/constants/rate-limit.constants';
import { NamedThrottlerGuard } from '@presentation/guards/named-throttler.guard';

// Global, so it runs before AuthGuard and sees only the client's IP.
@Injectable()
export class IpThrottlerGuard extends NamedThrottlerGuard {
  protected readonly throttlerName = IP_THROTTLER;
}
