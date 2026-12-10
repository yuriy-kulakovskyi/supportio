import { ApiKeyRevokedError } from '@modules/api_key/domain/errors/api-key.errors';

export const API_KEY_SCOPES = ['component:read', 'component:manage'] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export class ApiKeyEntity {
  private readonly grantedScopes: readonly ApiKeyScope[];

  constructor(
    public readonly id: string,
    public readonly businessId: string,
    secretHash: string,
    scopes: readonly ApiKeyScope[],
    public readonly createdAt: Date,
    private lastUsedDate: Date | null,
    private revocationDate: Date | null,
  ) {
    this.currentSecretHash = secretHash;
    this.grantedScopes = [...scopes];
  }

  private currentSecretHash: string;

  public get secretHash(): string {
    return this.currentSecretHash;
  }

  public get scopes(): readonly ApiKeyScope[] {
    return [...this.grantedScopes];
  }

  public get lastUsedAt(): Date | null {
    return this.lastUsedDate;
  }

  public get revokedAt(): Date | null {
    return this.revocationDate;
  }

  public get isRevoked(): boolean {
    return this.revocationDate !== null;
  }

  public hasScope(scope: ApiKeyScope): boolean {
    return this.grantedScopes.includes(scope);
  }

  public markUsed(now: Date): void {
    if (!this.isRevoked) this.lastUsedDate = now;
  }

  public revoke(now: Date): void {
    this.revocationDate ??= now;
  }

  public rotateSecret(secretHash: string): void {
    if (this.isRevoked) throw new ApiKeyRevokedError();
    this.currentSecretHash = secretHash;
    this.lastUsedDate = null;
  }
}
