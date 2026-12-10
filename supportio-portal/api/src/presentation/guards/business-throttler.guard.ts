import { Injectable } from '@nestjs/common';

import { BUSINESS_THROTTLER } from '@presentation/constants/rate-limit.constants';
import { NamedThrottlerGuard } from '@presentation/guards/named-throttler.guard';

// Counts per business, so businesses behind one office IP don't block each
// other. Must come after AuthGuard or BusinessAuthGuard
// (`@UseGuards(AuthGuard, BusinessThrottlerGuard)`), which put the business on
// the request.
@Injectable()
export class BusinessThrottlerGuard extends NamedThrottlerGuard {
  protected readonly throttlerName = BUSINESS_THROTTLER;

  // Nothing to await, but the base class's contract is a Promise.
  protected getTracker(req: { businessId?: string }): Promise<string> {
    const businessId = req.businessId;
    // A route without AuthGuard in front is a wiring bug, not a client error.
    if (!businessId) {
      return Promise.reject(
        new Error('BusinessThrottlerGuard must run after AuthGuard.'),
      );
    }
    return Promise.resolve(businessId);
  }
}
