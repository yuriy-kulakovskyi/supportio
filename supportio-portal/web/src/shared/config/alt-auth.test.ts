import { buildLoginUrl, readLoginCode } from '@shared/config/alt-auth';

describe('buildLoginUrl', () => {
  it('points at the hosted page for the alias', () => {
    expect(buildLoginUrl('supportio', false, 'https://login.example.com')).toBe(
      'https://login.example.com/?app=supportio',
    );
  });

  it('asks for the dev redirect in dev mode', () => {
    expect(buildLoginUrl('supportio', true, 'https://login.example.com')).toBe(
      'https://login.example.com/?app=supportio&devMode=true',
    );
  });

  it('is not configured without an alias', () => {
    expect(buildLoginUrl('', true, 'https://login.example.com')).toBeNull();
  });

  it('is not configured without a hosted login URL', () => {
    expect(buildLoginUrl('supportio', false, '')).toBeNull();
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
