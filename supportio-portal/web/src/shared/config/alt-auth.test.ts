import { buildLoginUrl, readLoginCode } from '@shared/config/alt-auth';

describe('buildLoginUrl', () => {
  it('points at the hosted page for the alias', () => {
    expect(buildLoginUrl('supportio', false)).toBe(
      'https://login.alternativeauth.com/?app=supportio',
    );
  });

  it('asks for the dev redirect in dev mode', () => {
    expect(buildLoginUrl('supportio', true)).toBe(
      'https://login.alternativeauth.com/?app=supportio&devMode=true',
    );
  });

  it('is not configured without an alias', () => {
    expect(buildLoginUrl('', true)).toBeNull();
  });
});

describe('readLoginCode', () => {
  it('reads the code on any path', () => {
    window.history.replaceState({}, '', '/?login_code=one-time');
    expect(readLoginCode()).toBe('one-time');

    window.history.replaceState({}, '', '/dashboard');
    expect(readLoginCode()).toBeNull();
  });
});
