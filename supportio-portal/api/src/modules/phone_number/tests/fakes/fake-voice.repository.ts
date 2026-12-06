import { VoiceRepository } from '@modules/phone_number/infrastructure/repositories/voice.repository';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

export class FakeVoiceRepository extends VoiceRepository {
  // voice id → number
  readonly imported = new Map<string, string>();
  readonly removed: string[] = [];
  failImport = false;
  failRemove = false;

  importNumber(number: string): Promise<string> {
    if (this.failImport) {
      return Promise.reject(new UpstreamUnavailableError('Vapi is down.'));
    }
    const voiceId = `vapi_${this.imported.size + 1}`;
    this.imported.set(voiceId, number);
    return Promise.resolve(voiceId);
  }

  removeNumber(voiceId: string): Promise<void> {
    if (this.failRemove) {
      return Promise.reject(new UpstreamUnavailableError('Vapi is down.'));
    }
    this.imported.delete(voiceId);
    this.removed.push(voiceId);
    return Promise.resolve();
  }
}
