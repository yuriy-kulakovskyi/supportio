import {
  DESCRIPTION_MAX_LENGTH,
  GREETING_MAX_LENGTH,
  NAME_MAX_LENGTH,
  NAME_MIN_LENGTH,
  SYSTEM_PROMPT_MAX_LENGTH,
} from '../constants/agent.constants';
import { InvalidAgentPersonaError } from '../errors/agent.errors';

export interface AgentPersonaData {
  name: string;
  systemPrompt: string;
  description?: string | null;
  greeting?: string | null;
}

// Who the agent is and what it says. The system prompt is required: the call
// engine refuses calls for an agent without one.
export class AgentPersona {
  public readonly name: string;
  public readonly systemPrompt: string;
  public readonly description: string | null;
  public readonly greeting: string | null;

  constructor(data: AgentPersonaData) {
    const name = data.name.trim();
    if (name.length < NAME_MIN_LENGTH || name.length > NAME_MAX_LENGTH) {
      throw new InvalidAgentPersonaError(
        `Agent name must be between ${NAME_MIN_LENGTH} and ${NAME_MAX_LENGTH} characters.`,
      );
    }

    const systemPrompt = data.systemPrompt.trim();
    if (!systemPrompt || systemPrompt.length > SYSTEM_PROMPT_MAX_LENGTH) {
      throw new InvalidAgentPersonaError(
        `System prompt must be between 1 and ${SYSTEM_PROMPT_MAX_LENGTH} characters.`,
      );
    }

    this.name = name;
    this.systemPrompt = systemPrompt;
    this.description = optionalText(
      data.description,
      DESCRIPTION_MAX_LENGTH,
      'Description',
    );
    this.greeting = optionalText(
      data.greeting,
      GREETING_MAX_LENGTH,
      'Greeting',
    );
  }
}

// Blank counts as absent, so the engine and Vapi never get an empty string.
function optionalText(
  value: string | null | undefined,
  maxLength: number,
  label: string,
): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) {
    throw new InvalidAgentPersonaError(
      `${label} must be at most ${maxLength} characters.`,
    );
  }
  return trimmed;
}
