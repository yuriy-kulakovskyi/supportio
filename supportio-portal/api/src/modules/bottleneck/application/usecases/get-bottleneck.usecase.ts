import { Injectable } from "@nestjs/common";
import { BottleneckService } from "@modules/bottleneck/application/services/bottleneck.service";
import { BottleneckEntity } from "@modules/bottleneck/domain/entities/bottleneck.entity";

@Injectable()
export class GetBottleneckUseCase {
  constructor(
    private readonly bottlenecks: BottleneckService
  ) {}

  async execute(id: string, businessId: string): Promise<BottleneckEntity | null> {
    return this.bottlenecks.findById(id, businessId);
  }
}