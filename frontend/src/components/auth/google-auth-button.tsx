'use client';

import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { useAuthStore } from '@/store/use-auth-store';

interface GoogleTokenClientResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClientError {
  type?: string;
  message?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: GoogleTokenClientResponse) => void;
            error_callback?: (error: GoogleTokenClientError) => void;
          }) => GoogleTokenClient;
        };
      };
    };
  }
}

const GOOGLE_GSI_SRC = 'https://accounts.google.com/gsi/client';
const ENV_GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || '';

let gsiLoadPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Identity hanya tersedia di browser'));
  }

  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }

  if (gsiLoadPromise) {
    return gsiLoadPromise;
  }

  gsiLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GOOGLE_GSI_SRC}"]`,
    );
    if (existing) {
      if (window.google?.accounts?.oauth2) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gsiLoadPromise = null;
          reject(new Error('Gagal memuat Google Identity Services'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GOOGLE_GSI_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gsiLoadPromise = null;
      reject(new Error('Gagal memuat script login Google dari accounts.google.com'));
    };
    document.head.appendChild(script);
  });

  return gsiLoadPromise;
}

interface GoogleAuthButtonProps {
  label?: string;
  disabled?: boolean;
  onError: (message: string | null) => void;
  onAuthenticated: () => Promise<void> | void;
}

/**
 * Shared Google OAuth button powered by Google Identity Services (OAuth2 popup),
 * verifying tokens against POST /api/v1/auth/google.
 */
export function GoogleAuthButton({
  label = 'Google',
  disabled = false,
  onError,
  onAuthenticated,
}: GoogleAuthButtonProps) {
  const loginWithGoogle = useAuthStore((state) => state.loginWithGoogle);
  const [clientId, setClientId] = useState<string>(ENV_GOOGLE_CLIENT_ID);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  useEffect(() => {
    if (clientId) {
      loadGoogleIdentityScript().catch(() => {
        // Script akan dicoba muat ulang saat tombol diklik
      });
      return;
    }

    let cancelled = false;
    apiClient
      .get<unknown, { enabled?: boolean; clientId?: string | null }>('/auth/google/config')
      .then((cfg) => {
        if (!cancelled && cfg?.enabled && cfg.clientId) {
          setClientId(cfg.clientId);
          loadGoogleIdentityScript().catch(() => {
            // Abaikan error preload
          });
        }
      })
      .catch(() => {
        // Backend mungkin belum aktif atau belum mengonfigurasi GOOGLE_CLIENT_ID
      });

    return () => {
      cancelled = true;
    };
  }, [clientId]);

  const handleClick = async () => {
    onError(null);
    setIsGoogleLoading(true);

    try {
      let resolvedClientId = clientId;
      if (!resolvedClientId) {
        try {
          const cfg = await apiClient.get<
            unknown,
            { enabled?: boolean; clientId?: string | null }
          >('/auth/google/config');
          if (cfg?.enabled && cfg.clientId) {
            resolvedClientId = cfg.clientId;
            setClientId(cfg.clientId);
          }
        } catch {
          // Ditangani di bawah
        }
      }

      if (!resolvedClientId) {
        onError(
          'Login Google belum dikonfigurasi. Isi GOOGLE_CLIENT_ID (backend) & NEXT_PUBLIC_GOOGLE_CLIENT_ID (frontend) dengan Google OAuth Client ID Anda.',
        );
        setIsGoogleLoading(false);
        return;
      }

      await loadGoogleIdentityScript();
      const initTokenClient = window.google?.accounts?.oauth2?.initTokenClient;
      if (!initTokenClient) {
        throw new Error('Modul OAuth Google browser tidak siap. Muat ulang halaman dan coba lagi.');
      }

      const tokenClient = initTokenClient({
        client_id: resolvedClientId,
        scope: 'openid email profile',
        callback: async (tokenResponse) => {
          if (tokenResponse.error || !tokenResponse.access_token) {
            onError(
              tokenResponse.error_description ||
                'Autentikasi Google dibatalkan atau gagal memperoleh akses.',
            );
            setIsGoogleLoading(false);
            return;
          }

          try {
            await loginWithGoogle({ accessToken: tokenResponse.access_token });
            await onAuthenticated();
          } catch (err: unknown) {
            const msg =
              err instanceof Error ? err.message : 'Gagal masuk dengan akun Google Anda.';
            onError(msg);
          } finally {
            setIsGoogleLoading(false);
          }
        },
        error_callback: (err) => {
          setIsGoogleLoading(false);
          if (err?.type === 'popup_closed') {
            return;
          }
          onError(
            'Popup login Google gagal dibuka atau diblokir browser. Izinkan popup lalu coba lagi.',
          );
        },
      });

      tokenClient.requestAccessToken({ prompt: 'select_account' });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memulai autentikasi dengan Google.';
      onError(msg);
      setIsGoogleLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled || isGoogleLoading}
      className="w-full py-2.5 px-4 rounded-xl border border-[#DCE4E2] bg-white hover:bg-slate-50 disabled:opacity-65 disabled:cursor-not-allowed text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
    >
      {isGoogleLoading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin text-teal-primary" />
          <span>Menghubungkan Google...</span>
        </>
      ) : (
        <>
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
          </svg>
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
