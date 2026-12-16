import { create } from 'zustand';
import { apiClient } from '@/lib/api-client';

export interface CreditBalance {
  totalBalance: number;
  heldBalance: number;
  availableBalance: number;
}

interface CreditState {
  totalBalance: number;
  heldBalance: number;
  availableBalance: number;
  isLoading: boolean;
  fetchBalance: () => Promise<void>;
  setBalance: (balance: Partial<CreditBalance>) => void;
}

export const useCreditStore = create<CreditState>((set) => ({
  totalBalance: 0,
  heldBalance: 0,
  availableBalance: 0,
  isLoading: false,

  fetchBalance: async () => {
    set({ isLoading: true });
    try {
      const balance = await apiClient.get<unknown, CreditBalance>('/credits/balance');
      set({
        totalBalance: balance.totalBalance ?? 0,
        heldBalance: balance.heldBalance ?? 0,
        availableBalance: balance.availableBalance ?? 0,
        isLoading: false,
      });
    } catch {
      set({ isLoading: false });
    }
  },

  setBalance: (balance) => {
    set((state) => ({
      ...state,
      ...balance,
    }));
  },
}));
