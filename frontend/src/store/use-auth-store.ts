import { create } from 'zustand';
import { apiClient } from '@/lib/api-client';

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: string;
}

export interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
}

export interface RegisterResult {
  message: string;
  userId: string;
  email: string;
  autoActivated?: boolean;
  requiresEmailVerification?: boolean;
  signupCreditsGranted?: number;
}

export interface GoogleAuthPayload {
  idToken?: string;
  accessToken?: string;
}

interface AuthResponsePayload {
  tokens?: {
    accessToken: string;
    refreshToken: string;
  };
  accessToken?: string;
  refreshToken?: string;
  user: User;
}

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: (payload: GoogleAuthPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<RegisterResult>;
  verifyEmail: (token: string) => Promise<{ message: string }>;
  logout: () => Promise<void>;
  initialize: () => void;
}

function persistAuthResponse(
  response: AuthResponsePayload,
  setState: (partial: Partial<AuthState>) => void,
): void {
  const accessToken = response.tokens?.accessToken || response.accessToken;
  const refreshToken = response.tokens?.refreshToken || response.refreshToken;
  const user = response.user;

  if (!accessToken) {
    throw new Error('Access token tidak ditemukan dalam respons autentikasi backend');
  }

  if (typeof window !== 'undefined') {
    localStorage.setItem('freshcareer_access_token', accessToken);
    if (refreshToken) {
      localStorage.setItem('freshcareer_refresh_token', refreshToken);
    }
    localStorage.setItem('freshcareer_user', JSON.stringify(user));
  }

  setState({
    accessToken,
    refreshToken: refreshToken || null,
    user,
    isAuthenticated: true,
    isLoading: false,
  });
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  refreshToken: null,
  isAuthenticated: false,
  isLoading: true,

  initialize: () => {
    if (typeof window === 'undefined') return;

    try {
      const token = localStorage.getItem('freshcareer_access_token');
      const refreshToken = localStorage.getItem('freshcareer_refresh_token');
      const userStr = localStorage.getItem('freshcareer_user');

      if (token && token !== 'undefined' && userStr) {
        const user = JSON.parse(userStr) as User;
        set({
          accessToken: token,
          refreshToken: refreshToken && refreshToken !== 'undefined' ? refreshToken : null,
          user,
          isAuthenticated: true,
          isLoading: false,
        });
        return;
      }
    } catch {
      localStorage.removeItem('freshcareer_access_token');
      localStorage.removeItem('freshcareer_refresh_token');
      localStorage.removeItem('freshcareer_user');
    }

    set({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,
    });
  },

  login: async (email: string, password: string) => {
    set({ isLoading: true });
    try {
      const response = await apiClient.post<unknown, AuthResponsePayload>('/auth/login', {
        email,
        password,
      });

      persistAuthResponse(response, set);
    } catch (error) {
      // Fallback dev & offline testing HANYA aktif di non-production saat backend tidak terjangkau (network/connection error),
      // TIDAK pernah aktif jika backend merespons dengan error HTTP (misal 401/403 kredensial salah / akun disuspend).
      const errObj = error as
        | (Error & { statusCode?: number; isNetworkError?: boolean })
        | undefined;
      const isNetworkConnectionFailure =
        errObj?.isNetworkError === true ||
        (!errObj?.statusCode &&
          Boolean(
            errObj?.message?.includes('Network Error') ||
              errObj?.message?.includes('ECONNREFUSED') ||
              errObj?.message?.includes('Failed to fetch') ||
              errObj?.message?.includes('timeout'),
          ));

      if (process.env.NODE_ENV !== 'production' && isNetworkConnectionFailure) {
        const normalizedEmail = email.toLowerCase().trim();
        if (normalizedEmail === 'admin@freshcareer.id' && password === 'Password123!') {
          const adminUser: User = {
            id: 'admin-super-01',
            email: 'admin@freshcareer.id',
            fullName: 'Super Administrator FreshCareer',
            role: 'SUPER_ADMIN',
          };
          const mockToken = 'mock-superadmin-jwt-token';
          if (typeof window !== 'undefined') {
            localStorage.setItem('freshcareer_access_token', mockToken);
            localStorage.setItem('freshcareer_user', JSON.stringify(adminUser));
          }
          set({
            accessToken: mockToken,
            refreshToken: null,
            user: adminUser,
            isAuthenticated: true,
            isLoading: false,
          });
          return;
        }

        if (normalizedEmail === 'aulia.rahma@mail.com' && password === 'Password123!') {
          const candidateUser: User = {
            id: 'user-aulia-01',
            email: 'aulia.rahma@mail.com',
            fullName: 'Aulia Rahma',
            role: 'CANDIDATE',
          };
          const mockToken = 'mock-candidate-jwt-token';
          if (typeof window !== 'undefined') {
            localStorage.setItem('freshcareer_access_token', mockToken);
            localStorage.setItem('freshcareer_user', JSON.stringify(candidateUser));
          }
          set({
            accessToken: mockToken,
            refreshToken: null,
            user: candidateUser,
            isAuthenticated: true,
            isLoading: false,
          });
          return;
        }
      }

      set({ isLoading: false });
      throw error;
    }
  },

  loginWithGoogle: async (payload: GoogleAuthPayload) => {
    set({ isLoading: true });
    try {
      const response = await apiClient.post<unknown, AuthResponsePayload>('/auth/google', payload);
      persistAuthResponse(response, set);
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },

  register: async (payload: RegisterPayload): Promise<RegisterResult> => {
    set({ isLoading: true });
    try {
      const result = await apiClient.post<unknown, RegisterResult>('/auth/register', {
        fullName: payload.fullName.trim(),
        email: payload.email.trim().toLowerCase(),
        password: payload.password,
      });

      const autoActivated =
        result.autoActivated !== false && result.requiresEmailVerification !== true;

      if (autoActivated) {
        await get().login(payload.email.trim().toLowerCase(), payload.password);
      } else {
        set({ isLoading: false });
      }

      return result;
    } catch (error) {
      const errObj = error as
        | (Error & { statusCode?: number; isNetworkError?: boolean })
        | undefined;
      const isNetworkConnectionFailure =
        errObj?.isNetworkError === true ||
        (!errObj?.statusCode &&
          Boolean(
            errObj?.message?.includes('Network Error') ||
              errObj?.message?.includes('ECONNREFUSED') ||
              errObj?.message?.includes('Failed to fetch') ||
              errObj?.message?.includes('timeout'),
          ));

      if (process.env.NODE_ENV !== 'production' && isNetworkConnectionFailure) {
        const mockUser: User = {
          id: `mock-user-${Date.now()}`,
          email: payload.email.trim().toLowerCase(),
          fullName: payload.fullName.trim(),
          role: 'CANDIDATE',
        };
        const mockToken = 'mock-candidate-jwt-token';
        if (typeof window !== 'undefined') {
          localStorage.setItem('freshcareer_access_token', mockToken);
          localStorage.setItem('freshcareer_user', JSON.stringify(mockUser));
        }
        set({
          accessToken: mockToken,
          refreshToken: null,
          user: mockUser,
          isAuthenticated: true,
          isLoading: false,
        });
        return {
          message: 'Mode Pratinjau Offline: Akun kandidat demo dibuat.',
          userId: mockUser.id,
          email: mockUser.email,
          autoActivated: true,
          requiresEmailVerification: false,
          signupCreditsGranted: 10,
        };
      }

      set({ isLoading: false });
      throw error;
    }
  },

  verifyEmail: async (token: string): Promise<{ message: string }> => {
    return apiClient.post<unknown, { message: string }>('/auth/verify-email', {
      token: token.trim(),
    });
  },

  logout: async () => {
    try {
      const refreshToken = typeof window !== 'undefined' ? localStorage.getItem('freshcareer_refresh_token') : null;
      if (refreshToken) {
        await apiClient.post('/auth/logout', { refreshToken }).catch(() => {
          // Abaikan kegagalan network saat logout
        });
      }
    } finally {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('freshcareer_access_token');
        localStorage.removeItem('freshcareer_refresh_token');
        localStorage.removeItem('freshcareer_user');
      }

      set({
        user: null,
        accessToken: null,
        refreshToken: null,
        isAuthenticated: false,
      });
    }
  },
}));
