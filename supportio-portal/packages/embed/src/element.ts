import { resolvePhoneNumber } from './client.js';
import type { Resolution } from './client.js';

export const ELEMENT_NAME = 'supportio-phone-number';

const TEMPLATE = `
  <style>
    :host {
      display: inline-block;
      font: inherit;
    }
    .status {
      margin: 0;
    }
    a {
      color: inherit;
    }
  </style>
  <p class="status" part="status" role="status" aria-live="polite"></p>
  <a part="link" hidden></a>
`;

// The visitor never learns why; the developer finds the reason in the console.
const MESSAGES = {
  loading: 'Loading phone number…',
  unavailable: 'Phone number is unavailable.',
  error: 'Phone number is temporarily unavailable.',
} as const;

// <supportio-phone-number api-key="pk_live_…" component-id="cmp_…">
// Styles are its own (Shadow DOM), so the host page's CSS can't break it;
// ::part(link) and ::part(status) let the page restyle it on purpose.
export class SupportioPhoneNumberElement extends HTMLElement {
  static get observedAttributes(): string[] {
    return ['api-key', 'component-id', 'api-base'];
  }

  private readonly status: HTMLParagraphElement;
  private readonly link: HTMLAnchorElement;
  private controller: AbortController | null = null;
  // Set by connectedCallback. Until then attribute callbacks don't load: on
  // an upgrade they fire once per existing attribute, before connecting, and
  // each would otherwise send its own request.
  private started = false;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    shadow.innerHTML = TEMPLATE;
    this.status = shadow.querySelector('.status') as HTMLParagraphElement;
    this.link = shadow.querySelector('a') as HTMLAnchorElement;
  }

  connectedCallback(): void {
    this.started = true;
    void this.load();
  }

  disconnectedCallback(): void {
    this.started = false;
    this.controller?.abort();
  }

  attributeChangedCallback(
    _name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (this.started && oldValue !== newValue) void this.load();
  }

  private async load(): Promise<void> {
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    this.show('loading');

    const apiKey = this.getAttribute('api-key');
    const componentId = this.getAttribute('component-id');
    const resolution: Resolution =
      apiKey && componentId
        ? await resolvePhoneNumber({
            apiKey,
            componentId,
            apiBase: this.getAttribute('api-base') ?? undefined,
            signal: controller.signal,
          })
        : {
            status: 'error',
            reason: 'Set both api-key and component-id on the element.',
          };
    // A newer load (or a disconnect) took over meanwhile.
    if (controller.signal.aborted) return;

    if (resolution.status === 'available') {
      this.status.textContent = '';
      this.link.href = `tel:${resolution.number}`;
      this.link.textContent = resolution.label
        ? `${resolution.label}: ${resolution.number}`
        : resolution.number;
      this.link.hidden = false;
      this.setAttribute('data-state', 'available');
      return;
    }

    if (resolution.status === 'error') {
      console.warn(`Supportio embed: ${resolution.reason}`);
    }
    this.show(resolution.status);
  }

  private show(state: 'loading' | 'unavailable' | 'error'): void {
    this.status.textContent = MESSAGES[state];
    this.link.removeAttribute('href');
    this.link.textContent = '';
    this.link.hidden = true;
    this.setAttribute('data-state', state);
  }
}

// Safe to call more than once, e.g. from several bundles on one page.
export function defineSupportioPhoneNumber(): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(ELEMENT_NAME)) {
    customElements.define(ELEMENT_NAME, SupportioPhoneNumberElement);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    [ELEMENT_NAME]: SupportioPhoneNumberElement;
  }
}
