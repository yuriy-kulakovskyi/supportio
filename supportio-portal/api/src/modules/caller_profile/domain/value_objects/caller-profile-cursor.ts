import { UUID_PATTERN } from '@modules/caller_profile/domain/constants/caller-profile.constants';
import { InvalidCursorError } from '@modules/caller_profile/domain/errors/caller-profile.errors';

// Where the next page of the list starts: after this profile in the
// newest-call-first order. Keyed on the row, not an offset, so calls coming in
// while the business pages never repeat or skip a profile. The token is
// opaque to the client.
export class CallerProfileCursor {
  public readonly lastCallAt: Date;
  public readonly id: string;

  constructor(token: string) {
    const [lastCallAt, id] = decode(token);
    this.lastCallAt = lastCallAt;
    this.id = id;
  }
}

export function toCursorToken(profile: { lastCallAt: Date; id: string }) {
  return Buffer.from(
    JSON.stringify([profile.lastCallAt.toISOString(), profile.id]),
  ).toString('base64url');
}

function decode(token: string): [Date, string] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
  } catch {
    throw new InvalidCursorError();
  }

  if (
    !Array.isArray(parsed) ||
    parsed.length !== 2 ||
    typeof parsed[0] !== 'string' ||
    typeof parsed[1] !== 'string' ||
    !UUID_PATTERN.test(parsed[1])
  ) {
    throw new InvalidCursorError();
  }

  const lastCallAt = new Date(parsed[0]);
  if (Number.isNaN(lastCallAt.getTime())) throw new InvalidCursorError();
  return [lastCallAt, parsed[1]];
}
