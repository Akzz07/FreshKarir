'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Mail,
  Sparkles,
  Loader2,
  AlertCircle,
  Building2,
  Briefcase,
  FileText,
  UserCheck,
  Zap,
  CheckCircle2,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { useCreditStore } from '@/store/use-credit-store';
import { CoverLetter, GenerateCoverLetterDto } from '@/types/cover-letters';

interface NewCoverLetterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (newId?: string) => void;
  initialJobTitle?: string;
  initialCompanyName?: string;
}

const LOADING_STAGES = [
  'Menganalisis Kualifikasi & Deskripsi Lowongan...',
  'Mencocokkan Bukti Terverifikasi dari STAR Story Vault...',
  'Menyusun Narasi 4-Sudut Pandang (Anti-Fabrikasi)...',
];

export function NewCoverLetterModal({
  isOpen,
  onClose,
  onSuccess,
  initialJobTitle,
  initialCompanyName,
}: NewCoverLetterModalProps) {
  const [companyName, setCompanyName] = useState(initialCompanyName || '');
  const [jobTitle, setJobTitle] = useState(initialJobTitle || '');
  const [recipientName, setRecipientName] = useState(
    initialCompanyName ? `Tim Rekrutmen ${initialCompanyName}` : ''
  );
  const [jobDescription, setJobDescription] = useState('');
  const [toneStyle, setToneStyle] = useState<'PROFESSIONAL' | 'WARM' | 'DATA_DRIVEN'>('PROFESSIONAL');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadingStageIndex, setLoadingStageIndex] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { availableBalance, fetchBalance } = useCreditStore();

  useEffect(() => {
    if (initialCompanyName) {
      setCompanyName(initialCompanyName);
      setRecipientName(`Tim Rekrutmen ${initialCompanyName}`);
    }
    if (initialJobTitle) {
      setJobTitle(initialJobTitle);
    }
  }, [initialCompanyName, initialJobTitle, isOpen]);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isSubmitting) {
      setLoadingStageIndex(0);
      interval = setInterval(() => {
        setLoadingStageIndex((prev) => (prev < LOADING_STAGES.length - 1 ? prev + 1 : prev));
      }, 1200);
    }
    return () => clearInterval(interval);
  }, [isSubmitting]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const idempotencyKey = `cl-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const payload: GenerateCoverLetterDto = {
        companyName: companyName.trim(),
        jobTitle: jobTitle.trim(),
        jobDescription: jobDescription.trim(),
        recipientName: recipientName.trim(),
        toneStyle,
        idempotencyKey,
      };

      const res = await apiClient.post<CoverLetter>('/cover-letters/generate', payload);

      await fetchBalance();
      const newId = (res as unknown as CoverLetter)?.id || (res as unknown as { data?: CoverLetter })?.data?.id;
      onSuccess(newId);
      onClose();
    } catch (err: unknown) {
      console.error('Failed to generate cover letter:', err);
      const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
      setErrorMessage(
        apiErr.response?.data?.message || apiErr.message || 'Gagal menghasilkan surat lamaran.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-floating border border-app-border w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-app-border bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-softest text-teal-primary flex items-center justify-center">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-800 text-sm">Buat Surat Lamaran Baru</h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200/60 rounded-full">
                  <Zap className="w-3 h-3 fill-amber-500 text-amber-500" />
                  2 Kredit
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                4-Angle Framework & STAR Story Vault Provenance
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                <span>Nama Perusahaan</span>
              </label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Contoh: Arunika Bank"
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
                required
                disabled={isSubmitting}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                <span>Posisi Target</span>
              </label>
              <input
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="Contoh: Junior Data Analyst"
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
                required
                disabled={isSubmitting}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-slate-400" />
              <span>Penerima Surat (Opsional)</span>
            </label>
            <input
              type="text"
              placeholder="Contoh: Tim Rekrutmen Arunika Bank / Ibu Maya (Lead Recruiter)"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
              disabled={isSubmitting}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              <span>Deskripsi / Kualifikasi Lowongan (JD)</span>
            </label>
            <textarea
              rows={3}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Tempel kualifikasi atau tanggung jawab lowongan target..."
              className="w-full px-3.5 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary resize-none"
              disabled={isSubmitting}
            />
            <p className="text-[10px] text-slate-400 mt-1">
              AI akan mencocokkan kualifikasi di atas langsung dengan fakta di STAR Story Vault kamu.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Gaya Bahasa (Tone of Voice)
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setToneStyle('PROFESSIONAL')}
                disabled={isSubmitting}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  toneStyle === 'PROFESSIONAL'
                    ? 'border-teal-primary bg-teal-softest/50 text-teal-dark font-bold shadow-xs'
                    : 'border-app-border text-slate-600 bg-white hover:bg-slate-50 font-medium'
                }`}
              >
                <div className="text-xs">Profesional</div>
                <div className="text-[10px] opacity-75 font-normal">Tegas & percaya diri</div>
              </button>

              <button
                type="button"
                onClick={() => setToneStyle('WARM')}
                disabled={isSubmitting}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  toneStyle === 'WARM'
                    ? 'border-teal-primary bg-teal-softest/50 text-teal-dark font-bold shadow-xs'
                    : 'border-app-border text-slate-600 bg-white hover:bg-slate-50 font-medium'
                }`}
              >
                <div className="text-xs">Hangat</div>
                <div className="text-[10px] opacity-75 font-normal">Ramah & kolaboratif</div>
              </button>

              <button
                type="button"
                onClick={() => setToneStyle('DATA_DRIVEN')}
                disabled={isSubmitting}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  toneStyle === 'DATA_DRIVEN'
                    ? 'border-teal-primary bg-teal-softest/50 text-teal-dark font-bold shadow-xs'
                    : 'border-app-border text-slate-600 bg-white hover:bg-slate-50 font-medium'
                }`}
              >
                <div className="text-xs">Data-Driven</div>
                <div className="text-[10px] opacity-75 font-normal">Metrik & metodologis</div>
              </button>
            </div>
          </div>

          {/* Loading Stepper Visualizer */}
          {isSubmitting && (
            <div className="p-3.5 bg-slate-50 rounded-xl border border-app-border space-y-2 animate-in fade-in">
              <div className="flex items-center gap-2 text-xs font-semibold text-teal-primary">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-primary" />
                <span>Memproses Pembuatan Surat...</span>
              </div>
              <div className="space-y-1.5 pt-1">
                {LOADING_STAGES.map((stage, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center gap-2 text-[11px] transition-colors ${
                      idx < loadingStageIndex
                        ? 'text-emerald-600 font-medium'
                        : idx === loadingStageIndex
                        ? 'text-teal-primary font-semibold'
                        : 'text-slate-400'
                    }`}
                  >
                    {idx < loadingStageIndex ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    ) : idx === loadingStageIndex ? (
                      <span className="w-3.5 h-3.5 rounded-full border-2 border-teal-primary border-t-transparent animate-spin inline-block" />
                    ) : (
                      <span className="w-3.5 h-3.5 rounded-full border border-slate-300 inline-block" />
                    )}
                    <span>{stage}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-between pt-4 border-t border-app-border">
            <div className="text-[11px] text-slate-500">
              Saldo Kredit Saat Ini:{' '}
              <span className="font-semibold text-slate-700">{availableBalance ?? 0}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2.5 text-xs font-semibold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-all shadow-card flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Menyusun Surat...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Generate (2 Kredit)</span>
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
