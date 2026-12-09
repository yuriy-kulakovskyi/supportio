import { InvalidCallCursorError } from '@modules/call/domain/errors/call.errors';
import {
  CallCursor,
  toCallCursorToken,
} from '@modules/call/domain/value_objects/call-cursor';

const ID = '4f8a2c6e-1b3d-4e5f-8a9b-0c1d2e3f4a5b';

describe('CallCursor', () => {
  it('reads back the call a token was made from', () => {
    const calledAt = new Date('2026-12-09T10:05:14.204Z');

    const cursor = new CallCursor(toCallCursorToken({ calledAt, id: ID }));

    expect(cursor.calledAt).toEqual(calledAt);
    expect(cursor.id).toBe(ID);
  });

  it.each([
    ['not base64 JSON', 'garbage'],
    ['the wrong shape', Buffer.from('{"a":1}').toString('base64url')],
    [
      'an id that is not a UUID',
      Buffer.from('["2026-12-09T10:00:00Z","x"]').toString('base64url'),
    ],
    ['a bad date', Buffer.from(`["soon","${ID}"]`).toString('base64url')],
  ])('refuses %s', (_, token) => {
    expect(() => new CallCursor(token)).toThrow(InvalidCallCursorError);
  });
});
