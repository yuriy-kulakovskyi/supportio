import { Injectable } from '@nestjs/common';

import { AgentService } from '@modules/agent/application/services/agent.service';
import { BottleneckService } from '@modules/bottleneck/application/services/bottleneck.service';
import { BusinessService } from '@modules/business/application/services/business.service';
import { CallRecordedDto } from '@modules/call/application/handlers/dto/call-recorded.dto';
import { CallService } from '@modules/call/application/services/call.service';
import { CallAgentNotFoundError } from '@modules/call/domain/errors/call.errors';
import { CallerProfileService } from '@modules/caller_profile/application/services/caller-profile.service';

export type RecordCallOutcome = 'recorded' | 'duplicate' | 'unknown_business';

@Injectable()
export class RecordCallUseCase {
  constructor(
    private readonly calls: CallService,
    private readonly businesses: BusinessService,
    private readonly agents: AgentService,
    private readonly callerProfiles: CallerProfileService,
    private readonly bottlenecks: BottleneckService,
  ) {}

  async execute(
    call: CallRecordedDto,
    occurredAt: Date,
    now: Date,
  ): Promise<RecordCallOutcome> {
    const business = await this.businesses.findById(call.business_id);
    if (!business) return 'unknown_business';

    if (!(await this.agents.belongsTo(call.agent_external_id, business.id))) {
      throw new CallAgentNotFoundError();
    }

    const startedAt = call.started_at ? new Date(call.started_at) : null;
    const endedAt = call.ended_at ? new Date(call.ended_at) : null;
    const calledAt = endedAt ?? startedAt ?? occurredAt;

    const isNew = await this.calls.record(
      {
        id: call.call_id,
        businessId: call.business_id,
        agentId: call.agent_external_id,
        vapiCallId: call.vapi_call_id,
        callerNumber: call.caller.number,
        callerName: call.caller.name,
        calledAt,
        startedAt,
        endedAt,
        summary: call.summary,
        transcript: call.transcript,
        transcriptTruncated: call.transcript_truncated,
      },
      now,
    );
    if (!isNew) return 'duplicate';

    await this.callerProfiles.recordCall(
      {
        businessId: call.business_id,
        phoneNumber: call.caller.number,
        name: call.caller.name,
        calledAt,
      },
      now,
    );

    await this.bottlenecks.recordFromCall(
      {
        businessId: call.business_id,
        agentId: call.agent_external_id,
        callId: call.call_id,
        learnedAt: calledAt,
        cases: call.resolved_cases,
      },
      now,
    );

    return 'recorded';
  }
}
