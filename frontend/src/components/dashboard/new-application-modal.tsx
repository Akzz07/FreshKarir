// frontend/src/components/dashboard/new-application-modal.tsx
'use client';

import React, { useState } from 'react';
import { X, Building2, Briefcase, MapPin, DollarSign, PlusCircle } from 'lucide-react';
import { ApplicationItem, ApplicationStage, JobDecisionTag } from '@/types/application';

interface NewApplicationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (app: Omit<ApplicationItem, 'id' | 'updatedAt'>) => void;
}

export function NewApplicationModal({ isOpen, onClose, onAdd }: NewApplicationModalProps) {
  const [company, setCompany] = useState('');
  const [position, setPosition] = useState('');
  const [location, setLocation] = useState('Jakarta (Hibrida)');
  const [salaryRange, setSalaryRange] = useState('Rp7.000.000 - Rp9.000.000');
  const [matchScore, setMatchScore] = useState<number>(4.2);
  const [decision, setDecision] = useState<JobDecisionTag>('Apply');
  const [stage, setStage] = useState<ApplicationStage>('SAVED');
  const [notes, setNotes] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!company.trim() || !position.trim()) return;

    onAdd({
      company,
      position,
      location,
      salaryRange,
      matchScore: Number(matchScore),
      decision,
      stage,
      notes,
      linkedCoverLetter: false,
      linkedResumeVersion: 'Harvard Classic ATS',
      appliedDate: stage !== 'SAVED' ? new Date().toISOString().split('T')[0] : undefined,
    });

    onClose();
    setCompany('');
    setPosition('');
    setNotes('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-teal-50 text-teal-primary">
              <PlusCircle className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">Tambah Lamaran ke Tracker</h2>
              <p className="text-xs text-slate-500">Catat lowongan target ke dalam siklus rekrutmen</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                <span className="flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-slate-400" />
                  Nama Perusahaan *
                </span>
              </label>
              <input
                type="text"
                required
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Contoh: PT Bank Mandiri"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                <span className="flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                  Posisi Jabatan *
                </span>
              </label>
              <input
                type="text"
                required
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="Contoh: Data Analyst"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  Lokasi Kerja
                </span>
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Jakarta / Remote"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                <span className="flex items-center gap-1.5">
                  <DollarSign className="w-3.5 h-3.5 text-slate-400" />
                  Estimasi Gaji
                </span>
              </label>
              <input
                type="text"
                value={salaryRange}
                onChange={(e) => setSalaryRange(e.target.value)}
                placeholder="Rp7.000.000 - Rp9.000.000"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Tahap Awal</label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as ApplicationStage)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
              >
                <option value="SAVED">Tersimpan</option>
                <option value="APPLIED">Sudah Dilamar</option>
                <option value="SCREENING">Skrining ATS</option>
                <option value="INTERVIEW">Wawancara</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Skor Kecocokan</label>
              <input
                type="number"
                step="0.1"
                min="1.0"
                max="5.0"
                value={matchScore}
                onChange={(e) => setMatchScore(parseFloat(e.target.value))}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Rekomendasi</label>
              <select
                value={decision}
                onChange={(e) => setDecision(e.target.value as JobDecisionTag)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
              >
                <option value="Strong Apply">Strong Apply</option>
                <option value="Apply">Apply</option>
                <option value="Consider">Consider</option>
                <option value="Skip">Skip</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">Catatan Tambahan</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Dilamar via LinkedIn, recruiter menghubungi tanggal 25 Nov..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary resize-none"
            />
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-teal-primary hover:bg-teal-dark shadow-sm shadow-teal-primary/20 transition-all"
            >
              Simpan ke Tracker
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
