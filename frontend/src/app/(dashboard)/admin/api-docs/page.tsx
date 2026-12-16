import React, { Suspense } from 'react';
import { ApiDocsExplorer } from '@/components/admin/api-docs-explorer';

export default function AdminApiDocsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[320px] text-xs font-semibold text-slate-500">
          Memuat dokumentasi API FreshCareer...
        </div>
      }
    >
      <ApiDocsExplorer />
    </Suspense>
  );
}

