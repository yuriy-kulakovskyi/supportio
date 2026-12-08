import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

import { S3ObjectStorageRepository } from '@modules/messaging/infrastructure/s3/s3-object-storage.repository';

const BUCKET = 'supportio-knowledge-test';
const KEY = 'usr_1/2026-12-08T10:00:00.000Z/6f1c1b52.md';

describe('S3ObjectStorageRepository', () => {
  let send: jest.Mock;
  let storage: S3ObjectStorageRepository;

  beforeEach(() => {
    send = jest.fn().mockResolvedValue({ ETag: '"e-1"' });
    storage = new S3ObjectStorageRepository(
      { send } as unknown as S3Client,
      BUCKET,
    );
  });

  it('puts the body under the key in the bucket, with its content type', async () => {
    await storage.put(
      KEY,
      '# FAQ\nМи відкриті з 9.',
      'text/markdown; charset=utf-8',
    );

    const [command] = send.mock.calls[0] as [PutObjectCommand];
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toEqual({
      Bucket: BUCKET,
      Key: KEY,
      Body: '# FAQ\nМи відкриті з 9.',
      ContentType: 'text/markdown; charset=utf-8',
    });
  });

  it('throws when S3 does not store the object, so the caller retries', async () => {
    send.mockRejectedValue(new Error('AccessDenied'));

    await expect(storage.put(KEY, 'x', 'text/plain')).rejects.toThrow(
      'AccessDenied',
    );
  });
});
