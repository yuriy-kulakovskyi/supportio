import { Injectable } from '@nestjs/common';

import { VoiceRepository } from '@modules/phone_number/infrastructure/repositories/voice.repository';

@Injectable()
export class VoiceService {
  constructor(private readonly voiceRepository: VoiceRepository) {}

  importNumber(number: string): Promise<string> {
    return this.voiceRepository.importNumber(number);
  }

  removeNumber(voiceId: string): Promise<void> {
    return this.voiceRepository.removeNumber(voiceId);
  }
}
