interface PublicComponentResponse {
  success: true;
  data:
    | {
        status: 'available';
        number: string;
        label: string | null;
      }
    | {
        status: 'unavailable';
      };
}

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
  <p class="status" role="status" aria-live="polite"></p>
  <a hidden></a>
`;

const PHONE_NUMBER_PATTERN = /^\+[1-9]\d{1,14}$/;

export class SupportioPhoneNumberElement extends HTMLElement {
  // Where the API is when the embed sets no api-base: the widget's entry
  // works it out from its own script URL, so a snippet needs only that URL
  // and the component id.
  static defaultApiBase: string | null = null;

  private readonly status: HTMLParagraphElement;
  private readonly link: HTMLAnchorElement;
  private requestController: AbortController | null = null;
  // Set by connectedCallback. Until then attribute callbacks don't load: on
  // an upgrade they fire once per existing attribute, before connecting, and
  // each would otherwise send its own request.
  private started = false;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    shadow.innerHTML = TEMPLATE;
    this.status = shadow.querySelector('.status')!;
    this.link = shadow.querySelector('a')!;
  }

  static get observedAttributes(): string[] {
    return ['api-base', 'component-id'];
  }

  connectedCallback(): void {
    this.started = true;
    void this.load();
  }

  disconnectedCallback(): void {
    this.started = false;
    this.requestController?.abort();
  }

  attributeChangedCallback(
    _name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (this.started && oldValue !== newValue) void this.load();
  }

  private async load(): Promise<void> {
    this.requestController?.abort();
    const controller = new AbortController();
    this.requestController = controller;
    this.showStatus('Loading phone number...');

    try {
      const componentId = this.getAttribute('component-id');
      const apiBase =
        this.getAttribute('api-base') ??
        SupportioPhoneNumberElement.defaultApiBase;
      if (!componentId || !apiBase) {
        throw new Error('Widget configuration is missing.');
      }

      const base = new URL(apiBase);
      if (base.protocol !== 'https:' && base.protocol !== 'http:') {
        throw new Error('Unsupported API URL protocol.');
      }

      const endpoint = new URL(
        `${base.pathname.replace(/\/+$/, '')}/public/components/${encodeURIComponent(componentId)}`,
        base.origin,
      );
      const response = await fetch(endpoint, {
        cache: 'no-store',
        credentials: 'omit',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!response.ok) throw new Error('The component request failed.');

      const payload: unknown = await response.json();
      if (controller.signal.aborted) return;
      this.renderResponse(payload);
    } catch {
      if (controller.signal.aborted) return;
      this.showStatus('Phone number is temporarily unavailable.');
      this.setAttribute('data-state', 'error');
    }
  }

  private renderResponse(payload: unknown): void {
    if (!isPublicComponentResponse(payload)) {
      this.showStatus('Phone number is temporarily unavailable.');
      this.setAttribute('data-state', 'error');
      return;
    }

    if (payload.data.status === 'unavailable') {
      this.showStatus('Phone number is unavailable.');
      this.setAttribute('data-state', 'unavailable');
      return;
    }

    const { number, label } = payload.data;
    if (!PHONE_NUMBER_PATTERN.test(number)) {
      this.showStatus('Phone number is temporarily unavailable.');
      this.setAttribute('data-state', 'error');
      return;
    }

    this.status.textContent = '';
    this.link.href = `tel:${number}`;
    this.link.textContent = label ? `${label}: ${number}` : number;
    this.link.hidden = false;
    this.setAttribute('data-state', 'available');
  }

  private showStatus(message: string): void {
    this.status.textContent = message;
    this.link.removeAttribute('href');
    this.link.textContent = '';
    this.link.hidden = true;
    this.setAttribute('data-state', 'loading');
  }
}

function isPublicComponentResponse(
  value: unknown,
): value is PublicComponentResponse {
  if (typeof value !== 'object' || value === null || !('success' in value)) {
    return false;
  }
  const response = value as { success?: unknown; data?: unknown };
  if (
    response.success !== true ||
    typeof response.data !== 'object' ||
    response.data === null
  ) {
    return false;
  }

  const data = response.data as Record<string, unknown>;
  if (data.status === 'unavailable') return true;
  return (
    data.status === 'available' &&
    typeof data.number === 'string' &&
    (typeof data.label === 'string' || data.label === null)
  );
}
