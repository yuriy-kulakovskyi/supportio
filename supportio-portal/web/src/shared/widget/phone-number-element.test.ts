import { registerPhoneNumberElement } from '@shared/widget/register-phone-number-element';
import { waitFor } from '@testing-library/dom';

registerPhoneNumberElement(null);

const API_BASE = 'https://portal.example/api';
const COMPONENT_ID = 'cmp_123';

function mountWidget(): HTMLElement {
  const fixture = document.createElement('div');
  fixture.innerHTML = `
    <supportio-phone-number
      api-base="${API_BASE}"
      component-id="${COMPONENT_ID}"
    ></supportio-phone-number>
  `;
  document.body.append(fixture);
  return fixture.firstElementChild as HTMLElement;
}

function response(data: unknown, ok = true): Response {
  return {
    ok,
    json: () => Promise.resolve({ success: true, data }),
  } as Response;
}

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

describe('SupportioPhoneNumberElement embed', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    jest.restoreAllMocks();
    Reflect.deleteProperty(globalThis, 'fetch');
  });

  it('renders the number as a tap-to-call link inside an HTML page', async () => {
    const fetchMock = stubFetch().mockResolvedValue(
      response({
        status: 'available',
        number: '+14155550123',
        label: 'Acme Support',
      }),
    );

    const widget = mountWidget();

    await waitFor(() =>
      expect(widget.getAttribute('data-state')).toBe('available'),
    );

    const link = widget.shadowRoot?.querySelector('a');
    expect(link?.getAttribute('href')).toBe('tel:+14155550123');
    expect(link?.textContent).toBe('Acme Support: +14155550123');
    expect(widget.getAttribute('data-state')).toBe('available');
    const [url, options] = fetchMock.mock.calls[0] ?? [];
    expect(url instanceof URL ? url.href : url).toBe(
      'https://portal.example/api/public/components/cmp_123',
    );
    expect(options).toMatchObject({
      cache: 'no-store',
      credentials: 'omit',
    });
  });

  it('shows loading and unavailable states without exposing a number', async () => {
    let resolveRequest!: (value: Response) => void;
    stubFetch().mockReturnValue(
      new Promise<Response>((resolve) => (resolveRequest = resolve)),
    );

    const widget = mountWidget();
    expect(widget.shadowRoot?.textContent).toContain('Loading phone number...');
    expect(widget.shadowRoot?.querySelector('a')?.hidden).toBe(true);

    resolveRequest(response({ status: 'unavailable' }));
    await waitFor(() =>
      expect(widget.getAttribute('data-state')).toBe('unavailable'),
    );

    expect(widget.shadowRoot?.textContent).toContain(
      'Phone number is unavailable.',
    );
    expect(widget.shadowRoot?.textContent).not.toContain('+14155550123');
    expect(widget.shadowRoot?.querySelector('a')?.hidden).toBe(true);
    expect(widget.getAttribute('data-state')).toBe('unavailable');
  });

  it('shows a generic error state on network and malformed-data failures', async () => {
    const fetchMock = stubFetch().mockRejectedValue(new Error('offline'));
    const widget = mountWidget();
    await waitFor(() =>
      expect(widget.getAttribute('data-state')).toBe('error'),
    );
    expect(widget.shadowRoot?.textContent).toContain(
      'Phone number is temporarily unavailable.',
    );
    expect(widget.shadowRoot?.querySelector('a')?.hidden).toBe(true);

    fetchMock.mockResolvedValue(response({ status: 'available' }));
    const malformedWidget = mountWidget();
    await waitFor(() =>
      expect(malformedWidget.getAttribute('data-state')).toBe('error'),
    );
    expect(malformedWidget.shadowRoot?.querySelector('a')?.hidden).toBe(true);
  });

  it('supports multiple widget instances independently', async () => {
    stubFetch()
      .mockResolvedValueOnce(
        response({
          status: 'available',
          number: '+14155550123',
          label: null,
        }),
      )
      .mockResolvedValueOnce(response({ status: 'unavailable' }));

    const first = mountWidget();
    const second = mountWidget();
    await waitFor(() =>
      expect(first.getAttribute('data-state')).toBe('available'),
    );
    await waitFor(() =>
      expect(second.getAttribute('data-state')).toBe('unavailable'),
    );

    expect(first.shadowRoot?.querySelector('a')?.textContent).toBe(
      '+14155550123',
    );
    expect(second.shadowRoot?.querySelector('a')?.hidden).toBe(true);
  });

  it('shows the error state when the API answers with an error', async () => {
    for (const status of [400, 429, 500]) {
      stubFetch().mockResolvedValue({
        ok: false,
        status,
        json: () => Promise.resolve({ success: false }),
      } as Response);

      const widget = mountWidget();
      await waitFor(() =>
        expect(widget.getAttribute('data-state')).toBe('error'),
      );
      expect(widget.shadowRoot?.querySelector('a')?.hidden).toBe(true);
    }
  });

  it('refuses a number that is not E.164', async () => {
    stubFetch().mockResolvedValue(
      response({
        status: 'available',
        number: 'javascript:alert(1)',
        label: null,
      }),
    );

    const widget = mountWidget();
    await waitFor(() =>
      expect(widget.getAttribute('data-state')).toBe('error'),
    );
    expect(widget.shadowRoot?.querySelector('a')?.hasAttribute('href')).toBe(
      false,
    );
  });

  it('reloads only when an attribute really changes', async () => {
    const fetchMock = stubFetch().mockResolvedValue(
      response({ status: 'unavailable' }),
    );
    const widget = mountWidget();
    await waitFor(() =>
      expect(widget.getAttribute('data-state')).toBe('unavailable'),
    );

    widget.setAttribute('component-id', COMPONENT_ID);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    widget.setAttribute('component-id', 'cmp_456');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });
});
