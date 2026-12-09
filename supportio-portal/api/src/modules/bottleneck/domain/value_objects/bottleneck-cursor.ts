import { UUID_PATTERN } from '@modules/bottleneck/domain/constants/bottleneck.constants';
import { InvalidBottleneckCursorError } from '@modules/bottleneck/domain/errors/bottleneck.errors';

// Where the next page of the list starts: after this case in the
// newest-first order. Keyed on the row, not an offset, so cases learned or
// deleted while the business pages never shift it. Opaque to the client.
export class BottleneckCursor {
  public readonly learnedAt: Date;
  public readonly id: string;

  constructor(token: string) {
    const [learnedAt, id] = decode(token);
    this.learnedAt = learnedAt;
    this.id = id;
  }
}

export function toBottleneckCursorToken(bottleneck: {
  learnedAt: Date;
  id: string;
}) {
  return Buffer.from(
    JSON.stringify([bottleneck.learnedAt.toISOString(), bottleneck.id]),
  ).toString('base64url');
}

function decode(token: string): [Date, string] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
  } catch {
    throw new InvalidBottleneckCursorError();
  }

  if (
    !Array.isArray(parsed) ||
    parsed.length !== 2 ||
    typeof parsed[0] !== 'string' ||
    typeof parsed[1] !== 'string' ||
    !UUID_PATTERN.test(parsed[1])
  ) {
    throw new InvalidBottleneckCursorError();
  }

  const learnedAt = new Date(parsed[0]);
  if (Number.isNaN(learnedAt.getTime())) {
    throw new InvalidBottleneckCursorError();
  }
  return [learnedAt, parsed[1]];
}
