// An external service the portal depends on (Twilio, Vapi) failed or could not
// be reached. Neither the client nor our code is at fault, so it surfaces as
// 502 instead of a 400 or a generic 500.
export class UpstreamUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}
