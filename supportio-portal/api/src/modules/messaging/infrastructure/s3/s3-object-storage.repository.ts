import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

import { ObjectStorageRepository } from '@modules/messaging/infrastructure/repositories/object-storage.repository';

// The knowledge bucket. It encrypts at rest and expires old snapshots itself
// (bucket settings), so a put needs nothing beyond the object.
export class S3ObjectStorageRepository extends ObjectStorageRepository {
  constructor(
    private readonly s3: S3Client,
    private readonly bucket: string,
  ) {
    super();
  }

  async put(key: string, body: string, contentType: string): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }
}
