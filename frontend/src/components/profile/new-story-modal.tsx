'use client';

import React, { useState } from 'react';
import { X, Plus, Trash2, Loader2, Sparkles, AlertCircle } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { StarStory, WorkExperience } from '@/types/career-profile';

interface NewStoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (newStory: StarStory) => void;
  workExperiences: WorkExperience[];
  initialAction?: string;
  initialMetricValue?: string;
}

interface MetricInput {
  metricName: string;
  value: string;
}

export const NewStoryModal: React.FC<NewStoryModalProps> = ({
  isOpen,
  onClose,
  onCreated,
  workExperiences,
  initialAction,
  initialMetricValue,
}) => {
  const [title, setTitle] = useState('');
  const [associatedExperienceId, setAssociatedExperienceId] = useState('');
  const [situation, setSituation] = useState('');
  const [task, setTask] = useState('');
  const [action, setAction] = useState(initialAction || '');
  const [result, setResult] = useState('');
  const [reflection, setReflection] = useState('');
  const [tagsInput, setTagsInput] = useState('');

  const [metrics, setMetrics] = useState<MetricInput[]>([
    { metricName: 'Efisiensi / Dampak', value: initialMetricValue || 'Memangkas waktu 40%' },
  ]);

  React.useEffect(() => {
    if (initialAction) {
      setAction(initialAction);
      setTitle((prev) => prev || 'Temuan Audit CV: Optimasi Dampak Google XYZ');
    }
    if (initialMetricValue) {
      setMetrics([{ metricName: 'Metrik Terukur', value: initialMetricValue }]);
      setResult((prev) => prev || `Terukur sebesar ${initialMetricValue}`);
    }
  }, [initialAction, initialMetricValue]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleAddMetric = () => {
    setMetrics([...metrics, { metricName: '', value: '' }]);
  };

  const handleRemoveMetric = (index: number) => {
    setMetrics(metrics.filter((_, i) => i !== index));
  };

  const handleMetricChange = (index: number, field: keyof MetricInput, value: string) => {
    const updated = [...metrics];
    if (updated[index]) {
      updated[index][field] = value;
      setMetrics(updated);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !situation || !task || !action || !result) {
      setErrorMessage('Semua bagian pilar STAR (Situasi, Tugas, Aksi, Hasil) dan Judul wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      // Filter metrik yang valid
      const validMetrics = metrics
        .filter((m) => m.metricName.trim() && m.value.trim())
        .map((m) => ({
          metricName: m.metricName.trim(),
          value: m.value.trim(),
        }));

      // Parse tags
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t.length > 0);

      const payload = {
        title: title.trim(),
        situation: situation.trim(),
        task: task.trim(),
        action: action.trim(),
        result: result.trim(),
        reflection: reflection.trim() || undefined,
        associatedExperienceId: associatedExperienceId || undefined,
        verifiedMetrics: validMetrics,
        tags: tags.length > 0 ? tags : ['STAR+R', 'Verified'],
      };

      const created = await apiClient.post<unknown, StarStory>('/career-profile/star-stories', payload);

      onCreated(created);
      onClose();

      // Reset form
      setTitle('');
      setSituation('');
      setTask('');
      setAction('');
      setResult('');
      setReflection('');
      setTagsInput('');
      setMetrics([{ metricName: 'Efisiensi Waktu', value: 'Memangkas waktu 40%' }]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan story ke database.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-2xl bg-white rounded-2xl shadow-floating border border-[#E3EAE8] overflow-hidden z-10 my-8 animate-in fade-in zoom-in-95 duration-200">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-[#E3EAE8] flex items-center justify-between bg-slate-50/60">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-teal-soft text-teal-primary">
              <Sparkles className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 leading-tight">
                Tambah STAR Story Baru
              </h2>
              <p className="text-xs text-slate-500">
                Single Source of Truth untuk Anti-Fabrikasi AI
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
            aria-label="Tutup dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {errorMessage && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Judul & Pengalaman Terkait */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="title" className="block text-xs font-bold text-slate-700 mb-1">
                Judul Story <span className="text-red-500">*</span>
              </label>
              <input
                id="title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Otomasi Laporan Penjualan Mingguan"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20 text-slate-900 placeholder:text-slate-400 outline-none"
              />
            </div>

            <div>
              <label htmlFor="experience" className="block text-xs font-bold text-slate-700 mb-1">
                Tautkan Pengalaman Kerja
              </label>
              <select
                id="experience"
                value={associatedExperienceId}
                onChange={(e) => setAssociatedExperienceId(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20 text-slate-900 outline-none bg-white"
              >
                <option value="">-- Pilih Pengalaman (Opsional) --</option>
                {workExperiences.map((exp) => (
                  <option key={exp.id} value={exp.id}>
                    {exp.jobTitle} · {exp.companyName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* S - Situation */}
          <div>
            <label htmlFor="situation" className="block text-xs font-bold text-slate-700 mb-1">
              <span className="inline-block w-4 font-extrabold text-teal-primary">S</span>
              Situasi (Latar belakang tantangan) <span className="text-red-500">*</span>
            </label>
            <textarea
              id="situation"
              required
              rows={2}
              value={situation}
              onChange={(e) => setSituation(e.target.value)}
              placeholder="Jelaskan kondisi awal, kendala, atau inefisiensi yang dihadapi tim..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20 text-slate-900 placeholder:text-slate-400 outline-none"
            />
          </div>

          {/* T - Task */}
          <div>
            <label htmlFor="task" className="block text-xs font-bold text-slate-700 mb-1">
              <span className="inline-block w-4 font-extrabold text-teal-primary">T</span>
              Tugas (Tanggung jawab yang kamu emban) <span className="text-red-500">*</span>
            </label>
            <textarea
              id="task"
              required
              rows={2}
              value={task}
              onChange={(e) => setTask(e.target.value)}
              placeholder="Apa target spesifik atau ekspektasi peran yang harus kamu capai?"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20 text-slate-900 placeholder:text-slate-400 outline-none"
            />
          </div>

          {/* A - Action */}
          <div>
            <label htmlFor="action" className="block text-xs font-bold text-slate-700 mb-1">
              <span className="inline-block w-4 font-extrabold text-teal-primary">A</span>
              Aksi (Langkah taktis &amp; teknologi yang kamu pakai) <span className="text-red-500">*</span>
            </label>
            <textarea
              id="action"
              required
              rows={2}
              value={action}
              onChange={(e) => setAction(e.target.value)}
              placeholder="Langkah teknis nyata, tools yang diimplementasikan, atau strategi solusi..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20 text-slate-900 placeholder:text-slate-400 outline-none"
            />
          </div>

          {/* R - Result */}
          <div>
            <label htmlFor="result" className="block text-xs font-bold text-slate-700 mb-1">
              <span className="inline-block w-4 font-extrabold text-teal-primary">R</span>
              Hasil (Dampak nyata &amp; hasil terukur) <span className="text-red-500">*</span>
            </label>
            <textarea
              id="result"
              required
              rows={2}
              value={result}
              onChange={(e) => setResult(e.target.value)}
              placeholder="Hasil akhir terukur, waktu yang dipangkas, atau performa yang naik..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20 text-slate-900 placeholder:text-slate-400 outline-none"
            />
          </div>

          {/* Refleksi (Opsional) */}
          <div>
            <label htmlFor="reflection" className="block text-xs font-bold text-slate-700 mb-1">
              Refleksi &amp; Pembelajaran (Opsional)
            </label>
            <textarea
              id="reflection"
              rows={2}
              value={reflection}
              onChange={(e) => setReflection(e.target.value)}
              placeholder="Pelajaran kunci dari pengalaman ini..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20 text-slate-900 placeholder:text-slate-400 outline-none"
            />
          </div>

          {/* Dynamic Verified Metrics Input */}
          <div className="pt-2 border-t border-[#E3EAE8]">
            <div className="flex items-center justify-between mb-2">
              <div>
                <span className="text-xs font-bold text-slate-900">Metrik Terverifikasi</span>
                <p className="text-[11px] text-slate-500">
                  Angka kuantitatif yang dijadikan patokan fakta bagi AI
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddMetric}
                className="text-xs font-semibold px-2.5 py-1 bg-teal-soft text-teal-dark rounded-md hover:bg-teal-primary hover:text-white transition-colors inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Metrik
              </button>
            </div>

            <div className="space-y-2">
              {metrics.map((metric, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={metric.metricName}
                    onChange={(e) => handleMetricChange(idx, 'metricName', e.target.value)}
                    placeholder="Nama metrik (cth: Throughput)"
                    className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-[#DCE4E2] focus:border-teal-primary outline-none"
                  />
                  <input
                    type="text"
                    value={metric.value}
                    onChange={(e) => handleMetricChange(idx, 'value', e.target.value)}
                    placeholder="Nilai (cth: 15,000 TPS)"
                    className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-[#DCE4E2] focus:border-teal-primary outline-none"
                  />
                  {metrics.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMetric(idx)}
                      className="p-1.5 text-slate-400 hover:text-red-500 transition-colors"
                      title="Hapus metrik"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Tags */}
          <div>
            <label htmlFor="tags" className="block text-xs font-bold text-slate-700 mb-1">
              Tags / Keahlian Terkait (Dipisah tanda koma)
            </label>
            <input
              id="tags"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Python, PostgreSQL, Distributed Systems, Automation"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20 text-slate-900 placeholder:text-slate-400 outline-none"
            />
          </div>

          {/* Modal Footer */}
          <div className="pt-4 border-t border-[#E3EAE8] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-sm font-semibold bg-teal-primary hover:bg-teal-dark disabled:bg-teal-primary/70 text-white rounded-xl shadow-sm transition-all flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <span>Simpan ke Story Vault</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
