import { Injectable } from '@nestjs/common';

import {
  BottleneckListRequest,
  BottleneckService,
} from '@modules/bottleneck/application/services/bottleneck.service';
import { BottleneckPage } from '@modules/bottleneck/domain/interfaces/bottleneck.interface';

@Injectable()
export class ListBottlenecksUseCase {
  constructor(private readonly bottlenecks: BottleneckService) {}

  execute(query: BottleneckListRequest): Promise<BottleneckPage> {
    return this.bottlenecks.findPage(query);
  }
}
