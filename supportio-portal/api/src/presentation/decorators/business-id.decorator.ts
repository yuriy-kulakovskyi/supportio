import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

type BusinessRequest = Request & { businessId: string };

// The business that AuthGuard (from the session) or BusinessAuthGuard (from
// the session or an API key) puts on the request. Only for guarded routes.
export const BusinessId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string =>
    context.switchToHttp().getRequest<BusinessRequest>().businessId,
);
