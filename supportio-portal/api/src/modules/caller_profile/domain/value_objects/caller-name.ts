import { NAME_MAX_LENGTH } from '@modules/caller_profile/domain/constants/caller-profile.constants';

export class CallerName {
  constructor(private readonly name: string) {
    if (name.length > NAME_MAX_LENGTH) {
      throw new Error(
        `Caller name cannot exceed ${NAME_MAX_LENGTH} characters.`,
      );
    }
  }

  public get value(): string {
    return this.name;
  }
}
