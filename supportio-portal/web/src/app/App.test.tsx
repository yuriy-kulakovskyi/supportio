import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import axios from 'axios';
import type { AxiosRequestConfig } from 'axios';

import { App } from '@app/App';
import { useBusinessStore } from '@features/business/model/business-store';

// AG Grid and AG Charts need a real layout engine; their data is asserted
// through the pages' own text and tables instead.
jest.mock('ag-grid-react', () => ({ AgGridReact: () => null }));
jest.mock('ag-charts-react', () => ({ AgCharts: () => null }));

const user = {
  user_id: 'business-1',
  email: 'owner@example.com',
  first_name: 'Portal',
  last_name: 'Owner',
  role: 'user',
  picture: '',
  external_id: '',
};
const business = {
  id: 'business-1',
  name: 'Example Business',
  email: user.email,
  balance: 1240,
  isOnboarded: true,
  createdAt: '2025-01-01T00:00:00.000Z',
};
const phoneNumber = {
  id: 'number-1',
  number: '+14155550123',
  agentId: null,
  rentedAt: '2025-01-01T00:00:00.000Z',
  createdAt: '2025-01-01T00:00:00.000Z',
};
const apiKey = {
  id: 'api-key-1',
  scopes: ['component:read'],
  createdAt: '2025-01-01T00:00:00.000Z',
  lastUsedAt: null,
  revokedAt: null,
};
const component = {
  id: 'component-1',
  publicId: 'cmp_public-only-id',
  phoneNumberId: phoneNumber.id,
  label: 'Contact us',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
  revokedAt: null,
};
const publishableKey = {
  id: 'pk-1',
  key: 'pk_live_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  allowedOrigins: ['https://acme.com'],
  createdAt: '2025-01-01T00:00:00.000Z',
  lastUsedAt: null,
  revokedAt: null,
};
const emptyPage = { items: [], nextCursor: null };

function success(data: unknown) {
  return {
    status: 200,
    statusText: 'OK',
    headers: {},
    config: { headers: {} },
    data: { success: true, data },
  };
}

// What axios rejects with: an Error marked as an axios error.
function failure(status: number, detail: string) {
  return Object.assign(new Error(detail), {
    isAxiosError: true,
    response: {
      status,
      data: { success: false, statusCode: status, detail, title: 'Error' },
    },
  });
}

type Handler = (config: AxiosRequestConfig) => unknown;

// Answers by method and path, so the order pages ask in doesn't matter.
function serve(overrides: Record<string, Handler> = {}) {
  const routes: Record<string, Handler> = {
    'GET /auth/me': () => ({ user }),
    'GET /business/me': () => business,
    'GET /phone-numbers': () => [phoneNumber],
    'GET /agents': () => [],
    'GET /api-keys': () => [apiKey],
    'GET /components': () => [component],
    'GET /publishable-keys': () => [publishableKey],
    'GET /calls': () => ({ items: [{}, {}, {}], nextCursor: null }),
    'GET /caller-profiles': () => ({ items: [{}], nextCursor: 'next' }),
    'GET /bottlenecks': () => emptyPage,
    'POST /auth/logout': () => ({ loggedOut: true }),
    ...overrides,
  };
  return jest.spyOn(axios, 'request').mockImplementation((config) => {
    const path = (config.url ?? '').replace(/^\/api/, '').split('?')[0];
    const handler = routes[`${config.method} ${path}`];
    if (!handler) return Promise.reject(failure(404, `No mock for ${path}`));
    try {
      return Promise.resolve(success(handler(config)));
    } catch (error) {
      // Handlers throw failure(), an Error, to answer with an API error.
      return Promise.reject(
        error instanceof Error ? error : new Error(String(error)),
      );
    }
  });
}

function callsTo(spy: jest.SpyInstance, method: string, path: string) {
  return spy.mock.calls
    .map(([config]) => config as AxiosRequestConfig)
    .filter(
      (config) => config.method === method && config.url === `/api${path}`,
    );
}

describe('App', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/');
    document.cookie = 'supportio_csrf=csrf-test; path=/';
    localStorage.clear();
    useBusinessStore.setState({ business: null, failed: false });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the sign-in page to a signed-out visitor', async () => {
    serve({
      'GET /auth/me': () => {
        throw failure(401, 'Unauthorized');
      },
    });

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Welcome to Supportio' }),
    ).toBeTruthy();
    expect(
      screen.getByText('Sign-in is not configured.', { exact: false }),
    ).toBeTruthy();
  });

  it('exchanges the callback code and lands on the overview', async () => {
    window.history.replaceState({}, '', '/?login_code=one-time-code');
    const spy = serve({ 'POST /auth/login': () => ({ user }) });

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Overview' }),
    ).toBeTruthy();
    expect(window.location.search).toBe('');
    expect(callsTo(spy, 'POST', '/auth/login')[0]).toEqual(
      expect.objectContaining({
        withCredentials: true,
        data: JSON.stringify({ loginCode: 'one-time-code' }),
      }),
    );
  });

  it('shows why sign-in failed instead of the login page', async () => {
    window.history.replaceState({}, '', '/?login_code=used-code');
    serve({
      'POST /auth/login': () => {
        throw failure(401, 'Login code is invalid or expired.');
      },
    });

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Sign-in failed' }),
    ).toBeTruthy();
    expect(window.location.search).toBe('');
  });

  it('shows only the key figures on the overview', async () => {
    serve();

    render(<App />);

    const figures = await screen.findByRole('region', { name: 'Key figures' });
    await waitFor(() =>
      expect(within(figures).getByText('1 without an agent')).toBeTruthy(),
    );
    expect(within(figures).getByText('3')).toBeTruthy();
    // A full page of profiles means there are more than it holds.
    expect(within(figures).getByText('1+')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create API key' })).toBeNull();
    expect(screen.queryByText('Copy embed snippet')).toBeNull();
    expect(await screen.findByText('1,240')).toBeTruthy();
  });

  it('charts the last 30 days of calls with a table behind each chart', async () => {
    const now = new Date();
    const today = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      10,
    );
    const call = (agentId: string, durationSeconds: number) => ({
      id: `call-${agentId}-${durationSeconds}`,
      agentId,
      callerNumber: '+14155550100',
      callerName: null,
      calledAt: today.toISOString(),
      startedAt: null,
      endedAt: null,
      durationSeconds,
      summary: null,
    });
    const spy = serve({
      'GET /agents': () => [
        { id: 'agent-1', name: 'Front desk' },
        { id: 'agent-2', name: 'Billing desk' },
      ],
      'GET /calls': () => ({
        items: [
          call('agent-1', 120),
          call('agent-1', 240),
          call('agent-2', 60),
        ],
        nextCursor: null,
      }),
    });

    render(<App />);

    expect(await screen.findByText('3 calls in the last 30 days')).toBeTruthy();
    const byAgent = screen
      .getByRole('heading', { name: 'Calls by agent' })
      .closest('section') as HTMLElement;
    const rows = within(byAgent)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent);
    expect(rows).toEqual(['Front desk2', 'Billing desk1']);
    const length = screen
      .getByRole('heading', { name: 'Average call length' })
      .closest('section') as HTMLElement;
    // (120 + 240 + 60) / 3 seconds = 2.3 minutes.
    expect(within(length).getByText('2.3')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '7 days' }));
    expect(await screen.findByText('3 calls in the last 7 days')).toBeTruthy();
    const sevenDays = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 6,
    );
    expect(
      spy.mock.calls.some(([config]) =>
        String((config as AxiosRequestConfig).url).includes(
          `from=${encodeURIComponent(sevenDays.toISOString())}`,
        ),
      ),
    ).toBe(true);
  });

  it('opens each module on its own route from the sidebar', async () => {
    serve();

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Portal' });
    fireEvent.click(within(nav).getByRole('link', { name: /API keys/ }));

    expect(
      await screen.findByRole('heading', { name: 'API keys', level: 1 }),
    ).toBeTruthy();
    expect(window.location.pathname).toBe('/api-keys');
    expect(
      within(nav)
        .getByRole('link', { name: /API keys/ })
        .getAttribute('aria-current'),
    ).toBe('page');
  });

  it('collapses the sidebar and remembers it', async () => {
    serve();

    render(<App />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Collapse sidebar' }),
    );

    const toggle = screen.getByRole('button', { name: 'Expand sidebar' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(localStorage.getItem('supportio:sidebar-collapsed')).toBe('true');
  });

  it('creates an API key and shows its secret only once', async () => {
    window.history.replaceState({}, '', '/api-keys');
    const spy = serve({
      'POST /api-keys': () => ({
        ...apiKey,
        id: 'new-key',
        secret: 'sk_one-time-secret',
      }),
    });

    render(<App />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Create API key' }),
    );

    expect(await screen.findByText('sk_one-time-secret')).toBeTruthy();
    const [create] = callsTo(spy, 'POST', '/api-keys');
    expect(create.data).toBe(JSON.stringify({ scopes: ['component:read'] }));
    expect(new Headers(create.headers as HeadersInit).get('X-CSRF-Token')).toBe(
      'csrf-test',
    );
    expect(localStorage.getItem('supportio:sidebar-collapsed')).toBeNull();
  });

  it('creates a publishable key for the listed websites', async () => {
    window.history.replaceState({}, '', '/api-keys');
    const spy = serve({
      'GET /publishable-keys': () => [],
      'POST /publishable-keys': () => publishableKey,
    });

    render(<App />);
    fireEvent.change(await screen.findByLabelText('Allowed websites'), {
      target: { value: 'https://acme.com\n\nhttps://shop.acme.com, ' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Create publishable key' }),
    );

    await waitFor(() =>
      expect(callsTo(spy, 'POST', '/publishable-keys')[0]?.data).toBe(
        JSON.stringify({
          allowedOrigins: ['https://acme.com', 'https://shop.acme.com'],
        }),
      ),
    );
    expect(screen.getByRole('heading', { name: 'Secret keys' })).toBeTruthy();
  });

  it('creates an embed component and copies only its public snippet', async () => {
    window.history.replaceState({}, '', '/embed-components');
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const spy = serve({ 'POST /components': () => component });

    render(<App />);
    fireEvent.change(
      await screen.findByRole('combobox', { name: 'Active phone number' }),
      { target: { value: phoneNumber.id } },
    );
    fireEvent.change(screen.getByPlaceholderText('e.g. Contact our team'), {
      target: { value: 'Talk to us' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create component' }));

    await waitFor(() =>
      expect(callsTo(spy, 'POST', '/components')[0]?.data).toBe(
        JSON.stringify({ phoneNumberId: phoneNumber.id, label: 'Talk to us' }),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Copy embed snippet' }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        "import { SupportioPhoneNumber } from '@supportio/embed/react';\n\n" +
          '<SupportioPhoneNumber apiKey="pk_live_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" componentId="cmp_public-only-id" />',
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'JavaScript' }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy embed snippet' }));
    await waitFor(() =>
      expect(writeText).toHaveBeenLastCalledWith(
        expect.stringContaining(
          '<supportio-phone-number api-key="pk_live_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" component-id="cmp_public-only-id"></supportio-phone-number>',
        ),
      ),
    );
  });

  it('asks for a publishable key before the snippets work', async () => {
    window.history.replaceState({}, '', '/embed-components');
    serve({ 'GET /publishable-keys': () => [] });

    render(<App />);

    expect(
      await screen.findByRole('link', { name: 'Create one on API keys' }),
    ).toBeTruthy();
    expect(
      screen.getByText(/pk_live_YOUR_PUBLISHABLE_KEY/, { selector: 'pre' }),
    ).toBeTruthy();
  });

  it('adds a knowledge document from its own page', async () => {
    window.history.replaceState({}, '', '/knowledge/new');
    const spy = serve({
      'POST /knowledge/documents': () => ({ id: 'doc-1' }),
      'GET /knowledge/documents': () => [],
      'GET /knowledge/status': () => ({
        lastSnapshotAt: null,
        lastError: null,
        pending: false,
      }),
    });

    render(<App />);
    fireEvent.change(await screen.findByLabelText('Title'), {
      target: { value: 'Refunds' },
    });
    fireEvent.change(screen.getByLabelText('Content'), {
      target: { value: 'Refunds take 5 days.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add document' }));

    await waitFor(() =>
      expect(callsTo(spy, 'POST', '/knowledge/documents')[0]?.data).toBe(
        JSON.stringify({
          title: 'Refunds',
          content: 'Refunds take 5 days.',
          source: null,
        }),
      ),
    );
    expect(
      await screen.findByRole('heading', { name: 'Knowledge', level: 1 }),
    ).toBeTruthy();
  });

  it('signs out with the CSRF header and returns to sign-in', async () => {
    const spy = serve();

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));

    expect(
      await screen.findByText('Sign-in is not configured.', { exact: false }),
    ).toBeTruthy();
    const [logout] = callsTo(spy, 'POST', '/auth/logout');
    expect(new Headers(logout.headers as HeadersInit).get('X-CSRF-Token')).toBe(
      'csrf-test',
    );
  });
});
