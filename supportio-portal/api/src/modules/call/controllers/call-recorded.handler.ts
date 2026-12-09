import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

import { callRecordedSchema } from '@modules/call/application/handlers/dto/call-recorded.dto';
import { RecordCallUseCase } from '@modules/call/application/usecases/record-call.usecase';
import { CALL_RECORDED } from '@modules/call/domain/constants/call.constants';
import { InboundMessageRegistry } from '@modules/messaging/application/registries/inbound-message.registry';
import { Envelope } from '@modules/messaging/domain/entities/outbox-message.entity';

// The entry point for the engine's call.recorded messages, as a controller is
// for a request: it registers with the inbound consumer at start-up, checks
// the payload's shape and hands it to the use case. It runs inside the
// consumer's transaction; throwing leaves the message for a retry and, in
// the end, the DLQ.
@Injectable()
export class CallRecordedHandler implements OnModuleInit {
  private readonly logger = new Logger(CallRecordedHandler.name);

  constructor(
    private readonly registry: InboundMessageRegistry,
    private readonly recordCall: RecordCallUseCase,
  ) {}

  onModuleInit(): void {
    this.registry.register(CALL_RECORDED, (envelope) => this.handle(envelope));
  }

  async handle(envelope: Envelope): Promise<void> {
    // A payload that breaks the contract throws a ZodError; the consumer logs
    // its name only, never the payload.
    const call = callRecordedSchema.parse(envelope.payload);
    const outcome = await this.recordCall.execute(
      call,
      new Date(envelope.occurred_at),
      new Date(),
    );
    // The event id only: the payload carries the caller's number and the
    // transcript.
    if (outcome !== 'recorded') {
      this.logger.log(`${CALL_RECORDED} ${envelope.event_id}: ${outcome}.`);
    }
  }
}
