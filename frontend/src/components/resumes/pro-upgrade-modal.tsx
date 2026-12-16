'use client';

import React from 'react';
import Link from 'next/link';
import { X, Crown, Check, ArrowRight } from 'lucide-react';
import { ResumeTemplateInfo } from '@/types/resume-template';

interface ProUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedTemplate: ResumeTemplateInfo;
  onFallbackToFree: () => void;
}

export function ProUpgradeModal({
  isOpen,
  onClose,
  selectedTemplate,
  onFallbackToFree,
}: ProUpgradeModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-app-border w-full max-w-md overflow-hidden relative animate-in zoom-in-95 duration-200">
        {/* Decorative Top Glow */}
        <div className="h-2 bg-gradient-to-r from-amber-400 via-teal-primary to-emerald-500" />

        <div className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shadow-xs">
              <Crown className="w-5 h-5" />
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <h3 className="text-lg font-bold text-slate-900 tracking-tight">
            Buka Template {selectedTemplate.name}
          </h3>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Template ini dirancang eksklusif untuk industri <span className="font-semibold text-slate-700">{selectedTemplate.recommendedFor}</span> dan tersedia bagi anggota FreshCareer Pro.
          </p>

          {/* Nilai Tambah Paket Pro */}
          <div className="mt-5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
              Keuntungan FreshCareer Pro (Rp49.000 / bln):
            </span>
            <div className="space-y-2 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Akses ke <strong>4 template ATS-Safe</strong> tanpa batas</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Unduh <strong>PDF Vektor Asli &amp; Microsoft Word (.doc)</strong></span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span><strong>30 Kredit AI bulanan</strong> (Evaluasi lowongan 5D &amp; cover letter)</span>
              </div>
            </div>
          </div>

          {/* CTA Buttons */}
          <div className="mt-6 flex flex-col gap-2.5">
            <Link
              href="/billing"
              className="w-full py-3 px-4 rounded-xl bg-teal-primary hover:bg-teal-dark text-white font-semibold text-xs transition-all shadow-card flex items-center justify-center gap-2 text-center group"
            >
              <span>Berlangganan Pro Sekarang (Rp49.000)</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </Link>

            <button
              type="button"
              onClick={onFallbackToFree}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
            >
              Gunakan Template Harvard Classic (Gratis)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
