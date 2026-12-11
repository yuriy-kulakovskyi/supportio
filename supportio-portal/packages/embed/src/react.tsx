import { createElement, useEffect } from 'react';

import { defineSupportioPhoneNumber, ELEMENT_NAME } from './element.js';

export interface SupportioPhoneNumberProps {
  // The business's publishable key (pk_live_…).
  apiKey: string;
  // The component's public id (cmp_…).
  componentId: string;
  // Only for development: another Supportio API than production.
  apiBase?: string;
  className?: string;
}

// The custom element, for React: one implementation, the same isolated
// styles. Defined in an effect, so it also renders on a server, where it
// stays an empty tag until the browser takes over.
export function SupportioPhoneNumber({
  apiKey,
  componentId,
  apiBase,
  className,
}: SupportioPhoneNumberProps) {
  useEffect(() => {
    defineSupportioPhoneNumber();
  }, []);

  return createElement(ELEMENT_NAME, {
    'api-key': apiKey,
    'component-id': componentId,
    'api-base': apiBase,
    className,
  });
}
