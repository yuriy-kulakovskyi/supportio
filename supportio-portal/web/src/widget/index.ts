import { registerPhoneNumberElement } from '@shared/widget/register-phone-number-element';

// Read while the script runs: currentScript is null afterwards. The widget
// is served by the portal, which serves the API under /api on the same host.
const script = document.currentScript;
const defaultApiBase =
  script instanceof HTMLScriptElement && script.src
    ? new URL('/api', script.src).href
    : null;

registerPhoneNumberElement(defaultApiBase);
