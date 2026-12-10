import { Reflector } from '@nestjs/core';

import type { ApiKeyScope } from '@modules/api_key/domain/entities/api-key.entity';

// Lets BusinessAuthGuard accept an API key with this scope on the route. A
// route without it accepts only a login session.
export const AllowApiKey = Reflector.createDecorator<ApiKeyScope>();
