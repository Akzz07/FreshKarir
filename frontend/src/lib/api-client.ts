import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000/api/v1';

export function isMockPreviewSession(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(localStorage.getItem('freshcareer_access_token')?.startsWith('mock-'));
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 90000,
});

// Request Interceptor: Otomatis menyuntikkan Access Token
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('freshcareer_access_token');
      if (token && token !== 'undefined' && token !== 'null' && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error: unknown) => Promise.reject(error),
);

// Response Interceptor: Unpack otomatis envelope backend { success: true, data: ... }
apiClient.interceptors.response.use(
  (response) => {
    // Jika backend menggunakan TransformInterceptor: kembalikan payload data langsung
    if (response.data && typeof response.data === 'object' && 'data' in response.data) {
      return response.data.data;
    }
    return response.data;
  },
  (error: AxiosError<{ message?: string | string[]; error?: string; statusCode?: number }>) => {
    // Abaikan redirect 401 jika terjadi pada panggilan endpoint autentikasi
    const requestUrl = error.config?.url || '';
    const isAuthEndpoint =
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/google') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/verify-email');

    if (error.response?.status === 401 && !isAuthEndpoint) {
      if (typeof window !== 'undefined') {
        const token = localStorage.getItem('freshcareer_access_token');
        // Jangan putus sesi jika sedang menggunakan token pengujian mock lokal
        if (!token?.startsWith('mock-')) {
          localStorage.removeItem('freshcareer_access_token');
          localStorage.removeItem('freshcareer_refresh_token');
          localStorage.removeItem('freshcareer_user');
          if (!window.location.pathname.startsWith('/login')) {
            window.location.href = '/login';
          }
        }
      }
    }

    const errorMsg =
      error.response?.data?.message ||
      error.response?.data?.error ||
      error.message ||
      'Terjadi kesalahan pada sistem';

    const formattedMessage = Array.isArray(errorMsg) ? errorMsg.join(', ') : errorMsg;
    const formattedError = new Error(formattedMessage) as Error & {
      statusCode?: number;
      isNetworkError?: boolean;
    };
    formattedError.statusCode = error.response?.status;
    formattedError.isNetworkError = !error.response;
    return Promise.reject(formattedError);
  },
);
