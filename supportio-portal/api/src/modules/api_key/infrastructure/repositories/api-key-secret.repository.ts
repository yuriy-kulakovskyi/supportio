export interface ApiKeySecret {
  secret: string;
  secretHash: string;
}

export abstract class ApiKeySecretRepository {
  abstract create(): ApiKeySecret;
}
