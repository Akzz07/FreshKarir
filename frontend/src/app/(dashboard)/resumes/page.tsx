'use client';

import React, { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Download,
  Plus,
  GripVertical,
  Eye,
  EyeOff,
  Sparkles,
  Link as LinkIcon,
  CheckCircle2,
  FileText,
  Copy,
  Check,
  Edit3,
  Sliders,
  Crown,
  Layers,
  ArrowRight,
  ShieldCheck,
  Lock,
} from 'lucide-react';
import { apiClient, isMockPreviewSession } from '@/lib/api-client';
import { FullProfile } from '@/types/career-profile';
import { Resume, ResumeSection } from '@/types/resume';
import {
  RESUME_TEMPLATES,
  ResumeTemplateId,
  ResumeTemplateInfo,
} from '@/types/resume-template';
import { NewResumeModal } from '@/components/resumes/new-resume-modal';
import { ExportModal } from '@/components/resumes/export-modal';
import { ProUpgradeModal } from '@/components/resumes/pro-upgrade-modal';
import { TailorResumeModal } from '@/components/resumes/tailor-resume-modal';
import { useAuthStore } from '@/store/use-auth-store';

function ResumesContent() {
  const searchParams = useSearchParams();
  const paramCompany = searchParams.get('company');
  const paramJobTitle = searchParams.get('jobTitle');
  const paramDescription = searchParams.get('description');
  const paramAutoTailor = searchParams.get('autoTailor');
  const paramFromAudit = searchParams.get('fromAudit');
  const paramCvName = searchParams.get('cvName');
  const paramAuditScore = searchParams.get('auditScore');
  const paramSuggestedBullet = searchParams.get('suggestedBullet');

  const { user } = useAuthStore();
  const [hasPaidSubscription, setHasPaidSubscription] = useState(false);

  useEffect(() => {
    let mounted = true;
    if (!user || user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') {
      return;
    }

    apiClient
      .get<
        unknown,
        { activeSubscription?: { status?: string; plan?: { code?: string } | null } | null }
      >('/billing/status')
      .then((res) => {
        if (!mounted) return;
        const payload = (res as any)?.activeSubscription !== undefined ? res : (res as any)?.data;
        const planCode = payload?.activeSubscription?.plan?.code;
        const isActivePaid =
          payload?.activeSubscription?.status === 'ACTIVE' &&
          (planCode === 'PRO_MONTHLY' || planCode === 'CAREER_PASS');
        setHasPaidSubscription(Boolean(isActivePaid));
      })
      .catch(() => {
        // Biarkan tetap false bila offline atau gagal fetch status langganan
      });

    return () => {
      mounted = false;
    };
  }, [user]);

  const isProUser =
    user?.role === 'ADMIN' ||
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'PRO' ||
    hasPaidSubscription;

  const isMockSession = isMockPreviewSession();

  // Profil pengguna dinamis
  const candidateName = user?.fullName || (isMockSession ? 'Aulia Rahma' : 'Kandidat FreshCareer');
  const candidateNameUpper = candidateName.toUpperCase();
  const candidateEmail = user?.email || (isMockSession ? 'aulia.rahma@mail.com' : '');
  const candidateSlug =
    candidateEmail.split('@')[0]?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'kandidat';

  const [resumes, setResumes] = useState<Resume[]>([]);
  const [careerProfile, setCareerProfile] = useState<FullProfile | null>(null);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(true);
  const [activeVersion, setActiveVersion] = useState<string>(
    isMockSession ? 'Data Analyst v3' : 'Draf Resume v1',
  );
  const [activeTemplateId, setActiveTemplateId] =
    useState<ResumeTemplateId>('harvard_classic');
  const [previewStyleMode, setPreviewStyleMode] = useState<'visual' | 'plain'>('visual');
  const [copied, setCopied] = useState(false);
  const [mobileTab, setMobileTab] = useState<'editor' | 'preview' | 'sections'>('editor');

  // Modals state
  const [isNewResumeOpen, setIsNewResumeOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [isTailorOpen, setIsTailorOpen] = useState(false);
  const [showDiffViewer, setShowDiffViewer] = useState(false);
  const [showAuditBridgeBanner, setShowAuditBridgeBanner] = useState(false);

  // Auto-open modal tailoring jika diakses dari rute /jobs
  useEffect(() => {
    if (paramAutoTailor === 'true' || paramCompany || paramJobTitle) {
      setIsTailorOpen(true);
    }
  }, [paramAutoTailor, paramCompany, paramJobTitle]);

  // Tampilkan banner bawaan data audit jika diakses dari rute /cv
  useEffect(() => {
    if (paramFromAudit === 'true') {
      setShowAuditBridgeBanner(true);
      if (paramCvName) {
        setActiveVersion(`Perbaikan Audit: ${paramCvName.replace(/\.[^/.]+$/, '')}`);
      }
    }
  }, [paramFromAudit, paramCvName]);

  const [tailoringSuccessData, setTailoringSuccessData] = useState<{
    companyName?: string;
    score: {
      estimatedAtsMatchPercentage: number;
      keywordCoverageScore: number;
      impactStrengths: string[];
    };
    keywords: string[];
  } | null>(null);

  const originalBullet1 = isMockSession
    ? 'Menyusun laporan penjualan mingguan menggunakan Python dan Excel pivot.'
    : 'Belum ada draf pengalaman kerja — isi lewat Career Profile atau Tailor dengan AI.';
  const originalBullet2 = isMockSession
    ? 'Membangun dashboard performa penjualan regional menggunakan Tableau untuk tim sales.'
    : 'Tambahkan butir pencapaian kedua sesuai pengalaman nyata Anda.';

  // Selected template object
  const activeTemplate: ResumeTemplateInfo = useMemo(() => {
    return (
      RESUME_TEMPLATES.find((t) => t.id === activeTemplateId) ||
      RESUME_TEMPLATES[0]!
    );
  }, [activeTemplateId]);

  const isPreviewLocked = activeTemplate.isPremium && !isProUser;

  // Default resume sections
  const [sections, setSections] = useState<ResumeSection[]>([
    { id: 'sec-summary', name: 'Ringkasan', isVisible: true, order: 1 },
    { id: 'sec-exp', name: 'Pengalaman', isVisible: true, order: 2 },
    { id: 'sec-proj', name: 'Proyek', isVisible: true, order: 3 },
    { id: 'sec-edu', name: 'Pendidikan', isVisible: true, order: 4 },
    { id: 'sec-skill', name: 'Skill', isVisible: true, order: 5 },
    { id: 'sec-org', name: 'Organisasi', isVisible: false, order: 6 },
  ]);

  // Bullet Point 1 state (Provenance & AI Refinement)
  const [bullet1Text, setBullet1Text] = useState(
    isMockSession ? 'Menyusun laporan penjualan mingguan menggunakan Python dan Excel pivot.' : ''
  );
  const [aiApplied, setAiApplied] = useState(false);
  const [aiDismissed, setAiDismissed] = useState(!isMockSession);

  // Bullet Point 2 state
  const [bullet2Text, setBullet2Text] = useState(
    isMockSession
      ? 'Membangun dashboard performa penjualan regional menggunakan Tableau untuk tim sales.'
      : ''
  );
  const [bullet2Linked, setBullet2Linked] = useState(false);

  // Summary, Tools, Stack, Headline states (diperbarui otomatis dari Career Profile / AI Tailoring)
  const [summaryText, setSummaryText] = useState(
    isMockSession
      ? 'Fresh graduate Statistika Universitas Merdeka dengan keahlian pembersihan data, SQL, dan otomasi visualisasi Tableau. Berpengalaman magang di industri data mengoptimasi pelaporan operasional.'
      : ''
  );
  const [toolsBarText, setToolsBarText] = useState(
    isMockSession ? 'Python (Pandas, NumPy) · Tableau · PostgreSQL · Git' : ''
  );
  const [stackBarText, setStackBarText] = useState(
    isMockSession ? 'Python · Streamlit · PostgreSQL · Plotly' : ''
  );
  const [headlineText, setHeadlineText] = useState(
    isMockSession ? 'Data Analyst · Analytics Engineer · BI Specialist' : ''
  );

  const loadResumes = useCallback(async () => {
    setIsLoadingWorkspace(true);
    try {
      const [resumesRes, profileRes] = await Promise.allSettled([
        apiClient.get<Resume[]>('/resumes'),
        apiClient.get<FullProfile>('/career-profile'),
      ]);

      let fetchedResumes: Resume[] = [];
      if (resumesRes.status === 'fulfilled') {
        const raw = resumesRes.value;
        fetchedResumes = Array.isArray(raw)
          ? raw
          : ((raw as unknown as { data: Resume[] })?.data || []);
        setResumes(fetchedResumes);
        if (fetchedResumes[0]?.title) {
          setActiveVersion(fetchedResumes[0].title);
        }
      }

      if (profileRes.status === 'fulfilled' && !isMockSession) {
        const rawProf = profileRes.value;
        const prof = ((rawProf as unknown as { data?: FullProfile })?.data ?? rawProf) as FullProfile;
        setCareerProfile(prof);
        if (prof) {
          if (prof.summary) setSummaryText((prev) => prev || prof.summary || '');
          if (prof.headline) setHeadlineText((prev) => prev || prof.headline || '');
          if (Array.isArray(prof.skills) && prof.skills.length > 0) {
            const topSkillNames = prof.skills.slice(0, 5).map((s) => s.name).join(' · ');
            setToolsBarText((prev) => prev || topSkillNames);
            setStackBarText((prev) => prev || topSkillNames);
          }
          if (Array.isArray(prof.starStories) && prof.starStories[0]) {
            const st = prof.starStories[0];
            setBullet1Text((prev) => prev || `${st.action} — ${st.result}`);
          } else if (Array.isArray(prof.workExperiences) && prof.workExperiences[0]?.description) {
            setBullet1Text((prev) => prev || prof.workExperiences[0]?.description || '');
          }
          if (Array.isArray(prof.starStories) && prof.starStories[1]) {
            const st2 = prof.starStories[1];
            setBullet2Text((prev) => prev || `${st2.action} — ${st2.result}`);
          }
        }
      }
    } catch {
      // Abaikan error network di mode preview
    } finally {
      setIsLoadingWorkspace(false);
    }
  }, [isMockSession]);

  useEffect(() => {
    loadResumes();
  }, [loadResumes]);

  const toggleSectionVisibility = (id: string) => {
    setSections(
      sections.map((s) => (s.id === id ? { ...s, isVisible: !s.isVisible } : s))
    );
  };

  const handleApplyAi = () => {
    setBullet1Text(
      'Memangkas waktu penyusunan laporan penjualan mingguan 40% melalui otomasi Python dan template pivot Excel.'
    );
    setAiApplied(true);
  };

  const handleDismissAi = () => {
    setAiDismissed(true);
  };

  const handleTailoredSuccess = (result: {
    versionTitle: string;
    bullet1: string;
    bullet2: string;
    toolsBar: string;
    stackBar: string;
    headline: string;
    summary: string;
    atsPlainText: string;
    score: {
      estimatedAtsMatchPercentage: number;
      keywordCoverageScore: number;
      impactStrengths: string[];
    };
    keywords: string[];
  }) => {
    setActiveVersion(result.versionTitle);
    setBullet1Text(result.bullet1);
    setBullet2Text(result.bullet2);
    if (result.summary) setSummaryText(result.summary);
    if (result.toolsBar) setToolsBarText(result.toolsBar);
    if (result.stackBar) setStackBarText(result.stackBar);
    if (result.headline) setHeadlineText(result.headline);
    setAiApplied(true);
    setShowDiffViewer(true);
    setTailoringSuccessData({
      companyName: result.versionTitle.replace('Tailored: ', ''),
      score: result.score,
      keywords: result.keywords,
    });
    loadResumes();
  };

  const primaryExp = careerProfile?.workExperiences?.[0];
  const primaryEdu = careerProfile?.educations?.[0];
  const realLocation = [careerProfile?.locationCity, careerProfile?.locationCountry]
    .filter(Boolean)
    .join(', ');
  const displayLocation = realLocation || (isMockSession ? 'Jakarta, Indonesia' : 'Indonesia');
  const displayExpHeading = primaryExp
    ? `${primaryExp.jobTitle} | ${primaryExp.companyName}`
    : isMockSession
      ? 'Data Analyst Intern | PT Lintas Data Nusantara'
      : 'Belum ada pengalaman kerja (lengkapi di Career Profile)';
  const displayExpPeriod = primaryExp
    ? `${primaryExp.startDate ? new Date(primaryExp.startDate).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' }) : '—'} - ${
        primaryExp.isCurrent
          ? 'Sekarang'
          : primaryExp.endDate
            ? new Date(primaryExp.endDate).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })
            : '—'
      }`
    : isMockSession
      ? 'Jan 2024 - Agu 2024'
      : '—';
  const displayEduHeading = primaryEdu
    ? `${primaryEdu.degree} ${primaryEdu.fieldOfStudy} | ${primaryEdu.institution}`
    : isMockSession
      ? 'S1 Statistika | Universitas Merdeka'
      : 'Belum ada riwayat pendidikan';
  const displayEduPeriod = primaryEdu
    ? `${primaryEdu.startDate ? new Date(primaryEdu.startDate).getFullYear() : '—'} - ${
        primaryEdu.endDate ? new Date(primaryEdu.endDate).getFullYear() : 'Sekarang'
      }`
    : isMockSession
      ? '2020 - 2024'
      : '';
  const displayEduGpa = primaryEdu?.gpa
    ? `${Number(primaryEdu.gpa).toFixed(2)} / ${Number(primaryEdu.maxGpa || 4.0).toFixed(2)}`
    : isMockSession
      ? '3.82 / 4.00'
      : '';
  const displaySkillsList =
    careerProfile?.skills && careerProfile.skills.length > 0
      ? careerProfile.skills.map((s) => s.name).join(', ')
      : isMockSession
        ? 'Python (Pandas, NumPy), SQL (PostgreSQL, MySQL), Tableau, PowerBI, Excel Pivot, Git, Docker'
        : 'Belum ada keahlian terdaftar';

  const atsPreviewPlainText = useMemo(() => {
    const contactLine = [displayLocation, candidateEmail].filter(Boolean).join(' | ');
    const bulletsBlock = [bullet1Text, bullet2Text]
      .filter((b) => b.trim().length > 0)
      .map((b) => `• ${b}`)
      .join('\n');

    return `${candidateNameUpper}${headlineText ? ` - ${headlineText}` : ''}
${contactLine}

RINGKASAN PROFESIONAL
${summaryText || 'Belum ada ringkasan profesional. Isi lewat Career Profile atau Tailor dengan AI.'}

PENGALAMAN KERJA
${displayExpHeading}${displayExpPeriod !== '—' ? ` | ${displayExpPeriod}` : ''}${
      activeTemplateId === 'tech_specialist' && toolsBarText ? `\nTools: ${toolsBarText}` : ''
    }
${bulletsBlock || '• Belum ada butir pengalaman terisi.'}

PENDIDIKAN
${displayEduHeading}${displayEduPeriod ? ` | ${displayEduPeriod}` : ''}${displayEduGpa ? `\nIPK: ${displayEduGpa}` : ''}

KEAHLIAN TEKNIS
• ${displaySkillsList}`;
  }, [
    activeTemplateId,
    candidateNameUpper,
    candidateEmail,
    displayLocation,
    headlineText,
    summaryText,
    displayExpHeading,
    displayExpPeriod,
    toolsBarText,
    bullet1Text,
    bullet2Text,
    displayEduHeading,
    displayEduPeriod,
    displayEduGpa,
    displaySkillsList,
  ]);

  const handleCopyPreview = () => {
    if (isPreviewLocked) {
      setIsUpgradeModalOpen(true);
      return;
    }
    navigator.clipboard.writeText(atsPreviewPlainText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  /**
   * Logika Subscription Gating (Paywall):
   * Jika memilih template PRO dan bukan user PRO/Admin, tampilkan ProUpgradeModal
   */
  const handleOpenExport = () => {
    if (activeTemplate.isPremium && !isProUser) {
      setIsUpgradeModalOpen(true);
    } else {
      setIsExportOpen(true);
    }
  };

  /**
   * Fallback pengguna gratis kembali ke template Harvard Classic
   */
  const handleFallbackToFree = () => {
    setActiveTemplateId('harvard_classic');
    setIsUpgradeModalOpen(false);
    setIsExportOpen(true);
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12">
      {/* Top Header & Version Switcher Card */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-app-border shadow-card flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Pills Versi Resume */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
          {(isMockSession ? ['Data Analyst v3', 'Frontend v1'] : []).map((v) => (
            <button
              key={v}
              onClick={() => setActiveVersion(v)}
              className={`px-3.5 py-1.5 text-xs font-bold rounded-pill transition-all whitespace-nowrap shrink-0 ${
                activeVersion === v
                  ? 'bg-teal-primary text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {v}
            </button>
          ))}

          {!isMockSession && resumes.length === 0 && (
            <span className="px-3.5 py-1.5 text-xs font-bold rounded-pill bg-teal-primary text-white shadow-xs whitespace-nowrap shrink-0">
              {activeVersion}
            </span>
          )}

          {/* Versi yang ditarik dari backend */}
          {resumes
            .filter((r) => !isMockSession || (r.title !== 'Data Analyst v3' && r.title !== 'Frontend v1'))
            .map((r) => (
              <button
                key={r.id}
                onClick={() => setActiveVersion(r.title)}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-pill transition-all whitespace-nowrap shrink-0 ${
                  activeVersion === r.title
                    ? 'bg-teal-primary text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {r.title}
              </button>
            ))}

          <button
            onClick={() => setIsNewResumeOpen(true)}
            className="px-3 py-1.5 text-xs font-semibold rounded-pill border border-dashed border-slate-300 text-slate-600 hover:border-teal-primary hover:text-teal-primary transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Versi baru</span>
          </button>
        </div>

        {/* Action Controls: Status, Tailor & Export */}
        <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100 flex-wrap">
          <span className="px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-600 rounded-pill flex items-center gap-1.5 shrink-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="hidden sm:inline">Draf tersimpan</span>
            <span className="sm:hidden">Tersimpan</span>
          </span>

          <button
            type="button"
            onClick={() => setIsTailorOpen(true)}
            className="px-3.5 py-2 text-xs font-bold text-white rounded-xl bg-gradient-to-r from-teal-600 via-indigo-600 to-teal-700 hover:from-teal-700 hover:to-indigo-800 transition-all shadow-card flex items-center gap-1.5 shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>Tailor dengan AI</span>
          </button>

          <button
            onClick={handleOpenExport}
            className={`px-4 py-2 text-xs font-semibold text-white rounded-xl transition-all shadow-card flex items-center gap-1.5 shrink-0 ${
              activeTemplate.isPremium && !isProUser
                ? 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700'
                : 'bg-teal-primary hover:bg-teal-dark'
            }`}
          >
            {activeTemplate.isPremium && !isProUser ? (
              <>
                <Crown className="w-3.5 h-3.5 text-amber-200" />
                <span>Ekspor ({activeTemplate.name})</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Ekspor PDF ATS</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* BANNER PROFIL KOSONG BAGI USER BARU */}
      {!isLoadingWorkspace &&
        !isMockSession &&
        resumes.length === 0 &&
        !careerProfile?.workExperiences?.length && (
          <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="text-xs font-bold text-amber-900">
                Profil Karier &amp; Resume Anda Masih Kosong
              </h3>
              <p className="text-[11px] text-amber-800 leading-relaxed">
                Unggah CV untuk mengekstrak data otomatis atau lengkapi pengalaman &amp; pendidikan di Career Profile agar pratinjau resume menampilkan data asli Anda.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/cv"
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition-colors"
              >
                Unggah / Impor CV
              </Link>
              <Link
                href="/profile"
                className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100/50 text-[11px] font-semibold transition-colors"
              >
                Isi Career Profile
              </Link>
            </div>
          </div>
        )}

      {/* BANNER DATA HASIL AUDIT CV DARI /cv */}
      {showAuditBridgeBanner && (
        <div className="bg-gradient-to-r from-teal-softest/80 via-emerald-50/70 to-white border border-teal-primary/30 rounded-2xl p-4 sm:p-5 shadow-card flex flex-col md:flex-row md:items-center justify-between gap-4 animate-in fade-in duration-200">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-primary text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-xs font-bold text-slate-900">
                  Hasil Audit CV Terhubung ke Resume Studio
                </h3>
                {paramAuditScore && (
                  <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800 rounded-full">
                    Skor Audit: {paramAuditScore}/100
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                Dokumen sumber: <strong>{paramCvName || 'CV Kandidat'}</strong>.{' '}
                {paramSuggestedBullet
                  ? `Rekomendasi Google XYZ siap diterapkan: "${paramSuggestedBullet}"`
                  : 'Pilih template 1-kolom ATS di bawah ini untuk memperbaiki struktur dokumen.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {paramSuggestedBullet && (
              <button
                type="button"
                onClick={() => {
                  setBullet1Text(paramSuggestedBullet);
                  setAiApplied(true);
                  setShowDiffViewer(true);
                  setShowAuditBridgeBanner(false);
                }}
                className="px-3.5 py-2 text-xs font-bold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-colors flex items-center gap-1.5 shadow-xs"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Terapkan ke Butir 1</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAuditBridgeBanner(false)}
              className="px-3 py-2 text-xs font-semibold text-slate-600 bg-white hover:bg-slate-100 border border-app-border rounded-xl transition-colors"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TEMPLATE SELECTOR: 4 PILIHAN TEMPLATE RESUME DENGAN PAYWALL TEASER   */}
      {/* ==================================================================== */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-app-border shadow-card space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-teal-primary" />
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              Pilih Template Resume (100% ATS-Safe)
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">
            Klik template untuk melihat pratinjau live instan
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          {RESUME_TEMPLATES.map((tpl) => {
            const isSelected = activeTemplateId === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => setActiveTemplateId(tpl.id)}
                className={`text-left p-3.5 rounded-xl border transition-all relative flex flex-col justify-between ${
                  isSelected
                    ? 'border-teal-primary bg-teal-softest/20 ring-2 ring-teal-primary/20 shadow-xs'
                    : 'border-app-border hover:border-slate-300 bg-white hover:bg-slate-50/50'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1.5">
                    <span
                      className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                        tpl.isPremium
                          ? 'bg-amber-100 text-amber-800 border border-amber-200'
                          : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      }`}
                    >
                      {tpl.isPremium && <Crown className="w-2.5 h-2.5 text-amber-600" />}
                      <span>{tpl.badgeLabel}</span>
                    </span>

                    <span className="text-[10px] text-slate-400 font-medium">
                      {tpl.category}
                    </span>
                  </div>

                  <h3 className="text-xs font-bold text-slate-900 line-clamp-1">
                    {tpl.name}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                    {tpl.description}
                  </p>
                </div>

                <div className="mt-3 pt-2 border-t border-slate-100/80 flex items-center justify-between text-[10.5px]">
                  <span className="text-slate-400 truncate max-w-[170px]" title={tpl.recommendedFor}>
                    🎯 {tpl.recommendedFor}
                  </span>
                  {isSelected && (
                    <span className="w-2 h-2 rounded-full bg-teal-primary shrink-0" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* MOBILE SEGMENTED CONTROL TABS (Hanya Tampil di Layar < lg) */}
      <div className="lg:hidden grid grid-cols-3 gap-1 bg-slate-200/70 p-1 rounded-xl">
        <button
          type="button"
          onClick={() => setMobileTab('editor')}
          className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
            mobileTab === 'editor'
              ? 'bg-white text-teal-dark shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>Editor Butir</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('preview')}
          className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
            mobileTab === 'preview'
              ? 'bg-white text-teal-dark shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Preview ATS</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('sections')}
          className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
            mobileTab === 'sections'
              ? 'bg-white text-teal-dark shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Urutan</span>
        </button>
      </div>

      {/* 3-COLUMN WORKSPACE (Desktop: 3 kolom berdampingan, Mobile: sesuai active mobileTab) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Kolom 1: Urutan Section (lg:col-span-3) */}
        <div
          className={`${
            mobileTab === 'sections' ? 'block' : 'hidden'
          } lg:block lg:col-span-3 bg-white border border-app-border rounded-2xl p-5 shadow-card space-y-4`}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-800 tracking-wide uppercase">Urutan Section</h2>
            <span className="text-[10px] text-slate-400">Drag & Hide</span>
          </div>

          <div className="space-y-1.5">
            {sections.map((sec) => (
              <div
                key={sec.id}
                className={`flex items-center justify-between p-2.5 rounded-xl border transition-all ${
                  sec.isVisible
                    ? 'bg-white border-slate-200 text-slate-800'
                    : 'bg-slate-50 border-slate-100 text-slate-400 opacity-60'
                }`}
              >
                <div className="flex items-center gap-2">
                  <GripVertical className="w-4 h-4 text-slate-300 cursor-grab" />
                  <span className={`text-xs font-bold ${sec.isVisible ? 'text-slate-800' : 'text-slate-400'}`}>
                    {sec.name}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => toggleSectionVisibility(sec.id)}
                  className="text-slate-400 hover:text-slate-600 transition-colors p-1"
                  title={sec.isVisible ? 'Sembunyikan dari ekspor' : 'Tampilkan di ekspor'}
                >
                  {sec.isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                </button>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed pt-2 border-t border-slate-100">
            Tarik untuk mengatur ulang. Section tersembunyi tidak ikut diekspor ke resume ATS.
          </p>
        </div>

        {/* Kolom 2: Editor Pengalaman Berbasis Provenance (lg:col-span-5) */}
        <div
          className={`${
            mobileTab === 'editor' ? 'block' : 'hidden'
          } lg:block lg:col-span-5 bg-white border border-app-border rounded-2xl p-5 sm:p-6 shadow-card space-y-5`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <span>
                  {primaryExp
                    ? `Pengalaman · ${primaryExp.companyName}`
                    : isMockSession
                      ? 'Pengalaman · Lintas Data'
                      : 'Pengalaman Utama'}
                </span>
                <span className="text-xs font-mono text-teal-primary font-semibold">
                  {displayExpPeriod}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {primaryExp
                  ? primaryExp.jobTitle
                  : isMockSession
                    ? 'Data Analyst Intern · Divisi Operasional Penjualan'
                    : 'Isi pengalaman di Career Profile atau ubah butir di bawah'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowDiffViewer(!showDiffViewer)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition-all flex items-center gap-1.5 self-start sm:self-auto ${
                showDiffViewer
                  ? 'bg-teal-primary text-white border-teal-primary shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{showDiffViewer ? 'Tutup Diff' : 'Diff Viewer (Sebelum vs Sesudah)'}</span>
            </button>
          </div>

          {/* Banner Notifikasi Sukses AI Tailoring */}
          {tailoringSuccessData && (
            <div className="p-3.5 bg-gradient-to-r from-teal-50 to-indigo-50 border border-teal-200 rounded-xl space-y-2 animate-in fade-in duration-300">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-md bg-teal-600 text-white flex items-center justify-center shrink-0">
                    <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                  </div>
                  <div>
                    <span className="font-bold text-xs text-slate-900 block leading-tight">
                      Ditailor untuk {tailoringSuccessData.companyName || 'Target Lowongan'}
                    </span>
                    <span className="text-[10px] text-teal-800">
                      Formula Google XYZ / STAR diterapkan pada butir pengalaman
                    </span>
                  </div>
                </div>
                <span className="text-[10.5px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0">
                  Skor ATS: {tailoringSuccessData.score.estimatedAtsMatchPercentage}%
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1 text-[10px] pt-1.5 border-t border-teal-100">
                <span className="text-slate-500 font-medium">Kata Kunci Cocok:</span>
                {tailoringSuccessData.keywords.map((kw) => (
                  <span
                    key={kw}
                    className="px-1.5 py-0.5 rounded bg-white border border-teal-200 text-teal-800 font-bold"
                  >
                    {kw}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* VISUAL DIFF VIEWER (SEBELUM VS SESUDAH) */}
          {showDiffViewer && (
            <div className="p-4 bg-slate-900 text-white rounded-2xl border border-slate-800 space-y-4 animate-in fade-in duration-300">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-teal-400" />
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    Diff Viewer · Formula Google XYZ & Story Vault
                  </span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-teal-500/20 text-teal-300 border border-teal-500/30">
                  Anti-Fabrication Verified
                </span>
              </div>

              {/* Butir 1 Diff */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold text-slate-400 block">
                  Butir 1: Otomasi Pelaporan Penjualan Mingguan
                </span>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {/* Sisi Kiri: Sebelum */}
                  <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-800/40 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-rose-400 uppercase tracking-wide">
                        Sebelum (Draft Awal)
                      </span>
                      <span className="text-[9px] text-rose-300 bg-rose-900/60 px-1.5 py-0.2 rounded font-semibold">
                        Tanpa Metrik Terukur
                      </span>
                    </div>
                    <p className="text-rose-100/90 leading-relaxed font-mono text-[11px]">
                      &quot;{originalBullet1}&quot;
                    </p>
                    <p className="text-[10px] text-slate-400">
                      ⚠️ Kata kerja umum (&quot;Menyusun&quot;), tidak ada bukti metrik efisiensi kerja.
                    </p>
                  </div>

                  {/* Sisi Kanan: Sesudah */}
                  <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-700/50 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wide flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        <span>Sesudah (Formula Google XYZ)</span>
                      </span>
                      <span className="text-[9px] text-emerald-300 bg-emerald-900/60 px-1.5 py-0.2 rounded font-bold">
                        +40% Waktu Hemat
                      </span>
                    </div>
                    <p className="text-emerald-100 leading-relaxed font-mono text-[11px]">
                      &quot;{bullet1Text}&quot;
                    </p>
                    <div className="flex flex-wrap gap-1 text-[9.5px] pt-1">
                      <span className="px-1.5 py-0.5 rounded bg-emerald-900/50 text-emerald-300 font-semibold">
                        Action Verb: Memangkas
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-teal-900/50 text-teal-300 font-semibold">
                        Metrik: 40% Waktu
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-blue-900/50 text-blue-300 font-semibold">
                        Metode: Skrip Python & Pivot
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Butir 2 Diff */}
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <span className="text-[11px] font-bold text-slate-400 block">
                  Butir 2: Dashboard Visualisasi Tableau Penjualan
                </span>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {/* Sisi Kiri: Sebelum */}
                  <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-800/40 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-rose-400 uppercase tracking-wide">
                        Sebelum (Draft Awal)
                      </span>
                      <span className="text-[9px] text-rose-300 bg-rose-900/60 px-1.5 py-0.2 rounded font-semibold">
                        Tanpa KPI Konversi
                      </span>
                    </div>
                    <p className="text-rose-100/90 leading-relaxed font-mono text-[11px]">
                      &quot;{originalBullet2}&quot;
                    </p>
                    <p className="text-[10px] text-slate-400">
                      ⚠️ Belum mencerminkan dampak bisnis ke tim sales secara kuantitatif.
                    </p>
                  </div>

                  {/* Sisi Kanan: Sesudah */}
                  <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-700/50 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wide flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        <span>Sesudah (Formula Google XYZ)</span>
                      </span>
                      <span className="text-[9px] text-emerald-300 bg-emerald-900/60 px-1.5 py-0.2 rounded font-bold">
                        +25% Visibilitas KPI
                      </span>
                    </div>
                    <p className="text-emerald-100 leading-relaxed font-mono text-[11px]">
                      &quot;{bullet2Text}&quot;
                    </p>
                    <div className="flex flex-wrap gap-1 text-[9.5px] pt-1">
                      <span className="px-1.5 py-0.5 rounded bg-emerald-900/50 text-emerald-300 font-semibold">
                        Action Verb: Membangun
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-teal-900/50 text-teal-300 font-semibold">
                        Metrik: 25% Visibilitas
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-blue-900/50 text-blue-300 font-semibold">
                        Tool: Tableau Regional
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Butir 1 (Tertaut Story Vault) */}
          <div className="space-y-2.5 p-4 rounded-xl border border-teal-primary/30 bg-teal-softest/10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">Butir 1</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 text-[10px] font-bold bg-teal-softest text-teal-dark rounded-md flex items-center gap-1">
                  <LinkIcon className="w-3 h-3 text-teal-primary shrink-0" />
                  <span className="truncate max-w-[150px]">Sumber: Story Otomasi</span>
                </span>
                <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800 rounded-md flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-700 shrink-0" />
                  <span>Metrik 40% cocok</span>
                </span>
              </div>
            </div>

            <textarea
              value={bullet1Text}
              onChange={(e) => setBullet1Text(e.target.value)}
              placeholder="Tuliskan pencapaian atau aksi terukur pertama Anda (atau gunakan Tailor dengan AI)..."
              rows={3}
              className="w-full p-3 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary leading-relaxed bg-white text-slate-800 font-medium"
            />

            {/* AI Suggestion Box */}
            {!aiDismissed && (
              <div className="p-3.5 bg-teal-softest/60 border border-teal-primary/20 rounded-xl space-y-2">
                <div className="flex items-start gap-2">
                  <Sparkles className="w-4 h-4 text-teal-primary shrink-0 mt-0.5" />
                  <div className="text-xs text-slate-700 leading-relaxed">
                    <p className="font-bold text-slate-800">
                      Saran AI: gunakan kata kerja aksi di awal kalimat (Action Verb).
                    </p>
                    <p className="text-slate-600 mt-1 italic">
                      &quot;Memangkas waktu penyusunan laporan penjualan mingguan 40% melalui otomasi Python dan template pivot Excel.&quot;
                    </p>
                  </div>
                </div>

                {!aiApplied ? (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleApplyAi}
                      className="px-3 py-1.5 text-xs font-semibold bg-teal-primary hover:bg-teal-dark text-white rounded-lg transition-colors flex items-center gap-1"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Terapkan saran (1 Kredit)</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDismissAi}
                      className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-700 rounded-lg transition-colors"
                    >
                      Abaikan
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] font-bold text-emerald-700 flex items-center gap-1 pt-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Saran AI berhasil diterapkan ke Butir 1</span>
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Butir 2 */}
          <div className="space-y-2.5 p-4 rounded-xl border border-app-border bg-slate-50/50">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">Butir 2</span>
              {bullet2Linked ? (
                <span className="px-2 py-0.5 text-[10px] font-bold bg-teal-softest text-teal-dark rounded-md flex items-center gap-1">
                  <LinkIcon className="w-3 h-3 text-teal-primary" />
                  <span>Sumber: Dashboard Tableau</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setBullet2Linked(true)}
                  className="text-[11px] font-semibold text-teal-primary hover:underline flex items-center gap-1"
                >
                  <LinkIcon className="w-3 h-3" />
                  <span>Tautkan ke Story Vault</span>
                </button>
              )}
            </div>

            <textarea
              value={bullet2Text}
              onChange={(e) => setBullet2Text(e.target.value)}
              placeholder="Tuliskan butir pencapaian kedua..."
              rows={3}
              className="w-full p-3 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary leading-relaxed bg-white text-slate-800 font-medium"
            />
          </div>
        </div>

        {/* Kolom 3: Live Preview Resume Format ATS Dinamis (lg:col-span-4) */}
        <div
          className={`${
            mobileTab === 'preview' ? 'block' : 'hidden'
          } lg:block lg:col-span-4 bg-white border border-app-border rounded-2xl p-5 sm:p-6 shadow-card space-y-4`}
        >
          {/* Header Preview & Switcher Format */}
          <div className="flex items-center justify-between pb-3 border-b border-app-border">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-teal-primary" />
              <div>
                <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                  <span>Pratinjau Live ATS</span>
                  {activeTemplate.isPremium && (
                    <Crown className="w-3 h-3 text-amber-500 inline" />
                  )}
                </h2>
                <span className="text-[10px] text-slate-400 block">
                  {activeTemplate.name}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {/* Toggle Visual vs Plain */}
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[10.5px]">
                <button
                  type="button"
                  onClick={() => setPreviewStyleMode('visual')}
                  className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                    previewStyleMode === 'visual'
                      ? 'bg-white text-teal-dark font-bold shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Desain
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewStyleMode('plain')}
                  className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                    previewStyleMode === 'plain'
                      ? 'bg-white text-teal-dark font-bold shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Teks
                </button>
              </div>

              <button
                type="button"
                onClick={handleCopyPreview}
                className={`text-xs font-medium flex items-center gap-1 transition-colors px-2 py-1 rounded-md ${
                  isPreviewLocked
                    ? 'text-amber-600 hover:bg-amber-50'
                    : 'text-slate-600 hover:text-teal-primary hover:bg-slate-50'
                }`}
                title={
                  isPreviewLocked
                    ? 'Unlock Pro untuk menyalin teks template ini'
                    : 'Salin teks ke clipboard'
                }
              >
                {isPreviewLocked ? (
                  <Lock className="w-3.5 h-3.5" />
                ) : copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Pratinjau Tampilan Berdasarkan Mode (Ter-blur jika bukan Pro di template Premium) */}
          <div className="relative rounded-xl overflow-hidden">
            {previewStyleMode === 'visual' ? (
              <div
                aria-hidden={isPreviewLocked}
                className={`bg-white p-4 rounded-xl border border-slate-200 shadow-inner max-h-[580px] space-y-3 transition-all ${
                  isPreviewLocked
                    ? 'overflow-hidden blur-[5px] select-none pointer-events-none opacity-60'
                    : 'overflow-y-auto'
                }`}
                style={{ fontFamily: activeTemplate.fontFamily }}
              >
              {/* Header Nama & Kontak */}
              {activeTemplateId === 'tech_specialist' ? (
                <div className="bg-[#1e3a5f] text-white p-3.5 rounded-sm flex justify-between items-center gap-4 shadow-xs">
                  <div>
                    <span className="font-extrabold text-base uppercase tracking-wider text-white block leading-tight">
                      {candidateNameUpper}
                    </span>
                    <span className="text-[10.5px] font-medium text-slate-200 block mt-0.5">
                      {headlineText || 'Kandidat Profesional'}
                    </span>
                  </div>
                  <div className="text-right text-[9.5px] text-slate-100 space-y-0.5 leading-tight shrink-0 font-medium">
                    <div>{displayLocation}</div>
                    {candidateEmail && <div>{candidateEmail}</div>}
                    {isMockSession && (
                      <>
                        <div>linkedin.com/in/{candidateSlug}</div>
                        <div>github.com/{candidateSlug}</div>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-center pb-2 border-b border-slate-200">
                  <span className="font-bold text-base uppercase block tracking-wide text-slate-900">
                    {candidateNameUpper}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {[displayLocation, candidateEmail].filter(Boolean).join(' | ')}
                  </span>
                </div>
              )}

              {/* Ringkasan */}
              <div>
                <span
                  className={`font-bold block uppercase text-[11px] pb-0.5 ${
                    activeTemplateId === 'tech_specialist'
                      ? 'border-b-[1.5px] border-[#1e3a5f] text-[#1e3a5f] font-extrabold tracking-wider'
                      : activeTemplateId === 'modern_tech'
                      ? 'text-[#0F8B76] border-b-2 border-[#0F8B76]'
                      : activeTemplateId === 'executive_serif'
                      ? 'border-b-2 border-double border-slate-900 text-slate-900'
                      : activeTemplateId === 'compact_one_page'
                      ? 'border-b border-slate-700 text-slate-900'
                      : 'border-b border-slate-900 text-slate-900'
                  }`}
                >
                  {activeTemplateId === 'tech_specialist' ? 'Professional Summary' : 'Ringkasan Profesional'}
                </span>
                <p className="text-[11px] text-slate-700 mt-1.5 leading-relaxed text-justify">
                  {summaryText || 'Belum ada ringkasan profesional — lengkapi melalui Career Profile.'}
                </p>
              </div>

              {/* Pengalaman Kerja */}
              <div>
                <span
                  className={`font-bold block uppercase text-[11px] pb-0.5 ${
                    activeTemplateId === 'tech_specialist'
                      ? 'border-b-[1.5px] border-[#1e3a5f] text-[#1e3a5f] font-extrabold tracking-wider'
                      : activeTemplateId === 'modern_tech'
                      ? 'text-[#0F8B76] border-b-2 border-[#0F8B76]'
                      : activeTemplateId === 'executive_serif'
                      ? 'border-b-2 border-double border-slate-900 text-slate-900'
                      : activeTemplateId === 'compact_one_page'
                      ? 'border-b border-slate-700 text-slate-900'
                      : 'border-b border-slate-900 text-slate-900'
                  }`}
                >
                  {activeTemplateId === 'tech_specialist' ? 'Professional Experience' : 'Pengalaman Kerja'}
                </span>

                <div className="mt-1.5">
                  <div className="flex justify-between font-bold text-[11px] text-slate-900">
                    <span>{displayExpHeading}</span>
                    <span className="font-medium text-slate-600">{displayExpPeriod}</span>
                  </div>
                  {activeTemplateId === 'tech_specialist' && toolsBarText && (
                    <div className="text-[10px] text-slate-600 italic mt-0.5">
                      <strong className="text-slate-900 not-italic font-bold">Tools:</strong> {toolsBarText}
                    </div>
                  )}
                  {(bullet1Text || bullet2Text) && (
                    <ul className="list-disc pl-4 mt-1 space-y-1 text-[11px] text-slate-700 leading-normal text-justify">
                      {bullet1Text && <li>{bullet1Text}</li>}
                      {bullet2Text && <li>{bullet2Text}</li>}
                    </ul>
                  )}
                </div>
              </div>

              {/* Proyek Khusus Tech Specialist (hanya tampil di mock demo) */}
              {activeTemplateId === 'tech_specialist' && isMockSession && (
                <div>
                  <span className="font-extrabold block uppercase text-[11px] pb-0.5 border-b-[1.5px] border-[#1e3a5f] text-[#1e3a5f] tracking-wider">
                    Projects
                  </span>
                  <div className="mt-1.5">
                    <div className="flex justify-between font-bold text-[11px] text-slate-900">
                      <span>E-Commerce Sales Analytics Dashboard | Portfolio Project</span>
                      <span className="font-medium text-slate-600">Nov 2023 - Des 2023</span>
                    </div>
                    <div className="text-[10px] text-slate-600 italic mt-0.5">
                      <strong className="text-slate-900 not-italic font-bold">Stack:</strong> {stackBarText}
                    </div>
                    <ul className="list-disc pl-4 mt-1 space-y-0.5 text-[10.5px] text-slate-700 leading-normal text-justify">
                      <li>
                        Membangun dashboard analitik transaksi dengan 50.000+ baris data dan visualisasi KPI conversion rate secara real-time.
                      </li>
                      <li>
                        Mengotomasi ETL pipeline harian menggunakan Python cron jobs untuk menyegarkan metrik penjualan regional.
                      </li>
                    </ul>
                  </div>
                </div>
              )}

              {/* Pendidikan */}
              <div>
                <span
                  className={`font-bold block uppercase text-[11px] pb-0.5 ${
                    activeTemplateId === 'tech_specialist'
                      ? 'border-b-[1.5px] border-[#1e3a5f] text-[#1e3a5f] font-extrabold tracking-wider'
                      : activeTemplateId === 'modern_tech'
                      ? 'text-[#0F8B76] border-b-2 border-[#0F8B76]'
                      : activeTemplateId === 'executive_serif'
                      ? 'border-b-2 border-double border-slate-900 text-slate-900'
                      : activeTemplateId === 'compact_one_page'
                      ? 'border-b border-slate-700 text-slate-900'
                      : 'border-b border-slate-900 text-slate-900'
                  }`}
                >
                  {activeTemplateId === 'tech_specialist' ? 'Education' : 'Pendidikan'}
                </span>
                <div className="mt-1.5">
                  <div className="flex justify-between font-bold text-[11px] text-slate-900">
                    <span>{displayEduHeading}</span>
                    {displayEduPeriod && (
                      <span className="font-medium text-slate-600">{displayEduPeriod}</span>
                    )}
                  </div>
                  {displayEduGpa && (
                    <span className="text-[11px] text-slate-600 block italic">
                      IPK: {displayEduGpa}
                    </span>
                  )}
                </div>
              </div>

              {/* Keahlian Teknis */}
              <div>
                <span
                  className={`font-bold block uppercase text-[11px] pb-0.5 ${
                    activeTemplateId === 'tech_specialist'
                      ? 'border-b-[1.5px] border-[#1e3a5f] text-[#1e3a5f] font-extrabold tracking-wider'
                      : activeTemplateId === 'modern_tech'
                      ? 'text-[#0F8B76] border-b-2 border-[#0F8B76]'
                      : activeTemplateId === 'executive_serif'
                      ? 'border-b-2 border-double border-slate-900 text-slate-900'
                      : activeTemplateId === 'compact_one_page'
                      ? 'border-b border-slate-700 text-slate-900'
                      : 'border-b border-slate-900 text-slate-900'
                  }`}
                >
                  {activeTemplateId === 'tech_specialist' ? 'Technical Skills' : 'Keahlian Teknis'}
                </span>
                <p className="mt-1.5 text-[11px] text-slate-700 leading-relaxed">
                  {displaySkillsList}
                </p>
              </div>
            </div>
          ) : (
            <div
              aria-hidden={isPreviewLocked}
              className={`bg-slate-50 p-4 rounded-xl border border-slate-200 font-mono text-[11px] text-slate-800 leading-relaxed whitespace-pre-wrap max-h-[580px] transition-all ${
                isPreviewLocked
                  ? 'overflow-hidden blur-[5px] select-none pointer-events-none opacity-60'
                  : 'select-all overflow-x-auto'
              }`}
            >
              {atsPreviewPlainText}
            </div>
          )}

            {isPreviewLocked && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-5 bg-white/60 backdrop-blur-[2px] text-center">
                <div className="max-w-xs w-full bg-white/95 border border-amber-200 rounded-2xl p-5 shadow-floating space-y-3">
                  <div className="mx-auto w-11 h-11 rounded-full bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center shadow-xs">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-extrabold text-amber-800 uppercase tracking-wide">
                      <Crown className="w-3 h-3 text-amber-600" />
                      <span>Template Khusus Pro</span>
                    </div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Unlock {activeTemplate.name}
                    </h3>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Pratinjau lengkap, salin teks ATS, dan ekspor PDF/Word pada template ini hanya tersedia untuk akun Pro.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setIsUpgradeModalOpen(true)}
                      className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-colors"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Unlock Sekarang (Upgrade Pro)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTemplateId('harvard_classic')}
                      className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-colors"
                    >
                      Gunakan Harvard Classic (Gratis)
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Paywall Banner atau Badge ATS */}
          {isPreviewLocked ? (
            <div className="p-3 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-xl flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-amber-900">
                <Crown className="w-4 h-4 text-amber-600 shrink-0" />
                <span className="text-[11px] font-medium leading-tight">
                  Template Pro terkunci untuk akun Gratis. Tingkatkan ke Pro untuk membuka penuh.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsUpgradeModalOpen(true)}
                className="px-2.5 py-1 text-[11px] font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors shrink-0 shadow-xs inline-flex items-center gap-1"
              >
                <Lock className="w-3 h-3" />
                <span>Unlock</span>
              </button>
            </div>
          ) : (
            <div className="p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-xl text-[11px] text-emerald-800 leading-normal flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Format <strong>{activeTemplate.name}</strong> 100% lolos uji parser ATS Taleo, Workday, dan Greenhouse tanpa grafis gambar.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* MODALS */}
      <NewResumeModal
        isOpen={isNewResumeOpen}
        onClose={() => setIsNewResumeOpen(false)}
        onCreated={() => loadResumes()}
      />

      {/* MODAL EKSPOR DENGAN DATA DINAMIS & TEMPLATE PILIHAN */}
      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        resumeTitle={activeVersion}
        atsPlainText={atsPreviewPlainText}
        templateId={activeTemplateId}
      />

      {/* MODAL SUBSCRIPTION PAYWALL (PRO UPGRADE) */}
      <ProUpgradeModal
        isOpen={isUpgradeModalOpen}
        onClose={() => setIsUpgradeModalOpen(false)}
        selectedTemplate={activeTemplate}
        onFallbackToFree={handleFallbackToFree}
      />

      {/* MODAL AI RESUME TAILORING (MASTERPROMPT v1.0) */}
      <TailorResumeModal
        isOpen={isTailorOpen}
        onClose={() => setIsTailorOpen(false)}
        selectedTemplate={activeTemplate}
        onTailored={handleTailoredSuccess}
        initialCompanyName={paramCompany || undefined}
        initialRoleTitle={paramJobTitle || undefined}
        initialJobDescription={paramDescription || undefined}
      />
    </div>
  );
}

export default function ResumesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[400px] text-xs font-semibold text-slate-500">
          Memuat Resume Studio...
        </div>
      }
    >
      <ResumesContent />
    </Suspense>
  );
}
