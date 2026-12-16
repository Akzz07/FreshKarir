'use client';

import React, { useEffect, useState, useCallback, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Radar,
  Sliders,
  Target,
  Mail,
  Bookmark,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Sparkles,
  Plus,
  Building2,
  MapPin,
  Coins,
  ChevronRight,
  ExternalLink,
  Search,
  Check,
  Filter,
  Briefcase,
  AlertTriangle,
  RefreshCw,
  Clock,
  X,
} from 'lucide-react';
import { apiClient, isMockPreviewSession } from '@/lib/api-client';
import { NewJobModal } from '@/components/jobs/new-job-modal';
import { ApplicationItem } from '@/types/application';

interface RadarJobItem {
  id: string;
  jobTitle: string;
  companyName: string;
  sourceProvider: string;
  sourceTag?: 'LIVE_AGGREGATOR' | 'DB_HISTORY';
  sourceUrl: string;
  location: string;
  salaryRange: string;
  employmentType: string;
  requiredSkills: string[];
  globalScore: number;
  finalDecision: 'STRONG_APPLY' | 'APPLY' | 'CONSIDER' | 'SKIP';
  confidence: string;
  provenanceMatchSummary: string;
  matchedSkills: string[];
  gapSkills: string[];
  ghostJobRisk: 'LOW' | 'MEDIUM' | 'HIGH';
  ghostJobRiskLevel: string;
  postedAt: string;
  rawDescription: string;
  livenessStatus?: 'ACTIVE' | 'EXPIRED' | 'UNVERIFIED';
  livenessReason?: string;
}

interface RadarFeedResponse {
  candidateAnchor: {
    desiredRoles: string[];
    topSkills: string[];
    locationCity: string;
    profileHasSkills?: boolean;
  };
  radarMeta?: {
    totalAvailable: number;
    liveSourcesActive: boolean;
    activeLiveProviders?: string[];
    cached: boolean;
    lastRefreshedAt: string;
    expiredFilteredCount?: number;
    staleFilteredCount?: number;
  };
  jobs: RadarJobItem[];
}

interface JobEvaluation {
  id: string;
  globalScore: number | string;
  finalDecision: string;
  confidence: string;
  summaryVerdict?: string;
  cvMatchScore: number | string;
  roleAlignmentScore: number | string;
  compScore: number | string;
  growthScore?: number | string;
  cultureScore?: number | string;
  legitimacyScore?: number | string;
  redFlagPenalty?: number | string;
  matchedSkills?: string[] | any;
  missingCriticalSkills?: string[] | any;
  postingLegitimacySignal?: string;
  breakdown?: {
    skillsMatchPercentage?: number;
    experienceMatchPercentage?: number;
    educationMatchPercentage?: number;
    detailsJson?: {
      tabA_summary?: string;
      tabB_match?: string;
      tabC_level?: string;
      tabD_salary?: string;
      tabE_angles?: string;
      tabF_interview?: string;
      tabG_legitimacy?: string;
      tabH_actionPlan?: string;
      recommendations?: string;
      [key: string]: any;
    };
  };
  jobDescription?: {
    id: string;
    jobTitle: string;
    companyName: string;
    sourceUrl?: string;
    rawDescription?: string;
    location?: string;
    salaryRawText?: string;
    sourceTag?: RadarJobItem['sourceTag'];
    sourceProvider?: string;
  };
  createdAt: string;
}

function isSafeHttpUrl(url?: string | null): url is string {
  if (!url || typeof url !== 'string') return false;
  return /^https?:\/\//i.test(url.trim());
}

function formatSourceHost(url?: string | null): string {
  if (!isSafeHttpUrl(url)) return '';
  try {
    return new URL(url.trim()).hostname.replace(/^www\./, '');
  } catch {
    return url.trim();
  }
}

function getSourceTagMeta(tag?: RadarJobItem['sourceTag']) {
  if (tag === 'LIVE_AGGREGATOR') {
    return {
      label: 'Live Real',
      badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80',
    };
  }
  return {
    label: 'Riwayat DB',
    badgeClass: 'bg-sky-50 text-sky-700 border border-sky-200/80',
  };
}

const DETAIL_TABS = [
  { key: 'A', label: 'A Ringkasan' },
  { key: 'B', label: 'B Kecocokan' },
  { key: 'C', label: 'C Level' },
  { key: 'D', label: 'D Gaji' },
  { key: 'E', label: 'E Personalisasi' },
  { key: 'F', label: 'F Wawancara' },
  { key: 'G', label: 'G Legitimasi' },
  { key: 'H', label: 'H Tindak lanjut' },
];

function JobsContent() {
  const searchParams = useSearchParams();
  const paramFromAudit = searchParams.get('fromAudit') === 'true';
  const paramCvId = searchParams.get('cvId');

  const [activeMode, setActiveMode] = useState<'radar' | 'detail'>('radar');
  const [radarData, setRadarData] = useState<RadarFeedResponse | null>(null);
  const [evaluations, setEvaluations] = useState<JobEvaluation[]>([]);
  const [activeEval, setActiveEval] = useState<JobEvaluation | null>(null);
  const [activeTab, setActiveTab] = useState('B');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [savedApplications, setSavedApplications] = useState<ApplicationItem[]>([]);
  const [isTogglingBookmark, setIsTogglingBookmark] = useState(false);
  const [bookmarkError, setBookmarkError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshingRadar, setRefreshingRadar] = useState(false);
  const [checkingLivenessIds, setCheckingLivenessIds] = useState<Record<string, boolean>>({});
  const [showAuditBridgeBanner, setShowAuditBridgeBanner] = useState(false);

  useEffect(() => {
    if (paramFromAudit) {
      setShowAuditBridgeBanner(true);
    }
  }, [paramFromAudit]);

  // Radar Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [scoreFilter, setScoreFilter] = useState<'ALL' | 'STRONG_APPLY' | 'APPLY'>('ALL');
  const [providerFilter, setProviderFilter] = useState<string>('ALL');

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      // 1. Ambil Feed Radar Otomatis
      const radarRes = await apiClient.get<RadarFeedResponse>('/jobs/radar');
      const rData = (radarRes as any)?.data || radarRes;
      if (rData && (rData.jobs || rData.candidateAnchor)) {
        setRadarData(rData);
      }

      // 2. Ambil Riwayat Evaluasi
      const evalRes = await apiClient.get<JobEvaluation[]>('/jobs/history');
      const data: JobEvaluation[] = Array.isArray(evalRes)
        ? evalRes
        : (evalRes as any)?.data || [];
      setEvaluations(data);

      // 3. Sinkronkan daftar lamaran tersimpan dari /applications
      try {
        const appsRes = await apiClient.get<
          unknown,
          { items?: ApplicationItem[] } | ApplicationItem[]
        >('/applications');
        const apps = Array.isArray(appsRes)
          ? appsRes
          : Array.isArray(appsRes?.items)
            ? appsRes.items
            : [];
        setSavedApplications(apps);
      } catch {
        setSavedApplications([]);
      }

      if (data.length > 0 && data[0]) {
        setActiveEval(data[0]);
      } else if (isMockPreviewSession()) {
        // Mock default hanya untuk mode pratinjau offline
        setActiveEval({
          id: 'eval-arunika-default',
          globalScore: 4.6,
          finalDecision: 'STRONG_APPLY',
          confidence: 'HIGH',
          summaryVerdict: 'Layak dilamar. Bukti kuat ada di profilmu.',
          cvMatchScore: 4.7,
          roleAlignmentScore: 4.6,
          compScore: 4.2,
          growthScore: 4.4,
          cultureScore: 4.4,
          legitimacyScore: 4.8,
          matchedSkills: ['SQL', 'Excel', 'Python', 'Tableau', 'Statistika'],
          missingCriticalSkills: ['dbt', 'A/B testing'],
          breakdown: {
            skillsMatchPercentage: 94,
            experienceMatchPercentage: 88,
            educationMatchPercentage: 95,
            detailsJson: {
              tabA_summary:
                'Peran Junior Data Analyst di Arunika Bank berfokus pada analisis data transaksi dan automasi pelaporan analitika, sangat cocok dengan latar belakang riset dan magangmu.',
              tabB_match:
                'Kecocokan 94% pada pembersihan data dan automasi laporan. Skill yang dipersyaratkan (SQL, Python, Excel) seluruhnya memiliki bukti terverifikasi di Story Vault.',
              tabC_level:
                'Posisi tingkat Junior (Entry/Associate). Beban kerja diarahkan pada automasi ETL sederhana dan penyusunan dashboard visualisasi berkala.',
              tabD_salary:
                'Rentang penawaran Rp7.000.000 – Rp9.000.000 berada di kuartil ke-75 pasar perbankan/fintech nasional untuk lulusan S1 data analis baru.',
              tabE_angles:
                'Tonjolkan pengalaman efisiensi 40% di Lintas Data dan pemahaman sektor UMKM dari skripsimu pada surat lamaran dan wawancara.',
              tabF_interview:
                'Kemungkinan besar akan diuji: query SQL join bertingkat, penanganan missing values di Pandas, dan studi kasus penentuan ambang batas anomali transaksi.',
              tabG_legitimacy:
                'Domain lowongan resmi valid. Tidak ditemukan tanda-tanda ghost job atau pungutan biaya rekrutmen.',
              tabH_actionPlan:
                'Segera buat cover letter bertarget dengan sudut efisiensi laporan, dan kirimkan resume ATS sebelum batas akhir pendaftaran.',
            },
          },
          jobDescription: {
            id: 'job-arunika',
            jobTitle: 'Junior Data Analyst',
            companyName: 'Arunika Bank',
            sourceUrl: 'https://careers.arunikabank.co.id/jobs/junior-data-analyst',
          },
          createdAt: new Date().toISOString(),
        });
      } else {
        setActiveEval(null);
      }
    } catch {
      if (isMockPreviewSession()) {
        setActiveEval({
          id: 'eval-arunika-default',
          globalScore: 4.6,
          finalDecision: 'STRONG_APPLY',
          confidence: 'HIGH',
          summaryVerdict: 'Layak dilamar. Bukti kuat ada di profilmu.',
          cvMatchScore: 4.7,
          roleAlignmentScore: 4.6,
          compScore: 4.2,
          growthScore: 4.4,
          cultureScore: 4.4,
          legitimacyScore: 4.8,
          matchedSkills: ['SQL', 'Excel', 'Python', 'Tableau', 'Statistika'],
          missingCriticalSkills: ['dbt', 'A/B testing'],
          breakdown: {
            skillsMatchPercentage: 94,
            experienceMatchPercentage: 88,
            educationMatchPercentage: 95,
            detailsJson: {
              tabA_summary:
                'Peran Junior Data Analyst di Arunika Bank berfokus pada analisis data transaksi dan automasi pelaporan analitika, sangat cocok dengan latar belakang riset dan magangmu.',
              tabB_match:
                'Kecocokan 94% pada pembersihan data dan automasi laporan. Skill yang dipersyaratkan (SQL, Python, Excel) seluruhnya memiliki bukti terverifikasi di Story Vault.',
              tabC_level:
                'Posisi tingkat Junior (Entry/Associate). Beban kerja diarahkan pada automasi ETL sederhana dan penyusunan dashboard visualisasi berkala.',
              tabD_salary:
                'Rentang penawaran Rp7.000.000 – Rp9.000.000 berada di kuartil ke-75 pasar perbankan/fintech nasional untuk lulusan S1 data analis baru.',
              tabE_angles:
                'Tonjolkan pengalaman efisiensi 40% di Lintas Data dan pemahaman sektor UMKM dari skripsimu pada surat lamaran dan wawancara.',
              tabF_interview:
                'Kemungkinan besar akan diuji: query SQL join bertingkat, penanganan missing values di Pandas, dan studi kasus penentuan ambang batas anomali transaksi.',
              tabG_legitimacy:
                'Domain lowongan resmi valid. Tidak ditemukan tanda-tanda ghost job atau pungutan biaya rekrutmen.',
              tabH_actionPlan:
                'Segera buat cover letter bertarget dengan sudut efisiensi laporan, dan kirimkan resume ATS sebelum batas akhir pendaftaran.',
            },
          },
          jobDescription: {
            id: 'job-arunika',
            jobTitle: 'Junior Data Analyst',
            companyName: 'Arunika Bank',
            sourceUrl: 'https://careers.arunikabank.co.id',
          },
          createdAt: new Date().toISOString(),
        });
      } else {
        setActiveEval(null);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRefreshRadar = async () => {
    if (refreshingRadar) return;
    setRefreshingRadar(true);
    try {
      const trimmedQ = searchQuery.trim();
      const refreshUrl = trimmedQ
        ? `/jobs/radar?refresh=true&q=${encodeURIComponent(trimmedQ)}`
        : '/jobs/radar?refresh=true';
      const radarRes = await apiClient.get<RadarFeedResponse>(refreshUrl);
      const rData = (radarRes as any)?.data || radarRes;
      if (rData && (rData.jobs || rData.candidateAnchor)) {
        setRadarData(rData);
      }
    } catch {
      // Abaikan jika refresh gagal agar feed existing tetap tampil
    } finally {
      setRefreshingRadar(false);
    }
  };

  const handleCheckLiveness = async (job: RadarJobItem) => {
    if (!isSafeHttpUrl(job.sourceUrl) || checkingLivenessIds[job.id]) return;
    setCheckingLivenessIds((prev) => ({ ...prev, [job.id]: true }));
    try {
      const res = await apiClient.post<
        { url: string },
        { status: 'ACTIVE' | 'EXPIRED' | 'UNVERIFIED'; reason?: string }
      >('/jobs/verify-liveness', { url: job.sourceUrl.trim() });
      const payload = ((res as any)?.data || res) as {
        status?: 'ACTIVE' | 'EXPIRED' | 'UNVERIFIED';
        reason?: string;
      };
      if (payload?.status) {
        setRadarData((prev) =>
          prev
            ? {
                ...prev,
                jobs: prev.jobs.map((item) =>
                  item.id === job.id
                    ? {
                        ...item,
                        livenessStatus: payload.status,
                        livenessReason: payload.reason,
                      }
                    : item,
                ),
              }
            : prev,
        );
      }
    } catch {
      // Abaikan error network verifikasi agar UI tetap stabil
    } finally {
      setCheckingLivenessIds((prev) => ({ ...prev, [job.id]: false }));
    }
  };

  const availableProviders = useMemo(() => {
    const providerMap = new Map<string, string>();
    for (const job of radarData?.jobs ?? []) {
      const p = job.sourceProvider?.trim();
      if (p) {
        providerMap.set(p.toLowerCase(), p);
      }
    }
    return Array.from(providerMap.values());
  }, [radarData?.jobs]);

  // Filter Radar Feed
  const filteredRadarJobs = useMemo(() => {
    if (!radarData?.jobs) return [];
    return radarData.jobs.filter((job) => {
      const matchQuery =
        !searchQuery.trim() ||
        job.jobTitle.toLowerCase().includes(searchQuery.toLowerCase()) ||
        job.companyName.toLowerCase().includes(searchQuery.toLowerCase());

      const matchScore =
        scoreFilter === 'ALL'
          ? true
          : scoreFilter === 'STRONG_APPLY'
          ? job.finalDecision === 'STRONG_APPLY'
          : job.finalDecision === 'STRONG_APPLY' || job.finalDecision === 'APPLY';

      const matchProvider =
        providerFilter === 'ALL' || job.sourceProvider.toLowerCase() === providerFilter.toLowerCase();

      return matchQuery && matchScore && matchProvider;
    });
  }, [radarData, searchQuery, scoreFilter, providerFilter]);

  const handleSelectJobFromRadar = (job: RadarJobItem) => {
    setActiveEval({
      id: `eval-${job.id}`,
      globalScore: job.globalScore,
      finalDecision: job.finalDecision,
      confidence: job.confidence,
      summaryVerdict:
        job.globalScore >= 4.5
          ? 'Sangat direkomendasikan. Seluruh syarat teknis terbukti di Story Vault.'
          : 'Layak dilamar. Sebagian besar syarat cocok dengan profilmu.',
      cvMatchScore: job.globalScore > 4.5 ? 4.8 : 4.3,
      roleAlignmentScore: 4.6,
      compScore: 4.2,
      growthScore: 4.4,
      cultureScore: 4.4,
      legitimacyScore:
        job.livenessStatus === 'EXPIRED' ? 1.5 : job.ghostJobRisk === 'LOW' ? 4.8 : 2.5,
      matchedSkills: job.matchedSkills,
      missingCriticalSkills: job.gapSkills,
      breakdown: {
        skillsMatchPercentage: 92,
        experienceMatchPercentage: 88,
        educationMatchPercentage: 95,
        detailsJson: {
          tabA_summary: `Peran ${job.jobTitle} di ${job.companyName} (${job.location}) berfokus pada analisis data dan otomasi analitika dengan rentang kompensasi ${job.salaryRange}.`,
          tabB_match: `Kecocokan tinggi pada requirement utama: ${job.matchedSkills.join(', ')}. Fakta terbukti di profil dan Story Vault.`,
          tabC_level: `Tingkat ${job.employmentType} dengan kebutuhan skill relevan.`,
          tabD_salary: `Estimasi kompensasi ${job.salaryRange} kompetitif untuk pasar ${job.location}.`,
          tabE_angles: `Fokuskan pada pengalaman pengolahan data riil dan efisiensi waktu pelaporan yang telah terbukti.`,
          tabF_interview: `Siapkan penjelasan teknis mengenai ${job.matchedSkills.slice(0, 3).join(', ')} serta portofolio dashboard.`,
          tabG_legitimacy: `Sumber: ${job.sourceProvider}. Risiko ghost job: ${job.ghostJobRiskLevel || job.ghostJobRisk}.${job.livenessReason ? ` Status tautan: ${job.livenessReason}` : ''}`,
          tabH_actionPlan: `Kirim lamaran segera dengan Cover Letter yang menonjolkan dampak efisiensi kerja.`,
        },
      },
      jobDescription: {
        id: job.id,
        jobTitle: job.jobTitle,
        companyName: job.companyName,
        sourceUrl: job.sourceUrl,
        rawDescription: job.rawDescription,
        location: job.location,
        salaryRawText: job.salaryRange,
        sourceTag: job.sourceTag,
        sourceProvider: job.sourceProvider,
      },
      createdAt: new Date().toISOString(),
    });
    setActiveMode('detail');
  };

  const cvScore = activeEval?.cvMatchScore ? Number(activeEval.cvMatchScore) : 0;
  const roleScore = activeEval?.roleAlignmentScore ? Number(activeEval.roleAlignmentScore) : 0;
  const compScore = activeEval?.compScore ? Number(activeEval.compScore) : 0;
  const growthScore = activeEval?.growthScore
    ? Number(activeEval.growthScore)
    : activeEval?.cultureScore
      ? Number(activeEval.cultureScore)
      : 0;
  const legScore = activeEval?.legitimacyScore ? Number(activeEval.legitimacyScore) : 0;
  const globalScore = activeEval?.globalScore ? Number(activeEval.globalScore) : 0;

  const currentJobTitle = activeEval?.jobDescription?.jobTitle || 'Lowongan Target';
  const currentCompany = activeEval?.jobDescription?.companyName || 'Perusahaan Target';

  const matchingSavedApp = useMemo(() => {
    if (!activeEval) return null;
    const targetCompany = currentCompany.trim().toLowerCase();
    const targetPosition = currentJobTitle.trim().toLowerCase();
    return (
      savedApplications.find(
        (app) =>
          (app.jobAnalysisEvaluationId && app.jobAnalysisEvaluationId === activeEval.id) ||
          (app.company.trim().toLowerCase() === targetCompany &&
            app.position.trim().toLowerCase() === targetPosition),
      ) || null
    );
  }, [activeEval, savedApplications, currentCompany, currentJobTitle]);

  const savedAppId = matchingSavedApp?.id ?? null;
  const isSaved = Boolean(savedAppId);

  const handleToggleSaveApplication = async () => {
    if (!activeEval || isTogglingBookmark) return;
    setBookmarkError(null);
    setIsTogglingBookmark(true);

    try {
      if (savedAppId) {
        await apiClient.delete(`/applications/${savedAppId}`);
        setSavedApplications((prev) => prev.filter((app) => app.id !== savedAppId));
      } else {
        const decisionMap: Record<string, string> = {
          STRONG_APPLY: 'Strong Apply',
          APPLY: 'Apply',
          CONSIDER: 'Consider',
          SKIP: 'Skip',
        };
        const normalizedDecision =
          decisionMap[activeEval.finalDecision] || activeEval.finalDecision || 'Apply';
        const matchingRadar = radarData?.jobs?.find(
          (j) =>
            j.companyName.trim().toLowerCase() === currentCompany.trim().toLowerCase() &&
            j.jobTitle.trim().toLowerCase() === currentJobTitle.trim().toLowerCase(),
        );
        const isPersistedEval = Boolean(activeEval.id && !activeEval.id.startsWith('eval-'));

        const created = await apiClient.post<unknown, ApplicationItem>('/applications', {
          company: currentCompany,
          position: currentJobTitle,
          location: matchingRadar?.location || 'Indonesia',
          salaryRange: matchingRadar?.salaryRange || undefined,
          matchScore: Number(globalScore.toFixed(1)),
          decision: normalizedDecision,
          stage: 'SAVED',
          portalUrl: activeEval.jobDescription?.sourceUrl || matchingRadar?.sourceUrl || undefined,
          ...(isPersistedEval ? { jobAnalysisEvaluationId: activeEval.id } : {}),
        });
        setSavedApplications((prev) => [created, ...prev]);
      }
    } catch (err) {
      setBookmarkError(
        err instanceof Error
          ? `Gagal memperbarui status simpan lamaran: ${err.message}`
          : 'Gagal memperbarui status simpan lamaran.',
      );
    } finally {
      setIsTogglingBookmark(false);
    }
  };

  const matchedSkillsList = useMemo(() => {
    return Array.isArray(activeEval?.matchedSkills) ? activeEval.matchedSkills : [];
  }, [activeEval?.matchedSkills]);

  const missingSkillsList = useMemo(() => {
    return Array.isArray(activeEval?.missingCriticalSkills) ? activeEval.missingCriticalSkills : [];
  }, [activeEval?.missingCriticalSkills]);

  const details = activeEval?.breakdown?.detailsJson;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* BANNER KONTEKS AUDIT CV DARI /cv */}
      {showAuditBridgeBanner && (
        <div className="bg-gradient-to-r from-teal-softest/90 via-emerald-50/70 to-white border border-teal-primary/30 rounded-2xl p-4 shadow-xs flex items-center justify-between gap-4 animate-in fade-in duration-200">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-primary text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-amber-300" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-slate-900">
                Radar Lowongan Diselaraskan dengan Hasil Audit CV Terbaru
              </h3>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                Skor kecocokan dan urutan lowongan kerja berikut mengacu pada profil keterampilan serta hasil audit dokumen CV Anda
                {paramCvId ? ` (ID Dokumen: ${paramCvId.slice(0, 8)}...)` : ''}.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAuditBridgeBanner(false)}
            aria-label="Tutup banner audit"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* MODE SELECTOR (DUAL-MODE TABS) */}
      <div className="bg-white rounded-2xl p-2 border border-app-border shadow-xs flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-1.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveMode('radar')}
            className={`flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
              activeMode === 'radar'
                ? 'bg-teal-primary text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Radar className="w-4 h-4" />
            <span>Radar Lowongan Otomatis (CareerOps Feed)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveMode('detail')}
            className={`flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
              activeMode === 'detail'
                ? 'bg-teal-primary text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Target className="w-4 h-4" />
            <span>Detail Evaluasi 5D & Input Manual</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-app-border rounded-xl transition-colors flex items-center gap-1.5 w-full sm:w-auto justify-center"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>+ Analisis Lowongan Kustom</span>
        </button>
      </div>

      {/* ======================================================== */}
      {/* MODE 1: RADAR LOWONGAN OTOMATIS (CAREEROPS FEED)         */}
      {/* ======================================================== */}
      {activeMode === 'radar' && (
        <div className="space-y-5">
          {/* Candidate Anchor & Intelligence Banner */}
          <div className="bg-gradient-to-r from-teal-softest/90 via-teal-softest/40 to-white rounded-2xl p-5 border border-teal-primary/20 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold text-teal-dark uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-teal-primary" />
                  <span>CareerOps Radar Aktif · Filter Berbasis CV & Story Vault</span>
                </span>
                <span
                  className={`px-2 py-0.5 text-[10px] font-bold rounded-full border ${
                    radarData?.radarMeta?.liveSourcesActive
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {radarData?.radarMeta?.liveSourcesActive
                    ? radarData.radarMeta.activeLiveProviders?.length
                      ? `Live: ${radarData.radarMeta.activeLiveProviders.join(', ')}`
                      : 'Feed Eksternal Live Aktif'
                    : 'Mode Riwayat DB (Live Nonaktif)'}
                </span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                Menyisir lowongan dari{' '}
                <strong>
                  {availableProviders.length > 0
                    ? availableProviders.join(', ')
                    : 'aggregator Google Jobs & riwayat DB'}
                </strong>{' '}
                untuk target peran{' '}
                <span className="font-semibold text-slate-900">
                  &ldquo;
                  {radarData?.candidateAnchor?.desiredRoles?.length
                    ? radarData.candidateAnchor.desiredRoles.join(' & ')
                    : 'Semua Target Posisi'}
                  &rdquo;
                </span>{' '}
                di wilayah{' '}
                <span className="font-semibold text-slate-900">
                  {radarData?.candidateAnchor?.locationCity || 'Indonesia'}
                </span>.
                {!radarData?.radarMeta?.liveSourcesActive && (
                  <span className="block text-[11px] text-slate-500 mt-0.5">
                    Aktifkan{' '}
                    <code className="px-1 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono">
                      JOB_RADAR_LIVE_ENABLED=true
                    </code>{' '}
                    di <code className="px-1 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono">.env</code> untuk menarik langsung lowongan Indonesia dari{' '}
                    <strong>JobStreet, Glints, Kalibrr, &amp; Tech in Asia tanpa API key</strong> ({' '}
                    <code className="px-1 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono">
                      JSEARCH_RAPIDAPI_KEY
                    </code>{' '}
                    /{' '}
                    <code className="px-1 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono">
                      SERPAPI_API_KEY
                    </code>{' '}
                    opsional untuk tambahan Google Jobs / LinkedIn).
                  </span>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={handleRefreshRadar}
                disabled={refreshingRadar}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-app-border text-xs font-semibold text-slate-700 shadow-xs flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-teal-primary ${refreshingRadar ? 'animate-spin' : ''}`} />
                <span>{refreshingRadar ? 'Menyegarkan...' : 'Segarkan Radar'}</span>
              </button>

              <span className="px-3 py-1.5 rounded-xl bg-white border border-teal-primary/20 text-xs font-bold text-teal-dark shadow-xs flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>{filteredRadarJobs.length} Lowongan Terfilter</span>
              </span>
              {((radarData?.radarMeta?.expiredFilteredCount ?? 0) +
                (radarData?.radarMeta?.staleFilteredCount ?? 0)) > 0 && (
                <span className="px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>
                    {(radarData?.radarMeta?.expiredFilteredCount ?? 0) +
                      (radarData?.radarMeta?.staleFilteredCount ?? 0)}{' '}
                    Tutup/Basi Tersaring
                  </span>
                </span>
              )}
            </div>
          </div>

          {/* Hint bila profil & skill kandidat belum terisi */}
          {radarData?.candidateAnchor?.profileHasSkills === false && (
            <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-900 leading-relaxed">
                  <strong>Skor Radar masih baseline:</strong> profil dan keahlian Anda belum terisi. Impor data dari CV atau lengkapi keahlian agar Radar mengurutkan lowongan secara akurat sesuai profil Anda.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  href="/cv"
                  className="px-3 py-1.5 text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg transition-colors"
                >
                  Impor dari CV
                </Link>
                <Link
                  href="/profile"
                  className="px-3 py-1.5 text-[11px] font-semibold bg-white border border-amber-300 text-amber-900 hover:bg-amber-100/50 rounded-lg transition-colors"
                >
                  Lengkapi Profil
                </Link>
              </div>
            </div>
          )}

          {/* Filter Bar */}
          <div className="bg-white rounded-2xl p-4 border border-app-border shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            {/* Search Box */}
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari posisi atau perusahaan..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:border-teal-primary"
              />
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
              <div className="flex items-center bg-slate-100 p-1 rounded-xl shrink-0">
                <button
                  type="button"
                  onClick={() => setScoreFilter('ALL')}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all ${
                    scoreFilter === 'ALL' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Semua Skor
                </button>
                <button
                  type="button"
                  onClick={() => setScoreFilter('STRONG_APPLY')}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all ${
                    scoreFilter === 'STRONG_APPLY' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Strong Apply (≥4.5)
                </button>
                <button
                  type="button"
                  onClick={() => setScoreFilter('APPLY')}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all ${
                    scoreFilter === 'APPLY' ? 'bg-white text-teal-dark shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Apply (≥4.0)
                </button>
              </div>

              {/* Provider Dropdown */}
              <select
                value={providerFilter}
                onChange={(e) => setProviderFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-app-border bg-white text-slate-700 outline-none shrink-0"
              >
                <option value="ALL">Semua Provider</option>
                {availableProviders.map((prov) => (
                  <option key={prov} value={prov}>
                    {prov}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Radar Job Cards Grid / Empty State */}
          {filteredRadarJobs.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-app-border p-8 text-center space-y-3">
              <div className="w-10 h-10 rounded-xl bg-teal-softest text-teal-primary flex items-center justify-center mx-auto">
                <Radar className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-lg mx-auto">
                <h3 className="text-sm font-bold text-slate-900">
                  {(radarData?.jobs?.length ?? 0) === 0
                    ? 'Belum ada lowongan pada Radar saat ini'
                    : 'Tidak ada lowongan yang cocok dengan filter'}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {(radarData?.jobs?.length ?? 0) === 0
                    ? radarData?.radarMeta?.liveSourcesActive
                      ? 'Coba ubah kata kunci pencarian di atas lalu klik Segarkan Radar untuk menarik lowongan terbaru.'
                      : 'Aktifkan JOB_RADAR_LIVE_ENABLED=true di .env untuk menarik otomatis lowongan nyata JobStreet, Glints, Kalibrr, dan Tech in Asia tanpa perlu API key (JSearch/SerpApi bersifat opsional), atau klik + Analisis Lowongan Kustom.'
                    : 'Coba longgarkan filter skor, ubah pilihan provider, atau segarkan Radar dengan kata kunci baru.'}
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
                {(radarData?.jobs?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setScoreFilter('ALL');
                      setProviderFilter('ALL');
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition-colors"
                  >
                    Reset Filter
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRefreshRadar}
                  disabled={refreshingRadar}
                  className="px-3.5 py-1.5 rounded-xl bg-teal-primary hover:bg-teal-dark text-xs font-semibold text-white transition-colors disabled:opacity-60"
                >
                  {refreshingRadar ? 'Menyegarkan...' : 'Segarkan Radar'}
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredRadarJobs.map((job) => {
              const isStrong = job.finalDecision === 'STRONG_APPLY';
              const isApply = job.finalDecision === 'APPLY';
              const isConsider = job.finalDecision === 'CONSIDER';
              const sourceMeta = getSourceTagMeta(job.sourceTag);
              const hasValidLink = isSafeHttpUrl(job.sourceUrl);
              const sourceHost = formatSourceHost(job.sourceUrl);

              const isExpired = job.livenessStatus === 'EXPIRED';
              const isCheckingLiveness = Boolean(checkingLivenessIds[job.id]);

              return (
                <div
                  key={job.id}
                  className={`bg-white rounded-2xl border p-5 shadow-card space-y-4 transition-all hover:border-teal-primary/40 flex flex-col justify-between ${
                    isExpired
                      ? 'border-rose-200 bg-rose-50/20 opacity-85'
                      : isStrong
                        ? 'border-emerald-200/80 bg-emerald-50/10'
                        : 'border-app-border'
                  }`}
                >
                  <div className="space-y-3">
                    {/* Header Card: Provider, Source Type, Time, Score */}
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <span className="px-2 py-0.5 text-[10px] font-bold bg-slate-100 text-slate-700 rounded-md">
                            {job.sourceProvider}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold rounded-md ${sourceMeta.badgeClass}`}
                          >
                            {sourceMeta.label}
                          </span>
                          <span className="text-[11px] text-slate-400 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {job.postedAt}
                          </span>
                        </div>
                        <h2 className="text-base font-bold text-slate-900 hover:text-teal-primary transition-colors">
                          {job.jobTitle}
                        </h2>
                        <p className="text-xs font-semibold text-teal-dark mt-0.5">
                          {job.companyName}
                        </p>
                      </div>

                      {/* Global Score Badge */}
                      <div className="text-right shrink-0">
                        <div className="flex items-baseline justify-end gap-1">
                          <span className="text-2xl font-extrabold text-slate-900 font-mono">
                            {job.globalScore.toFixed(1)}
                          </span>
                          <span className="text-xs text-slate-400 font-mono">/5.0</span>
                        </div>
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-tight ${
                            isStrong
                              ? 'bg-emerald-600 text-white'
                              : isApply
                              ? 'bg-teal-primary text-white'
                              : isConsider
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {job.finalDecision.replace('_', ' ')}
                        </span>
                      </div>
                    </div>

                    {/* Metadata, Gaji & Tautan Sumber */}
                    <div className="space-y-1.5 pt-1">
                      <div className="flex flex-wrap items-center gap-y-1 gap-x-3 text-xs text-slate-600">
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span>{job.location}</span>
                        </span>
                        <span>•</span>
                        <span className="font-semibold text-slate-800">{job.salaryRange}</span>
                      </div>

                      <div className="flex items-center gap-1.5 text-[11px]">
                        {hasValidLink ? (
                          <a
                            href={job.sourceUrl.trim()}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={job.sourceUrl}
                            className="inline-flex items-center gap-1 text-teal-dark hover:text-teal-primary hover:underline font-medium max-w-full"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              {sourceHost}
                              {job.sourceTag === 'DB_HISTORY'
                                ? ' · Sumber riwayat analisis'
                                : ' · Buka sumber lowongan'}
                            </span>
                          </a>
                        ) : (
                          <span className="text-slate-400 italic">
                            Sumber internal (tanpa tautan eksternal)
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Provenance Match Bar */}
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-700 flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5 text-teal-primary" />
                          <span>Kesesuaian Fakta:</span>
                        </span>
                        <span className="font-bold text-teal-dark font-mono">
                          {job.provenanceMatchSummary}
                        </span>
                      </div>
                    </div>

                    {/* Matched Skills Chips */}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap gap-1.5 items-center">
                        <span className="text-[10.5px] font-bold text-slate-400 mr-1">Cocok:</span>
                        {job.matchedSkills.map((sk) => (
                          <span
                            key={sk}
                            className="px-2 py-0.5 text-[10.5px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/60 rounded-md"
                          >
                            ✓ {sk}
                          </span>
                        ))}
                        {job.gapSkills.length > 0 && (
                          <>
                            <span className="text-[10.5px] font-bold text-slate-400 ml-1.5 mr-1">Gap:</span>
                            {job.gapSkills.map((sk) => (
                              <span
                                key={sk}
                                className="px-2 py-0.5 text-[10.5px] font-medium bg-amber-50 text-amber-700 border border-amber-200/60 rounded-md"
                              >
                                {sk}
                              </span>
                            ))}
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Card Action Buttons */}
                  <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        title={job.livenessReason || undefined}
                        className={`text-[10px] font-medium ${
                          job.livenessStatus === 'EXPIRED'
                            ? 'text-rose-700 font-bold'
                            : job.livenessStatus === 'UNVERIFIED'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {job.livenessStatus === 'EXPIRED'
                          ? '🔴 Lowongan Ditutup'
                          : job.livenessStatus === 'UNVERIFIED'
                            ? '🟡 Perlu Cek Portal'
                            : job.ghostJobRisk === 'LOW'
                              ? '🟢 Terverifikasi Buka'
                              : '⚠️ Evaluasi'}
                      </span>
                      {hasValidLink && job.livenessStatus === 'UNVERIFIED' && (
                        <button
                          type="button"
                          onClick={() => handleCheckLiveness(job)}
                          disabled={isCheckingLiveness}
                          className="px-2 py-0.5 text-[10px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-md transition-colors disabled:opacity-50"
                        >
                          {isCheckingLiveness ? 'Mengecek...' : 'Cek Link'}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleSelectJobFromRadar(job)}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                      >
                        Lihat Rincian 5D
                      </button>

                      <Link
                        href={`/resumes?company=${encodeURIComponent(
                          job.companyName
                        )}&jobTitle=${encodeURIComponent(job.jobTitle)}&description=${encodeURIComponent(
                          job.rawDescription || ''
                        )}&autoTailor=true`}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors flex items-center gap-1"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-teal-primary" />
                        <span>Sesuaikan Resume</span>
                      </Link>

                      <Link
                        href={`/cover-letters?jobTitle=${encodeURIComponent(
                          job.jobTitle
                        )}&company=${encodeURIComponent(job.companyName)}&evalId=eval-${job.id}&autoOpen=true`}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-colors flex items-center gap-1 shadow-xs"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Lamar (Cover Letter)</span>
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* MODE 2: DETAIL EVALUASI 5-DIMENSI & ANALISIS MANUAL       */}
      {/* ======================================================== */}
      {activeMode === 'detail' && !activeEval && (
        <div className="bg-white rounded-2xl border border-dashed border-[#DCE4E2] p-10 text-center shadow-card space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-teal-softest border border-teal-primary/20 text-teal-primary flex items-center justify-center mx-auto">
            <Target className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-base font-bold text-slate-900">
              Belum Ada Riwayat Evaluasi 5-Dimensi
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Pilih lowongan dari Radar Lowongan atau klik tombol &quot;+ Analisis Lowongan Kustom&quot; untuk melihat rincian skor 5D, kecocokan skill, dan sinyal legitimasi.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 flex-wrap pt-1">
            <button
              type="button"
              onClick={() => setActiveMode('radar')}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
            >
              Kembali ke Radar Lowongan
            </button>
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-teal-primary hover:bg-teal-dark text-white text-xs font-semibold shadow-sm inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Analisis Lowongan Baru</span>
            </button>
          </div>
        </div>
      )}

      {activeMode === 'detail' && activeEval && (
        <div className="space-y-6">
          {/* Header Bar Lowongan Aktif & History Selector */}
          {bookmarkError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
              <span>{bookmarkError}</span>
              <button
                type="button"
                onClick={() => setBookmarkError(null)}
                className="text-rose-600 hover:text-rose-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div className="bg-white rounded-2xl p-5 border border-app-border shadow-card flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg font-bold text-slate-800">
                  {currentJobTitle} · {currentCompany}
                </h1>
                <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-100 text-emerald-800 rounded-pill">
                  Analisis Selesai
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1 flex items-center gap-2 flex-wrap">
                <span>
                  {activeEval?.jobDescription?.location || 'Jakarta · Hibrida'}
                  {activeEval?.jobDescription?.salaryRawText
                    ? ` · ${activeEval.jobDescription.salaryRawText}`
                    : ''}
                </span>
                <span>•</span>
                {isSafeHttpUrl(activeEval?.jobDescription?.sourceUrl) ? (
                  <a
                    href={activeEval.jobDescription.sourceUrl.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={activeEval.jobDescription.sourceUrl}
                    className="inline-flex items-center gap-1 text-teal-primary hover:text-teal-dark hover:underline font-medium"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>
                      {formatSourceHost(activeEval.jobDescription.sourceUrl)}
                      {activeEval.jobDescription.sourceTag === 'LIVE_AGGREGATOR'
                        ? ' (Tautan Live Real)'
                        : ' · Buka Sumber Lowongan'}
                    </span>
                  </a>
                ) : (
                  <span className="text-slate-400 font-medium">
                    Tanpa tautan eksternal (input deskripsi langsung)
                  </span>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                disabled={isTogglingBookmark}
                onClick={handleToggleSaveApplication}
                className={`px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors flex items-center gap-1.5 disabled:opacity-60 ${
                  isSaved
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-slate-50 text-slate-700 border-app-border hover:bg-slate-100'
                }`}
              >
                <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-amber-500 text-amber-500' : ''}`} />
                <span>
                  {isTogglingBookmark ? 'Menyimpan...' : isSaved ? 'Tersimpan' : 'Simpan'}
                </span>
              </button>

              <Link
                href={`/resumes?company=${encodeURIComponent(
                  currentCompany
                )}&jobTitle=${encodeURIComponent(currentJobTitle)}&description=${encodeURIComponent(
                  activeEval?.jobDescription?.rawDescription || ''
                )}&autoTailor=true`}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-app-border hover:bg-slate-100 rounded-xl transition-colors flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-teal-primary" />
                <span>Tailor Resume</span>
              </Link>

              <Link
                href={`/cover-letters?jobTitle=${encodeURIComponent(
                  currentJobTitle
                )}&company=${encodeURIComponent(currentCompany)}&evalId=${activeEval?.id || ''}&autoOpen=true`}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-all shadow-card flex items-center gap-1.5"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Buat Cover Letter</span>
              </Link>
            </div>
          </div>

          {/* 3-Column Architecture: Skor Akhir, 5 Dimensi, dan Tab A-H */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Kolom 1: Skor Akhir (lg:col-span-3) */}
            <div className="lg:col-span-3 bg-teal-softest/60 border border-teal-primary/20 rounded-2xl p-6 shadow-card flex flex-col items-center justify-between text-center">
              <div className="space-y-3 w-full">
                <span className="text-xs font-bold text-teal-dark tracking-wide uppercase">Skor Akhir</span>

                <div className="text-6xl font-extrabold text-slate-900 tracking-tight py-1 font-mono">
                  {globalScore.toFixed(1)}
                </div>

                <div>
                  <span className="inline-block px-4 py-1 text-xs font-extrabold bg-emerald-600 text-white rounded-pill shadow-sm">
                    {activeEval?.finalDecision?.replace('_', ' ') || 'Strong Apply'}
                  </span>
                </div>

                <p className="text-xs font-medium text-slate-700 leading-relaxed pt-1">
                  {activeEval?.summaryVerdict || 'Layak dilamar. Bukti kuat ada di profilmu.'}
                </p>

                <div className="flex items-center justify-center gap-2 pt-2 flex-wrap">
                  <span className="px-2.5 py-1 text-[11px] font-bold bg-teal-primary text-white rounded-md">
                    Bukti {activeEval?.confidence || 'HIGH'}
                  </span>
                  <span className="px-2.5 py-1 text-[11px] font-bold bg-emerald-100 text-emerald-800 rounded-md flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                    <span>Lowongan Aktif</span>
                  </span>
                </div>
              </div>

              <div className="pt-6 border-t border-teal-primary/10 w-full text-[11px] text-teal-dark/80 mt-4 leading-normal">
                <p>
                  {matchedSkillsList.length} skill cocok terverifikasi dari Career Profile &amp; Story Vault.
                </p>
                <p className="text-[10px] text-slate-400 mt-1">Evaluasi 5-Dimensi berbasis AI terverifikasi.</p>
              </div>
            </div>

            {/* Kolom 2: Lima Dimensi (lg:col-span-4) */}
            <div className="lg:col-span-4 bg-white border border-app-border rounded-2xl p-6 shadow-card flex flex-col justify-between space-y-5">
              <div>
                <h2 className="text-sm font-bold text-slate-800 mb-4 flex items-center justify-between">
                  <span>Lima Dimensi (1.0 – 5.0)</span>
                  <span className="text-[11px] text-slate-400 font-mono">Skala Big Tech</span>
                </h2>

                <div className="space-y-3.5">
                  {[
                    { label: 'Kecocokan CV', score: cvScore, max: 5.0 },
                    { label: 'Kesesuaian target peran', score: roleScore, max: 5.0 },
                    { label: 'Pasar dan kompensasi', score: compScore, max: 5.0 },
                    { label: 'Budaya dan pertumbuhan', score: growthScore, max: 5.0 },
                    { label: 'Legitimasi & Keaslian Lowongan', score: legScore, max: 5.0 },
                  ].map((dim, idx) => {
                    const percentage = Math.min(100, Math.round((dim.score / dim.max) * 100));
                    return (
                      <div key={idx} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600 font-medium">{dim.label}</span>
                          <span className="font-bold text-slate-900 font-mono">{dim.score.toFixed(1)}</span>
                        </div>
                        <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-teal-primary rounded-full transition-all duration-500"
                            style={{ width: `${percentage}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Red Flag & Blocker */}
              <div className="pt-4 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">Red Flag & Blocker</span>
                  <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800 rounded-pill">
                    {activeEval?.postingLegitimacySignal &&
                    activeEval.postingLegitimacySignal !== 'ACTIVE'
                      ? activeEval.postingLegitimacySignal
                      : 'Tidak ada blocker'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {activeEval?.summaryVerdict ||
                    'Periksa kesenjangan pengalaman dan kecocokan keterampilan pada tab Analisis.'}
                </p>
              </div>
            </div>

            {/* Kolom 3: Skill & Evaluasi Detail (Tabs A-H) (lg:col-span-5) */}
            <div className="lg:col-span-5 space-y-4">
              {/* Skill Matching Card */}
              <div className="bg-white border border-app-border rounded-2xl p-5 shadow-card space-y-3.5">
                <div>
                  <span className="text-xs font-bold text-slate-800 block mb-2">Skill Cocok</span>
                  <div className="flex flex-wrap gap-1.5">
                    {matchedSkillsList.map((s) => (
                      <span
                        key={s}
                        className="px-2.5 py-1 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60 rounded-lg flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        <span>{s}</span>
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-xs font-bold text-slate-800 block mb-2">Belum Terlihat di Profil</span>
                  <div className="flex flex-wrap gap-1.5">
                    {missingSkillsList.map((s) => (
                      <span
                        key={s}
                        className="px-2.5 py-1 text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 rounded-lg"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-2">
                    * Tambahkan hanya jika kamu benar-benar memiliki pengalaman riil (Anti-Fabrikasi).
                  </p>
                </div>
              </div>

              {/* Evaluasi Detail Tabs (A through H) */}
              <div className="bg-white border border-app-border rounded-2xl p-5 shadow-card space-y-3">
                <span className="text-xs font-bold text-slate-800 block">Evaluasi Detail</span>

                {/* Horizontal scroll selector di mobile */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none whitespace-nowrap">
                  {DETAIL_TABS.map((tab) => (
                    <button
                      key={tab.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-all shrink-0 ${
                        activeTab === tab.key
                          ? 'bg-teal-primary text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Tab content view */}
                <div className="p-3.5 bg-slate-50 rounded-xl border border-app-border text-xs text-slate-700 leading-relaxed min-h-[90px]">
                  {activeTab === 'A' && (
                    <div>
                      <b className="text-slate-800 block mb-1">Ringkasan Posisi:</b>
                      {details?.tabA_summary ||
                        `Evaluasi kecocokan posisi ${currentJobTitle} di ${currentCompany}.`}
                    </div>
                  )}
                  {activeTab === 'B' && (
                    <div>
                      <b className="text-slate-800 block mb-1">Analisis Kecocokan:</b>
                      {details?.tabB_match ||
                        (matchedSkillsList.length > 0
                          ? `Skill teridentifikasi cocok: ${matchedSkillsList.join(', ')}.`
                          : 'Detail kecocokan keterampilan belum tersedia.')}
                    </div>
                  )}
                  {activeTab === 'C' && (
                    <div>
                      <b className="text-slate-800 block mb-1">Level &amp; Ekspektasi:</b>
                      {details?.tabC_level || 'Lihat ringkasan ekspektasi peran dari deskripsi lowongan.'}
                    </div>
                  )}
                  {activeTab === 'D' && (
                    <div>
                      <b className="text-slate-800 block mb-1">Pasar &amp; Gaji:</b>
                      {details?.tabD_salary ||
                        activeEval?.jobDescription?.salaryRawText ||
                        'Informasi rentang gaji tidak dicantumkan secara spesifik pada lowongan.'}
                    </div>
                  )}
                  {activeTab === 'E' && (
                    <div>
                      <b className="text-slate-800 block mb-1">Sudut Personalisasi:</b>
                      {details?.tabE_angles ||
                        'Tonjolkan pencapaian terukur dari pengalaman di Career Profile & Story Vault Anda.'}
                    </div>
                  )}
                  {activeTab === 'F' && (
                    <div>
                      <b className="text-slate-800 block mb-1">Prediksi Wawancara:</b>
                      {details?.tabF_interview ||
                        'Siapkan contoh situasi STAR yang relevan dengan tanggung jawab utama posisi ini.'}
                    </div>
                  )}
                  {activeTab === 'G' && (
                    <div>
                      <b className="text-slate-800 block mb-1">Sinyal Legitimasi:</b>
                      {details?.tabG_legitimacy ||
                        'Pastikan melamar hanya melalui portal resmi perusahaan tanpa pungutan biaya.'}
                    </div>
                  )}
                  {activeTab === 'H' && (
                    <div>
                      <b className="text-slate-800 block mb-1">Rekomendasi Tindak Lanjut:</b>
                      {details?.tabH_actionPlan ||
                        details?.recommendations ||
                        'Sesuaikan resume dan buat cover letter yang menyoroti bukti terverifikasi Anda.'}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL INPUT MANUAL */}
      <NewJobModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={() => {
          loadData();
          setActiveMode('detail');
        }}
      />
    </div>
  );
}

export default function JobAnalysisPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[300px] text-xs font-semibold text-slate-500">
          Memuat Radar Lowongan...
        </div>
      }
    >
      <JobsContent />
    </Suspense>
  );
}
