// frontend/src/components/dashboard/application-kanban.tsx
'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Calendar,
  DollarSign,
  FileText,
  Mail,
  TrendingUp,
  Target,
  Award,
  Sparkles,
  Pencil,
  Trash2,
  Check,
  X,
  ExternalLink,
} from 'lucide-react';
import { ApplicationItem, ApplicationStage } from '@/types/application';

interface ApplicationKanbanProps {
  applications: ApplicationItem[];
  onUpdateStage: (id: string, newStage: ApplicationStage) => void | Promise<void>;
  onOpenNewModal: () => void;
  onUpdateNotes?: (id: string, notes: string) => void | Promise<void>;
  onDeleteApplication?: (id: string) => void | Promise<void>;
}

const STAGES: {
  key: ApplicationStage;
  label: string;
  dotColor: string;
  badgeBg: string;
}[] = [
  {
    key: 'SAVED',
    label: 'Tersimpan / Riset',
    dotColor: 'border-slate-400',
    badgeBg: 'bg-slate-100 text-slate-700',
  },
  {
    key: 'APPLIED',
    label: 'Terkirim (Applied)',
    dotColor: 'border-blue-400',
    badgeBg: 'bg-blue-50 text-blue-700',
  },
  {
    key: 'SCREENING',
    label: 'Skrining ATS / HR',
    dotColor: 'border-amber-400',
    badgeBg: 'bg-amber-50 text-amber-700',
  },
  {
    key: 'INTERVIEW',
    label: 'Wawancara (User)',
    dotColor: 'border-purple-400',
    badgeBg: 'bg-purple-50 text-purple-700',
  },
  {
    key: 'OFFER',
    label: 'Penawaran (Offer)',
    dotColor: 'border-emerald-500',
    badgeBg: 'bg-emerald-50 text-emerald-700',
  },
  {
    key: 'REJECTED',
    label: 'Arsip / Ditolak',
    dotColor: 'border-rose-300',
    badgeBg: 'bg-rose-50 text-rose-700',
  },
];

export function ApplicationKanban({
  applications,
  onUpdateStage,
  onOpenNewModal,
  onUpdateNotes,
  onDeleteApplication,
}: ApplicationKanbanProps) {
  const [editingNotesId, setEditingNotesId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');

  const handleStartEditNotes = (app: ApplicationItem) => {
    setEditingNotesId(app.id);
    setNotesDraft(app.notes || '');
  };

  const handleSaveNotes = async (id: string) => {
    if (onUpdateNotes) {
      await onUpdateNotes(id, notesDraft);
    }
    setEditingNotesId(null);
  };
  const total = applications.length;
  const appliedCount = applications.filter((a) => a.stage !== 'SAVED').length;
  const interviewCount = applications.filter(
    (a) => a.stage === 'INTERVIEW' || a.stage === 'OFFER'
  ).length;
  const offerCount = applications.filter((a) => a.stage === 'OFFER').length;

  const interviewRate =
    appliedCount > 0 ? Math.round((interviewCount / appliedCount) * 100) : 0;
  const offerRate =
    interviewCount > 0 ? Math.round((offerCount / interviewCount) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* 3 Kartu Funnel Konversi */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-gradient-to-br from-blue-50/60 to-white border border-blue-100 flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-blue-800">Total Lamaran Terkirim</span>
            <div className="text-2xl font-extrabold text-blue-900 font-mono mt-1">
              {appliedCount}{' '}
              <span className="text-xs font-normal text-slate-500">dari {total} riset</span>
            </div>
          </div>
          <span className="p-2.5 rounded-xl bg-blue-100/80 text-blue-700">
            <Target className="w-5 h-5" />
          </span>
        </div>

        <div className="p-4 rounded-xl bg-gradient-to-br from-purple-50/60 to-white border border-purple-100 flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-purple-800">
              Tingkat Lolos ke Wawancara
            </span>
            <div className="text-2xl font-extrabold text-purple-900 font-mono mt-1 flex items-baseline gap-2">
              {interviewRate}%
              <span className="text-xs font-medium text-emerald-600 inline-flex items-center">
                <TrendingUp className="w-3 h-3 mr-0.5" /> Bench: 25%
              </span>
            </div>
          </div>
          <span className="p-2.5 rounded-xl bg-purple-100/80 text-purple-700">
            <Sparkles className="w-5 h-5" />
          </span>
        </div>

        <div className="p-4 rounded-xl bg-gradient-to-br from-emerald-50/60 to-white border border-emerald-100 flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-emerald-800">
              Tingkat Konversi Penawaran
            </span>
            <div className="text-2xl font-extrabold text-emerald-900 font-mono mt-1">
              {offerRate}%{' '}
              <span className="text-xs font-normal text-slate-500">({offerCount} tawaran)</span>
            </div>
          </div>
          <span className="p-2.5 rounded-xl bg-emerald-100/80 text-emerald-700">
            <Award className="w-5 h-5" />
          </span>
        </div>
      </div>

      {/* Kanban Board Container (Horizontal Scrollable) */}
      <div className="overflow-x-auto pb-4">
        <div className="flex gap-4 min-w-[1200px]">
          {STAGES.map((col) => {
            const items = applications.filter((app) => app.stage === col.key);

            return (
              <div
                key={col.key}
                className="flex-1 bg-slate-50/70 rounded-2xl border border-slate-200/80 p-3 flex flex-col min-h-[500px]"
              >
                {/* Column Header */}
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2.5 h-2.5 rounded-full border-2 ${col.dotColor}`}
                    />
                    <h3 className="text-xs font-bold text-slate-800">{col.label}</h3>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${col.badgeBg}`}
                  >
                    {items.length}
                  </span>
                </div>

                {/* Cards */}
                <div className="space-y-3 flex-1 overflow-y-auto max-h-[650px] pr-1">
                  {items.length === 0 ? (
                    <div className="h-32 flex flex-col items-center justify-center border border-dashed border-slate-200 rounded-xl text-slate-400 text-xs text-center p-3">
                      Belum ada lamaran di tahap ini
                    </div>
                  ) : (
                    items.map((app) => (
                      <div
                        key={app.id}
                        className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm hover:shadow-md transition-shadow flex flex-col gap-2.5"
                      >
                        {/* Top: Company & Decision Badge */}
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[11px] font-bold text-teal-dark tracking-wide block">
                              {app.company}
                            </span>
                            <h4 className="text-xs font-extrabold text-slate-900 leading-tight">
                              {app.position}
                            </h4>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full font-mono shrink-0 ${
                              app.decision === 'Strong Apply'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : app.decision === 'Apply'
                                ? 'bg-teal-50 text-teal-700 border border-teal-200'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {app.matchScore} · {app.decision}
                          </span>
                        </div>

                        {/* Details */}
                        <div className="text-[11px] text-slate-500 space-y-1">
                          {app.salaryRange && (
                            <div className="flex items-center gap-1">
                              <DollarSign className="w-3 h-3 text-slate-400" />
                              <span>{app.salaryRange}</span>
                            </div>
                          )}
                          {app.appliedDate && (
                            <div className="flex items-center gap-1 font-mono text-[10px]">
                              <Calendar className="w-3 h-3 text-slate-400" />
                              <span>Dilamar: {app.appliedDate}</span>
                            </div>
                          )}
                          {app.interviewDate && (
                            <div className="flex items-center gap-1 text-purple-700 font-semibold text-[10.5px]">
                              <Calendar className="w-3 h-3 text-purple-500" />
                              <span>Wawancara: {app.interviewDate}</span>
                            </div>
                          )}
                        </div>

                        {/* Notes */}
                        {editingNotesId === app.id ? (
                          <div className="space-y-1.5 border-t border-slate-100 pt-1.5">
                            <textarea
                              value={notesDraft}
                              onChange={(e) => setNotesDraft(e.target.value)}
                              rows={2}
                              placeholder="Catatan wawancara / langkah lanjut..."
                              className="w-full text-[11px] p-2 rounded-lg border border-teal-primary/40 focus:outline-none focus:ring-1 focus:ring-teal-primary"
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingNotesId(null)}
                                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[10px] font-semibold text-slate-500 hover:bg-slate-100"
                              >
                                <X className="w-3 h-3" /> Batal
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveNotes(app.id)}
                                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[10px] font-semibold bg-teal-primary text-white hover:bg-teal-dark"
                              >
                                <Check className="w-3 h-3" /> Simpan
                              </button>
                            </div>
                          </div>
                        ) : (
                          app.notes && (
                            <p className="text-[10.5px] text-slate-500 leading-snug border-t border-slate-100 pt-1.5 italic">
                              {app.notes}
                            </p>
                          )
                        )}

                        {/* Linked Documents + Card Actions */}
                        <div className="flex items-center justify-between gap-1.5 flex-wrap pt-1 border-t border-slate-100">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {app.linkedResumeVersion && (
                              <Link
                                href={`/resumes?company=${encodeURIComponent(app.company)}&role=${encodeURIComponent(app.position)}`}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 hover:text-teal-primary text-[10px] font-medium"
                              >
                                <FileText className="w-3 h-3 text-slate-400" />
                                <span>Resume CV</span>
                              </Link>
                            )}
                            <Link
                              href={`/cover-letters?company=${encodeURIComponent(app.company)}&role=${encodeURIComponent(app.position)}`}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                app.linkedCoverLetter
                                  ? 'bg-teal-50 text-teal-dark border border-teal-200/60'
                                  : 'bg-slate-100 text-slate-500 hover:text-teal-primary'
                              }`}
                            >
                              <Mail className="w-3 h-3" />
                              <span>Cover Letter</span>
                            </Link>
                            {app.portalUrl && /^https?:\/\//i.test(app.portalUrl.trim()) && (
                              <a
                                href={app.portalUrl.trim()}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={app.portalUrl}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200/70 hover:bg-sky-100 text-[10px] font-medium"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Portal</span>
                              </a>
                            )}
                          </div>

                          {(onUpdateNotes || onDeleteApplication) && (
                            <div className="flex items-center gap-1">
                              {onUpdateNotes && (
                                <button
                                  type="button"
                                  onClick={() => handleStartEditNotes(app)}
                                  title="Edit catatan"
                                  className="p-1 rounded text-slate-400 hover:text-teal-primary hover:bg-slate-100 transition-colors"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                              {onDeleteApplication && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteApplication(app.id)}
                                  title="Hapus lamaran"
                                  className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Quick Stage Mover */}
                        <div className="pt-2 flex items-center justify-between border-t border-slate-100">
                          <span className="text-[10px] text-slate-400 font-medium">
                            Pindah ke:
                          </span>
                          <select
                            value={app.stage}
                            onChange={(e) =>
                              onUpdateStage(app.id, e.target.value as ApplicationStage)
                            }
                            className="text-[10px] font-semibold py-1 px-2 rounded-lg bg-slate-100 text-slate-700 border-none focus:ring-1 focus:ring-teal-primary cursor-pointer"
                          >
                            {STAGES.map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Add Shortcut (di kolom SAVED saja) */}
                {col.key === 'SAVED' && (
                  <button
                    onClick={onOpenNewModal}
                    className="mt-3 w-full py-2 rounded-xl border border-dashed border-slate-300 hover:border-teal-primary hover:bg-white text-slate-600 hover:text-teal-primary text-xs font-semibold transition-all flex items-center justify-center gap-1"
                  >
                    + Tambah Lowongan
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
