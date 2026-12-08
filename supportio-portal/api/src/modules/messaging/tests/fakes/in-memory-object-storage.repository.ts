import { ObjectStorageRepository } from '@modules/messaging/infrastructure/repositories/object-storage.repository';

export interface StoredObject {
  body: string;
  contentType: string;
}

export class InMemoryObjectStorageRepository extends ObjectStorageRepository {
  readonly objects = new Map<string, StoredObject>();
  // Set to make every put reject, as S3 does when it is unreachable.
  failWith: Error | null = null;

  put(key: string, body: string, contentType: string): Promise<void> {
    if (this.failWith) return Promise.reject(this.failWith);
    this.objects.set(key, { body, contentType });
    return Promise.resolve();
  }
}
