import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

import { IUserResponse } from '@shared/interfaces/user/user.interface';

type AuthenticatedRequest = Request & { user: IUserResponse['user'] };

// The Alt Auth user_id that AuthGuard puts on the request. A business is an
// Alt Auth user, so this is also the business id. Only for guarded routes.
export const BusinessId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user.user_id,
);
