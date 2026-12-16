'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Upload,
  Sparkles,
  Clock,
  FileText,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  LayoutDashboard,
  Kanban,
  CheckCircle2,
  Plus,
  X,
  Briefcase,
} from 'lucide-react';
import { useAuthStore } from '@/store/use-auth-store';
import { useCreditStore } from '@/store/use-credit-store';
import { apiClient, isMockPreviewSession } from '@/lib/api-client';
import { FullProfile } from '@/types/career-profile';
import { ApplicationItem, ApplicationStage } from '@/types/application';
import { ApplicationKanban } from '@/components/dashboard/application-kanban';
import { NewApplicationModal } from '@/components/dashboard/new-application-modal';

interface DashboardCvDoc {
  id: string;
  originalFilename?: string;
  status?: string;
  auditReports?: Array<{
    overallScore?: number | string;
    createdAt?: string;
  }>;
}

interface DashboardJobEval {
  id: string;
  globalScore: number | string;
  finalDecision: string;
  confidence: string;
  postingLegitimacySignal?: string;
  jobDescription?: {
    jobTitle?: string;
    companyName?: string;
  };
}

interface DashboardCreditHold {
  id: string;
  referenceType?: string;
  reservedAmount: number;
  status: string;
}

const MOCK_PREVIEW_EVALUATIONS: DashboardJobEval[] = [
  {
    id: 'mock-eval-1',
    globalScore: 4.6,
    finalDecision: 'STRONG_APPLY',
    confidence: 'HIGH',
    postingLegitimacySignal: 'ACTIVE',
    jobDescription: { companyName: 'Arunika Bank', jobTitle: 'Junior Data Analyst' },
  },
  {
    id: 'mock-eval-2',
    globalScore: 4.2,
    finalDecision: 'APPLY',
    confidence: 'HIGH',
    postingLegitimacySignal: 'ACTIVE',
    jobDescription: { companyName: 'Nusantara Digital', jobTitle: 'Frontend Engineer' },
  },
];

function calculateProfileCompleteness(profile: Partial<FullProfile> | null): number {
  if (!profile) return 0;
  let score = 0;
  if (profile.headline?.trim()) score += 15;
  if (profile.summary?.trim()) score += 15;
  if (profile.phone?.trim() || profile.locationCity?.trim()) score += 10;
  if (Array.isArray(profile.workExperiences) && profile.workExperiences.length > 0) score += 20;
  if (Array.isArray(profile.educations) && profile.educations.length > 0) score += 15;
  if (Array.isArray(profile.skills) && profile.skills.length > 0) score += 10;
  if (Array.isArray(profile.starStories) && profile.starStories.length > 0) score += 15;
  return Math.min(100, score);
}

function getDecisionBadge(decision: string): { label: string; className: string } {
  const normalized = decision.toUpperCase();
  if (normalized === 'STRONG_APPLY') {
    return {
      label: 'Strong Apply',
      className: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    };
  }
  if (normalized === 'APPLY') {
    return { label: 'Apply', className: 'bg-teal-50 text-teal-700 border border-teal-200' };
  }
  if (normalized === 'CONSIDER') {
    return { label: 'Consider', className: 'bg-amber-50 text-amber-700 border border-amber-200' };
  }
  return { label: 'Skip', className: 'bg-rose-50 text-rose-700 border border-rose-200' };
}

function getHoldLabel(referenceType?: string): string {
  const ref = (referenceType || '').toUpperCase();
  if (ref.includes('JOB')) return 'Analisis Kecocokan Lowongan';
  if (ref.includes('CV')) return 'Audit / Ekstraksi CV ATS';
  if (ref.includes('RESUME')) return 'Penyesuaian / Ekspor Resume';
  if (ref.includes('COVER')) return 'Pembuatan Cover Letter';
  return 'Proses AI Berjalan';
}

export default function DashboardPage() {
  const { user } = useAuthStore();
  const { availableBalance, totalBalance, heldBalance, fetchBalance } = useCreditStore();
  const [starStoryCount, setStarStoryCount] = useState<number>(0);
  const [profileCompleteness, setProfileCompleteness] = useState<number>(0);
  const [cvDocsCount, setCvDocsCount] = useState<number>(0);
  const [latestCvScore, setLatestCvScore] = useState<number | null>(null);
  const [cvScoreDelta, setCvScoreDelta] = useState<number | null>(null);
  const [jobEvaluations, setJobEvaluations] = useState<DashboardJobEval[]>([]);
  const [activeHolds, setActiveHolds] = useState<DashboardCreditHold[]>([]);
  const [isLoadingOverview, setIsLoadingOverview] = useState(true);

  // View state
  const [activeTab, setActiveTab] = useState<'overview' | 'kanban'>('overview');
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [isLoadingApplications, setIsLoadingApplications] = useState(true);
  const [appErrorBanner, setAppErrorBanner] = useState<string | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);

  const loadApplications = useCallback(async () => {
    setIsLoadingApplications(true);
    try {
      const res = await apiClient.get<
        unknown,
        { items?: ApplicationItem[] } | ApplicationItem[]
      >('/applications');
      const items = Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : [];
      setApplications(items);
    } catch (err) {
      setAppErrorBanner(
        err instanceof Error
          ? `Gagal memuat papan lamaran dari server: ${err.message}`
          : 'Gagal memuat data papan lamaran dari server.',
      );
    } finally {
      setIsLoadingApplications(false);
    }
  }, []);

  useEffect(() => {
    fetchBalance();
    loadApplications();

    const loadOverviewData = async () => {
      if (isMockPreviewSession()) {
        setStarStoryCount(2);
        setProfileCompleteness(82);
        setCvDocsCount(1);
        setLatestCvScore(78);
        setCvScoreDelta(6);
        setJobEvaluations(MOCK_PREVIEW_EVALUATIONS);
        setActiveHolds([]);
        setIsLoadingOverview(false);
        return;
      }

      try {
        const [profileRes, cvRes, jobsRes, holdsRes] = await Promise.allSettled([
          apiClient.get<FullProfile>('/career-profile'),
          apiClient.get<DashboardCvDoc[]>('/cv'),
          apiClient.get<DashboardJobEval[]>('/jobs/history'),
          apiClient.get<DashboardCreditHold[]>('/credits/holds'),
        ]);

        if (profileRes.status === 'fulfilled') {
          const pData =
            (profileRes.value as unknown as { data?: FullProfile })?.data ??
            (profileRes.value as unknown as FullProfile);
          setStarStoryCount(Array.isArray(pData?.starStories) ? pData.starStories.length : 0);
          setProfileCompleteness(calculateProfileCompleteness(pData));
        }

        if (cvRes.status === 'fulfilled') {
          const rawDocs = Array.isArray(cvRes.value)
            ? cvRes.value
            : ((cvRes.value as unknown as { data?: DashboardCvDoc[] })?.data ?? []);
          const realDocs = rawDocs.filter((d) => d?.id && d.id !== 'cv-aulia-default');
          setCvDocsCount(realDocs.length);

          const scores = realDocs
            .map((d) => d.auditReports?.[0]?.overallScore)
            .filter((s): s is number | string => s !== undefined && s !== null)
            .map((s) => Math.round(Number(s)))
            .filter((n) => Number.isFinite(n));

          if (scores.length > 0 && scores[0] !== undefined) {
            setLatestCvScore(scores[0]);
            if (scores.length >= 2 && scores[1] !== undefined) {
              setCvScoreDelta(scores[0] - scores[1]);
            }
          } else {
            setLatestCvScore(null);
            setCvScoreDelta(null);
          }
        }

        if (jobsRes.status === 'fulfilled') {
          const rawEvals = Array.isArray(jobsRes.value)
            ? jobsRes.value
            : ((jobsRes.value as unknown as { data?: DashboardJobEval[] })?.data ?? []);
          setJobEvaluations(rawEvals);
        }

        if (holdsRes.status === 'fulfilled') {
          const rawHolds = Array.isArray(holdsRes.value)
            ? holdsRes.value
            : ((holdsRes.value as unknown as { data?: DashboardCreditHold[] })?.data ?? []);
          setActiveHolds(rawHolds.filter((h) => h?.status === 'ACTIVE'));
        }
      } finally {
        setIsLoadingOverview(false);
      }
    };

    loadOverviewData();
  }, [fetchBalance, loadApplications]);

  const handleUpdateStage = async (id: string, newStage: ApplicationStage) => {
    const previousApplications = applications;
    setAppErrorBanner(null);

    const todayDate = new Date().toISOString().split('T')[0];
    setApplications((prev) =>
      prev.map((app) =>
        app.id === id
          ? {
              ...app,
              stage: newStage,
              appliedDate:
                app.stage === 'SAVED' && newStage !== 'SAVED' && !app.appliedDate
                  ? todayDate
                  : app.appliedDate,
              updatedAt: new Date().toISOString(),
            }
          : app,
      ),
    );

    try {
      const updated = await apiClient.patch<unknown, ApplicationItem>(
        `/applications/${id}/stage`,
        { stage: newStage },
      );
      setApplications((prev) => prev.map((app) => (app.id === id ? updated : app)));
    } catch (err) {
      setApplications(previousApplications);
      setAppErrorBanner(
        err instanceof Error
          ? `Gagal memperbarui tahap lamaran (perubahan dibatalkan): ${err.message}`
          : 'Gagal memperbarui tahap lamaran.',
      );
    }
  };

  const handleAddApplication = async (newApp: Omit<ApplicationItem, 'id' | 'updatedAt'>) => {
    const previousApplications = applications;
    const tempId = `temp-${Date.now()}`;
    setAppErrorBanner(null);

    const optimisticItem: ApplicationItem = {
      ...newApp,
      id: tempId,
      updatedAt: new Date().toISOString(),
    };
    setApplications((prev) => [optimisticItem, ...prev]);

    try {
      const created = await apiClient.post<unknown, ApplicationItem>('/applications', newApp);
      setApplications((prev) => prev.map((app) => (app.id === tempId ? created : app)));
    } catch (err) {
      setApplications(previousApplications);
      setAppErrorBanner(
        err instanceof Error
          ? `Gagal menyimpan kartu lamaran baru: ${err.message}`
          : 'Gagal menyimpan kartu lamaran baru.',
      );
    }
  };

  const handleUpdateNotes = async (id: string, notes: string) => {
    const previousApplications = applications;
    setAppErrorBanner(null);
    setApplications((prev) =>
      prev.map((app) =>
        app.id === id ? { ...app, notes, updatedAt: new Date().toISOString() } : app,
      ),
    );

    try {
      const updated = await apiClient.patch<unknown, ApplicationItem>(`/applications/${id}`, {
        notes,
      });
      setApplications((prev) => prev.map((app) => (app.id === id ? updated : app)));
    } catch (err) {
      setApplications(previousApplications);
      setAppErrorBanner(
        err instanceof Error
          ? `Gagal memperbarui catatan lamaran: ${err.message}`
          : 'Gagal memperbarui catatan lamaran.',
      );
    }
  };

  const handleDeleteApplication = async (id: string) => {
    const previousApplications = applications;
    setAppErrorBanner(null);
    setApplications((prev) => prev.filter((app) => app.id !== id));

    try {
      await apiClient.delete(`/applications/${id}`);
    } catch (err) {
      setApplications(previousApplications);
      setAppErrorBanner(
        err instanceof Error
          ? `Gagal menghapus kartu lamaran: ${err.message}`
          : 'Gagal menghapus kartu lamaran.',
      );
    }
  };

  const currentDateFormatted = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const firstName = user?.fullName?.split(' ')[0] || 'Kandidat';
  const strongApplyCount = jobEvaluations.filter(
    (e) => e.finalDecision?.toUpperCase() === 'STRONG_APPLY',
  ).length;
  const applyCount = jobEvaluations.filter((e) => e.finalDecision?.toUpperCase() === 'APPLY').length;
  const topEvaluation = jobEvaluations[0] || null;

  const nextActionBanner = (() => {
    if (isLoadingOverview) {
      return {
        title: 'Memuat ringkasan akun Anda...',
        desc: 'Menyinkronkan profil karier, status CV ATS, dan riwayat analisis lowongan Anda.',
        href: '/profile',
        cta: 'Lihat Profil',
      };
    }
    if (cvDocsCount === 0 && profileCompleteness < 40) {
      return {
        title: 'Langkah Pertama: Unggah CV atau Lengkapi Career Profile',
        desc: 'Unggah CV PDF/DOCX Anda untuk audit ATS otomatis dan mengisi pengalaman, pendidikan, serta skill profilmu.',
        href: '/cv',
        cta: 'Unggah CV Pertama',
      };
    }
    if (cvDocsCount > 0 && latestCvScore === null) {
      return {
        title: 'CV Sudah Diunggah — Jalankan Audit Kesiapan ATS Pertama',
        desc: 'Dapatkan skor 3-pilar ATS dan rekomendasi perbaikan kalimat terukur hanya dengan 2 kredit.',
        href: '/cv',
        cta: 'Audit CV Sekarang',
      };
    }
    if (starStoryCount === 0) {
      return {
        title: 'Bangun Story Vault: Tambahkan STAR Story Pertama Anda',
        desc: 'AI hanya mengutip fakta dan metrik terverifikasi dari Story Vault saat membuat resume dan cover letter.',
        href: '/profile/stories',
        cta: 'Tambah STAR Story',
      };
    }
    if (!topEvaluation) {
      return {
        title: 'Siap Melamar: Evaluasi Kecocokan Lowongan Pertamamu',
        desc: 'Buka Radar Lowongan atau tempel deskripsi pekerjaan untuk mendapat skor kecocokan 5D dan risiko ghost job.',
        href: '/jobs',
        cta: 'Buka Radar Lowongan',
      };
    }
    const company = topEvaluation.jobDescription?.companyName || 'Target Perusahaan';
    const title = topEvaluation.jobDescription?.jobTitle || 'Posisi Target';
    return {
      title: `Rekomendasi Aksi Hari Ini: Tindak Lanjuti ${title} di ${company}`,
      desc: `Skor kecocokan ${Number(topEvaluation.globalScore).toFixed(1)}/5.0 (${getDecisionBadge(topEvaluation.finalDecision).label}). Siapkan resume ATS atau surat lamaran terverifikasi.`,
      href: '/jobs',
      cta: 'Lihat Analisis',
    };
  })();

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header Sambutan & Tombol Aksi Cepat */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs text-slate-500 font-medium tracking-wide">
            {currentDateFormatted}
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Halo, {firstName}
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/cv"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#DCE4E2] hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition-all shadow-sm"
          >
            <Upload className="w-4 h-4 text-slate-500" />
            <span>Unggah CV</span>
          </Link>
          <Link
            href="/jobs"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-primary hover:bg-teal-dark text-white text-xs sm:text-sm font-semibold transition-all shadow-sm shadow-teal-primary/20"
          >
            <Sparkles className="w-4 h-4" />
            <span>Analisis lowongan baru</span>
          </Link>
        </div>
      </div>

      {/* Smart Next-Best-Action Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-teal-soft/80 via-white to-teal-soft/40 border border-teal-primary/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-teal-primary text-white shadow-sm">
            <CheckCircle2 className="w-5 h-5" />
          </span>
          <div>
            <h4 className="text-xs sm:text-sm font-bold text-slate-900">
              {nextActionBanner.title}
            </h4>
            <p className="text-xs text-slate-600">{nextActionBanner.desc}</p>
          </div>
        </div>
        <Link
          href={nextActionBanner.href}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-teal-primary/30 hover:bg-teal-50 text-teal-dark text-xs font-semibold whitespace-nowrap transition-colors"
        >
          <span>{nextActionBanner.cta}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* 4 Kartu KPI Utama */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white border border-[#E3EAE8] shadow-card flex flex-col justify-between">
          <span className="text-xs text-slate-500 font-medium">Kredit tersedia</span>
          <div className="my-2">
            <span className="text-3xl font-extrabold text-slate-900 font-mono">
              {availableBalance}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 font-mono leading-tight">
            {totalBalance} saldo, {heldBalance} ditahan
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white border border-[#E3EAE8] shadow-card flex flex-col justify-between">
          <span className="text-xs text-slate-500 font-medium">Skor ATS CV</span>
          <div className="my-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900 font-mono">
              {isLoadingOverview ? '...' : latestCvScore !== null ? latestCvScore : '—'}
            </span>
            {cvScoreDelta !== null && cvScoreDelta !== 0 && (
              <span
                className={`text-xs font-semibold inline-flex items-center gap-0.5 ${
                  cvScoreDelta > 0 ? 'text-emerald-600' : 'text-amber-600'
                }`}
              >
                <TrendingUp className="w-3 h-3" /> {cvScoreDelta > 0 ? `+${cvScoreDelta}` : cvScoreDelta} pts
              </span>
            )}
          </div>
          <span className="text-[11px] text-slate-500 leading-tight">
            {latestCvScore !== null
              ? `${cvDocsCount} dokumen CV tersimpan`
              : 'Belum ada CV diaudit'}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white border border-[#E3EAE8] shadow-card flex flex-col justify-between">
          <span className="text-xs text-slate-500 font-medium">Lowongan dianalisis</span>
          <div className="my-2">
            <span className="text-3xl font-extrabold text-slate-900 font-mono">
              {isLoadingOverview ? '...' : jobEvaluations.length}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 leading-tight">
            {jobEvaluations.length > 0
              ? `${strongApplyCount} Strong Apply, ${applyCount} Apply`
              : 'Belum ada evaluasi lowongan'}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white border border-[#E3EAE8] shadow-card flex flex-col justify-between">
          <span className="text-xs text-slate-500 font-medium">Story terverifikasi</span>
          <div className="my-2">
            <span className="text-3xl font-extrabold text-slate-900 font-mono">
              {isLoadingOverview ? '...' : starStoryCount}
            </span>
          </div>
          <span className="text-[11px] text-teal-dark font-medium leading-tight">
            Tersimpan di Story Vault
          </span>
        </div>
      </div>

      {/* Error Banner Sinkronisasi Pelacak Lamaran */}
      {appErrorBanner && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{appErrorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setAppErrorBanner(null)}
            className="text-rose-500 hover:text-rose-700"
            aria-label="Tutup error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tab Switcher: Overview vs Kanban */}
      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
        <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-xl">
          <button
            onClick={() => setActiveTab('overview')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'overview'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>Ringkasan Eksekutif</span>
          </button>

          <button
            onClick={() => setActiveTab('kanban')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'kanban'
                ? 'bg-white text-teal-dark shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Kanban className="w-4 h-4 text-teal-primary" />
            <span>Pelacak Lamaran (Kanban)</span>
            <span className="px-1.5 rounded-full text-[10px] bg-teal-50 text-teal-primary font-mono">
              {applications.length}
            </span>
          </button>
        </div>

        {activeTab === 'kanban' && (
          <button
            onClick={() => setIsNewModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-primary hover:bg-teal-dark text-white text-xs font-semibold shadow-sm transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Lamaran</span>
          </button>
        )}
      </div>

      {/* TAB 1: RINGKASAN EKSEKUTIF (LAYAR W02 ASLI) */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.75fr_1fr] gap-6 items-start">
          {/* Kolom Kiri: Tabel Analisis Lowongan Terbaru */}
          <section className="bg-white rounded-2xl border border-[#E3EAE8] p-5 shadow-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-slate-900">Analisis lowongan terbaru</h2>
              <Link
                href="/jobs"
                className="text-xs font-semibold text-teal-primary hover:text-teal-dark hover:underline flex items-center gap-1"
              >
                <span>Lihat semua</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            {isLoadingOverview ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Memuat riwayat analisis lowongan...
              </div>
            ) : jobEvaluations.length === 0 ? (
              <div className="py-10 px-4 text-center border border-dashed border-[#DCE4E2] rounded-xl bg-slate-50/60 space-y-3">
                <div className="w-10 h-10 rounded-xl bg-teal-softest text-teal-primary flex items-center justify-center mx-auto">
                  <Briefcase className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-xs font-bold text-slate-800">
                    Belum Ada Lowongan yang Dianalisis
                  </h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                    Jelajahi Radar Lowongan otomatis atau tempel deskripsi lowongan incaranmu untuk mendapat skor kecocokan 5D dan deteksi sinyal ghost job.
                  </p>
                </div>
                <Link
                  href="/jobs"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-primary hover:bg-teal-dark text-white text-xs font-semibold transition-colors shadow-sm"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Analisis Lowongan Pertama</span>
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E3EAE8] text-slate-400 font-semibold uppercase tracking-wider text-[10.5px]">
                      <th className="pb-2.5">Perusahaan</th>
                      <th className="pb-2.5">Posisi</th>
                      <th className="pb-2.5">Skor</th>
                      <th className="pb-2.5">Keputusan</th>
                      <th className="pb-2.5">Bukti</th>
                      <th className="pb-2.5">Lowongan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3EAE8] text-slate-700">
                    {jobEvaluations.slice(0, 4).map((ev) => {
                      const decisionMeta = getDecisionBadge(ev.finalDecision);
                      const isSuspicious =
                        ev.postingLegitimacySignal &&
                        ev.postingLegitimacySignal !== 'ACTIVE';
                      return (
                        <tr key={ev.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3 font-semibold text-slate-900">
                            {ev.jobDescription?.companyName || 'Perusahaan Target'}
                          </td>
                          <td className="py-3">{ev.jobDescription?.jobTitle || 'Posisi'}</td>
                          <td className="py-3 font-mono font-bold text-slate-900 text-sm">
                            {Number(ev.globalScore).toFixed(1)}
                          </td>
                          <td className="py-3">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${decisionMeta.className}`}
                            >
                              {decisionMeta.label}
                            </span>
                          </td>
                          <td className="py-3">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                                ev.confidence === 'HIGH'
                                  ? 'bg-teal-soft text-teal-dark'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {ev.confidence || 'MEDIUM'}
                            </span>
                          </td>
                          <td className="py-3">
                            {isSuspicious ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                                <AlertTriangle className="w-3 h-3 text-amber-600" />
                                Perlu Cek
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-emerald-50 text-emerald-700">
                                Aktif
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Kolom Kanan: Proses Berjalan & Kelengkapan Profil */}
          <div className="space-y-4">
            <section className="bg-white rounded-2xl border border-[#E3EAE8] p-5 shadow-card">
              <h2 className="text-sm font-bold text-slate-900 mb-3">Sedang diproses</h2>
              {activeHolds.length > 0 ? (
                <div className="space-y-2.5">
                  {activeHolds.map((hold) => (
                    <div
                      key={hold.id}
                      className="p-3 rounded-xl bg-slate-50 border border-[#E3EAE8] flex items-center justify-between"
                    >
                      <div className="flex items-center gap-3">
                        <span className="p-2 rounded-lg bg-teal-soft text-teal-primary">
                          <Clock className="w-4 h-4 animate-spin" />
                        </span>
                        <div>
                          <h3 className="text-xs font-bold text-slate-900 leading-tight">
                            {getHoldLabel(hold.referenceType)}
                          </h3>
                          <span className="text-[11px] text-slate-500 font-mono">
                            Menahan {hold.reservedAmount} kredit
                          </span>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-teal-soft text-teal-dark border border-teal-primary/20">
                        Memproses
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-slate-50/70 border border-dashed border-[#DCE4E2] flex items-center gap-3 text-xs text-slate-500">
                  <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>Tidak ada proses AI yang sedang menunggu antrean.</span>
                </div>
              )}
              <p className="mt-3 text-[11px] text-slate-400">
                Kredit dikembalikan otomatis jika proses gagal (Zero Credit Loss).
              </p>
            </section>

            <section className="bg-white rounded-2xl border border-[#E3EAE8] p-5 shadow-card">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-900">Kelengkapan profil</span>
                <span className="text-xs font-extrabold text-teal-primary font-mono">
                  {isLoadingOverview ? '...' : `${profileCompleteness}%`}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden mb-2.5">
                <div
                  className="h-full bg-teal-primary rounded-full transition-all duration-500"
                  style={{ width: `${profileCompleteness}%` }}
                />
              </div>
              <p className="text-xs text-slate-500 leading-snug">
                {profileCompleteness >= 80
                  ? 'Profil karier dan Story Vault sudah siap mendukung tailoring resume & analisis lowongan.'
                  : profileCompleteness === 0
                    ? 'Lengkapi ringkasan, pengalaman, pendidikan, atau impor dari CV agar AI mengenal latar belakangmu.'
                    : 'Tambahkan pengalaman, skill, dan STAR Story untuk meningkatkan akurasi pencocokan AI.'}
              </p>
              <Link
                href={profileCompleteness < 50 ? '/profile' : '/profile/stories'}
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-teal-primary hover:text-teal-dark hover:underline"
              >
                <span>
                  {profileCompleteness < 50 ? 'Lengkapi Career Profile' : 'Lengkapi Story Vault'}
                </span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: PAPAN KANBAN PELACAK LAMARAN */}
      {activeTab === 'kanban' &&
        (isLoadingApplications && applications.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E3EAE8] p-8 text-center text-xs text-slate-500">
            Memuat data pelacak lamaran dari database...
          </div>
        ) : (
          <ApplicationKanban
            applications={applications}
            onUpdateStage={handleUpdateStage}
            onOpenNewModal={() => setIsNewModalOpen(true)}
            onUpdateNotes={handleUpdateNotes}
            onDeleteApplication={handleDeleteApplication}
          />
        ))}

      {/* Modal Tambah Lamaran */}
      <NewApplicationModal
        isOpen={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        onAdd={handleAddApplication}
      />
    </div>
  );
}
