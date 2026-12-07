import { Injectable } from '@nestjs/common';

import { Envelope } from '@modules/messaging/domain/entities/outbox-message.entity';
import { QueueRepository } from '@modules/messaging/infrastructure/repositories/queue.repository';

@Injectable()
export class QueueService {
  constructor(private readonly queue: QueueRepository) {}

  send(envelope: Envelope): Promise<void> {
    return this.queue.send(envelope);
  }
}
