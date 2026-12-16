'use client';

import React, { useState } from 'react';
import { X, Briefcase, Loader2, AlertCircle } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { CreateExperienceDto } from '@/types/career-profile';

interface NewExperienceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function NewExperienceModal({ isOpen, onClose, onSuccess }: NewExperienceModalProps) {
  const [companyName, setCompanyName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [employmentType, setEmploymentType] = useState('FULL_TIME');
  const [location, setLocation] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isCurrent, setIsCurrent] = useState(false);
  const [description, setDescription] = useState('');
  const [skillsText, setSkillsText] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const skillsUsed = skillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload: CreateExperienceDto = {
        companyName,
        jobTitle,
        employmentType,
        location,
        isCurrent,
        startDate: new Date(startDate).toISOString(),
        endDate: isCurrent || !endDate ? undefined : new Date(endDate).toISOString(),
        description,
        skillsUsed,
      };

      await apiClient.post('/career-profile/experiences', payload);
      onSuccess();
      onClose();
    } catch (err: unknown) {
      console.error('Failed to create experience:', err);
      const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
      setErrorMessage(
        apiErr.response?.data?.message || apiErr.message || 'Gagal menambahkan pengalaman kerja.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-floating border border-app-border w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-app-border bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-softest text-teal-primary flex items-center justify-center">
              <Briefcase className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-base">Tambah Pengalaman Kerja</h3>
              <p className="text-xs text-slate-500">Catat riwayat karier, magang, atau proyek industri</p>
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
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Perusahaan / Organisasi
              </label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Contoh: PT Lintas Data Nusantara"
                className="w-full px-3 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Posisi / Jabatan
              </label>
              <input
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="Contoh: Data Analyst Intern"
                className="w-full px-3 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jenis Pekerjaan
              </label>
              <select
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary bg-white text-slate-700"
              >
                <option value="INTERNSHIP">Magang (Internship)</option>
                <option value="FULL_TIME">Penuh Waktu (Full-time)</option>
                <option value="PART_TIME">Paruh Waktu (Part-time)</option>
                <option value="CONTRACT">Kontrak (Contract)</option>
                <option value="FREELANCE">Lepas (Freelance)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Lokasi</label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Contoh: Jakarta, Indonesia"
                className="w-full px-3 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Mulai</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Selesai</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                disabled={isCurrent}
                className="w-full px-3 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary disabled:bg-slate-100 disabled:text-slate-400"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isCurrent}
              onChange={(e) => setIsCurrent(e.target.checked)}
              className="rounded border-slate-300 text-teal-primary focus:ring-teal-primary"
            />
            <span className="text-xs text-slate-700 font-medium">
              Saya masih bekerja di posisi ini saat ini
            </span>
          </label>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Deskripsi Tanggung Jawab & Pencapaian
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Uraikan apa yang kamu kerjakan dan hasil yang dicapai..."
              className="w-full px-3.5 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary leading-relaxed"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Skill yang Digunakan (Pisahkan dengan koma)
            </label>
            <input
              type="text"
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              placeholder="Contoh: Python, SQL, Tableau, Excel"
              className="w-full px-3.5 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
            />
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
                  <span>Menyimpan...</span>
                </>
              ) : (
                <span>Simpan Pengalaman</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
