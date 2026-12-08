import { Injectable } from '@nestjs/common';

import { ObjectStorageRepository } from '@modules/messaging/infrastructure/repositories/object-storage.repository';

@Injectable()
export class ObjectStorageService {
  constructor(private readonly storage: ObjectStorageRepository) {}

  put(key: string, body: string, contentType: string): Promise<void> {
    return this.storage.put(key, body, contentType);
  }
}
