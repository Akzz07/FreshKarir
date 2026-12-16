'use client';

import React, { useState, useRef } from 'react';
import {
  X,
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Loader2,
  Check,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';

interface UploadCvModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (cvId?: string) => void;
}

export function UploadCvModal({ isOpen, onClose, onSuccess }: UploadCvModalProps) {
  const [activeTab, setActiveTab] = useState<'upload' | 'mock'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleTriggerFileInput = () => {
    if (!isSubmitting) {
      fileInputRef.current?.click();
    }
  };

  const [mockFilename, setMockFilename] = useState('');
  const [mockText, setMockText] = useState('');

  if (!isOpen) return null;

  const validateAndSetFile = (file: File) => {
    const allowedExtensions = ['.pdf', '.docx', '.doc'];
    const hasValidExt = allowedExtensions.some((ext) =>
      file.name.toLowerCase().endsWith(ext)
    );
    const allowedMimes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/msword',
    ];

    if (!hasValidExt && !allowedMimes.includes(file.type)) {
      setErrorMessage('Format file tidak didukung. Harap unggah file PDF atau DOCX.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage('Ukuran file melebihi batas 5 MB.');
      return;
    }

    setSelectedFile(file);
    setErrorMessage(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      validateAndSetFile(e.target.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndSetFile(e.dataTransfer.files[0]);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      let createdDocId: string | undefined;

      if (activeTab === 'upload') {
        if (!selectedFile) {
          setErrorMessage('Silakan pilih file CV berformat PDF atau DOCX.');
          setIsSubmitting(false);
          return;
        }

        const formData = new FormData();
        formData.append('file', selectedFile);

        const res = await apiClient.post<any>('/cv/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });

        // Unbox axios response securely
        createdDocId = (res as any)?.id || (res as any)?.data?.id;
      } else {
        // Upload mock DTO
        const res = await apiClient.post<any>('/cv/upload-mock', {
          filename: mockFilename.trim(),
          mimeType: 'application/pdf',
          rawText: mockText.trim(),
        });

        // Unbox axios response securely
        createdDocId = (res as any)?.id || (res as any)?.data?.id;
      }

      onSuccess(createdDocId);
      onClose();
    } catch (err: any) {
      console.error('Failed to upload CV:', err);
      setErrorMessage(
        err.response?.data?.message ||
        err.message ||
        'Gagal mengunggah CV. Pastikan sesi login aktif.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-floating border border-app-border w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-app-border bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-softest text-teal-primary flex items-center justify-center">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-base">Unggah CV untuk Audit ATS</h3>
              <p className="text-xs text-slate-500">Mendukung format PDF atau DOCX (Maksimal 5MB)</p>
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

        {/* Tab Selection */}
        <div className="flex border-b border-app-border px-6 pt-3 bg-white">
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            disabled={isSubmitting}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 ${activeTab === 'upload'
                ? 'border-teal-primary text-teal-primary font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Unggah Berkas (PDF / DOCX)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mock')}
            disabled={isSubmitting}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 ${activeTab === 'mock'
                ? 'border-teal-primary text-teal-primary font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Tempel Teks CV</span>
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleUploadSubmit} className="p-6 overflow-y-auto space-y-4">
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {activeTab === 'upload' ? (
            <div className="space-y-4">
              <div
                role="button"
                tabIndex={0}
                onClick={handleTriggerFileInput}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleTriggerFileInput();
                  }
                }}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-8 cursor-pointer transition-all text-center group select-none ${
                  isDragging
                    ? 'border-teal-primary bg-teal-softest/40 scale-[1.01]'
                    : 'border-slate-200 hover:border-teal-primary/60 bg-slate-50/50 hover:bg-teal-softest/10'
                }`}
              >
                <div className="w-14 h-14 rounded-2xl bg-white shadow-card flex items-center justify-center text-teal-primary mb-3 group-hover:scale-105 transition-transform pointer-events-none">
                  <UploadCloud className="w-7 h-7" />
                </div>
                <span className="text-xs font-semibold text-slate-700 pointer-events-none">
                  {selectedFile ? (
                    <span className="text-teal-primary font-bold">{selectedFile.name}</span>
                  ) : (
                    <>
                      <span className="text-teal-primary underline underline-offset-2 font-bold">
                        Klik untuk memilih
                      </span>{' '}
                      atau seret &amp; jatuhkan berkas di sini
                    </>
                  )}
                </span>
                <span className="text-[11px] text-slate-400 mt-1 pointer-events-none">
                  Format yang didukung: PDF, DOCX (Maksimal 5MB)
                </span>

                <div className="mt-4 pointer-events-none">
                  <span className="px-3.5 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg text-slate-700 shadow-2xs group-hover:border-teal-primary group-hover:text-teal-primary transition-colors">
                    {selectedFile ? 'Pilih Berkas Lain' : 'Telusuri Berkas Komputer'}
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  id="file-upload"
                  type="file"
                  accept=".pdf,.docx,.doc,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword"
                  onChange={handleFileChange}
                  onClick={(e) => {
                    (e.target as HTMLInputElement).value = '';
                  }}
                  className="hidden"
                  disabled={isSubmitting}
                />
              </div>

              {selectedFile && (
                <div className="p-3 bg-teal-softest/50 border border-teal-primary/20 rounded-xl flex items-center justify-between text-xs text-teal-dark">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <FileText className="w-4 h-4 text-teal-primary flex-shrink-0" />
                    <span className="font-semibold truncate max-w-xs">{selectedFile.name}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-[11px] text-slate-500 font-medium">
                      {(selectedFile.size / 1024).toFixed(1)} KB
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedFile(null);
                      }}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 transition-colors"
                      title="Batalkan pilihan file"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="bg-slate-50 border border-app-border rounded-xl p-3 text-xs text-slate-700 leading-relaxed">
                Tempel seluruh teks CV Anda di bawah ini agar dapat dianalisis oleh Gemini AI dan disinkronkan ke Career Profile.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Dokumen</label>
                <input
                  type="text"
                  value={mockFilename}
                  onChange={(e) => setMockFilename(e.target.value)}
                  placeholder="Contoh: CV_NamaAnda_2026.pdf"
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary"
                  required
                  disabled={isSubmitting}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Teks Terurai (Raw Content CV)
                </label>
                <textarea
                  value={mockText}
                  onChange={(e) => setMockText(e.target.value)}
                  placeholder="Tempel seluruh isi teks CV Anda di sini (Nama, Ringkasan, Pengalaman Kerja, Pendidikan, Skill)..."
                  rows={8}
                  className="w-full p-3 text-xs font-mono rounded-xl border border-app-border focus:outline-none focus:ring-2 focus:ring-teal-primary/20 focus:border-teal-primary leading-relaxed bg-slate-50/40 text-slate-800"
                  required
                  disabled={isSubmitting}
                />
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-app-border">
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
                  <span>Memproses Berkas...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{activeTab === 'mock' ? 'Simpan Teks CV' : 'Unggah CV Sekarang'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
