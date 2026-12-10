export interface ApiKeySecret {
  secret: string;
  secretHash: string;
}

export abstract class ApiKeySecretRepository {
  abstract create(): ApiKeySecret;

  // The same one-way hash as create(), so a presented secret can be looked up
  // without the plaintext ever being stored.
  abstract hash(secret: string): string;
}
