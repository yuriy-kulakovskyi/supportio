import { InvalidBusinessNameError } from '../errors/business.errors';

export class BusinessName {
  private readonly name: string;

  constructor(name: string) {
    const trimmed = name.trim();

    if (trimmed.length < 2 || trimmed.length > 100) {
      throw new InvalidBusinessNameError(
        'Business name must be between 2 and 100 characters.',
      );
    }

    this.name = trimmed;
  }

  public equals(other: BusinessName): boolean {
    return this.name === other.name;
  }

  public get value(): string {
    return this.name;
  }
}
