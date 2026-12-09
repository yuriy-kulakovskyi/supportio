import { Injectable } from '@nestjs/common';

import { BUSINESS_THROTTLER } from '@presentation/constants/rate-limit.constants';
import { NamedThrottlerGuard } from '@presentation/guards/named-throttler.guard';
import { IUserResponse } from '@shared/interfaces/user/user.interface';

// Counts per business, so businesses behind one office IP don't block each
// other. Must come after AuthGuard (`@UseGuards(AuthGuard, BusinessThrottlerGuard)`),
// which puts the business on the request.
@Injectable()
export class BusinessThrottlerGuard extends NamedThrottlerGuard {
  protected readonly throttlerName = BUSINESS_THROTTLER;

  // Nothing to await, but the base class's contract is a Promise.
  protected getTracker(req: { user?: IUserResponse['user'] }): Promise<string> {
    const businessId = req.user?.user_id;
    // A route without AuthGuard in front is a wiring bug, not a client error.
    if (!businessId) {
      return Promise.reject(
        new Error('BusinessThrottlerGuard must run after AuthGuard.'),
      );
    }
    return Promise.resolve(businessId);
  }
}
