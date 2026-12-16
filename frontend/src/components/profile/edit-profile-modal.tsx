'use client';

import React, { useEffect, useState } from 'react';
import { X, UserCheck, Loader2, AlertCircle } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { FullProfile, UpdateProfileDto } from '@/types/career-profile';

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  currentProfile: FullProfile | null;
}

export function EditProfileModal({
  isOpen,
  onClose,
  onSuccess,
  currentProfile,
}: EditProfileModalProps) {
  const [headline, setHeadline] = useState(currentProfile?.headline || '');
  const [summary, setSummary] = useState(currentProfile?.summary || '');
  const [phone, setPhone] = useState(currentProfile?.phone || '');
  const [locationCity, setLocationCity] = useState(currentProfile?.locationCity || '');
  const [locationCountry, setLocationCountry] = useState(
    currentProfile?.locationCountry || 'Indonesia'
  );
  const [desiredRolesText, setDesiredRolesText] = useState(
    (currentProfile?.desiredRoles || []).join(', ')
  );

  useEffect(() => {
    if (isOpen) {
      setHeadline(currentProfile?.headline || '');
      setSummary(currentProfile?.summary || '');
      setPhone(currentProfile?.phone || '');
      setLocationCity(currentProfile?.locationCity || '');
      setLocationCountry(currentProfile?.locationCountry || 'Indonesia');
      setDesiredRolesText((currentProfile?.desiredRoles || []).join(', '));
      setErrorMessage(null);
    }
  }, [isOpen, currentProfile]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const desiredRoles = desiredRolesText
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean);

      const payload: UpdateProfileDto = {
        headline,
        summary,
        phone,
        locationCity,
        locationCountry,
        desiredRoles,
      };

      await apiClient.patch('/career-profile', payload);
      onSuccess();
      onClose();
    } catch (err: unknown) {
      console.error('Failed to update profile:', err);
      const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
      setErrorMessage(
        apiErr.response?.data?.message || apiErr.message || 'Gagal memperbarui ringkasan profil.'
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
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-base">Ubah Ringkasan Profil</h3>
              <p className="text-xs text-slate-500">Perbarui identitas profesional & sasaran karier</p>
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

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Headline Profesional
            </label>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Contoh: Junior Data Analyst | Python, SQL, Tableau | Fresh Graduate"
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ringkasan Karier (Summary)
            </label>
            <textarea
              rows={4}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Jelaskan latar belakang, minat spesifik, dan kompetensi utama kamu..."
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary leading-relaxed"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Target Peran (Pisahkan dengan koma)
            </label>
            <input
              type="text"
              value={desiredRolesText}
              onChange={(e) => setDesiredRolesText(e.target.value)}
              placeholder="Contoh: Junior Data Analyst, Business Intelligence Analyst"
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Telepon</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kota</label>
              <input
                type="text"
                value={locationCity}
                onChange={(e) => setLocationCity(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Negara</label>
              <input
                type="text"
                value={locationCountry}
                onChange={(e) => setLocationCountry(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
              />
            </div>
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
                <span>Simpan Perubahan</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
