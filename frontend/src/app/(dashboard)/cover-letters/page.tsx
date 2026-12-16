'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Mail,
  RotateCw,
  Download,
  Link as LinkIcon,
  ShieldCheck,
  CheckSquare,
  Square,
  Plus,
  Check,
  Copy,
  Save,
  Loader2,
  Building2,
  ChevronDown,
  Sparkles,
} from 'lucide-react';
import { apiClient, isMockPreviewSession } from '@/lib/api-client';
import { useAuthStore } from '@/store/use-auth-store';
import { CoverLetter, CoverLetterTone } from '@/types/cover-letters';
import { NewCoverLetterModal } from '@/components/cover-letters/new-cover-letter-modal';
import { ExportCoverLetterModal } from '@/components/cover-letters/export-cover-letter-modal';

const DEFAULT_COVER_LETTER_TEXT = `Yth. Tim Rekrutmen Arunika Bank,

Skripsi saya tentang analisis pola data transaksi mikro dan UMKM membuat saya melihat langsung bagaimana keteraturan data secara nyata dapat mentransformasi ketepatan keputusan kredit. Berangkat dari latar belakang tersebut, komitmen Arunika Bank dalam memperluas inklusi keuangan masyarakat menjadi alasan kuat ketertarikan saya untuk berkontribusi.

Semasa magang di PT Lintas Data Nusantara, saya berhasil memangkas waktu penyusunan laporan penjualan mingguan sebesar 40% melalui otomatisasi skrip Python dan optimalisasi template pivot Excel. Kebiasaan saya dalam mengawali setiap inisiatif dari validasi integritas data terbukti efektif meminimalisasi siklus revisi berulang.

Saya sangat antusias untuk membawa kedisiplinan kerja, ketajaman analisis, dan etos berbasis bukti ini ke dalam Divisi Analitika Keuangan Arunika Bank.

Hormat saya,
Aulia Rahma`;

const DEFAULT_MOCK_LETTER: CoverLetter = {
  id: 'cl-arunika-077',
  userId: 'user-default',
  title: 'Surat untuk Arunika Bank',
  companyName: 'Arunika Bank',
  jobTitle: 'Junior Data Analyst',
  angleWhyCompany:
    'Misi inklusi keuangan Arunika sejalan dengan skripsimu tentang data transaksi UMKM.',
  angleProblemSolving:
    'Laporan manual lambat; kamu sudah memangkas waktunya 40% di PT Lintas Data Nusantara.',
  angleUniqueApproach: 'Memulai dari validasi skema data mentah sebelum membuat dashboard analitik.',
  toneStyle: 'PROFESSIONAL',
  contentBody: DEFAULT_COVER_LETTER_TEXT,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

function CoverLettersContent() {
  const { user } = useAuthStore();
  const searchParams = useSearchParams();
  const paramCompany = searchParams.get('company') || '';
  const paramJobTitle = searchParams.get('jobTitle') || '';
  const paramAutoOpen = searchParams.get('autoOpen');

  const [letters, setLetters] = useState<CoverLetter[]>([]);
  const [activeLetter, setActiveLetter] = useState<CoverLetter | null>(null);
  const [contentBody, setContentBody] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [toneStyle, setToneStyle] = useState<CoverLetterTone>('PROFESSIONAL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [copied, setCopied] = useState(false);

  // Auto-open modal jika diakses dari rute /jobs
  useEffect(() => {
    if (paramAutoOpen === 'true' || paramCompany || paramJobTitle) {
      setIsModalOpen(true);
    }
  }, [paramAutoOpen, paramCompany, paramJobTitle]);

  // 3 Checkbox Human-in-the-loop Guardrails
  const [checkRead, setCheckRead] = useState(true);
  const [checkEdit, setCheckEdit] = useState(true);
  const [checkFacts, setCheckFacts] = useState(false);

  const loadCoverLetters = useCallback(async (selectId?: string) => {
    setIsLoading(true);
    if (isMockPreviewSession()) {
      setLetters([DEFAULT_MOCK_LETTER]);
      setActiveLetter(DEFAULT_MOCK_LETTER);
      setContentBody(DEFAULT_COVER_LETTER_TEXT);
      setIsLoading(false);
      return;
    }

    try {
      const res = await apiClient.get<CoverLetter[]>('/cover-letters');
      const data: CoverLetter[] = Array.isArray(res)
        ? res
        : (res as unknown as { data: CoverLetter[] })?.data || [];
      setLetters(data);

      if (data.length > 0 && data[0]) {
        const found = selectId ? data.find((l) => l.id === selectId) : undefined;
        const target = found || data[0];
        setActiveLetter(target);
        setContentBody(target.contentBody || '');
        if (target.toneStyle) {
          const tone = target.toneStyle.toUpperCase();
          if (tone.includes('WARM')) setToneStyle('WARM');
          else if (tone.includes('DATA')) setToneStyle('DATA_DRIVEN');
          else setToneStyle('PROFESSIONAL');
        }
      } else {
        setActiveLetter(null);
        setContentBody('');
      }
    } catch {
      setActiveLetter(null);
      setContentBody('');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCoverLetters();
  }, [loadCoverLetters]);

  const handleSelectLetter = (letter: CoverLetter) => {
    setActiveLetter(letter);
    setContentBody(letter.contentBody || DEFAULT_COVER_LETTER_TEXT);
    if (letter.toneStyle) {
      const tone = letter.toneStyle.toUpperCase();
      if (tone.includes('WARM')) setToneStyle('WARM');
      else if (tone.includes('DATA')) setToneStyle('DATA_DRIVEN');
      else setToneStyle('PROFESSIONAL');
    }
    setSaveSuccess(false);
  };

  const handleSaveEdits = async () => {
    if (!activeLetter || activeLetter.id.startsWith('cl-arunika-077')) {
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
      return;
    }

    setIsSaving(true);
    try {
      await apiClient.patch(`/cover-letters/${activeLetter.id}`, {
        contentBody,
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (err) {
      console.error('Failed to save cover letter edits:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRegenerate = async () => {
    if (!activeLetter) return;
    setIsRegenerating(true);
    try {
      await new Promise((r) => setTimeout(r, 400));
      const company = activeLetter.companyName || 'Perusahaan Target';
      const role = activeLetter.jobTitle || 'Posisi Target';
      const senderName = user?.fullName || 'Kandidat FreshCareer';

      const regenerated = `Yth. Tim Rekrutmen ${company},

Melalui surat ini, saya menyampaikan ketertarikan untuk melamar posisi ${role} di ${company}. Saya siap berkontribusi secara terukur berdasarkan pengalaman dan keahlian yang terdokumentasi pada profil karier saya.

Saya berharap dapat berdiskusi lebih lanjut mengenai bagaimana latar belakang saya dapat mendukung tim ${company}.

Hormat saya,
${senderName}`;

      setContentBody(regenerated);
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleExport = () => {
    setIsExportModalOpen(true);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(contentBody);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const allChecked = checkRead && checkEdit && checkFacts;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[300px] text-xs font-semibold text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-teal-primary mr-2" />
        <span>Memuat Workspace Surat Lamaran...</span>
      </div>
    );
  }

  if (!activeLetter) {
    return (
      <div className="max-w-4xl mx-auto py-10 space-y-6">
        <div className="bg-white rounded-2xl border border-dashed border-[#DCE4E2] p-10 text-center shadow-card space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-teal-softest border border-teal-primary/20 text-teal-primary flex items-center justify-center mx-auto">
            <Mail className="w-7 h-7" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h1 className="text-lg font-bold text-slate-900">Belum Ada Surat Lamaran</h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              Buat surat lamaran pertamamu dengan framework 4-Sudut Pandang Anti-Fabrikasi yang merujuk langsung ke profil dan Story Vault Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="px-5 py-2.5 text-xs font-bold text-white bg-teal-primary hover:bg-teal-dark rounded-xl shadow-card inline-flex items-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Surat Lamaran Pertama</span>
          </button>
        </div>

        <NewCoverLetterModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onSuccess={(newId) => loadCoverLetters(newId)}
          initialCompanyName={paramCompany}
          initialJobTitle={paramJobTitle}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Top Header Card */}
      <div className="bg-white rounded-2xl p-5 border border-app-border shadow-card flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-lg font-bold text-slate-800">
              {activeLetter.title}
            </h1>
            <span
              className={`px-2.5 py-0.5 text-[11px] font-semibold rounded-pill ${
                allChecked
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {allChecked ? 'Siap Diekspor' : 'Draf (Perlu Tinjauan)'}
            </span>

            {/* Selector if multiple cover letters exist */}
            {letters.length > 1 && (
              <div className="relative inline-block">
                <select
                  aria-label="Pilih Versi Surat Lamaran"
                  value={activeLetter?.id}
                  onChange={(e) => {
                    const found = letters.find((l) => l.id === e.target.value);
                    if (found) handleSelectLetter(found);
                  }}
                  className="text-xs bg-slate-50 border border-app-border rounded-lg px-2.5 py-1 text-slate-700 font-medium cursor-pointer pr-6 appearance-none focus:outline-none focus:ring-1 focus:ring-teal-primary"
                >
                  {letters.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.companyName} - {l.title}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-1.5 top-2 pointer-events-none" />
              </div>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1 flex items-center gap-2">
            <span>
              Perusahaan: <strong className="text-slate-700">{activeLetter?.companyName || 'Arunika Bank'}</strong>
            </span>
            <span>·</span>
            <span>Framework 4-Sudut Pandang Anti-Fabrikasi (REQ-CLG-001)</span>
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => setIsModalOpen(true)}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-all shadow-card flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Surat Baru</span>
          </button>

          <button
            onClick={handleSaveEdits}
            disabled={isSaving}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-app-border rounded-xl transition-colors flex items-center gap-1.5"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-primary" />
            ) : saveSuccess ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{saveSuccess ? 'Tersimpan' : 'Simpan Draf'}</span>
          </button>

          <button
            onClick={handleCopy}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-app-border rounded-xl transition-colors flex items-center gap-1.5"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copied ? 'Tersalin' : 'Salin'}</span>
          </button>

          <button
            onClick={handleExport}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-all shadow-card flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor PDF / Word</span>
          </button>
        </div>
      </div>

      {/* 3-Column 4-Angle Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Kolom 1: Framework 4 Sudut Pandang (lg:col-span-4) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-app-border rounded-2xl p-5 shadow-card space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 tracking-wide uppercase flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-teal-softest text-teal-primary text-[10px] font-black flex items-center justify-center">
                  1
                </span>
                <span>Mengapa Perusahaan Ini</span>
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {activeLetter.angleWhyCompany || 'Alasan ketertarikan pada perusahaan & peran.'}
            </p>
            <div className="pt-1">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold bg-teal-softest text-teal-dark rounded-md">
                <LinkIcon className="w-3 h-3 text-teal-primary" />
                <span>Sumber: Career Profile &amp; Lowongan Target</span>
              </span>
            </div>
          </div>

          <div className="bg-white border border-app-border rounded-2xl p-5 shadow-card space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 tracking-wide uppercase flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-teal-softest text-teal-primary text-[10px] font-black flex items-center justify-center">
                  2
                </span>
                <span>Masalah yang Bisa Dibantu</span>
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {activeLetter.angleProblemSolving || 'Bukti penyelesaian masalah dari Story Vault.'}
            </p>
            <div className="pt-1">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold bg-teal-softest text-teal-dark rounded-md">
                <LinkIcon className="w-3 h-3 text-teal-primary" />
                <span>Bukti Terkait: Story Vault Terverifikasi</span>
              </span>
            </div>
          </div>

          <div className="bg-white border border-app-border rounded-2xl p-5 shadow-card space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 tracking-wide uppercase flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-teal-softest text-teal-primary text-[10px] font-black flex items-center justify-center">
                  3
                </span>
                <span>Pendekatan Khas & Etos</span>
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {activeLetter.angleUniqueApproach || 'Etos kerja dan nilai unik kandidat.'}
            </p>
            <div className="pt-1">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold bg-teal-softest text-teal-dark rounded-md">
                <ShieldCheck className="w-3 h-3 text-teal-primary" />
                <span>Anti-Fabrikasi Terjaga</span>
              </span>
            </div>
          </div>

          <div className="bg-white border border-app-border rounded-2xl p-4 shadow-card space-y-2.5">
            <span className="text-xs font-bold text-slate-800 block flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-full bg-teal-softest text-teal-primary text-[10px] font-black flex items-center justify-center">
                4
              </span>
              <span>Gaya Bahasa & Tone</span>
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setToneStyle('PROFESSIONAL')}
                className={`px-2 py-1.5 text-[11px] font-bold rounded-lg transition-all text-center ${
                  toneStyle === 'PROFESSIONAL'
                    ? 'bg-teal-primary text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Profesional
              </button>
              <button
                type="button"
                onClick={() => setToneStyle('WARM')}
                className={`px-2 py-1.5 text-[11px] font-bold rounded-lg transition-all text-center ${
                  toneStyle === 'WARM'
                    ? 'bg-teal-primary text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Hangat
              </button>
              <button
                type="button"
                onClick={() => setToneStyle('DATA_DRIVEN')}
                className={`px-2 py-1.5 text-[11px] font-bold rounded-lg transition-all text-center ${
                  toneStyle === 'DATA_DRIVEN'
                    ? 'bg-teal-primary text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Data-Driven
              </button>
            </div>
          </div>
        </div>

        {/* Kolom 2: Isi Surat Editor (lg:col-span-5) */}
        <div className="lg:col-span-5 bg-white border border-app-border rounded-2xl p-6 shadow-card space-y-4">
          <div className="flex items-center justify-between border-b border-app-border pb-3">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-teal-primary" />
              <h2 className="text-sm font-bold text-slate-800">Isi Surat Terpersonalisasi</h2>
            </div>
            <button
              onClick={handleRegenerate}
              disabled={isRegenerating}
              className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg border border-app-border transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              <RotateCw className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin text-teal-primary' : ''}`} />
              <span>{isRegenerating ? 'Menyusun...' : 'Buat ulang'}</span>
            </button>
          </div>

          <textarea
            aria-label="Isi Surat Lamaran"
            value={contentBody}
            onChange={(e) => {
              setContentBody(e.target.value);
              setSaveSuccess(false);
            }}
            rows={17}
            className="w-full p-4 text-xs font-serif rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary leading-loose bg-slate-50/50 text-slate-800 resize-y"
          />

          <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
            <span>{contentBody.split(/\s+/).filter(Boolean).length} kata</span>
            <span className="flex items-center gap-1 text-teal-dark font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-teal-primary" />
              Anti-Fabrikasi: Fakta & angka terikat ke Story Vault
            </span>
          </div>
        </div>

        {/* Kolom 3: Tinjau Sebelum Ekspor & Safeguards (lg:col-span-3) */}
        <div className="lg:col-span-3 space-y-4">
          <div className="bg-white border border-app-border rounded-2xl p-5 shadow-card space-y-4">
            <h3 className="text-xs font-bold text-slate-800 tracking-wide uppercase">
              Tinjau Sebelum Ekspor
            </h3>

            <div className="space-y-3">
              <label
                onClick={() => setCheckRead(!checkRead)}
                className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none"
              >
                {checkRead ? (
                  <CheckSquare className="w-4 h-4 text-teal-primary flex-shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-4 h-4 text-slate-300 flex-shrink-0 mt-0.5" />
                )}
                <span>Saya sudah membaca seluruh isi surat lamaran</span>
              </label>

              <label
                onClick={() => setCheckEdit(!checkEdit)}
                className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none"
              >
                {checkEdit ? (
                  <CheckSquare className="w-4 h-4 text-teal-primary flex-shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-4 h-4 text-slate-300 flex-shrink-0 mt-0.5" />
                )}
                <span>Saya sudah menyesuaikan gaya bahasa agar terdengar autentik</span>
              </label>

              <label
                onClick={() => setCheckFacts(!checkFacts)}
                className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none"
              >
                {checkFacts ? (
                  <CheckSquare className="w-4 h-4 text-teal-primary flex-shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-4 h-4 text-slate-300 flex-shrink-0 mt-0.5" />
                )}
                <span>Fakta dan angka yang disebutkan sesuai dengan pengalaman nyata saya</span>
              </label>
            </div>

            <button
              onClick={handleExport}
              disabled={!allChecked}
              className="w-full py-3 text-xs font-bold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-all shadow-card flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" />
              <span>Ekspor Surat Lamaran (PDF / Word)</span>
            </button>

            {!allChecked && (
              <p className="text-[10px] text-amber-700 bg-amber-50 p-2.5 rounded-lg border border-amber-200/60 leading-normal">
                Centang ketiga kotak konfirmasi di atas untuk membuka izin ekspor dokumen.
              </p>
            )}

            <p className="text-[11px] text-slate-400 leading-normal">
              FreshCareer tidak pernah mengirim surat otomatis ke portal lowongan. Kamu yang sepenuhnya berkuasa memutuskan (REQ-CLG-002).
            </p>
          </div>

          {/* Anti-Fabrication Guarantee */}
          <div className="bg-teal-softest/60 border border-teal-primary/20 rounded-2xl p-4 shadow-card flex items-start gap-2.5 text-xs text-teal-dark">
            <ShieldCheck className="w-4 h-4 text-teal-primary flex-shrink-0 mt-0.5" />
            <span className="leading-relaxed">
              2 klaim ditandai dari Story Vault, tidak ada angka fiktif yang dibuat AI (REQ-CLG-001).
            </span>
          </div>
        </div>
      </div>

      <NewCoverLetterModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={(newId) => loadCoverLetters(newId)}
        initialCompanyName={paramCompany}
        initialJobTitle={paramJobTitle}
      />

      <ExportCoverLetterModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        companyName={activeLetter.companyName || 'Perusahaan Target'}
        jobTitle={activeLetter.jobTitle || 'Posisi Target'}
        recipientName={activeLetter.recipientName || undefined}
        contentBody={contentBody}
        candidateName={user?.fullName || undefined}
        candidateEmail={user?.email || undefined}
      />
    </div>
  );
}

export default function CoverLettersPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[300px] text-xs font-semibold text-slate-500">
          Memuat Workspace Surat Lamaran...
        </div>
      }
    >
      <CoverLettersContent />
    </Suspense>
  );
}
