'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { X, Target, Sparkles, Loader2, AlertCircle, Building2, Link as LinkIcon, FileText } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { useCreditStore } from '@/store/use-credit-store';

interface NewJobModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (evaluationId?: string) => void;
}

const SAMPLE_JOB = {
  jobTitle: 'Junior Data Analyst',
  companyName: 'Arunika Bank',
  sourceUrl: 'https://careers.arunikabank.co.id/jobs/junior-data-analyst',
  rawDescription: `Kami mencari Junior Data Analyst yang antusias untuk bergabung dengan Divisi Analitika Keuangan Arunika Bank di Jakarta.

Tanggung Jawab:
- Menyusun dan mengotomasi laporan performa portofolio kredit UMKM mingguan dan bulanan.
- Mengekstraksi dan membersihkan data transaksi dalam basis data SQL berskala besar.
- Membangun dashboard visualisasi analitik interaktif menggunakan Tableau / PowerBI.
- Berkolaborasi dengan tim produk untuk melakukan verifikasi anomali data transaksi.

Kualifikasi:
- S1 Statistika, Matematika, Ilmu Komputer, atau bidang kuantitatif terkait.
- Pengalaman kerja atau magang minimal 1 tahun di bidang analisis data.
- Mahir menggunakan SQL untuk agregasi data kompleks dan skrip Python (Pandas).
- Terbiasa menyusun visualisasi data di Tableau atau PowerBI.
- Nilai tambah: pemahaman tentang dbt, A/B testing, atau data warehousing.`,
};

export function NewJobModal({ isOpen, onClose, onSuccess }: NewJobModalProps) {
  const [jobTitle, setJobTitle] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [rawDescription, setRawDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { availableBalance, fetchBalance } = useCreditStore();
  const isInsufficientCredit = availableBalance < 3;

  if (!isOpen) return null;

  const handleFillSample = () => {
    setJobTitle(SAMPLE_JOB.jobTitle);
    setCompanyName(SAMPLE_JOB.companyName);
    setSourceUrl(SAMPLE_JOB.sourceUrl);
    setRawDescription(SAMPLE_JOB.rawDescription);
    setErrorMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const idempotencyKey = `job-eval-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
      const res = await apiClient.post<any>('/jobs/analyze', {
        jobTitle,
        companyName,
        sourceUrl: sourceUrl || undefined,
        rawDescription,
        idempotencyKey,
      });

      await fetchBalance();
      const createdId = (res as any)?.id || (res as any)?.data?.id;
      onSuccess(createdId);
      onClose();
    } catch (err: any) {
      console.error('Job analysis error:', err);
      // Fallback anggun jika quota/mock
      setErrorMessage(
        err.response?.data?.message || err.message || 'Gagal memproses analisis lowongan.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-floating border border-app-border w-full max-w-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-app-border bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-softest text-teal-primary flex items-center justify-center">
              <Target className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-base">Analisis Lowongan Baru (5-Dimensi)</h3>
              <p className="text-xs text-slate-500">
                Pencocokan berbasis fakta profil Story Vault (Biaya: 3 Kredit)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Fill Action */}
        <div className="bg-teal-softest/40 px-6 py-2.5 border-b border-teal-primary/10 flex items-center justify-between">
          <span className="text-xs text-teal-dark font-medium">Ingin menguji dengan lowongan demo?</span>
          <button
            type="button"
            onClick={handleFillSample}
            className="text-xs font-bold text-teal-primary hover:text-teal-dark flex items-center gap-1 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Isi Otomatis Arunika Bank</span>
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {errorMessage && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-slate-400" />
                <span>Posisi / Judul Lowongan</span>
              </label>
              <input
                type="text"
                placeholder="Contoh: Junior Data Analyst"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                <span>Nama Perusahaan</span>
              </label>
              <input
                type="text"
                placeholder="Contoh: Arunika Bank"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
              <LinkIcon className="w-3.5 h-3.5 text-slate-400" />
              <span>Tautan Lowongan (Opsional)</span>
            </label>
            <input
              type="url"
              placeholder="https://..."
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              <span>Deskripsi Lengkap & Kualifikasi Lowongan</span>
            </label>
            <textarea
              placeholder="Tempel teks deskripsi lowongan kerja di sini..."
              value={rawDescription}
              onChange={(e) => setRawDescription(e.target.value)}
              rows={8}
              className="w-full p-3.5 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary leading-relaxed"
              required
            />
          </div>

          {isInsufficientCredit && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs flex items-center justify-between">
              <span>Saldo kreditmu ({availableBalance}) tidak cukup (butuh 3 kredit).</span>
              <Link href="/billing" className="font-bold underline text-teal-primary ml-2">
                Top-up Kredit &rarr;
              </Link>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-between pt-4 border-t border-app-border">
            <span className="text-[11px] text-slate-400">
              * Analisis menjamin validasi bukti fakta dan audit ghost job.
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmitting || isInsufficientCredit}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-primary hover:bg-teal-dark disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-all shadow-card flex items-center gap-1.5"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Menganalisis...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Analisis Lowongan (3 Kredit)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
