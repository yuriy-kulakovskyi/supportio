import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { App } from '@app/App';

const user = {
  user_id: 'business-1',
  email: 'owner@example.com',
  first_name: 'Portal',
  last_name: 'Owner',
  role: 'user',
  picture: '',
  external_id: '',
};

function success(data: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: () => Promise.resolve({ success: true, data }),
  } as Response;
}

function failure(status: number, detail: string): Response {
  return {
    ok: false,
    status,
    json: () => Promise.resolve({ success: false, detail }),
  } as Response;
}

// jsdom has no fetch of its own.
function stubFetch(): jest.MockedFunction<typeof fetch> {
  const fetchMock = jest.fn<
    ReturnType<typeof fetch>,
    Parameters<typeof fetch>
  >();
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: fetchMock,
  });
  return fetchMock;
}

describe('App', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/');
    document.cookie = 'supportio_csrf=csrf-test; path=/';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Reflect.deleteProperty(globalThis, 'fetch');
  });

  it('redirects unauthenticated users to hosted login', async () => {
    stubFetch().mockResolvedValue(failure(401, 'Unauthorized'));

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Supportio Portal' }),
    ).toBeTruthy();
    expect(
      screen.getByText('Sign-in is not configured.', { exact: false }),
    ).toBeTruthy();
  });

  it('exchanges the callback code and removes it from the URL', async () => {
    window.history.replaceState(
      {},
      '',
      '/auth/callback?login_code=one-time-code',
    );
    const fetchMock = stubFetch().mockResolvedValue(success({ user }));

    render(<App />);

    expect(
      await screen.findByText('Signed in as owner@example.com'),
    ).toBeTruthy();
    expect(window.location.search).toBe('');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/login',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({ loginCode: 'one-time-code' }),
      }),
    );
  });

  it('sends the CSRF cookie in the logout header', async () => {
    const fetchMock = stubFetch()
      .mockResolvedValueOnce(success({ user }))
      .mockResolvedValueOnce(success({ loggedOut: true }));

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    const headers = new Headers(fetchMock.mock.calls[1][1]?.headers);
    expect(headers.get('X-CSRF-Token')).toBe('csrf-test');
    expect(
      await screen.findByText('Sign-in is not configured.', { exact: false }),
    ).toBeTruthy();
  });

  it('signs in from the site root, where Alt Auth redirects', async () => {
    window.history.replaceState({}, '', '/?login_code=one-time-code');
    stubFetch().mockResolvedValue(success({ user }));

    render(<App />);

    expect(
      await screen.findByText('Signed in as owner@example.com'),
    ).toBeTruthy();
    expect(window.location.search).toBe('');
  });

  it('shows why sign-in failed instead of the login page', async () => {
    window.history.replaceState({}, '', '/?login_code=used-code');
    stubFetch().mockResolvedValue(
      failure(401, 'Login code is invalid or expired.'),
    );

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Sign-in failed' }),
    ).toBeTruthy();
    expect(window.location.search).toBe('');
  });
});
