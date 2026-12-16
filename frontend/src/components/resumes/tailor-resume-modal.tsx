'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  X,
  Building2,
  Briefcase,
  FileText,
  ShieldCheck,
  CheckCircle2,
  Loader2,
  ArrowRight,
  Zap,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { ResumeTemplateInfo } from '@/types/resume-template';

interface TailorResumeModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedTemplate: ResumeTemplateInfo;
  onTailored: (result: {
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
  }) => void;
  initialCompanyName?: string;
  initialRoleTitle?: string;
  initialJobDescription?: string;
}

function generateSampleJd(companyName: string, roleTitle: string): string {
  const comp = companyName.trim() || 'PT FinTech Dinamika Nusantara';
  const role = roleTitle.trim() || 'Junior Data Analyst';
  const lowerRole = role.toLowerCase();
  const lowerComp = comp.toLowerCase();

  // 1. Peran Pertumbuhan, Pemasaran, Agensi Kreatif, Media Digital
  if (
    lowerRole.includes('growth') ||
    lowerRole.includes('marketing') ||
    lowerRole.includes('media') ||
    lowerComp.includes('agensi') ||
    lowerComp.includes('kreatif') ||
    lowerComp.includes('media')
  ) {
    return `Posisi: ${role}
Perusahaan: ${comp}

Tanggung Jawab:
• Mengolah dan menganalisis dataset analitik kampanye paid ads, retensi konten, dan rasio konversi.
• Merancang serta mengelola dashboard performa pertumbuhan multi-channel (ROAS, CAC, CTR, LTV) menggunakan Google Analytics, SQL, dan Tableau.
• Berkolaborasi dengan tim media kreatif untuk melakukan A/B testing konten dan optimalisasi corong akuisisi klien.
• Menyusun laporan mingguan dan bulanan KPI performa secara komprehensif bagi para pengambil keputusan.

Kualifikasi:
• Lulusan S1 Statistika, Matematika, Manajemen Bisnis, Ilmu Komputer, atau bidang kuantitatif terkait.
• Memiliki pengalaman magang atau proyek di bidang Data Analytics / Growth Analytics.
• Terampil mengekstraksi data dengan SQL dan manipulasi data menggunakan Python (Pandas) atau Excel pivot.
• Terbiasa menyusun visualisasi data di Tableau, PowerBI, atau Looker Studio.
• Memiliki ketelitian tinggi dan kemampuan komunikasi analitis yang lugas.`;
  }

  // 2. Peran Software, Backend, Engineering
  if (
    lowerRole.includes('engineer') ||
    lowerRole.includes('developer') ||
    lowerRole.includes('software') ||
    lowerRole.includes('backend')
  ) {
    return `Posisi: ${role}
Perusahaan: ${comp}

Tanggung Jawab:
• Merancang, membangun, dan memelihara backend microservices atau pipeline data berskala tinggi.
• Mengembangkan query database relasional (PostgreSQL/MySQL) yang teroptimasi dan efisien.
• Mengintegrasikan RESTful API dan mengotomasi proses CI/CD serta container Docker.
• Melakukan code review dan memastikan kehandalan sistem (uptime & latensi rendah).

Kualifikasi:
• S1 Ilmu Komputer, Teknik Informatika, Sistem Informasi, atau pengalaman setara.
• Menguasai bahasa pemrograman backend (TypeScript/Node.js, Python, atau Go).
• Pemahaman mendalam mengenai arsitektur database relasional dan caching (Redis).
• Terbiasa dengan Git version control dan testing terotomasi (Jest/Pytest).`;
  }

  // 3. Peran FinTech, Perbankan, atau Data Analyst Umum
  return `Posisi: ${role}
Perusahaan: ${comp}

Tanggung Jawab:
• Mengolah dan menganalisis dataset transaksi harian dalam jumlah besar (>50.000 records) menggunakan SQL dan Python.
• Merancang serta memelihara dashboard visualisasi performa bisnis berkala menggunakan Tableau dan PowerBI untuk manajemen operasional.
• Berkolaborasi dengan tim internal untuk membangun otomasi pipeline data ETL berkala dan membersihkan inkonsistensi data.
• Menyusun laporan metrik KPI penjualan dan conversion rate mingguan secara terstruktur.

Kualifikasi:
• Lulusan S1 Statistika, Matematika, Ilmu Komputer, atau bidang terkait.
• Memiliki keahlian mumpuni dalam query SQL (PostgreSQL/MySQL) dan pembersihan data dengan Python (Pandas, NumPy).
• Mahir menggunakan Business Intelligence tools (Tableau, PowerBI, atau Metabase).
• Terbiasa bekerja dengan version control Git dan spreadsheet Excel tingkat lanjut.
• Berorientasi pada detail, mampu mengkomunikasikan wawasan data dengan jelas.`;
}

export function TailorResumeModal({
  isOpen,
  onClose,
  selectedTemplate,
  onTailored,
  initialCompanyName,
  initialRoleTitle,
  initialJobDescription,
}: TailorResumeModalProps) {
  const [companyName, setCompanyName] = useState(initialCompanyName || 'FinTech Nusantara');
  const [roleTitle, setRoleTitle] = useState(initialRoleTitle || 'Junior Data Analyst');
  const [jobDescription, setJobDescription] = useState(
    initialJobDescription ||
      (initialCompanyName || initialRoleTitle
        ? generateSampleJd(initialCompanyName || '', initialRoleTitle || '')
        : generateSampleJd('FinTech Nusantara', 'Junior Data Analyst'))
  );
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  React.useEffect(() => {
    if (initialCompanyName) setCompanyName(initialCompanyName);
    if (initialRoleTitle) setRoleTitle(initialRoleTitle);
    if (initialJobDescription) {
      setJobDescription(initialJobDescription);
    } else if (initialCompanyName || initialRoleTitle) {
      setJobDescription(generateSampleJd(initialCompanyName || '', initialRoleTitle || ''));
    }
  }, [initialCompanyName, initialRoleTitle, initialJobDescription]);

  if (!isOpen) return null;

  const handleUseSample = () => {
    const effectiveComp = companyName.trim() || 'FinTech Nusantara';
    const effectiveRole = roleTitle.trim() || 'Junior Data Analyst';
    setJobDescription(generateSampleJd(effectiveComp, effectiveRole));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jobDescription.trim()) {
      setErrorMsg('Harap masukkan deskripsi lowongan kerja terlebih dahulu.');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    setLoadingStep(1);

    // Animasi tahapan pemrosesan cerdas AI
    const timer1 = setTimeout(() => setLoadingStep(2), 700);
    const timer2 = setTimeout(() => setLoadingStep(3), 1400);

    try {
      const res = await apiClient.post<
        unknown,
        {
          resume: { id: string; title: string };
          tailoredHeadline: string;
          professionalSummary: string;
          matchingKeywords: string[];
          toolsBar: string;
          stackBar: string;
          tailoredBullets: {
            bullet1: string;
            bullet2: string;
          };
          tailoringScore: {
            estimatedAtsMatchPercentage: number;
            keywordCoverageScore: number;
            impactStrengths: string[];
          };
          atsPlainText: string;
        }
      >('/resumes/tailor', {
        companyName: companyName.trim() || undefined,
        roleTitle: roleTitle.trim() || undefined,
        jobDescription: jobDescription.trim(),
        targetTemplate: selectedTemplate.id,
      });

      clearTimeout(timer1);
      clearTimeout(timer2);

      const versionTitle = companyName.trim()
        ? `Tailored: ${companyName.trim()}`
        : `Tailored: ${roleTitle.trim() || 'JD'}`;

      onTailored({
        versionTitle,
        bullet1: res.tailoredBullets.bullet1,
        bullet2: res.tailoredBullets.bullet2,
        toolsBar: res.toolsBar,
        stackBar: res.stackBar,
        headline: res.tailoredHeadline,
        summary: res.professionalSummary,
        atsPlainText: res.atsPlainText,
        score: res.tailoringScore,
        keywords: res.matchingKeywords,
      });

      onClose();
    } catch (err: unknown) {
      clearTimeout(timer1);
      clearTimeout(timer2);
      const msg =
        err instanceof Error ? err.message : 'Gagal menyesuaikan resume dengan AI. Coba lagi.';
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
      setLoadingStep(0);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl max-w-xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header Modal */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-teal-50/50 to-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-teal-primary/10 flex items-center justify-center text-teal-primary shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <span>AI Resume Tailoring</span>
                <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-teal-100 text-teal-800">
                  MASTERPROMPT v1.0
                </span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Sesuaikan CV dengan kata kunci dan kualifikasi lowongan target secara presisi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 leading-relaxed">
              {errorMsg}
            </div>
          )}

          {/* Input Perusahaan & Posisi Target */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                <span>Nama Perusahaan</span>
              </label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Contoh: Shopee, GoTo, BCA"
                disabled={isLoading}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-primary/30 focus:border-teal-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                <span>Posisi yang Dilamar</span>
              </label>
              <input
                type="text"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="Contoh: Data Analyst, Web Developer"
                disabled={isLoading}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-primary/30 focus:border-teal-primary"
              />
            </div>
          </div>

          {/* Textarea Job Description */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                <span>Deskripsi Lowongan Kerja (Job Description)</span>
              </label>
              <button
                type="button"
                onClick={handleUseSample}
                disabled={isLoading}
                className="text-[11px] font-bold text-teal-600 hover:text-teal-700 hover:underline"
              >
                Gunakan Contoh JD
              </button>
            </div>
            <textarea
              rows={6}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Tempel tanggung jawab, kualifikasi teknis, dan persyaratan lowongan kerja di sini..."
              disabled={isLoading}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-primary/30 focus:border-teal-primary leading-relaxed resize-none"
            />
          </div>

          {/* Template Info & Guardrail Badge */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 text-[11px]">Template Target:</span>
              <span className="font-bold text-slate-900 text-[11px] px-2 py-0.5 rounded bg-white border border-slate-200">
                {selectedTemplate.name}
              </span>
            </div>

            <div className="pt-2 border-t border-slate-200/80 flex items-start gap-2 text-[10.5px] text-slate-600 leading-normal">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Anti-Hallucination Guardrail:</strong> AI hanya mempertajam narasi dengan formula Google XYZ/STAR dan menyelaraskan kata kunci tanpa mengarang riwayat kerja fiktif.
              </span>
            </div>
          </div>

          {/* Loading Animation States */}
          {isLoading && (
            <div className="p-3.5 bg-teal-50/60 border border-teal-200 rounded-xl space-y-2">
              <div className="flex items-center gap-2 text-teal-900 text-xs font-semibold">
                <Loader2 className="w-4 h-4 animate-spin text-teal-primary" />
                <span>Menjalankan Masterprompt AI Tailoring...</span>
              </div>
              <div className="space-y-1 pl-6 text-[11px] text-teal-800">
                <div className={`flex items-center gap-1.5 ${loadingStep >= 1 ? 'font-medium' : 'text-teal-600/60'}`}>
                  <span>{loadingStep > 1 ? '✓' : '•'}</span>
                  <span>Mengekstrak kata kunci dan kualifikasi lowongan kerja</span>
                </div>
                <div className={`flex items-center gap-1.5 ${loadingStep >= 2 ? 'font-medium' : 'text-teal-600/60'}`}>
                  <span>{loadingStep > 2 ? '✓' : '•'}</span>
                  <span>Memformulasikan poin pengalaman dengan metrik STAR (Google XYZ)</span>
                </div>
                <div className={`flex items-center gap-1.5 ${loadingStep >= 3 ? 'font-medium' : 'text-teal-600/60'}`}>
                  <span>•</span>
                  <span>Menyusun Tools &amp; Stack untuk layout {selectedTemplate.name}</span>
                </div>
              </div>
            </div>
          )}

          {/* Action Footer */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-4 py-2 text-xs font-bold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-all shadow-card flex items-center gap-1.5 disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Memproses...</span>
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5" />
                  <span>Tailor CV Sekarang (2 Kredit)</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
