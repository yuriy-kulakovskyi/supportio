import { render, waitFor } from '@testing-library/react';

import { SupportioPhoneNumber } from './react.js';

const KEY = 'pk_live_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

describe('<SupportioPhoneNumber>', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'fetch');
  });

  it('renders the element and shows the number', async () => {
    const fetchMock = jest.fn<
      ReturnType<typeof fetch>,
      Parameters<typeof fetch>
    >(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: {
              status: 'available',
              number: '+14155550123',
              label: null,
            },
          }),
      } as Response),
    );
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      value: fetchMock,
    });

    const { container } = render(
      <SupportioPhoneNumber
        apiBase="http://localhost:3001/api"
        apiKey={KEY}
        className="call-us"
        componentId="cmp_1"
      />,
    );

    const element = container.querySelector('supportio-phone-number');
    expect(element?.getAttribute('api-key')).toBe(KEY);
    expect(element?.getAttribute('class')).toBe('call-us');
    await waitFor(() =>
      expect(element?.getAttribute('data-state')).toBe('available'),
    );
    expect(element?.shadowRoot?.querySelector('a')?.getAttribute('href')).toBe(
      'tel:+14155550123',
    );
    // Defined after React rendered it: still one request, not one per attribute.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
