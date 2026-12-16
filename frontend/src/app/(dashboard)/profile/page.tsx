'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { CareerProfileView } from '@/components/profile/career-profile-view';
import { CareerProfileTab } from '@/types/career-profile';

function ProfilePageContent() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab') as CareerProfileTab | null;
  const initialTab: CareerProfileTab =
    tabParam && ['ringkasan', 'pengalaman', 'pendidikan', 'skill', 'stories'].includes(tabParam)
      ? tabParam
      : 'ringkasan';

  return <CareerProfileView initialTab={initialTab} />;
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat profil...</div>}>
      <ProfilePageContent />
    </Suspense>
  );
}
