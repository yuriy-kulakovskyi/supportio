import { S3Client } from '@aws-sdk/client-s3';
import { SQSClient } from '@aws-sdk/client-sqs';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { requireEnv } from '@infrastructure/config/require-env';
import { InboundMessageRegistry } from '@modules/messaging/application/registries/inbound-message.registry';
import { LocalMessageRegistry } from '@modules/messaging/application/registries/local-message.registry';
import { InboxService } from '@modules/messaging/application/services/inbox.service';
import { ObjectStorageService } from '@modules/messaging/application/services/object-storage.service';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { QueueService } from '@modules/messaging/application/services/queue.service';
import { ConsumeInboundMessagesUseCase } from '@modules/messaging/application/usecases/consume-inbound-messages.usecase';
import { RelayOutboxUseCase } from '@modules/messaging/application/usecases/relay-outbox.usecase';
import { InboundQueuePoller } from '@modules/messaging/controllers/inbound-queue.poller';
import { OutboxRelayScheduler } from '@modules/messaging/controllers/outbox-relay.scheduler';
import { DrizzleOutboxRepository } from '@modules/messaging/infrastructure/db/repositories/drizzle-outbox.repository';
import { DrizzleProcessedMessageRepository } from '@modules/messaging/infrastructure/db/repositories/drizzle-processed-message.repository';
import { InboundQueueRepository } from '@modules/messaging/infrastructure/repositories/inbound-queue.repository';
import { ObjectStorageRepository } from '@modules/messaging/infrastructure/repositories/object-storage.repository';
import { OutboxRepository } from '@modules/messaging/infrastructure/repositories/outbox.repository';
import { ProcessedMessageRepository } from '@modules/messaging/infrastructure/repositories/processed-message.repository';
import { QueueRepository } from '@modules/messaging/infrastructure/repositories/queue.repository';
import { SqsInboundQueueRepository } from '@modules/messaging/infrastructure/sqs/sqs-inbound-queue.repository';
import { S3ObjectStorageRepository } from '@modules/messaging/infrastructure/s3/s3-object-storage.repository';
import { SqsQueueRepository } from '@modules/messaging/infrastructure/sqs/sqs-queue.repository';

// Only the instance that relays needs SQS and S3: local message handlers run
// in the relay, and they are what uploads. Enabling the relay without its
// settings fails the boot, rather than messages piling up unnoticed.
const relayEnabled = () => process.env.OUTBOX_RELAY_ENABLED === 'true';

// Consuming is on when the portal's queue is set, independently of the
// relay: an instance may send, consume, both or neither.
const inboundQueueUrl = () => process.env.SQS_PORTAL_INBOUND_QUEUE_URL;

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
    {
      provide: ObjectStorageRepository,
      useFactory: () => {
        if (!relayEnabled()) return new UnconfiguredObjectStorageRepository();
        // AWS_ENDPOINT_URL (LocalStack) serves buckets by path, not by host.
        return new S3ObjectStorageRepository(
          new S3Client({
            region: requireEnv('AWS_REGION'),
            forcePathStyle: Boolean(process.env.AWS_ENDPOINT_URL),
          }),
          requireEnv('S3_KNOWLEDGE_BUCKET'),
        );
      },
    },
    {
      provide: ProcessedMessageRepository,
      useFactory: () => new DrizzleProcessedMessageRepository(db),
    },
    {
      provide: InboundQueueRepository,
      useFactory: () => {
        const url = inboundQueueUrl();
        if (!url) return new UnconfiguredInboundQueueRepository();
        return new SqsInboundQueueRepository(
          new SQSClient({ region: requireEnv('AWS_REGION') }),
          url,
        );
      },
    },
    OutboxService,
    QueueService,
    ObjectStorageService,
    LocalMessageRegistry,
    RelayOutboxUseCase,
    InboxService,
    InboundMessageRegistry,
    ConsumeInboundMessagesUseCase,
    {
      provide: InboundQueuePoller,
      inject: [ConsumeInboundMessagesUseCase],
      useFactory: (consume: ConsumeInboundMessagesUseCase) =>
        new InboundQueuePoller(consume, Boolean(inboundQueueUrl())),
    },
    {
      provide: OutboxRelayScheduler,
      inject: [RelayOutboxUseCase],
      useFactory: (relay: RelayOutboxUseCase) =>
        new OutboxRelayScheduler(relay, relayEnabled()),
    },
  ],
  // Modules that enqueue import this module and use the service; those with
  // local message types register their handlers in the registry, and upload
  // what the engine reads through the storage service. Modules that handle a
  // message from the engine register it in the inbound registry.
  exports: [
    OutboxService,
    LocalMessageRegistry,
    ObjectStorageService,
    InboundMessageRegistry,
  ],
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

// Bound when the relay is off, like the queue: nothing uploads outside the
// relay, so a put here is a wiring bug.
class UnconfiguredObjectStorageRepository extends ObjectStorageRepository {
  put(): Promise<void> {
    return Promise.reject(
      new Error('The outbox relay is off: no object storage is configured.'),
    );
  }
}

// Bound when no inbound queue is set. The poller is off then, so a receive
// here is a wiring bug.
class UnconfiguredInboundQueueRepository extends InboundQueueRepository {
  receive(): Promise<never> {
    return Promise.reject(new Error('No inbound queue is configured.'));
  }

  delete(): Promise<void> {
    return Promise.reject(new Error('No inbound queue is configured.'));
  }
}
