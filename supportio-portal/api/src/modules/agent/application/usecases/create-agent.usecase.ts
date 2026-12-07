import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { AgentService } from '@modules/agent/application/services/agent.service';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { PhoneNumberTakenError } from '@modules/agent/domain/errors/agent.errors';
import { NewAgent } from '@modules/agent/domain/interfaces/agent.interface';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import {
  PhoneNumberBusyError,
  PhoneNumberNotFoundError,
} from '@modules/phone_number/domain/errors/phone-number.errors';

export type CreateAgentCommand = Omit<NewAgent, 'id'>;

// Local only for now: the agent stays pending until it is synced to Vapi.
@Injectable()
export class CreateAgentUseCase {
  constructor(
    private readonly agents: AgentService,
    private readonly phoneNumbers: PhoneNumberService,
  ) {}

  async execute(command: CreateAgentCommand): Promise<AgentEntity> {
    // Scoped to the business, so a foreign or released number is a 404.
    const phoneNumber = await this.phoneNumbers.findActiveById(
      command.phoneNumberId,
      command.businessId,
    );
    if (!phoneNumber) throw new PhoneNumberNotFoundError();

    // The number's lock keeps a release from running between the check and
    // the save, which would leave the agent on a number nobody holds.
    const lock = await this.phoneNumbers.tryLock(phoneNumber.number);
    if (!lock) throw new PhoneNumberBusyError();

    try {
      // Looked up again under the lock: a release may have just finished.
      if (
        !(await this.phoneNumbers.findActiveById(
          phoneNumber.id,
          command.businessId,
        ))
      ) {
        throw new PhoneNumberNotFoundError();
      }

      const agent = AgentEntity.create(
        { ...command, id: randomUUID() },
        new Date(),
      );
      if (!(await this.agents.save(agent))) throw new PhoneNumberTakenError();
      return agent;
    } finally {
      await lock.release();
    }
  }
}
