import {
  Controller,
  Get,
  Headers,
  HttpCode,
  Options,
  Param,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import {
  PublicComponentDto,
  toPublicComponentDto,
} from '@modules/shared_component/application/handlers/presenters/public-component.presenter';
import { ResolvePublicComponentUseCase } from '@modules/shared_component/application/usecases/resolve-public-component.usecase';

export const PUBLISHABLE_KEY_HEADER = 'x-supportio-key';

// Set before resolving, so errors carry them too: the embed can then read
// why it was refused (bad key, wrong site), and nothing is ever cached.
// CORS echoes the page's origin with no credentials; the key and its
// allowed origins, checked in the use case, are what grant access.
function setEmbedHeaders(response: Response, origin: string | undefined) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Vary', 'Origin');
  if (origin) response.setHeader('Access-Control-Allow-Origin', origin);
}

// Called by the embed library from a business's website. The global
// per-IP limit applies; a per-key limit would throttle a busy site's own
// visitors, who all share its key.
@Controller('public/components')
export class PublicComponentController {
  constructor(
    private readonly resolvePublicComponent: ResolvePublicComponentUseCase,
  ) {}

  @Get(':publicId')
  async resolve(
    @Param('publicId') publicId: string,
    @Headers(PUBLISHABLE_KEY_HEADER) key: string | undefined,
    @Headers('origin') origin: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PublicComponentDto> {
    setEmbedHeaders(response, origin);
    const resolution = await this.resolvePublicComponent.execute({
      publicId,
      key: key ?? null,
      origin: origin ?? null,
    });
    return toPublicComponentDto(resolution);
  }

  // The browser asks before sending the key header. The preflight carries
  // no key to check, so it only allows the request; the request is checked.
  @Options(':publicId')
  @HttpCode(204)
  preflight(
    @Headers('origin') origin: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): void {
    setEmbedHeaders(response, origin);
    response.setHeader('Access-Control-Allow-Methods', 'GET');
    response.setHeader('Access-Control-Allow-Headers', PUBLISHABLE_KEY_HEADER);
    response.setHeader('Access-Control-Max-Age', '600');
  }
}
