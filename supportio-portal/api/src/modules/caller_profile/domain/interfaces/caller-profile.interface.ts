// A profile is born from the caller's first call.
export interface NewCallerProfile {
  id: string;
  businessId: string;
  phoneNumber: string;
  name: string | null;
  calledAt: Date;
}

// One stored call, as the call module hands it over. A hidden number is null.
export interface RecordedCall {
  businessId: string;
  phoneNumber: string | null;
  name: string | null;
  calledAt: Date;
}
