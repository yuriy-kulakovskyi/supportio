import {
  LANGUAGES,
  MAX_CALL_DURATION_SECONDS,
  MIN_CALL_DURATION_SECONDS,
  VOICES,
} from '../constants/agent.constants';
import { InvalidCallSettingsError } from '../errors/agent.errors';

export interface CallSettingsData {
  voice: string;
  language: string;
  maxCallDuration: number;
}

// How the agent sounds and how long a call may last. Voices and languages are
// fixed lists, so Vapi never receives a value it cannot play.
export class CallSettings {
  public readonly voice: string;
  public readonly language: string;
  public readonly maxCallDuration: number;

  constructor(data: CallSettingsData) {
    if (!(VOICES as readonly string[]).includes(data.voice)) {
      throw new InvalidCallSettingsError(
        `Voice must be one of: ${VOICES.join(', ')}.`,
      );
    }

    if (!(LANGUAGES as readonly string[]).includes(data.language)) {
      throw new InvalidCallSettingsError(
        `Language must be one of: ${LANGUAGES.join(', ')}.`,
      );
    }

    if (
      !Number.isInteger(data.maxCallDuration) ||
      data.maxCallDuration < MIN_CALL_DURATION_SECONDS ||
      data.maxCallDuration > MAX_CALL_DURATION_SECONDS
    ) {
      throw new InvalidCallSettingsError(
        `Max call duration must be a whole number of seconds between ${MIN_CALL_DURATION_SECONDS} and ${MAX_CALL_DURATION_SECONDS}.`,
      );
    }

    this.voice = data.voice;
    this.language = data.language;
    this.maxCallDuration = data.maxCallDuration;
  }
}
