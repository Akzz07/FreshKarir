import React, { Suspense } from 'react';
import { AuthScreen } from '@/components/auth/auth-screen';

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-white text-xs font-semibold text-slate-500">
          Memuat halaman masuk FreshCareer...
        </div>
      }
    >
      <AuthScreen defaultMode="login" />
    </Suspense>
  );
}
