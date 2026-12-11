import { DEFAULT_API_BASE, resolvePhoneNumber } from './client.js';

const KEY = 'pk_live_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const COMPONENT = 'cmp_AAAAAAAAAAAAAAAAAAAAAA';

function reply(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as Response;
}

// What fetch was called with, as text.
const href = (input: unknown): string =>
  input instanceof URL ? input.href : typeof input === 'string' ? input : '';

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

describe('resolvePhoneNumber', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'fetch');
  });

  it('sends the key to the production API, without cookies or caching', async () => {
    const fetchMock = stubFetch().mockResolvedValue(
      reply(200, {
        success: true,
        data: { status: 'available', number: '+14155550123', label: null },
      }),
    );

    await expect(
      resolvePhoneNumber({ apiKey: KEY, componentId: COMPONENT }),
    ).resolves.toEqual({
      status: 'available',
      number: '+14155550123',
      label: null,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(href(url)).toBe(
      `${DEFAULT_API_BASE}/public/components/${COMPONENT}`,
    );
    expect(init).toMatchObject({
      cache: 'no-store',
      credentials: 'omit',
      headers: expect.objectContaining({ 'X-Supportio-Key': KEY }) as unknown,
    });
  });

  it('uses another API base for development', async () => {
    const fetchMock = stubFetch().mockResolvedValue(
      reply(200, { success: true, data: { status: 'unavailable' } }),
    );

    await resolvePhoneNumber({
      apiKey: KEY,
      componentId: COMPONENT,
      apiBase: 'http://localhost:3001/api/',
    });

    expect(href(fetchMock.mock.calls[0][0])).toBe(
      `http://localhost:3001/api/public/components/${COMPONENT}`,
    );
  });

  it('passes on "unavailable" without a number', async () => {
    stubFetch().mockResolvedValue(
      reply(200, {
        success: true,
        data: { status: 'unavailable', number: '+14155550123' },
      }),
    );

    await expect(
      resolvePhoneNumber({ apiKey: KEY, componentId: COMPONENT }),
    ).resolves.toEqual({ status: 'unavailable' });
  });

  it.each([
    [401, 'Publishable key is missing or invalid.'],
    [403, "This website is not one of the publishable key's allowed origins."],
  ])('reports the API’s reason for a %s', async (status, detail) => {
    stubFetch().mockResolvedValue(
      reply(status, { success: false, statusCode: status, detail }),
    );

    await expect(
      resolvePhoneNumber({ apiKey: KEY, componentId: COMPONENT }),
    ).resolves.toEqual({ status: 'error', reason: detail });
  });

  it.each([
    ['a number that is not E.164', 'javascript:alert(1)'],
    ['a missing number', undefined],
  ])('refuses %s', async (_case, number) => {
    stubFetch().mockResolvedValue(
      reply(200, {
        success: true,
        data: { status: 'available', number, label: null },
      }),
    );

    await expect(
      resolvePhoneNumber({ apiKey: KEY, componentId: COMPONENT }),
    ).resolves.toMatchObject({ status: 'error' });
  });

  it('never throws when the network fails', async () => {
    stubFetch().mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(
      resolvePhoneNumber({ apiKey: KEY, componentId: COMPONENT }),
    ).resolves.toEqual({
      status: 'error',
      reason: 'Supportio could not be reached.',
    });
  });

  it('rejects an API base that is not http(s)', async () => {
    const fetchMock = stubFetch();

    await expect(
      resolvePhoneNumber({
        apiKey: KEY,
        componentId: COMPONENT,
        apiBase: 'javascript:alert(1)',
      }),
    ).resolves.toMatchObject({ status: 'error' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
