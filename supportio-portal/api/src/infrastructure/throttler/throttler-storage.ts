import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import type { ThrottlerStorage } from '@nestjs/throttler';

// With several instances (Kubernetes replicas) each would count on its own,
// so a limit would hold once per pod and reset on every deploy. Redis shares
// the counters. Without REDIS_URL they stay in memory: enough for one
// instance, and tests and a bare local run need no Redis.
export function createThrottlerStorage(): ThrottlerStorage | undefined {
  const url = process.env.REDIS_URL;
  if (!url) return undefined;
  // Given the URL, the storage owns the connection and closes it on shutdown.
  // A lost Redis fails a request after one retry instead of holding it.
  return new ThrottlerStorageRedisService(url, { maxRetriesPerRequest: 1 });
}
