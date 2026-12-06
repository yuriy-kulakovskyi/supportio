export abstract class VoiceRepository {
  // Registers a number the platform already bought, so its calls reach the
  // voice platform. No assistant yet: an agent is attached later.
  // Returns the voice platform's id for the number.
  abstract importNumber(number: string): Promise<string>;

  // Idempotent: removing a number that is already gone succeeds, so a
  // cleanup can be retried safely.
  abstract removeNumber(voiceId: string): Promise<void>;
}
