import { InvalidCursorError } from '@modules/caller_profile/domain/errors/caller-profile.errors';
import {
  CallerProfileCursor,
  toCursorToken,
} from '@modules/caller_profile/domain/value_objects/caller-profile-cursor';

const LAST_CALL = new Date('2026-12-08T10:00:00Z');
const ID = '0d87aef5-d133-41e3-9549-ddd859e92cc9';

describe('CallerProfileCursor', () => {
  it('reads back the profile its token was made from', () => {
    const cursor = new CallerProfileCursor(
      toCursorToken({ lastCallAt: LAST_CALL, id: ID }),
    );

    expect(cursor.lastCallAt).toEqual(LAST_CALL);
    expect(cursor.id).toBe(ID);
  });

  it.each([
    ['not base64 JSON', 'nope'],
    ['the wrong shape', Buffer.from('{"a":1}').toString('base64url')],
    ['a bad date', Buffer.from(`["soon","${ID}"]`).toString('base64url')],
    [
      'an id that is not a UUID',
      Buffer.from('["2026-12-08T10:00:00Z","cp_1"]').toString('base64url'),
    ],
  ])('refuses %s', (_, token) => {
    expect(() => new CallerProfileCursor(token)).toThrow(InvalidCursorError);
  });
});
