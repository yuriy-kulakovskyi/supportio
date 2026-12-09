import { S3Client } from '@aws-sdk/client-s3';
import { SQSClient } from '@aws-sdk/client-sqs';
import { Module } from '@nestjs/common';

import { db } from '@drizzle/index';
import { requireEnv } from '@infrastructure/config/require-env';
import { LocalMessageRegistry } from '@modules/messaging/application/registries/local-message.registry';
import { ObjectStorageService } from '@modules/messaging/application/services/object-storage.service';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { QueueService } from '@modules/messaging/application/services/queue.service';
import { RelayOutboxUseCase } from '@modules/messaging/application/usecases/relay-outbox.usecase';
import { OutboxRelayScheduler } from '@modules/messaging/controllers/outbox-relay.scheduler';
import { DrizzleOutboxRepository } from '@modules/messaging/infrastructure/db/repositories/drizzle-outbox.repository';
import { ObjectStorageRepository } from '@modules/messaging/infrastructure/repositories/object-storage.repository';
import { OutboxRepository } from '@modules/messaging/infrastructure/repositories/outbox.repository';
import { QueueRepository } from '@modules/messaging/infrastructure/repositories/queue.repository';
import { S3ObjectStorageRepository } from '@modules/messaging/infrastructure/s3/s3-object-storage.repository';
import { SqsQueueRepository } from '@modules/messaging/infrastructure/sqs/sqs-queue.repository';

// Only the instance that relays needs SQS and S3: local message handlers run
// in the relay, and they are what uploads. Enabling the relay without its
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
    OutboxService,
    QueueService,
    ObjectStorageService,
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
  // local message types register their handlers in the registry, and upload
  // what the engine reads through the storage service.
  exports: [OutboxService, LocalMessageRegistry, ObjectStorageService],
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
