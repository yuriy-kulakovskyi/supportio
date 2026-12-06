// A number Twilio offers for sale. It is not ours until rented, so it has no id.
export interface AvailablePhoneNumber {
  readonly number: string;
  readonly locality: string | null;
  readonly region: string | null;
  readonly country: string;
  readonly capabilities: { readonly voice: boolean; readonly sms: boolean };
}
