// Where the portal puts files the call engine reads (S3). Keys are built by
// the caller from ids, never from user input alone. Throws when the object
// was not stored, so the caller's message is retried.
export abstract class ObjectStorageRepository {
  abstract put(key: string, body: string, contentType: string): Promise<void>;
}
