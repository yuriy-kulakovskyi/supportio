import { Injectable } from '@nestjs/common';

import {
  BOTTLENECK_DELETED,
  toBottleneckDeletedPayload,
} from '@modules/bottleneck/application/handlers/messages/bottleneck-deleted.message';
import { BottleneckService } from '@modules/bottleneck/application/services/bottleneck.service';
import { BottleneckNotFoundError } from '@modules/bottleneck/domain/errors/bottleneck.errors';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { TransactionService } from '@shared/transactions/transaction.service';

export interface DeleteBottleneckCommand {
  businessId: string;
  bottleneckId: string;
}

// Soft: the case stays for the call it was learned on, hidden from the list,
// and the engine is told to stop using it. Deleting twice changes nothing
// and tells the engine once.
@Injectable()
export class DeleteBottleneckUseCase {
  constructor(
    private readonly bottlenecks: BottleneckService,
    private readonly outbox: OutboxService,
    private readonly transactions: TransactionService,
  ) {}

  async execute(command: DeleteBottleneckCommand): Promise<void> {
    const bottleneck = await this.bottlenecks.findById(
      command.bottleneckId,
      command.businessId,
    );
    if (!bottleneck) throw new BottleneckNotFoundError();
    if (bottleneck.isDeleted) return;

    const now = new Date();
    bottleneck.delete(now);
    await this.transactions.run(async () => {
      // False when another request deleted it first; that one tells the
      // engine.
      if (!(await this.bottlenecks.saveDeletion(bottleneck))) return;
      await this.outbox.enqueue(
        {
          type: BOTTLENECK_DELETED,
          payload: toBottleneckDeletedPayload(bottleneck),
        },
        now,
      );
    });
  }
}
