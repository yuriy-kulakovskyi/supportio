import { LOCAL_HOSTNAMES } from '@modules/publishable_key/domain/constants/publishable-key.constants';
import { InvalidAllowedOriginError } from '@modules/publishable_key/domain/errors/publishable-key.errors';

// A website allowed to use a publishable key, in the form browsers send in
// the Origin header (scheme://host[:port]), so the check is an exact match.
export class AllowedOrigin {
  public readonly value: string;

  constructor(input: string) {
    const trimmed = input.trim();
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      throw new InvalidAllowedOriginError(trimmed);
    }

    const local = LOCAL_HOSTNAMES.includes(url.hostname);
    const secure =
      url.protocol === 'https:' || (url.protocol === 'http:' && local);
    // Only a bare origin of one site: a path, query or credentials would
    // never match the Origin header, and a wildcard would match many sites.
    const bare =
      /^[a-z0-9.-]+$/.test(url.hostname) &&
      (url.pathname === '/' || url.pathname === '') &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password;

    if (!secure || !bare) throw new InvalidAllowedOriginError(trimmed);
    this.value = url.origin;
  }
}
