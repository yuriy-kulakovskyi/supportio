import { Controller, Get, Header, Param } from '@nestjs/common';

import {
  PublicComponentDto,
  toPublicComponentDto,
} from '@modules/shared_component/application/handlers/presenters/public-component.presenter';
import { ResolvePublicComponentUseCase } from '@modules/shared_component/application/usecases/resolve-public-component.usecase';

// Called by the widget from any customer's site, so no session and no API
// key: the public id is all it has. The global per-IP limit applies.
@Controller('public/components')
export class PublicComponentController {
  constructor(
    private readonly resolvePublicComponent: ResolvePublicComponentUseCase,
  ) {}

  // Never cached, so a suspension or revocation shows on the next request.
  // CORS lets any site read it; it carries no credentials and grants nothing.
  @Get(':publicId')
  @Header('Cache-Control', 'no-store')
  @Header('Access-Control-Allow-Origin', '*')
  async resolve(
    @Param('publicId') publicId: string,
  ): Promise<PublicComponentDto> {
    const resolution = await this.resolvePublicComponent.execute(publicId);
    return toPublicComponentDto(resolution);
  }
}
