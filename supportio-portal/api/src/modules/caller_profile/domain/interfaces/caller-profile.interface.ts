// A profile is born from the caller's first call.
export interface NewCallerProfile {
  id: string;
  businessId: string;
  phoneNumber: string;
  name: string | null;
  calledAt: Date;
}
