import { SupportioPhoneNumberElement } from '@shared/widget/phone-number-element';

export function registerPhoneNumberElement(
  defaultApiBase: string | null,
): void {
  if (!customElements.get('supportio-phone-number')) {
    SupportioPhoneNumberElement.defaultApiBase = defaultApiBase;
    customElements.define(
      'supportio-phone-number',
      SupportioPhoneNumberElement,
    );
  }
}
