export interface ApiKeyCredentials {
  secret: string;
  secretHash: string;
}

export abstract class ApiKeyCredentialProvider {
  abstract create(): ApiKeyCredentials;
}
