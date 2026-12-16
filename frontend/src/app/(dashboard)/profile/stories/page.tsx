'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { CareerProfileView } from '@/components/profile/career-profile-view';

function StoryVaultContent() {
  const searchParams = useSearchParams();
  const fromAudit = searchParams.get('fromAudit') === 'true';
  const suggestedStory = searchParams.get('suggestedStory') || undefined;
  const metric = searchParams.get('metric') || undefined;

  return (
    <CareerProfileView
      initialTab="stories"
      autoOpenNewStory={fromAudit}
      initialStoryAction={suggestedStory}
      initialStoryMetric={metric}
    />
  );
}

export default function StoryVaultPage() {
  return (
    <Suspense
      fallback={<div className="p-8 text-center text-xs text-slate-400">Memuat Story Vault...</div>}
    >
      <StoryVaultContent />
    </Suspense>
  );
}
