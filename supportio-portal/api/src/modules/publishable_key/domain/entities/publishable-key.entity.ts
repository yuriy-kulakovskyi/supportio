import { MAX_ALLOWED_ORIGINS } from '@modules/publishable_key/domain/constants/publishable-key.constants';
import {
  InvalidAllowedOriginsError,
  PublishableKeyRevokedError,
} from '@modules/publishable_key/domain/errors/publishable-key.errors';
import { AllowedOrigin } from '@modules/publishable_key/domain/value_objects/allowed-origin';

export interface NewPublishableKey {
  id: string;
  businessId: string;
  key: string;
  allowedOrigins: readonly string[];
}

// The key a business's website embed uses. Public by design: it can only
// resolve the business's own components, and only from its allowed origins.
export class PublishableKeyEntity {
  private origins: AllowedOrigin[];

  constructor(
    public readonly id: string,
    public readonly businessId: string,
    // Stored in plain text: it ships in website code anyway, and the
    // dashboard shows it again whenever the business needs to copy it.
    public readonly key: string,
    allowedOrigins: readonly string[],
    public readonly createdAt: Date,
    private lastUsedDate: Date | null,
    private revocationDate: Date | null,
  ) {
    this.origins = toOrigins(allowedOrigins);
  }

  public static create(
    data: NewPublishableKey,
    now: Date,
  ): PublishableKeyEntity {
    return new PublishableKeyEntity(
      data.id,
      data.businessId,
      data.key,
      data.allowedOrigins,
      now,
      null,
      null,
    );
  }

  public get allowedOrigins(): string[] {
    return this.origins.map((origin) => origin.value);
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

  // An exact match with the request's Origin header; no header, no match.
  public allows(origin: string | null): boolean {
    return (
      origin !== null &&
      this.origins.some((allowed) => allowed.value === origin)
    );
  }

  public updateOrigins(allowedOrigins: readonly string[]): void {
    if (this.isRevoked) throw new PublishableKeyRevokedError();
    this.origins = toOrigins(allowedOrigins);
  }

  public markUsed(now: Date): void {
    if (!this.isRevoked) this.lastUsedDate = now;
  }

  // Once: a later revoke keeps the first date.
  public revoke(now: Date): void {
    this.revocationDate ??= now;
  }
}

function toOrigins(values: readonly string[]): AllowedOrigin[] {
  const unique = [
    ...new Map(
      values.map((value) => {
        const origin = new AllowedOrigin(value);
        return [origin.value, origin] as const;
      }),
    ).values(),
  ];
  if (!unique.length || unique.length > MAX_ALLOWED_ORIGINS) {
    throw new InvalidAllowedOriginsError(MAX_ALLOWED_ORIGINS);
  }
  return unique;
}
