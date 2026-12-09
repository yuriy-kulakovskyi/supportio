import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';

import { IP_THROTTLER } from '@presentation/constants/rate-limit.constants';

// Liveness for Kubernetes: the process serves HTTP. It touches no database
// and no use case on purpose, so a slow dependency never gets a healthy pod
// restarted. Probes come every few seconds, so they don't count against the
// IP limit.
@Controller('health')
@SkipThrottle({ [IP_THROTTLER]: true })
export class HealthController {
  @Get()
  check(): { status: string } {
    return { status: 'ok' };
  }
}
