import { NAME_MAX_LENGTH } from '@modules/caller_profile/domain/constants/caller-profile.constants';
import { InvalidCallerNameError } from '@modules/caller_profile/domain/errors/caller-profile.errors';

// The name comes from our call engine, not typed by a person, so an overlong
// one is cut rather than refused: a call is never lost over it.
export class CallerName {
  private readonly name: string;

  constructor(name: string) {
    const trimmed = name.trim();

    if (!trimmed) {
      throw new InvalidCallerNameError('Caller name cannot be blank.');
    }

    this.name = trimmed.slice(0, NAME_MAX_LENGTH).trimEnd();
  }

  public get value(): string {
    return this.name;
  }
}
