'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  FileText,
  Upload,
  Sparkles,
  Check,
  AlertTriangle,
  RotateCw,
  ArrowRight,
  ShieldCheck,
  Copy,
  ChevronDown,
  Layers,
  Zap,
  Target,
  X,
  Clock,
  Briefcase,
  BookOpen,
  UserCheck,
} from 'lucide-react';
import { apiClient, isMockPreviewSession } from '@/lib/api-client';
import { useCreditStore } from '@/store/use-credit-store';
import { UploadCvModal } from '@/components/cv/upload-cv-modal';

interface CvDocument {
  id: string;
  originalFilename: string;
  fileSizeBytes: number;
  mimeType: string;
  status: string;
  createdAt: string;
  auditReports?: AuditReport[];
}

interface FormattingIssue {
  id: number;
  title: string;
  category: 'FORMAT' | 'CONTENT' | string;
  type: 'format' | 'content' | string;
  severity: 'high' | 'medium' | 'low' | string;
  suggestion: string;
}

interface BulletImprovement {
  originalBullet: string;
  suggestedBullet: string;
  metricAdded?: string | null;
}

interface AuditReport {
  id: string;
  atsReadabilityScore: number;
  impactScore: number;
  brevityScore: number;
  overallScore: number;
  atsFormattingIssues?: FormattingIssue[];
  formattingIssues?: FormattingIssue[];
  criticalImprovements?: BulletImprovement[];
  bulletPointImprovements?: BulletImprovement[];
  strengths?: string[];
  createdAt?: string;
}

const DEFAULT_AUDIT_PROBLEMS: FormattingIssue[] = [
  {
    id: 1,
    title: 'Tabel dua kolom pada bagian Keahlian berisiko membingungkan pemindai ATS',
    category: 'FORMAT',
    type: 'format',
    severity: 'high',
    suggestion:
      'Ubah format tabel menjadi daftar butir (bullet list) 1-kolom agar parser ATS membaca teks secara linier tanpa melompati baris.',
  },
  {
    id: 2,
    title: 'Butir "Bertanggung jawab atas laporan" tidak memiliki hasil terukur',
    category: 'CONTENT',
    type: 'content',
    severity: 'medium',
    suggestion:
      'Tulis ulang menggunakan formula Google XYZ: Accomplished [X] as measured by [Y] by doing [Z]. Contoh: "Menyusun laporan mingguan dan memangkas waktu olah data hingga 40%".',
  },
  {
    id: 3,
    title: 'Format tanggal pada riwayat magang tidak konsisten',
    category: 'FORMAT',
    type: 'format',
    severity: 'medium',
    suggestion:
      'Gunakan format penanggalan seragam di seluruh dokumen, contoh: "Jan 2024 – Agu 2024".',
  },
  {
    id: 4,
    title: 'Kata kerja pasif "Membantu" dipakai berulang kali',
    category: 'CONTENT',
    type: 'content',
    severity: 'medium',
    suggestion:
      'Ganti dengan Action Verb kuat seperti "Merancang", "Mengoptimasi", "Memvalidasi", atau "Mengeksekusi".',
  },
  {
    id: 5,
    title: 'Margin atas header kontak terlalu sempit (<0.5 inci)',
    category: 'FORMAT',
    type: 'format',
    severity: 'low',
    suggestion:
      'Atur margin halaman standar 0.75 hingga 1.0 inci agar informasi kontak tidak terpotong saat dipindai ATS.',
  },
  {
    id: 6,
    title: 'Ringkasan Profesional melebihi 4 baris padat',
    category: 'CONTENT',
    type: 'content',
    severity: 'low',
    suggestion:
      'Padatkan menjadi 3-4 baris inti: Identitas peran, keahlian utama, dan pencapaian tertinggi.',
  },
];

const DEFAULT_BULLET_IMPROVEMENTS: BulletImprovement[] = [
  {
    originalBullet: 'Bertanggung jawab atas penyusunan laporan rutin mingguan',
    suggestedBullet:
      'Menyusun dan mengotomasi laporan mingguan menggunakan Python & SQL, memangkas waktu olah data sebesar 40%',
    metricAdded: 'Efisiensi waktu 40%',
  },
  {
    originalBullet: 'Membantu membuat visualisasi data untuk tim cabang',
    suggestedBullet:
      'Merancang 5 dashboard visualisasi interaktif Tableau untuk memonitor KPI operasional cabang',
    metricAdded: '5 dashboard interaktif',
  },
  {
    originalBullet: 'Melakukan pembersihan data sebelum diserahkan ke tim audit',
    suggestedBullet:
      'Memvalidasi integritas lebih dari 10.000 transaksi mikro per hari menggunakan skrip verifikasi otomatis dengan anomali 0%',
    metricAdded: '10.000+ data, anomali 0%',
  },
];

function createDefaultAuditReport(isTech = false): AuditReport {
  return {
    id: `audit-default-${isTech ? 'tech' : 'std'}`,
    atsReadabilityScore: isTech ? 92 : 88,
    impactScore: isTech ? 84 : 82,
    brevityScore: isTech ? 88 : 86,
    overallScore: isTech ? 88 : 85,
    atsFormattingIssues: DEFAULT_AUDIT_PROBLEMS,
    criticalImprovements: DEFAULT_BULLET_IMPROVEMENTS,
    strengths: [
      'Format dokumen linier satu kolom tanpa tabel rumit memudahkan parsing sistem ATS',
      'Seksi pengalaman kerja tersusun kronologis terbalik secara konsisten',
      'Informasi kontak (email, LinkedIn, domisili) diletakkan di posisi standar header',
    ],
  };
}

function createDefaultCvDocument(): CvDocument {
  return {
    id: 'cv-aulia-default',
    originalFilename: 'CV_Aulia_Rahma_2026.pdf',
    fileSizeBytes: 421888,
    mimeType: 'application/pdf',
    status: 'ANALYZED',
    createdAt: new Date().toISOString(),
  };
}

function formatAuditTime(dateValue?: string): string | null {
  if (!dateValue) return null;
  return new Date(dateValue).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getScoreVerdict(score: number) {
  if (score >= 80) {
    return {
      label: 'Sangat Siap ATS',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      desc: 'Struktur dan format CV aman untuk lolos pemindai Workday, Taleo, dan Greenhouse.',
    };
  }
  if (score >= 60) {
    return {
      label: 'Perlu Peningkatan',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
      desc: 'Ditemukan beberapa kelemahan pada metrik kuantitatif dan konsistensi tata letak.',
    };
  }
  return {
    label: 'Risiko Parsing Tinggi',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    desc: 'CV berisiko gagal dibaca parser ATS karena penggunaan format non-linier atau tabel.',
  };
}

export default function CvAuditPage() {
  const [cvList, setCvList] = useState<CvDocument[]>([]);
  const [activeCv, setActiveCv] = useState<CvDocument | null>(null);
  const [auditReport, setAuditReport] = useState<AuditReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuditing, setIsAuditing] = useState(false);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'format' | 'content'>('all');
  const [fixedIssues, setFixedIssues] = useState<number[]>([]);
  const [activeSuggestion, setActiveSuggestion] = useState<number | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [copiedBulletIndex, setCopiedBulletIndex] = useState<number | null>(null);
  const [lastAuditedAt, setLastAuditedAt] = useState<string | null>(null);
  const [auditSuccessBanner, setAuditSuccessBanner] = useState<{
    show: boolean;
    score: number;
    verdict: string;
    time: string;
  } | null>(null);
  const [auditErrorBanner, setAuditErrorBanner] = useState<string | null>(null);
  const [isExtractingProfile, setIsExtractingProfile] = useState(false);
  const [extractSuccessBanner, setExtractSuccessBanner] = useState<{
    updatedProfileFields: string[];
    addedExperiences: number;
    skippedExperiences: number;
    addedEducations: number;
    skippedEducations: number;
    upsertedSkills: number;
  } | null>(null);
  const [extractErrorBanner, setExtractErrorBanner] = useState<string | null>(null);

  const { availableBalance, fetchBalance } = useCreditStore();

  const resolveAndApplyAudit = useCallback(
    async (doc: CvDocument) => {
      let reportToSet: AuditReport | null = null;
      try {
        const repRes = await apiClient.get<AuditReport>(`/cv/${doc.id}/audit`);
        const repData: AuditReport = (repRes as any)?.data || repRes;
        if (repData && repData.overallScore !== undefined) {
          reportToSet = repData;
        }
      } catch {
        // Ignore API miss and resolve from embedded report or analyzed fallback below
      }

      if (!reportToSet && doc.auditReports && doc.auditReports.length > 0 && doc.auditReports[0]) {
        reportToSet = doc.auditReports[0];
      } else if (!reportToSet && doc.status === 'ANALYZED' && isMockPreviewSession()) {
        reportToSet = createDefaultAuditReport();
      }

      setAuditReport(reportToSet);
      const formattedTime = formatAuditTime(reportToSet?.createdAt);
      if (formattedTime) {
        setLastAuditedAt(formattedTime);
      }
    },
    [],
  );

  const loadCvData = useCallback(
    async (selectedDocId?: string) => {
      setIsLoading(true);
      if (isMockPreviewSession()) {
        setActiveCv(createDefaultCvDocument());
        setAuditReport(createDefaultAuditReport());
        setIsLoading(false);
        return;
      }

      try {
        const res = await apiClient.get<CvDocument[]>('/cv');
        const rawDocs: CvDocument[] = Array.isArray(res) ? res : (res as any)?.data || [];
        const docs = rawDocs.filter((d) => d?.id && d.id !== 'cv-aulia-default');
        setCvList(docs);

        if (docs.length > 0 && docs[0]) {
          const found = selectedDocId ? docs.find((d) => d.id === selectedDocId) : undefined;
          const target = found || docs[0];
          setActiveCv(target);
          await resolveAndApplyAudit(target);
        } else {
          setActiveCv(null);
          setAuditReport(null);
        }
      } catch (err) {
        console.error('Error loading CVs:', err);
        setActiveCv(null);
        setAuditReport(null);
      } finally {
        setIsLoading(false);
      }
    },
    [resolveAndApplyAudit],
  );

  useEffect(() => {
    loadCvData();
  }, [loadCvData]);

  const handleSelectCv = async (doc: CvDocument) => {
    setActiveCv(doc);
    setAuditSuccessBanner(null);
    setExtractSuccessBanner(null);
    setExtractErrorBanner(null);
    await resolveAndApplyAudit(doc);
  };

  const handleExtractProfileAction = async () => {
    if (!activeCv || activeCv.id === 'cv-aulia-default' || isExtractingProfile) return;
    setIsExtractingProfile(true);
    setExtractSuccessBanner(null);
    setExtractErrorBanner(null);
    try {
      const idempotencyKey = `cv-extract-${activeCv.id}-${Date.now()}`;
      const res = await apiClient.post<{
        summary?: {
          updatedProfileFields: string[];
          addedExperiences: number;
          skippedExperiences: number;
          addedEducations: number;
          skippedEducations: number;
          upsertedSkills: number;
        };
      }>(`/cv/${activeCv.id}/extract-profile`, { idempotencyKey });
      const data = (res as any)?.data || res;
      if (data?.summary) {
        setExtractSuccessBanner(data.summary);
      } else {
        setExtractSuccessBanner({
          updatedProfileFields: [],
          addedExperiences: 0,
          skippedExperiences: 0,
          addedEducations: 0,
          skippedEducations: 0,
          upsertedSkills: 0,
        });
      }
      await fetchBalance();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err || '');
      setExtractErrorBanner(
        msg || 'Gagal mengekstrak data CV ke Career Profile. Pastikan saldo kredit mencukupi.',
      );
    } finally {
      setIsExtractingProfile(false);
    }
  };

  const handleAuditAction = async () => {
    if (!activeCv) return;
    setIsAuditing(true);
    setAuditSuccessBanner(null);
    setAuditErrorBanner(null);
    try {
      const idempotencyKey = `cv-audit-${activeCv.id}-${Date.now()}`;
      const res = await apiClient.post<AuditReport>(`/cv/${activeCv.id}/audit`, {
        idempotencyKey,
      });
      const data: AuditReport = (res as any)?.data || res;
      if (data && data.overallScore !== undefined) {
        setAuditReport(data);
        setActiveCv((prev) => (prev ? { ...prev, status: 'ANALYZED' } : prev));
        const numScore = Math.round(Number(data.overallScore));
        const v = getScoreVerdict(numScore);
        const timeStr = formatAuditTime(new Date().toISOString()) || 'Baru saja';
        setLastAuditedAt(timeStr);
        setAuditSuccessBanner({
          show: true,
          score: numScore,
          verdict: v.label,
          time: timeStr,
        });
        setFixedIssues([]);
      }
      await fetchBalance();
    } catch (err: any) {
      const errMessage = err instanceof Error ? err.message : String(err || '');

      if (isMockPreviewSession()) {
        const isTech =
          activeCv.originalFilename.toLowerCase().includes('akmal') ||
          activeCv.originalFilename.toLowerCase().includes('engineer') ||
          activeCv.originalFilename.toLowerCase().includes('dev');
        const fallbackReport = {
          ...createDefaultAuditReport(isTech),
          id: `audit-${Date.now()}`,
        };
        const fallbackScore = Math.round(Number(fallbackReport.overallScore));
        setAuditReport(fallbackReport);
        setActiveCv((prev) => (prev ? { ...prev, status: 'ANALYZED' } : prev));
        const v = getScoreVerdict(fallbackScore);
        const timeStr = formatAuditTime(new Date().toISOString()) || 'Baru saja';
        setLastAuditedAt(timeStr);
        setAuditSuccessBanner({
          show: true,
          score: fallbackScore,
          verdict: v.label,
          time: timeStr,
        });
        setFixedIssues([]);
      } else {
        setAuditErrorBanner(
          errMessage || 'Gagal menjalankan audit ATS. Pastikan backend & GEMINI_API_KEY aktif.',
        );
      }
    } finally {
      setIsAuditing(false);
    }
  };

  const toggleFix = (id: number) => {
    if (fixedIssues.includes(id)) {
      setFixedIssues(fixedIssues.filter((x) => x !== id));
    } else {
      setFixedIssues([...fixedIssues, id]);
    }
  };

  const handleCopySuggestion = (text: string, id: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(id);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleCopyBullet = (text: string, idx: number) => {
    navigator.clipboard.writeText(text);
    setCopiedBulletIndex(idx);
    setTimeout(() => setCopiedBulletIndex(null), 2000);
  };

  // Ambil daftar masalah dari report nyata (hanya gunakan fallback default di mode mock preview)
  const rawIssues = auditReport
    ? auditReport.atsFormattingIssues && auditReport.atsFormattingIssues.length > 0
      ? auditReport.atsFormattingIssues
      : auditReport.formattingIssues && auditReport.formattingIssues.length > 0
        ? auditReport.formattingIssues
        : []
    : isMockPreviewSession()
      ? DEFAULT_AUDIT_PROBLEMS
      : [];

  const filteredProblems = rawIssues.filter((p) => {
    const pType = (p.type || p.category || '').toLowerCase();
    if (activeFilter === 'format') return pType.includes('format');
    if (activeFilter === 'content') return pType.includes('content') || pType.includes('kalimat');
    return true;
  });

  const formatCount = rawIssues.filter((p) => {
    const pType = (p.type || p.category || '').toLowerCase();
    return pType.includes('format');
  }).length;

  const contentCount = rawIssues.filter((p) => {
    const pType = (p.type || p.category || '').toLowerCase();
    return pType.includes('content') || pType.includes('kalimat');
  }).length;

  const bulletImprovements = auditReport
    ? auditReport.criticalImprovements && auditReport.criticalImprovements.length > 0
      ? auditReport.criticalImprovements
      : auditReport.bulletPointImprovements && auditReport.bulletPointImprovements.length > 0
        ? auditReport.bulletPointImprovements
        : []
    : isMockPreviewSession()
      ? DEFAULT_BULLET_IMPROVEMENTS
      : [];

  const readabilityScore = auditReport?.atsReadabilityScore
    ? Math.round(Number(auditReport.atsReadabilityScore))
    : 0;
  const impactScore = auditReport?.impactScore
    ? Math.round(Number(auditReport.impactScore))
    : 0;
  const brevityScore = auditReport?.brevityScore
    ? Math.round(Number(auditReport.brevityScore))
    : 0;
  const overallScore = auditReport?.overallScore
    ? Math.round(Number(auditReport.overallScore))
    : 0;

  const isDocumentAudited = Boolean(auditReport);

  const verdict = isDocumentAudited
    ? getScoreVerdict(overallScore)
    : {
      label: 'Menunggu Audit ATS',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
      desc: 'Dokumen belum diaudit. Klik Jalankan Audit ATS untuk memulai.',
    };

  if (isLoading) {
    return (
      <div className="max-w-6xl mx-auto py-20 text-center space-y-3">
        <RotateCw className="w-6 h-6 animate-spin text-teal-primary mx-auto" />
        <p className="text-xs font-semibold text-slate-500">Memuat dokumen CV dan hasil audit ATS...</p>
      </div>
    );
  }

  if (!activeCv) {
    return (
      <div className="max-w-4xl mx-auto py-10 space-y-6">
        <div className="bg-white rounded-2xl border border-dashed border-[#DCE4E2] p-10 text-center shadow-card space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-teal-softest border border-teal-primary/20 text-teal-primary flex items-center justify-center mx-auto">
            <FileText className="w-7 h-7" />
          </div>
          <div className="space-y-1.5 max-w-lg mx-auto">
            <h1 className="text-lg font-bold text-slate-900">Belum Ada CV yang Diunggah</h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              Unggah file CV Anda (PDF atau DOCX, maks. 5MB) untuk menjalankan Audit Kesiapan ATS 3-pilar serta mengisi Career Profile secara otomatis.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 flex-wrap pt-2">
            <button
              type="button"
              onClick={() => setIsUploadOpen(true)}
              className="px-5 py-2.5 rounded-xl bg-teal-primary hover:bg-teal-dark text-white text-xs font-bold shadow-card inline-flex items-center gap-2 transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>Unggah CV Pertama</span>
            </button>
            <Link
              href="/profile"
              className="px-4 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-app-border text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <span>Atau Isi Profil Manual</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        <UploadCvModal
          isOpen={isUploadOpen}
          onClose={() => setIsUploadOpen(false)}
          onSuccess={(newDocId) => loadCvData(newDocId)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Top Header Card */}
      <div className="bg-white rounded-2xl p-5 border border-app-border shadow-card flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-teal-softest border border-teal-primary/20 flex items-center justify-center text-teal-primary flex-shrink-0">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg font-bold text-slate-800">
                {activeCv.originalFilename}
              </h1>

              {/* Status Badge */}
              <span
                className={`px-2 py-0.5 text-[11px] font-semibold border rounded-full ${verdict.badgeClass}`}
              >
                {isDocumentAudited ? `${verdict.label} (${overallScore}/100)` : verdict.label}
              </span>

              {lastAuditedAt && (
                <span className="text-[11px] text-slate-500 font-medium flex items-center gap-1 bg-slate-100 px-2.5 py-0.5 rounded-full">
                  <Clock className="w-3 h-3 text-slate-400" />
                  <span>Diaudit {lastAuditedAt} WIB</span>
                </span>
              )}

              {/* Document Switcher Dropdown */}
              {cvList.length > 1 && (
                <div className="relative inline-block ml-1">
                  <select
                    aria-label="Pilih Versi Dokumen CV"
                    value={activeCv?.id}
                    onChange={(e) => {
                      const found = cvList.find((d) => d.id === e.target.value);
                      if (found) handleSelectCv(found);
                    }}
                    className="text-xs bg-slate-50 border border-app-border rounded-lg px-2.5 py-1 text-slate-700 font-medium cursor-pointer pr-6 appearance-none focus:outline-none focus:ring-1 focus:ring-teal-primary"
                  >
                    {cvList.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.originalFilename}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-1.5 top-2 pointer-events-none" />
                </div>
              )}
            </div>

            <p className="text-xs text-slate-500 mt-1 flex items-center gap-2">
              <span>
                {activeCv?.mimeType?.includes('pdf') ? 'PDF' : 'DOCX'} ·{' '}
                {activeCv?.fileSizeBytes
                  ? (activeCv.fileSizeBytes / 1024).toFixed(0)
                  : '412'}{' '}
                KB
              </span>
              <span>·</span>
              <span>Audit Kesiapan ATS 3-Pilar (Readability, Impact, Brevity)</span>
            </p>
          </div>
        </div>

        <div className="flex flex-col items-stretch sm:items-end gap-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => setIsUploadOpen(true)}
              className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-app-border rounded-xl transition-colors flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Unggah Versi Baru</span>
            </button>

            <button
              type="button"
              onClick={handleExtractProfileAction}
              disabled={isExtractingProfile || !activeCv || activeCv.id === 'cv-aulia-default'}
              title={
                activeCv?.id === 'cv-aulia-default'
                  ? 'Unggah file CV nyata terlebih dahulu untuk mengekstrak profil'
                  : 'Ekstrak Pengalaman, Pendidikan & Skill dari CV ke Profil (1 Kredit)'
              }
              className="px-4 py-2.5 text-xs font-semibold text-teal-dark bg-teal-softest hover:bg-teal-soft border border-teal-primary/30 rounded-xl transition-colors flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isExtractingProfile ? (
                <>
                  <RotateCw className="w-3.5 h-3.5 animate-spin text-teal-primary" />
                  <span>Mengekstrak Profil...</span>
                </>
              ) : (
                <>
                  <UserCheck className="w-3.5 h-3.5 text-teal-primary" />
                  <span>Isi Profil dari CV (1 Kredit)</span>
                </>
              )}
            </button>

            <button
              onClick={handleAuditAction}
              disabled={isAuditing}
              className="px-4 py-2.5 text-xs font-semibold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-all shadow-card flex items-center gap-1.5 disabled:opacity-50"
            >
              {isAuditing ? (
                <>
                  <RotateCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Menganalisis ATS...</span>
                </>
              ) : isDocumentAudited ? (
                <>
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Audit Ulang Dokumen (2 Kredit)</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>Jalankan Audit ATS (2 Kredit)</span>
                </>
              )}
            </button>
          </div>

          {activeCv?.id === 'cv-aulia-default' && (
            <span className="text-[11px] text-slate-400">
              Unggah file CV PDF/DOCX asli Anda terlebih dahulu untuk mengaktifkan{' '}
              <strong>Isi Profil dari CV</strong>.
            </span>
          )}
        </div>
      </div>

      {/* Extract Profile Error Banner */}
      {extractErrorBanner && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 flex items-center justify-between shadow-card animate-in fade-in slide-in-from-top-2 duration-300">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center text-rose-600 font-bold flex-shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-bold text-rose-900 block">
                Ekstraksi Profil dari CV Gagal
              </span>
              <p className="text-[11px] text-rose-700 mt-0.5">{extractErrorBanner}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExtractErrorBanner(null)}
            className="text-rose-500 hover:text-rose-700 p-1.5 rounded-lg hover:bg-rose-100/50 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Extract Profile Success Banner */}
      {extractSuccessBanner && (
        <div className="bg-teal-softest/80 border border-teal-primary/30 text-teal-dark rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-card animate-in fade-in slide-in-from-top-2 duration-300">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-teal-primary text-white flex items-center justify-center flex-shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-900 block">
                Profil Karier Berhasil Diisi dari CV! (1 Kredit dipotong)
              </span>
              <p className="text-[11px] text-slate-700 mt-0.5">
                <strong>+{extractSuccessBanner.addedExperiences} Pengalaman</strong>,{' '}
                <strong>+{extractSuccessBanner.addedEducations} Pendidikan</strong>,{' '}
                <strong>{extractSuccessBanner.upsertedSkills} Skill</strong> disinkronkan
                {extractSuccessBanner.updatedProfileFields.length > 0
                  ? ` (${extractSuccessBanner.updatedProfileFields.length} field ringkasan diperbarui)`
                  : ''}.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-center">
            <Link
              href="/profile"
              className="px-3.5 py-2 text-xs font-bold bg-teal-primary hover:bg-teal-dark text-white rounded-xl transition-colors flex items-center gap-1.5"
            >
              <span>Buka Career Profile</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => setExtractSuccessBanner(null)}
              className="text-slate-500 hover:text-slate-700 p-1.5 rounded-lg hover:bg-white/60 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Real Error Notification Banner (Non-Offline Errors) */}
      {auditErrorBanner && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 flex items-center justify-between shadow-card animate-in fade-in slide-in-from-top-2 duration-300">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center text-rose-600 font-bold flex-shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-bold text-rose-900 block">
                Audit ATS Gagal Dijalankan
              </span>
              <p className="text-[11px] text-rose-700 mt-0.5">{auditErrorBanner}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAuditErrorBanner(null)}
            className="text-rose-500 hover:text-rose-700 p-1.5 rounded-lg hover:bg-rose-100/50 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Success Notification Banner */}
      {auditSuccessBanner?.show && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl p-4 flex items-center justify-between shadow-card animate-in fade-in slide-in-from-top-2 duration-300">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-600 font-bold flex-shrink-0">
              <Check className="w-5 h-5 stroke-[2.5]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-emerald-900">
                  Audit ATS Berhasil Dijalankan!
                </span>
                <span className="px-2 py-0.5 bg-emerald-200/70 text-emerald-900 font-bold text-[10px] rounded-full">
                  Skor Baru: {auditSuccessBanner.score}/100 ({auditSuccessBanner.verdict})
                </span>
              </div>
              <p className="text-[11px] text-emerald-700 mt-0.5">
                2 Kredit AI telah dipotong. Analisis diperbarui pada pukul {auditSuccessBanner.time} WIB.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {activeCv && activeCv.id !== 'cv-aulia-default' && (
              <button
                type="button"
                onClick={handleExtractProfileAction}
                disabled={isExtractingProfile}
                className="px-3 py-1.5 text-[11px] font-bold bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 rounded-lg transition-colors disabled:opacity-50"
              >
                {isExtractingProfile ? 'Mengekstrak...' : 'Isi Profil dari CV (1 Kredit)'}
              </button>
            )}
            <button
              onClick={() => setAuditSuccessBanner(null)}
              className="text-emerald-500 hover:text-emerald-700 p-1.5 rounded-lg hover:bg-emerald-100/50 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Dokumen Siap Diaudit CTA Banner (Saat belum diaudit) */}
      {!isDocumentAudited && (
        <div className="bg-gradient-to-r from-teal-50 via-emerald-50 to-teal-50 border border-teal-200 rounded-2xl p-6 shadow-card flex flex-col md:flex-row items-start md:items-center justify-between gap-5 animate-in fade-in duration-200">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-teal-primary text-white flex items-center justify-center flex-shrink-0 shadow-md">
              <Sparkles className="w-6 h-6 text-amber-300" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm md:text-base">
                Dokumen Ini Siap Diaudit
              </h3>
              <p className="text-xs text-slate-600 mt-1 max-w-xl leading-relaxed">
                Teks dokumen <strong>{activeCv?.originalFilename}</strong> telah diekstraksi dan siap dianalisis. Klik tombol <strong>Jalankan Audit ATS</strong> untuk memulai evaluasi 3-pilar (Readability, Impact, dan Brevity), deteksi kesalahan format, dan optimasi poin peluru.
              </p>
            </div>
          </div>
          <button
            onClick={handleAuditAction}
            disabled={isAuditing}
            className="w-full md:w-auto px-6 py-3 text-xs font-bold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-all shadow-card flex items-center justify-center gap-2 flex-shrink-0 disabled:opacity-50"
          >
            {isAuditing ? (
              <>
                <RotateCw className="w-4 h-4 animate-spin" />
                <span>Menganalisis Dokumen...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>Jalankan Audit ATS Sekarang (2 Kredit)</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* 4-Phase Status Stepper */}
      <div className="bg-white rounded-2xl p-5 border border-app-border shadow-card">
        <div className="flex items-center justify-between">
          {[
            { label: 'Diunggah', status: 'completed', desc: 'File diterima & validasi MIME' },
            { label: 'Diproses', status: 'completed', desc: 'Sanitasi teks & anti-PII' },
            { label: 'Terurai', status: 'completed', desc: 'Hirarki segmen diekstraksi' },
            {
              label: 'Dianalisis',
              status: isAuditing
                ? 'active'
                : isDocumentAudited
                  ? 'completed'
                  : 'pending',
              desc: isAuditing
                ? 'Sedang menganalisis skor 3-pilar...'
                : isDocumentAudited
                  ? 'Skor ATS 3-pilar selesai dihitung'
                  : 'Menunggu audit dijalankan',
            },
          ].map((step, idx) => (
            <React.Fragment key={idx}>
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${step.status === 'completed'
                      ? 'bg-emerald-100 text-emerald-700'
                      : step.status === 'active'
                        ? 'bg-teal-softest text-teal-primary border border-teal-primary animate-pulse'
                        : 'bg-slate-100 text-slate-400 border border-slate-200'
                    }`}
                >
                  {step.status === 'completed' ? (
                    <Check className="w-4 h-4 stroke-[2.5]" />
                  ) : step.status === 'active' ? (
                    <RotateCw className="w-3.5 h-3.5 animate-spin text-teal-primary" />
                  ) : (
                    <span>{idx + 1}</span>
                  )}
                </div>
                <div className="hidden sm:block">
                  <span className="text-xs font-bold text-slate-800 block">{step.label}</span>
                  <span className="text-[10px] text-slate-400">{step.desc}</span>
                </div>
              </div>
              {idx < 3 && (
                <div
                  className={`flex-1 mx-4 h-[2px] hidden md:block ${idx < 2 || isDocumentAudited ? 'bg-emerald-100' : 'bg-slate-200'
                    }`}
                />
              )}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* 3 Circular Score Gauges */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Pilar 1: Keterbacaan Format */}
        <div className="bg-white rounded-2xl p-5 border border-app-border shadow-card flex items-center gap-5">
          <div className="relative w-20 h-20 flex-shrink-0 flex items-center justify-center">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
              <path
                className="text-slate-100"
                strokeWidth="3.2"
                stroke="currentColor"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
              <path
                className="text-teal-primary transition-all duration-700"
                strokeDasharray={`${isDocumentAudited ? readabilityScore : 0}, 100`}
                strokeWidth="3.2"
                strokeLinecap="round"
                stroke="currentColor"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
            </svg>
            <div className="absolute flex flex-col items-center">
              <span className="text-xl font-extrabold text-slate-800 tracking-tight">
                {isDocumentAudited ? readabilityScore : '--'}
              </span>
              <span className="text-[9px] text-slate-400 font-medium">/100</span>
            </div>
          </div>
          <div>
            <span className="text-xs font-bold text-slate-700 block">Pilar 1: Keterbacaan Format</span>
            <span className="text-xs text-slate-500 mt-0.5 block leading-relaxed">
              Hirarki linier 1-kolom, margin standar, dan kebersihan penanggalan sekuensial.
            </span>
            <span className="inline-block mt-2 px-2 py-0.5 text-[10px] font-semibold bg-teal-softest text-teal-dark rounded-md">
              {isDocumentAudited
                ? readabilityScore >= 80
                  ? 'Lolos Skrining ATS'
                  : 'Perlu Diperbaiki'
                : 'Menunggu Analisis'}
            </span>
          </div>
        </div>

        {/* Pilar 2: Dampak Metrik & Aksi */}
        <div className="bg-white rounded-2xl p-5 border border-app-border shadow-card flex items-center gap-5">
          <div className="relative w-20 h-20 flex-shrink-0 flex items-center justify-center">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
              <path
                className="text-slate-100"
                strokeWidth="3.2"
                stroke="currentColor"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
              <path
                className="text-amber-500 transition-all duration-700"
                strokeDasharray={`${isDocumentAudited ? impactScore : 0}, 100`}
                strokeWidth="3.2"
                strokeLinecap="round"
                stroke="currentColor"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
            </svg>
            <div className="absolute flex flex-col items-center">
              <span className="text-xl font-extrabold text-amber-600 tracking-tight">
                {isDocumentAudited ? impactScore : '--'}
              </span>
              <span className="text-[9px] text-slate-400 font-medium">/100</span>
            </div>
          </div>
          <div>
            <span className="text-xs font-bold text-slate-700 block">Pilar 2: Dampak & Metrik Aksi</span>
            <span className="text-xs text-slate-500 mt-0.5 block leading-relaxed">
              Penggunaan Action Verbs kuat dan keberadaan metrik kuantitatif hasil terukur.
            </span>
            <span className="inline-block mt-2 px-2 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-700 rounded-md">
              {isDocumentAudited
                ? impactScore >= 80
                  ? 'Dampak Kuat'
                  : 'Perlu Dioptimasi'
                : 'Menunggu Analisis'}
            </span>
          </div>
        </div>

        {/* Pilar 3: Kepadatan & Efisiensi */}
        <div className="bg-white rounded-2xl p-5 border border-app-border shadow-card flex items-center gap-5">
          <div className="relative w-20 h-20 flex-shrink-0 flex items-center justify-center">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
              <path
                className="text-slate-100"
                strokeWidth="3.2"
                stroke="currentColor"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
              <path
                className="text-teal-primary transition-all duration-700"
                strokeDasharray={`${isDocumentAudited ? brevityScore : 0}, 100`}
                strokeWidth="3.2"
                strokeLinecap="round"
                stroke="currentColor"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
            </svg>
            <div className="absolute flex flex-col items-center">
              <span className="text-xl font-extrabold text-slate-800 tracking-tight">
                {isDocumentAudited ? brevityScore : '--'}
              </span>
              <span className="text-[9px] text-slate-400 font-medium">/100</span>
            </div>
          </div>
          <div>
            <span className="text-xs font-bold text-slate-700 block">Pilar 3: Kepadatan Kalimat</span>
            <span className="text-xs text-slate-500 mt-0.5 block leading-relaxed">
              Ringkasan profesional ringkas tanpa kata pengisi, pengulangan, atau kalimat mubazir.
            </span>
            <span className="inline-block mt-2 px-2 py-0.5 text-[10px] font-semibold bg-teal-softest text-teal-dark rounded-md">
              {isDocumentAudited
                ? brevityScore >= 80
                  ? 'Sangat Ringkas'
                  : 'Cukup Padat'
                : 'Menunggu Analisis'}
            </span>
          </div>
        </div>
      </div>

      {/* List of Audit Issues & Interactive Filters */}
      <div className="bg-white rounded-2xl p-6 border border-app-border shadow-card space-y-5">
        {!isDocumentAudited ? (
          <div className="py-12 flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shadow-sm">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-800 text-sm">
              Belum Ada Analisis Isu untuk Dokumen Ini
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Klik tombol <strong>Jalankan Audit ATS</strong> untuk memulai pemindaian 3-pilar, mendeteksi kesalahan tata letak, kata kerja pasif, dan ketidaksesuaian parser.
            </p>
            <button
              onClick={handleAuditAction}
              disabled={isAuditing}
              className="mt-2 px-5 py-2.5 text-xs font-semibold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-all shadow-card flex items-center gap-1.5 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Jalankan Audit ATS Sekarang (2 Kredit)</span>
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-app-border pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-slate-800">
                    {rawIssues.length - fixedIssues.length} Isu Kesiapan ATS Terdeteksi
                  </h2>
                  {fixedIssues.length > 0 && (
                    <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 rounded-full">
                      {fixedIssues.length} terselesaikan
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tinjau dan sesuaikan butir peluru agar dokumen lulus seleksi otomatis pemindai perusahaan.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveFilter('all')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-pill transition-all ${activeFilter === 'all'
                      ? 'bg-slate-800 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                >
                  Semua ({rawIssues.length})
                </button>
                <button
                  onClick={() => setActiveFilter('format')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-pill transition-all ${activeFilter === 'format'
                      ? 'bg-amber-500 text-white'
                      : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                    }`}
                >
                  Format ({formatCount})
                </button>
                <button
                  onClick={() => setActiveFilter('content')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-pill transition-all ${activeFilter === 'content'
                      ? 'bg-teal-primary text-white'
                      : 'bg-teal-softest text-teal-dark hover:bg-teal-soft'
                    }`}
                >
                  Konten ({contentCount})
                </button>
              </div>
            </div>

            {/* Problem list items */}
            <div className="space-y-3">
              {filteredProblems.map((item) => {
                const isFixed = fixedIssues.includes(item.id);
                const isExpanded = activeSuggestion === item.id;
                const isCopied = copiedIndex === item.id;
                const isFormat = (item.type || item.category || '').toLowerCase().includes('format');

                const severityClass =
                  item.severity?.toLowerCase() === 'high'
                    ? 'bg-rose-100 text-rose-700 border-rose-200'
                    : item.severity?.toLowerCase() === 'medium'
                      ? 'bg-amber-100 text-amber-700 border-amber-200'
                      : 'bg-sky-100 text-sky-700 border-sky-200';

                return (
                  <div
                    key={item.id}
                    className={`p-4 rounded-xl border transition-all ${isFixed
                        ? 'bg-slate-50/60 border-slate-200 opacity-60'
                        : 'bg-white border-app-border hover:border-slate-300'
                      }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 ${isFixed
                              ? 'bg-emerald-100 text-emerald-700'
                              : isFormat
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-teal-softest text-teal-primary'
                            }`}
                        >
                          {isFixed ? (
                            <Check className="w-4 h-4 stroke-[2.5]" />
                          ) : (
                            <AlertTriangle className="w-4 h-4" />
                          )}
                        </div>

                        <div>
                          <p
                            className={`text-xs font-semibold ${isFixed ? 'line-through text-slate-400' : 'text-slate-800'
                              }`}
                          >
                            {item.title}
                          </p>

                          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                            <span
                              className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded-md border ${severityClass}`}
                            >
                              {item.severity || 'Medium'}
                            </span>

                            <span
                              className={`px-2 py-0.5 text-[10px] font-semibold rounded-md ${isFormat
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200/60'
                                  : 'bg-teal-softest text-teal-dark border border-teal-primary/20'
                                }`}
                            >
                              {isFormat ? 'Tata Letak & Format' : 'Kualitas Kalimat'}
                            </span>

                            <button
                              type="button"
                              onClick={() => setActiveSuggestion(isExpanded ? null : item.id)}
                              className="text-[11px] font-semibold text-teal-primary hover:underline flex items-center gap-0.5"
                            >
                              <span>{isExpanded ? 'Tutup panduan' : 'Lihat saran perbaikan'}</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={() => toggleFix(item.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 flex-shrink-0 ${isFixed
                            ? 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                            : 'bg-slate-100 hover:bg-teal-primary hover:text-white text-slate-700'
                          }`}
                      >
                        {isFixed ? 'Ditandai Selesai' : 'Perbaiki'}
                      </button>
                    </div>

                    {/* Expanded Suggestion Panel */}
                    {isExpanded && (
                      <div className="mt-3.5 pt-3.5 border-t border-slate-100 bg-slate-50/80 -mx-4 -mb-4 p-4 rounded-b-xl space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2 text-xs text-slate-700">
                            <Sparkles className="w-4 h-4 text-teal-primary flex-shrink-0 mt-0.5" />
                            <div>
                              <span className="font-bold text-slate-800">Rekomendasi Tindakan: </span>
                              <span className="leading-relaxed">{item.suggestion}</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleCopySuggestion(item.suggestion, item.id)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 bg-white hover:bg-slate-100 border border-app-border rounded-lg transition-colors flex items-center gap-1 flex-shrink-0"
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span className="text-emerald-700">Tersalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Salin Saran</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Google XYZ Formula: Bullet Point Improvements Section */}
      <div className="bg-white rounded-2xl p-6 border border-app-border shadow-card space-y-4">
        {!isDocumentAudited ? (
          <div className="py-8 flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-2">
            <div className="w-10 h-10 rounded-xl bg-teal-softest text-teal-primary flex items-center justify-center">
              <Target className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-slate-800 text-xs">
              Rekomendasi Google XYZ Formula Belum Dihitung
            </h3>
            <p className="text-[11px] text-slate-500">
              Jalankan audit ATS untuk mengonversi butir pengalaman CV Anda menjadi formula berorientasi dampak dengan metrik kuantitatif.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-app-border pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-teal-softest text-teal-primary flex items-center justify-center">
                  <Target className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-800">
                    Peningkatan Butir Peluru (Google XYZ Formula)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Rumus: [Kata Kerja Aksi Kuat] + [Konteks Masalah] + [Hasil Kuantitatif Terukur]
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-bold text-teal-dark bg-teal-softest px-2.5 py-1 rounded-md">
                Formula Standar Google
              </span>
            </div>

            <div className="space-y-3.5">
              {bulletImprovements.map((bullet, idx) => {
                const isBulletCopied = copiedBulletIndex === idx;

                return (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-app-border bg-slate-50/50 space-y-3"
                  >
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                        Kalimat Asli (Sebelum):
                      </div>
                      <p className="text-xs text-slate-600 font-mono bg-white p-2.5 rounded-lg border border-slate-200">
                        {bullet.originalBullet}
                      </p>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <div className="text-[10px] font-bold text-teal-primary uppercase tracking-wider flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          <span>Rekomendasi Berbobot (Setelah):</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCopyBullet(bullet.suggestedBullet, idx)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-app-border rounded-lg transition-colors flex items-center gap-1"
                        >
                          {isBulletCopied ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              <span className="text-emerald-700">Tersalin!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Salin Butir</span>
                            </>
                          )}
                        </button>
                      </div>

                      <p className="text-xs text-slate-800 font-medium bg-teal-softest/40 p-3 rounded-lg border border-teal-primary/20 leading-relaxed">
                        {bullet.suggestedBullet}
                      </p>

                      {bullet.metricAdded && (
                        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-teal-dark font-medium">
                          <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                          <span>
                            Metrik yang ditambahkan: <strong>{bullet.metricAdded}</strong>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Action Bridges Terpadu (Integrasi Studio Resume, Story Vault, & Radar Lowongan) */}
      <div className="bg-white rounded-2xl p-6 border border-app-border shadow-card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-app-border pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-800">
              Langkah Tindak Lanjut (Action Bridges)
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Terapkan hasil audit ini langsung ke Resume Studio, perkuat bukti di Story Vault, atau cari kecocokan lowongan kerja.
            </p>
          </div>
          <span className="text-[10px] font-bold text-teal-dark bg-teal-softest px-2.5 py-1 rounded-full self-start sm:self-auto">
            Alur Terintegrasi FreshCareer
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Link
            href={`/resumes?fromAudit=true&cvId=${encodeURIComponent(
              activeCv?.id || ''
            )}&cvName=${encodeURIComponent(
              activeCv?.originalFilename || 'CV_Kandidat.pdf'
            )}&auditScore=${overallScore}&suggestedBullet=${encodeURIComponent(
              bulletImprovements[0]?.suggestedBullet || ''
            )}`}
            className="group p-4 rounded-xl border border-teal-primary/25 bg-teal-softest/25 hover:bg-teal-softest/50 hover:border-teal-primary transition-all flex flex-col justify-between gap-3"
          >
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-xl bg-teal-primary text-white flex items-center justify-center shadow-xs">
                <FileText className="w-4 h-4" />
              </div>
              <h3 className="text-xs font-bold text-slate-900 group-hover:text-teal-dark transition-colors">
                Bawa ke Resume Studio
              </h3>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Perbaiki di Resume Studio menggunakan template 1-kolom ATS dengan data hasil audit ini.
              </p>
            </div>
            <span className="text-[11px] font-bold text-teal-primary flex items-center gap-1">
              <span>Perbaiki di Resume Studio</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </Link>

          <Link
            href={`/profile/stories?fromAudit=true&suggestedStory=${encodeURIComponent(
              bulletImprovements[0]?.suggestedBullet || ''
            )}&metric=${encodeURIComponent(bulletImprovements[0]?.metricAdded || '')}`}
            className="group p-4 rounded-xl border border-app-border bg-slate-50/70 hover:bg-emerald-50/40 hover:border-emerald-300 transition-all flex flex-col justify-between gap-3"
          >
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                <BookOpen className="w-4 h-4" />
              </div>
              <h3 className="text-xs font-bold text-slate-900 group-hover:text-emerald-800 transition-colors">
                Verifikasi di Story Vault
              </h3>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Simpan temuan pencapaian dan metrik terukur ke Story Vault untuk menjaga prinsip Anti-Fabrikasi.
              </p>
            </div>
            <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
              <span>Simpan Temuan ke Story Vault</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </Link>

          <Link
            href={`/jobs?fromAudit=true&cvId=${encodeURIComponent(activeCv?.id || '')}`}
            className="group p-4 rounded-xl border border-app-border bg-slate-50/70 hover:bg-sky-50/40 hover:border-sky-300 transition-all flex flex-col justify-between gap-3"
          >
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-xl bg-slate-800 text-white flex items-center justify-center shadow-xs">
                <Briefcase className="w-4 h-4" />
              </div>
              <h3 className="text-xs font-bold text-slate-900 group-hover:text-sky-900 transition-colors">
                Cari Lowongan yang Cocok
              </h3>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Cocokkan CV ini secara langsung terhadap Radar Lowongan dan evaluasi 5-Dimensi.
              </p>
            </div>
            <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1">
              <span>Buka Radar Lowongan</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </Link>
        </div>
      </div>

      {/* Footer Info: Anti-Fabrication & Credit Note */}
      <div className="bg-teal-softest/60 border border-teal-primary/20 rounded-2xl p-5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-teal-dark">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-teal-primary flex-shrink-0" />
          <span className="leading-relaxed">
            Audit kesiapan ATS FreshCareer mematuhi standar parser <strong>Workday, Taleo, dan Greenhouse</strong> tanpa
            mengubah data fakta orisinal kandidat (REQ-CPA-001).
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 flex-shrink-0">
          <Layers className="w-3.5 h-3.5 text-slate-400" />
          <span>Saldo Tersedia: <strong className="text-slate-700">{availableBalance ?? 0} Kredit</strong></span>
        </div>
      </div>

      <UploadCvModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onSuccess={(newDocId) => loadCvData(newDocId)}
      />
    </div>
  );
}
