'use client';

import React, { useState } from 'react';
import { X, FileText, Sparkles, Loader2, AlertCircle } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { Resume, CreateResumeDto } from '@/types/resumes';

interface NewResumeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (newResumeId?: string) => void;
  onCreated?: () => void;
}

export function NewResumeModal({ isOpen, onClose, onSuccess, onCreated }: NewResumeModalProps) {
  const [title, setTitle] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [templateIdentifier, setTemplateIdentifier] = useState('modern_ats_standard');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const payload: CreateResumeDto = {
        title,
        targetRole,
        templateIdentifier,
        primaryLanguage: 'id',
        sections: [
          {
            sectionType: 'SUMMARY',
            displayTitle: 'Ringkasan Profesional',
            orderIndex: 0,
            isVisible: true,
            bulletPoints: [
              {
                primaryText: `Ringkasan profesional untuk target posisi ${targetRole || title}.`,
                orderIndex: 0,
              },
            ],
          },
          {
            sectionType: 'EXPERIENCE',
            displayTitle: 'Pengalaman Kerja',
            orderIndex: 1,
            isVisible: true,
            bulletPoints: [],
          },
          {
            sectionType: 'EDUCATION',
            displayTitle: 'Pendidikan',
            orderIndex: 2,
            isVisible: true,
            bulletPoints: [],
          },
          {
            sectionType: 'SKILLS',
            displayTitle: 'Keahlian Teknis',
            orderIndex: 3,
            isVisible: true,
            bulletPoints: [],
          },
        ],
      };

      const res = await apiClient.post<Resume>('/resumes', payload);

      onSuccess?.(res.data?.id);
      onCreated?.();
      onClose();
    } catch (err: unknown) {
      console.error('Failed to create resume:', err);
      const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
      setErrorMessage(
        apiErr.response?.data?.message || apiErr.message || 'Gagal membuat versi resume baru.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-floating border border-app-border w-full max-w-md overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-app-border bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-softest text-teal-primary flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-base">Buat Versi Resume Baru</h3>
              <p className="text-xs text-slate-500">Sesuaikan resume spesifik per target peran</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Versi Resume
            </label>
            <input
              type="text"
              placeholder="Contoh: Data Analyst v3 atau Business Intelligence v1"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Target Peran / Posisi
            </label>
            <input
              type="text"
              placeholder="Contoh: Junior Data Analyst"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Template Layout
            </label>
            <select
              value={templateIdentifier}
              onChange={(e) => setTemplateIdentifier(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary bg-white text-slate-700"
            >
              <option value="modern_ats_standard">Modern ATS Standard (1-Kolom, Font Standar)</option>
              <option value="classic_academic">Classic Academic (Berorientasi Publikasi)</option>
              <option value="executive_concise">Executive Minimalist (Keringkasan Padat)</option>
            </select>
            <p className="text-[11px] text-slate-400 mt-1">
              * Seluruh template menjamin struktur ramah parser ATS tanpa tabel bersarang.
            </p>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-app-border">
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
              disabled={isSubmitting}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-all shadow-card flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Membuat Versi...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Simpan Versi Baru</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
