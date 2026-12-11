import { waitFor } from '@testing-library/dom';

import { defineSupportioPhoneNumber } from './element.js';

const KEY = 'pk_live_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

function reply(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as Response;
}

const available = (number: string, label: string | null = null) =>
  reply(200, { success: true, data: { status: 'available', number, label } });
const unavailable = () =>
  reply(200, { success: true, data: { status: 'unavailable' } });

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

function mount(attributes = `api-key="${KEY}" component-id="cmp_1"`) {
  const fixture = document.createElement('div');
  fixture.innerHTML = `<supportio-phone-number ${attributes}></supportio-phone-number>`;
  document.body.append(fixture);
  return fixture.firstElementChild as HTMLElement;
}

const link = (element: HTMLElement) =>
  element.shadowRoot?.querySelector('a') as HTMLAnchorElement;

describe('<supportio-phone-number>', () => {
  beforeAll(() => {
    defineSupportioPhoneNumber();
    defineSupportioPhoneNumber(); // a second call is harmless
  });

  afterEach(() => {
    document.body.innerHTML = '';
    jest.restoreAllMocks();
    Reflect.deleteProperty(globalThis, 'fetch');
  });

  it('shows a tap-to-call link for an available number', async () => {
    stubFetch().mockResolvedValue(available('+14155550123', 'Call us'));

    const element = mount();

    expect(element.getAttribute('data-state')).toBe('loading');
    await waitFor(() =>
      expect(element.getAttribute('data-state')).toBe('available'),
    );
    expect(link(element).getAttribute('href')).toBe('tel:+14155550123');
    expect(link(element).textContent).toBe('Call us: +14155550123');
  });

  it('shows no number when the business is unavailable', async () => {
    stubFetch().mockResolvedValue(unavailable());

    const element = mount();

    await waitFor(() =>
      expect(element.getAttribute('data-state')).toBe('unavailable'),
    );
    expect(link(element).hidden).toBe(true);
    expect(link(element).hasAttribute('href')).toBe(false);
  });

  it('tells the developer, not the visitor, why it was refused', async () => {
    stubFetch().mockResolvedValue(
      reply(403, {
        success: false,
        detail:
          "This website is not one of the publishable key's allowed origins.",
      }),
    );
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const element = mount();

    await waitFor(() =>
      expect(element.getAttribute('data-state')).toBe('error'),
    );
    expect(element.shadowRoot?.textContent).toContain(
      'Phone number is temporarily unavailable.',
    );
    expect(element.shadowRoot?.textContent).not.toContain('origins');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('allowed origins'),
    );
  });

  it('asks for its key before calling the API', async () => {
    const fetchMock = stubFetch();
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    const element = mount('component-id="cmp_1"');

    await waitFor(() =>
      expect(element.getAttribute('data-state')).toBe('error'),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('loads again only when an attribute really changes', async () => {
    const fetchMock = stubFetch().mockResolvedValue(unavailable());
    const element = mount();
    await waitFor(() =>
      expect(element.getAttribute('data-state')).toBe('unavailable'),
    );

    element.setAttribute('component-id', 'cmp_1');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    element.setAttribute('component-id', 'cmp_2');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it('keeps several widgets on one page apart', async () => {
    stubFetch()
      .mockResolvedValueOnce(available('+14155550123'))
      .mockResolvedValueOnce(unavailable());

    const first = mount();
    const second = mount(`api-key="${KEY}" component-id="cmp_2"`);

    await waitFor(() =>
      expect(first.getAttribute('data-state')).toBe('available'),
    );
    await waitFor(() =>
      expect(second.getAttribute('data-state')).toBe('unavailable'),
    );
    expect(link(second).hidden).toBe(true);
  });
});
