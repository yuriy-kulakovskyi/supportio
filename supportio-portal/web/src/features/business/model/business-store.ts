import { create } from 'zustand';

import { getBusiness } from '@shared/api/portal-api';
import type { BusinessProfile } from '@shared/api/portal-api.interfaces';

interface BusinessState {
  business: BusinessProfile | null;
  failed: boolean;
  load: () => Promise<void>;
  set: (business: BusinessProfile) => void;
  clear: () => void;
}

// The signed-in business, shared by the shell (name, balance) and the
// profile page, so a rename shows everywhere at once.
export const useBusinessStore = create<BusinessState>((set) => ({
  business: null,
  failed: false,
  load: async () => {
    try {
      set({ business: await getBusiness(), failed: false });
    } catch {
      set({ failed: true });
    }
  },
  set: (business) => set({ business, failed: false }),
  clear: () => set({ business: null, failed: false }),
}));
