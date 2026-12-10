import { registerPhoneNumberElement } from '@shared/widget/register-phone-number-element';
import { waitFor } from '@testing-library/dom';

// Its own file, so the element is still undefined here: a customer's page
// usually has the markup before the widget script, and the script upgrades it.
describe('SupportioPhoneNumberElement upgrade', () => {
  it('sends one request per widget and uses the default API base', async () => {
    const fetchMock = jest.fn<
      ReturnType<typeof fetch>,
      Parameters<typeof fetch>
    >(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            success: true,
            data: { status: 'available', number: '+14155550123', label: null },
          }),
      } as Response),
    );
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      value: fetchMock,
    });
    document.body.innerHTML = `
      <supportio-phone-number component-id="cmp_1"></supportio-phone-number>
      <supportio-phone-number component-id="cmp_2"></supportio-phone-number>
    `;

    registerPhoneNumberElement('https://app.supportio.example/api');

    const widgets = document.querySelectorAll('supportio-phone-number');
    for (const widget of widgets) {
      await waitFor(() =>
        expect(widget.getAttribute('data-state')).toBe('available'),
      );
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      fetchMock.mock.calls.map(([url]) =>
        url instanceof URL ? url.href : url,
      ),
    ).toEqual([
      'https://app.supportio.example/api/public/components/cmp_1',
      'https://app.supportio.example/api/public/components/cmp_2',
    ]);
  });
});
