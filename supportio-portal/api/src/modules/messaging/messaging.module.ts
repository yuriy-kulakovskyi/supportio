import { SQSClient } from '@aws-sdk/client-sqs';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { requireEnv } from '@infrastructure/config/require-env';
import { LocalMessageRegistry } from '@modules/messaging/application/services/local-message.registry';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { QueueService } from '@modules/messaging/application/services/queue.service';
import { RelayOutboxUseCase } from '@modules/messaging/application/usecases/relay-outbox.usecase';
import { OutboxRelayScheduler } from '@modules/messaging/controllers/outbox-relay.scheduler';
import { DrizzleOutboxRepository } from '@modules/messaging/infrastructure/db/repositories/drizzle-outbox.repository';
import { OutboxRepository } from '@modules/messaging/infrastructure/repositories/outbox.repository';
import { QueueRepository } from '@modules/messaging/infrastructure/repositories/queue.repository';
import { SqsQueueRepository } from '@modules/messaging/infrastructure/sqs/sqs-queue.repository';

// Only the instance that relays needs SQS. Enabling the relay without its
// settings fails the boot, rather than messages piling up unnoticed.
const relayEnabled = () => process.env.OUTBOX_RELAY_ENABLED === 'true';

@Module({
  providers: [
    {
      provide: OutboxRepository,
      useFactory: () => new DrizzleOutboxRepository(db),
    },
    {
      provide: QueueRepository,
      useFactory: () => {
        if (!relayEnabled()) return new UnconfiguredQueueRepository();
        // Credentials come from the SDK's standard chain (AWS_* variables).
        return new SqsQueueRepository(
          new SQSClient({ region: requireEnv('AWS_REGION') }),
          requireEnv('SQS_ENGINE_INBOUND_QUEUE_URL'),
        );
      },
    },
    OutboxService,
    QueueService,
    LocalMessageRegistry,
    RelayOutboxUseCase,
    {
      provide: OutboxRelayScheduler,
      inject: [RelayOutboxUseCase],
      useFactory: (relay: RelayOutboxUseCase) =>
        new OutboxRelayScheduler(relay, relayEnabled()),
    },
  ],
  // Modules that enqueue import this module and use the service; those with
  // local message types register their handlers in the registry.
  exports: [OutboxService, LocalMessageRegistry],
})
export class MessagingModule {}

// Bound when the relay is off, so nothing can send by accident: a send here
// is a wiring bug, never a silent "sent".
class UnconfiguredQueueRepository extends QueueRepository {
  send(): Promise<void> {
    return Promise.reject(
      new Error('The outbox relay is off: no queue is configured.'),
    );
  }
}
