import { UUID_PATTERN } from '@modules/call/domain/constants/call.constants';
import { InvalidCallCursorError } from '@modules/call/domain/errors/call.errors';

// Where the next page of the history starts: after this call in the
// newest-first order. Keyed on the row, not an offset, so calls coming in
// while the business pages never repeat or skip one. Opaque to the client.
export class CallCursor {
  public readonly calledAt: Date;
  public readonly id: string;

  constructor(token: string) {
    const [calledAt, id] = decode(token);
    this.calledAt = calledAt;
    this.id = id;
  }
}

export function toCallCursorToken(call: { calledAt: Date; id: string }) {
  return Buffer.from(
    JSON.stringify([call.calledAt.toISOString(), call.id]),
  ).toString('base64url');
}

function decode(token: string): [Date, string] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
  } catch {
    throw new InvalidCallCursorError();
  }

  if (
    !Array.isArray(parsed) ||
    parsed.length !== 2 ||
    typeof parsed[0] !== 'string' ||
    typeof parsed[1] !== 'string' ||
    !UUID_PATTERN.test(parsed[1])
  ) {
    throw new InvalidCallCursorError();
  }

  const calledAt = new Date(parsed[0]);
  if (Number.isNaN(calledAt.getTime())) throw new InvalidCallCursorError();
  return [calledAt, parsed[1]];
}
