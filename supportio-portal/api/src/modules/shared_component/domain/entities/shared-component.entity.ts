import { SharedComponentRevokedError } from '@modules/shared_component/domain/errors/shared-component.errors';
import { ComponentLabel } from '@modules/shared_component/domain/value_objects/component-label';
import { ComponentPublicId } from '@modules/shared_component/domain/value_objects/component-public-id';

export interface NewSharedComponent {
  id: string;
  businessId: string;
  publicId: string;
  phoneNumberId: string;
  label?: string | null;
}

export interface SharedComponentChanges {
  phoneNumberId?: string;
  label?: string | null;
}

// What a business embeds on its site to show one of its numbers. It points at
// the number instead of copying it, so a released number is never shown and
// the public id can't be used to pick another business's number.
export class SharedComponentEntity {
  constructor(
    public readonly id: string,
    public readonly businessId: string,
    private readonly componentPublicId: ComponentPublicId,
    private assignedPhoneNumberId: string,
    private componentLabel: ComponentLabel | null,
    public readonly createdAt: Date,
    private updateDate: Date,
    // Revoked components stay, so an old embed keeps answering "unavailable"
    // and its public id is never handed out again.
    private revocationDate: Date | null,
  ) {}

  public static create(
    data: NewSharedComponent,
    now: Date,
  ): SharedComponentEntity {
    return new SharedComponentEntity(
      data.id,
      data.businessId,
      new ComponentPublicId(data.publicId),
      data.phoneNumberId,
      toLabel(data.label),
      now,
      now,
      null,
    );
  }

  public update(changes: SharedComponentChanges, now: Date): void {
    if (this.isRevoked) throw new SharedComponentRevokedError();

    const label =
      changes.label !== undefined
        ? toLabel(changes.label)
        : this.componentLabel;
    this.assignedPhoneNumberId =
      changes.phoneNumberId ?? this.assignedPhoneNumberId;
    this.componentLabel = label;
    this.updateDate = now;
  }

  public revoke(now: Date): void {
    if (this.isRevoked) throw new SharedComponentRevokedError();
    this.revocationDate = now;
    this.updateDate = now;
  }

  public get publicId(): string {
    return this.componentPublicId.value;
  }

  public get phoneNumberId(): string {
    return this.assignedPhoneNumberId;
  }

  public get label(): string | null {
    return this.componentLabel?.value ?? null;
  }

  public get updatedAt(): Date {
    return this.updateDate;
  }

  public get revokedAt(): Date | null {
    return this.revocationDate;
  }

  public get isRevoked(): boolean {
    return this.revocationDate !== null;
  }
}

// Blank counts as no label, so clearing the field in the dashboard works.
function toLabel(value: string | null | undefined): ComponentLabel | null {
  return value?.trim() ? new ComponentLabel(value) : null;
}
