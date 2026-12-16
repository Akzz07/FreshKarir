'use client';

import React, { useEffect, useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  Shield,
  Plus,
  CheckCircle2,
  Tag,
  BarChart3,
  Sparkles,
  Calendar,
  Building2,
  RefreshCw,
  Search,
  User,
  Mail,
  Phone,
  MapPin,
  Briefcase,
  GraduationCap,
  Wrench,
  Edit3,
  Link as LinkIcon,
  Award,
  BookOpen,
  Upload,
  FileText,
  X,
  AlertCircle,
  Loader2,
  ArrowRight,
} from 'lucide-react';
import { apiClient, isMockPreviewSession } from '@/lib/api-client';
import { useAuthStore, User as AuthUser } from '@/store/use-auth-store';
import { useCreditStore } from '@/store/use-credit-store';
import {
  FullProfile,
  StarStory,
  WorkExperience,
  Education,
  Skill,
  CareerProfileTab,
} from '@/types/career-profile';
import { NewStoryModal } from '@/components/profile/new-story-modal';
import { EditProfileModal } from '@/components/profile/edit-profile-modal';
import { NewExperienceModal } from '@/components/profile/new-experience-modal';
import { NewEducationModal } from '@/components/profile/new-education-modal';
import { NewSkillModal } from '@/components/profile/new-skill-modal';

interface CareerProfileViewProps {
  initialTab?: CareerProfileTab;
  autoOpenNewStory?: boolean;
  initialStoryAction?: string;
  initialStoryMetric?: string;
}

const TABS: { id: CareerProfileTab; name: string }[] = [
  { id: 'ringkasan', name: 'Ringkasan' },
  { id: 'pengalaman', name: 'Pengalaman' },
  { id: 'pendidikan', name: 'Pendidikan' },
  { id: 'skill', name: 'Skill' },
  { id: 'stories', name: 'Story Vault' },
];

// Fallback data representatif Aulia Rahma
const DEFAULT_PROFILE_DATA: FullProfile = {
  id: 'profile-aulia-01',
  userId: 'user-aulia-01',
  headline: 'Junior Data Analyst | Python, SQL, Tableau | Fresh Graduate Statistika',
  summary:
    'Fresh graduate Statistika Universitas Merdeka dengan keahlian pembersihan data, SQL, dan otomasi visualisasi Tableau. Berpengalaman magang di industri data mengoptimasi pelaporan operasional.',
  phone: '+62 812-3456-7890',
  locationCity: 'Jakarta',
  locationCountry: 'Indonesia',
  desiredRoles: ['Junior Data Analyst', 'Business Intelligence Analyst'],
  user: {
    id: 'user-aulia-01',
    fullName: 'Aulia Rahma',
    email: 'aulia.rahma@mail.com',
    role: 'CANDIDATE',
  },
  workExperiences: [
    {
      id: 'exp-lintas-data-01',
      companyName: 'PT Lintas Data Nusantara',
      jobTitle: 'Data Analyst Intern',
      employmentType: 'INTERNSHIP',
      location: 'Jakarta, Indonesia',
      isCurrent: false,
      startDate: '2024-01-15T00:00:00.000Z',
      endDate: '2024-08-31T00:00:00.000Z',
      description:
        'Menyusun dan mengotomasi laporan mingguan dengan Python & pivot Excel (efisiensi 40%). Membangun dashboard performa penjualan regional di Tableau.',
      skillsUsed: ['Python', 'SQL', 'Tableau', 'Excel Pivot'],
    },
  ],
  educations: [
    {
      id: 'edu-merdeka-01',
      institution: 'Universitas Merdeka',
      degree: 'S1',
      fieldOfStudy: 'Statistika',
      gpa: 3.82,
      maxGpa: 4.0,
      startDate: '2020-08-01T00:00:00.000Z',
      endDate: '2024-07-31T00:00:00.000Z',
      activities:
        'Skripsi: Analisis Pola Data Transaksi Mikro dan UMKM untuk Penilaian Kelayakan Kredit',
    },
  ],
  skills: [
    {
      id: 'sk-1',
      name: 'SQL (PostgreSQL, MySQL)',
      category: 'TECHNICAL',
      proficiencyLevel: 'ADVANCED',
      yearsOfExperience: 2,
    },
    {
      id: 'sk-2',
      name: 'Python (Pandas, NumPy)',
      category: 'TECHNICAL',
      proficiencyLevel: 'ADVANCED',
      yearsOfExperience: 2,
    },
    {
      id: 'sk-3',
      name: 'Tableau',
      category: 'TOOL',
      proficiencyLevel: 'ADVANCED',
      yearsOfExperience: 1,
    },
    {
      id: 'sk-4',
      name: 'Microsoft PowerBI',
      category: 'TOOL',
      proficiencyLevel: 'INTERMEDIATE',
      yearsOfExperience: 1,
    },
    {
      id: 'sk-5',
      name: 'Google Looker Studio',
      category: 'TOOL',
      proficiencyLevel: 'INTERMEDIATE',
      yearsOfExperience: 1,
    },
    {
      id: 'sk-6',
      name: 'Microsoft Excel (Power Query, VBA)',
      category: 'TOOL',
      proficiencyLevel: 'ADVANCED',
      yearsOfExperience: 3,
    },
    {
      id: 'sk-7',
      name: 'Git',
      category: 'TOOL',
      proficiencyLevel: 'INTERMEDIATE',
      yearsOfExperience: 2,
    },
    {
      id: 'sk-8',
      name: 'Docker',
      category: 'TOOL',
      proficiencyLevel: 'BEGINNER',
      yearsOfExperience: 1,
    },
  ],
  starStories: [
    {
      id: 'story-01',
      title: 'Otomasi laporan mingguan',
      situation:
        'Laporan penjualan mingguan disusun manual di Excel dan memakan satu hari kerja.',
      task: 'Mempercepat penyusunan laporan untuk tim sales regional.',
      action:
        'Membuat skrip Python dan template Excel berbasis pivot yang menarik data langsung dari database.',
      result:
        'Waktu penyusunan turun dari 8 jam menjadi sekitar 5 jam per minggu (efisiensi 40%).',
      reflection: 'Validasi data di awal mencegah revisi berulang.',
      verifiedMetrics: [
        { metricName: 'Waktu laporan', value: '−40%' },
        { metricName: 'Revisi data', value: '−3 per bulan' },
      ],
      associatedExperienceId: 'exp-lintas-data-01',
      associatedExperience: {
        id: 'exp-lintas-data-01',
        companyName: 'PT Lintas Data Nusantara',
        jobTitle: 'Data Analyst Intern',
      },
      tags: [{ name: 'Otomasi' }, { name: 'Python' }, { name: 'Excel' }],
    },
    {
      id: 'story-02',
      title: 'Dashboard performa penjualan regional',
      situation:
        'Tim sales kesulitan memantau target bulanan karena data terdistribusi di beberapa sheet terpisah.',
      task: 'Membangun visualisasi interaktif terpusat yang mudah dipahami manajemen non-teknis.',
      action:
        'Merancang dashboard Tableau dengan filter regional dan drill-down ke level produk.',
      result:
        'Dashboard diadopsi oleh 15 manajer area dengan tingkat ketergunaan harian 85%.',
      reflection:
        'Desain visual yang bersih meningkatkan kecepatan penarikan kesimpulan bisnis.',
      verifiedMetrics: [{ metricName: 'Adopsi manajer', value: '85%' }],
      associatedExperienceId: 'exp-lintas-data-01',
      associatedExperience: {
        id: 'exp-lintas-data-01',
        companyName: 'PT Lintas Data Nusantara',
        jobTitle: 'Data Analyst Intern',
      },
      tags: [{ name: 'Tableau' }, { name: 'Visualisasi' }],
    },
  ],
};

export function CareerProfileView({
  initialTab = 'stories',
  autoOpenNewStory = false,
  initialStoryAction,
  initialStoryMetric,
}: CareerProfileViewProps) {
  const authUser = useAuthStore((state) => state.user);
  const createEmptyProfile = useCallback(
    (u: AuthUser | null): FullProfile => ({
      id: '',
      userId: u?.id || '',
      headline: '',
      summary: '',
      phone: '',
      locationCity: '',
      locationCountry: 'Indonesia',
      desiredRoles: [],
      user: u
        ? {
            id: u.id,
            fullName: u.fullName,
            email: u.email,
            role: u.role,
          }
        : undefined,
      workExperiences: [],
      educations: [],
      skills: [],
      starStories: [],
    }),
    [],
  );

  const [activeTab, setActiveTab] = useState<CareerProfileTab>(initialTab);
  const [profile, setProfile] = useState<FullProfile>(() => createEmptyProfile(authUser));
  const [stories, setStories] = useState<StarStory[]>([]);
  const [selectedStoryId, setSelectedStoryId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // Modals state
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isNewExperienceOpen, setIsNewExperienceOpen] = useState(false);
  const [isNewEducationOpen, setIsNewEducationOpen] = useState(false);
  const [isNewSkillOpen, setIsNewSkillOpen] = useState(false);
  const [isNewStoryOpen, setIsNewStoryOpen] = useState(autoOpenNewStory);

  // Import from CV state
  const { fetchBalance } = useCreditStore();
  const [isImportCvOpen, setIsImportCvOpen] = useState(false);
  const [cvDocuments, setCvDocuments] = useState<
    Array<{
      id: string;
      originalFilename: string;
      status: string;
      createdAt: string;
      fileSizeBytes: number;
    }>
  >([]);
  const [isLoadingCvDocs, setIsLoadingCvDocs] = useState(false);
  const [selectedCvId, setSelectedCvId] = useState('');
  const [overwriteProfileFields, setOverwriteProfileFields] = useState(false);
  const [isImportingCv, setIsImportingCv] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccessBanner, setImportSuccessBanner] = useState<{
    updatedProfileFields: string[];
    addedExperiences: number;
    skippedExperiences: number;
    addedEducations: number;
    skippedEducations: number;
    upsertedSkills: number;
  } | null>(null);

  useEffect(() => {
    if (autoOpenNewStory) {
      setActiveTab('stories');
      setIsNewStoryOpen(true);
    }
  }, [autoOpenNewStory]);

  const fetchProfile = useCallback(async () => {
    setIsLoading(true);
    if (isMockPreviewSession()) {
      setProfile(DEFAULT_PROFILE_DATA);
      setStories(DEFAULT_PROFILE_DATA.starStories);
      setSelectedStoryId((prev) => prev || DEFAULT_PROFILE_DATA.starStories[0]?.id || null);
      setIsLoading(false);
      return;
    }

    try {
      const raw = await apiClient.get<unknown, FullProfile | { data?: FullProfile }>('/career-profile');
      const fetched = ((raw as { data?: FullProfile })?.data ?? raw) as FullProfile;
      const baseEmpty = createEmptyProfile(authUser);

      if (fetched && typeof fetched === 'object') {
        const storyList = Array.isArray(fetched.starStories) ? fetched.starStories : [];
        setProfile({
          ...baseEmpty,
          ...fetched,
          headline: fetched.headline || '',
          summary: fetched.summary || '',
          phone: fetched.phone || '',
          locationCity: fetched.locationCity || '',
          locationCountry: fetched.locationCountry || 'Indonesia',
          desiredRoles: Array.isArray(fetched.desiredRoles) ? fetched.desiredRoles : [],
          user: fetched.user || baseEmpty.user,
          workExperiences: Array.isArray(fetched.workExperiences)
            ? fetched.workExperiences
            : [],
          educations: Array.isArray(fetched.educations) ? fetched.educations : [],
          skills: Array.isArray(fetched.skills) ? fetched.skills : [],
          starStories: storyList,
        });

        setStories(storyList);
        setSelectedStoryId((prev) => {
          if (prev && storyList.some((s) => s.id === prev)) return prev;
          return storyList[0]?.id || null;
        });
      } else {
        setProfile(baseEmpty);
        setStories([]);
      }
    } catch {
      setProfile(createEmptyProfile(authUser));
      setStories([]);
    } finally {
      setIsLoading(false);
    }
  }, [authUser, createEmptyProfile]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const handleStoryCreated = (newStory: StarStory) => {
    setStories((prev) => [newStory, ...prev]);
    setSelectedStoryId(newStory.id);
    fetchProfile();
  };

  const openImportCvModal = async () => {
    setIsImportCvOpen(true);
    setImportError(null);
    setIsLoadingCvDocs(true);
    try {
      const res = await apiClient.get<
        Array<{
          id: string;
          originalFilename: string;
          status: string;
          createdAt: string;
          fileSizeBytes: number;
        }>
      >('/cv');
      const docs = Array.isArray(res) ? res : (res as any)?.data || [];
      const realDocs = docs.filter((d: { id?: string }) => d?.id && d.id !== 'cv-aulia-default');
      setCvDocuments(realDocs);
      setSelectedCvId(realDocs[0]?.id || '');
    } catch (err: unknown) {
      setCvDocuments([]);
      setSelectedCvId('');
      setImportError(
        err instanceof Error ? err.message : 'Gagal memuat daftar dokumen CV dari server.',
      );
    } finally {
      setIsLoadingCvDocs(false);
    }
  };

  const handleImportFromCvSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCvId || isImportingCv) return;
    setIsImportingCv(true);
    setImportError(null);
    try {
      const res = await apiClient.post<{
        summary?: {
          updatedProfileFields: string[];
          addedExperiences: number;
          skippedExperiences: number;
          addedEducations: number;
          skippedEducations: number;
          upsertedSkills: number;
        };
      }>(`/cv/${selectedCvId}/extract-profile`, {
        idempotencyKey: `profile-cv-import-${selectedCvId}-${Date.now()}`,
        overwriteProfileFields,
      });
      const payload = (res as any)?.data || res;
      if (payload?.summary) {
        setImportSuccessBanner(payload.summary);
      } else {
        setImportSuccessBanner({
          updatedProfileFields: [],
          addedExperiences: 0,
          skippedExperiences: 0,
          addedEducations: 0,
          skippedEducations: 0,
          upsertedSkills: 0,
        });
      }
      setIsImportCvOpen(false);
      await fetchProfile();
      await fetchBalance();
    } catch (err: unknown) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Gagal mengekstrak CV ke profil. Pastikan saldo kredit mencukupi.',
      );
    } finally {
      setIsImportingCv(false);
    }
  };

  // Filter story berdasarkan search
  const filteredStories = useMemo(() => {
    if (!searchQuery.trim()) return stories;
    const query = searchQuery.toLowerCase();
    return stories.filter(
      (s) =>
        s.title.toLowerCase().includes(query) ||
        s.action.toLowerCase().includes(query) ||
        s.result.toLowerCase().includes(query)
    );
  }, [stories, searchQuery]);

  const selectedStory = useMemo(() => {
    return stories.find((s) => s.id === selectedStoryId) || stories[0] || null;
  }, [stories, selectedStoryId]);

  const formatMetricDisplay = (metric: Record<string, unknown> | string): string => {
    if (typeof metric === 'string') return metric;
    if (!metric || typeof metric !== 'object') return '';

    if (metric['metricName'] && metric['value']) {
      return `${String(metric['metricName'])}: ${String(metric['value'])}`;
    }
    if (metric['value'] && metric['metric']) {
      const metricLabel = String(metric['metric']).replace(/_/g, ' ');
      const unit = metric['unit'] === 'percent' ? '%' : '';
      return `${metricLabel}: ${String(metric['value'])}${unit}`;
    }
    if (metric['value']) {
      const unit = metric['unit'] === 'percent' ? '%' : '';
      return `${String(metric['value'])}${unit}`;
    }
    return JSON.stringify(metric);
  };

  const candidateName = profile.user?.fullName || authUser?.fullName || 'Kandidat FreshCareer';
  const candidateEmail = profile.user?.email || authUser?.email || '—';
  const candidatePhone = profile.phone?.trim() || 'Belum diisi';
  const candidateLocation =
    [profile.locationCity?.trim(), profile.locationCountry?.trim()].filter(Boolean).join(', ') ||
    'Lokasi belum diisi';

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-12">
      {/* 5-Tab Navigation Bar + Import CV Action */}
      <div className="flex items-center justify-between gap-3 border-b border-[#E3EAE8] pb-2 flex-wrap">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${isActive
                    ? 'bg-teal-primary text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
              >
                {tab.name}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={openImportCvModal}
          className="px-3.5 py-2 rounded-xl text-xs font-semibold text-teal-dark bg-teal-softest hover:bg-teal-soft border border-teal-primary/30 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Upload className="w-3.5 h-3.5 text-teal-primary" />
          <span>Impor dari CV</span>
        </button>
      </div>

      {/* Notifikasi Sukses Impor dari CV */}
      {importSuccessBanner && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div className="text-xs leading-relaxed">
              <strong className="block">Profil berhasil diperbarui dari CV! (1 Kredit)</strong>
              <span className="text-[11px] text-emerald-800">
                <strong>+{importSuccessBanner.addedExperiences} Pengalaman</strong>,{' '}
                <strong>+{importSuccessBanner.addedEducations} Pendidikan</strong>,{' '}
                <strong>{importSuccessBanner.upsertedSkills} Skill</strong> disinkronkan
                {importSuccessBanner.skippedExperiences + importSuccessBanner.skippedEducations > 0
                  ? ` (${importSuccessBanner.skippedExperiences + importSuccessBanner.skippedEducations} entri duplikat dilewati)`
                  : ''}
                .
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setImportSuccessBanner(null)}
            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-100/60 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Peringatan Anti-Fabrikasi (Shield Notice Banner Mockup W03) */}
      <div className="p-3.5 rounded-xl bg-[#F1FAF8] border border-[#BFE6DD] text-[#0B5F52] flex items-center gap-3 shadow-xs">
        <span className="p-1 rounded-md bg-[#DDF3EE] text-teal-primary shrink-0">
          <Shield className="w-4 h-4" />
        </span>
        <p className="text-xs leading-relaxed font-medium">
          <strong>Hanya fakta di Career Profile & Story Vault yang boleh dipakai AI</strong> untuk
          resume dan surat lamaran. AI tidak akan menambah angka, klaim, atau penghargaan di luar
          repositori ini (Anti-Fabrication Principle REQ-CPV-001).
        </p>
      </div>

      {/* TAB 1: RINGKASAN */}
      {activeTab === 'ringkasan' && (
        <div className="space-y-5">
          {/* Kartu Profil Utama */}
          <div className="bg-white rounded-2xl border border-[#E3EAE8] p-6 shadow-card space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E3EAE8]">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-teal-softest border border-teal-primary/30 flex items-center justify-center text-teal-dark font-extrabold text-xl">
                  {candidateName
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <div>
                  <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <span>{candidateName}</span>
                    <span className="px-2.5 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800 rounded-pill">
                      Profil Aktif
                    </span>
                  </h1>
                  <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-xs text-slate-500 mt-1">
                    <span className="flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      <span>{candidateEmail}</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{candidatePhone}</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      <span>{candidateLocation}</span>
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsEditProfileOpen(true)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-app-border rounded-xl transition-colors flex items-center gap-1.5 self-start sm:self-auto"
              >
                <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                <span>Ubah Ringkasan</span>
              </button>
            </div>

            {/* Headline */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Headline Profesional
              </span>
              <p
                className={`text-sm font-semibold p-3.5 rounded-xl border ${
                  profile.headline
                    ? 'text-slate-800 bg-slate-50/70 border-slate-100'
                    : 'text-slate-400 italic bg-slate-50/40 border-dashed border-slate-200'
                }`}
              >
                {profile.headline ||
                  'Belum ada headline profesional. Klik "Ubah Ringkasan" atau "Impor dari CV".'}
              </p>
            </div>

            {/* Ringkasan Naratif */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Ringkasan Karier
              </span>
              <p
                className={`text-xs leading-relaxed p-4 rounded-xl border ${
                  profile.summary
                    ? 'text-slate-700 bg-slate-50/70 border-slate-100'
                    : 'text-slate-400 italic bg-slate-50/40 border-dashed border-slate-200'
                }`}
              >
                {profile.summary ||
                  'Belum ada ringkasan karier. Tambahkan latar belakang dan keunggulan Anda melalui tombol "Ubah Ringkasan".'}
              </p>
            </div>

            {/* Target Peran */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Target Peran (Desired Roles)
              </span>
              {profile.desiredRoles && profile.desiredRoles.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {profile.desiredRoles.map((role, idx) => (
                    <span
                      key={idx}
                      className="px-3 py-1.5 text-xs font-semibold bg-teal-softest text-teal-dark border border-teal-primary/20 rounded-pill flex items-center gap-1.5"
                    >
                      <Briefcase className="w-3.5 h-3.5 text-teal-primary" />
                      <span>{role}</span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">
                  Belum ada target peran yang dipilih. Atur lewat &quot;Ubah Ringkasan&quot; agar Radar Lowongan lebih akurat.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PENGALAMAN */}
      {activeTab === 'pengalaman' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#E3EAE8] p-5 shadow-card flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {profile.workExperiences.length} Pengalaman Kerja Terdaftar
              </h2>
              <p className="text-xs text-slate-500">
                Setiap pengalaman dapat dihubungkan langsung ke butir fakta di Story Vault
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsNewExperienceOpen(true)}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Pengalaman</span>
            </button>
          </div>

          {profile.workExperiences.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-[#DCE4E2] p-10 text-center space-y-3">
              <Briefcase className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-800">Belum Ada Pengalaman Kerja</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Tambahkan riwayat magang, proyek, atau pekerjaan Anda secara manual maupun melalui &quot;Impor dari CV&quot;.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {profile.workExperiences.map((exp) => {
                const linkedStoriesCount = stories.filter(
                  (s) => s.associatedExperienceId === exp.id || s.associatedExperience?.id === exp.id
                ).length;

                const startYearMonth = exp.startDate
                  ? new Date(exp.startDate).toLocaleDateString('id-ID', {
                    month: 'short',
                    year: 'numeric',
                  })
                  : '—';
                const endYearMonth = exp.endDate
                  ? new Date(exp.endDate).toLocaleDateString('id-ID', {
                    month: 'short',
                    year: 'numeric',
                  })
                  : exp.isCurrent
                    ? 'Sekarang'
                    : '—';

                return (
                  <div
                    key={exp.id}
                    className="bg-white rounded-2xl border border-[#E3EAE8] p-6 shadow-card space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">{exp.jobTitle}</h3>
                        <p className="text-xs font-semibold text-teal-dark mt-0.5">
                          {exp.companyName}{' '}
                          <span className="text-slate-400 font-normal">
                            · {exp.employmentType === 'INTERNSHIP' ? 'Magang' : exp.employmentType || 'Pekerjaan'}
                            {exp.location ? ` · ${exp.location}` : ''}
                          </span>
                        </p>
                      </div>
                      <span className="px-3 py-1 text-xs font-mono font-semibold bg-slate-100 text-slate-700 rounded-pill self-start">
                        {startYearMonth} – {endYearMonth}
                      </span>
                    </div>

                    {exp.description && (
                      <div className="text-xs text-slate-700 leading-relaxed bg-slate-50/60 p-3.5 rounded-xl border border-slate-100">
                        {exp.description}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EEF3F1]">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-teal-soft text-teal-dark rounded-md">
                        <LinkIcon className="w-3.5 h-3.5 text-teal-primary" />
                        <span>
                          Tertaut dengan {linkedStoriesCount} STAR Stories di Story Vault
                        </span>
                      </span>

                      {exp.skillsUsed && exp.skillsUsed.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {exp.skillsUsed.map((skill, sIdx) => (
                            <span
                              key={sIdx}
                              className="px-2.5 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-600 rounded-md"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PENDIDIKAN */}
      {activeTab === 'pendidikan' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#E3EAE8] p-5 shadow-card flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {profile.educations.length} Riwayat Pendidikan
              </h2>
              <p className="text-xs text-slate-500">
                Latar belakang studi, pencapaian akademik, dan topik tugas akhir
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsNewEducationOpen(true)}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Pendidikan</span>
            </button>
          </div>

          {profile.educations.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-[#DCE4E2] p-10 text-center space-y-3">
              <GraduationCap className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-800">Belum Ada Riwayat Pendidikan</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Klik &quot;Tambah Pendidikan&quot; atau impor otomatis dari dokumen CV Anda.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {profile.educations.map((edu) => (
                <div
                  key={edu.id}
                  className="bg-white rounded-2xl border border-[#E3EAE8] p-6 shadow-card space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-teal-softest text-teal-primary flex items-center justify-center shrink-0">
                        <GraduationCap className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-slate-900">
                          {edu.degree} {edu.fieldOfStudy}
                        </h3>
                        <p className="text-xs font-semibold text-teal-dark mt-0.5">
                          {edu.institution}
                        </p>
                      </div>
                    </div>
                    <span className="px-3 py-1 text-xs font-mono font-semibold bg-slate-100 text-slate-700 rounded-pill self-start">
                      {edu.startDate ? new Date(edu.startDate).getFullYear() : '—'} –{' '}
                      {edu.endDate ? new Date(edu.endDate).getFullYear() : 'Sekarang'}
                    </span>
                  </div>

                  {edu.gpa != null && Number(edu.gpa) > 0 && (
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="px-3 py-1 text-xs font-bold bg-emerald-100 text-emerald-800 rounded-md flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5 text-emerald-700" />
                        <span>
                          IPK: {Number(edu.gpa).toFixed(2)} / {Number(edu.maxGpa || 4.0).toFixed(2)}
                        </span>
                      </span>
                    </div>
                  )}

                  {edu.activities && (
                    <div className="text-xs text-slate-700 leading-relaxed bg-slate-50/70 p-3.5 rounded-xl border border-slate-100 flex items-start gap-2">
                      <BookOpen className="w-4 h-4 text-teal-primary shrink-0 mt-0.5" />
                      <span>{edu.activities}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SKILL */}
      {activeTab === 'skill' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#E3EAE8] p-5 shadow-card flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {profile.skills.length} Keahlian Terverifikasi
              </h2>
              <p className="text-xs text-slate-500">
                Dikelompokkan berdasarkan kategori teknis, business intelligence, dan produktivitas
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsNewSkillOpen(true)}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Skill</span>
            </button>
          </div>

          {profile.skills.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-[#DCE4E2] p-10 text-center space-y-3">
              <Wrench className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-800">Belum Ada Keahlian Terdaftar</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Tambahkan skill teknis, tools, maupun soft skill atau ekstrak otomatis dari CV Anda.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Kategori 1: Bahasa Pemrograman & Query */}
            <div className="bg-white rounded-2xl border border-[#E3EAE8] p-5 shadow-card space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-[#E3EAE8]">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Bahasa Pemrograman & Query
                </h3>
                <span className="text-[10px] font-bold text-teal-primary bg-teal-softest px-2 py-0.5 rounded-md">
                  Teknis
                </span>
              </div>
              <div className="space-y-2">
                {profile.skills
                  .filter((s) => s.category === 'TECHNICAL' || s.name.toLowerCase().includes('sql') || s.name.toLowerCase().includes('python'))
                  .map((sk) => (
                    <div
                      key={sk.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-semibold text-slate-800">{sk.name}</span>
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-teal-soft text-teal-dark rounded-md">
                        {sk.proficiencyLevel === 'ADVANCED' ? 'Tingkat Mahir' : sk.proficiencyLevel || 'Menengah'}
                      </span>
                    </div>
                  ))}
              </div>
            </div>

            {/* Kategori 2: Business Intelligence & Visualisasi */}
            <div className="bg-white rounded-2xl border border-[#E3EAE8] p-5 shadow-card space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-[#E3EAE8]">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  BI & Visualisasi
                </h3>
                <span className="text-[10px] font-bold text-teal-primary bg-teal-softest px-2 py-0.5 rounded-md">
                  Analitika
                </span>
              </div>
              <div className="space-y-2">
                {profile.skills
                  .filter((s) => s.name.toLowerCase().includes('tableau') || s.name.toLowerCase().includes('powerbi') || s.name.toLowerCase().includes('looker'))
                  .map((sk) => (
                    <div
                      key={sk.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-semibold text-slate-800">{sk.name}</span>
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-teal-soft text-teal-dark rounded-md">
                        {sk.proficiencyLevel === 'ADVANCED' ? 'Tingkat Mahir' : 'Menengah'}
                      </span>
                    </div>
                  ))}
              </div>
            </div>

            {/* Kategori 3: Alat & Produktivitas */}
            <div className="bg-white rounded-2xl border border-[#E3EAE8] p-5 shadow-card space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-[#E3EAE8]">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Alat & Produktivitas
                </h3>
                <span className="text-[10px] font-bold text-teal-primary bg-teal-softest px-2 py-0.5 rounded-md">
                  Tools
                </span>
              </div>
              <div className="space-y-2">
                {profile.skills
                  .filter((s) => s.category === 'TOOL' || s.name.toLowerCase().includes('excel') || s.name.toLowerCase().includes('git') || s.name.toLowerCase().includes('docker'))
                  .map((sk) => (
                    <div
                      key={sk.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-semibold text-slate-800">{sk.name}</span>
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-teal-soft text-teal-dark rounded-md">
                        {sk.proficiencyLevel === 'BEGINNER' ? 'Dasar' : sk.proficiencyLevel === 'ADVANCED' ? 'Tingkat Mahir' : 'Menengah'}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: STORY VAULT */}
      {activeTab === 'stories' && (
        <div className="grid grid-cols-1 lg:grid-cols-[330px_1fr] gap-5 items-start">
          {/* Kolom Kiri: Daftar Story */}
          <section className="bg-white rounded-2xl border border-[#E3EAE8] p-4 shadow-card flex flex-col gap-3">
            {/* Header Story List */}
            <div className="flex items-center justify-between pb-2 border-b border-[#E3EAE8]">
              <span className="text-xs font-bold text-slate-900">
                {stories.length} Story Terverifikasi
              </span>
              <button
                type="button"
                onClick={() => setIsNewStoryOpen(true)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1 transition-colors shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Story baru</span>
              </button>
            </div>

            {/* Search filter */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari story..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#DCE4E2] focus:border-teal-primary outline-none"
              />
            </div>

            {/* List of stories */}
            <div className="space-y-1.5 max-h-[600px] overflow-y-auto">
              {isLoading ? (
                <div className="p-8 text-center text-xs text-slate-400 space-y-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-teal-primary mx-auto" />
                  <span>Memuat Story Vault...</span>
                </div>
              ) : filteredStories.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  Belum ada STAR story ditemukan.
                </div>
              ) : (
                filteredStories.map((story) => {
                  const isSelected = story.id === selectedStory?.id;
                  const metricCount = Array.isArray(story.verifiedMetrics)
                    ? story.verifiedMetrics.length
                    : 0;

                  return (
                    <button
                      key={story.id}
                      type="button"
                      onClick={() => setSelectedStoryId(story.id)}
                      className={`w-full text-left p-3 rounded-xl transition-all flex items-start justify-between gap-2 ${isSelected
                          ? 'bg-[#F1FAF8] border border-teal-primary/30 shadow-xs'
                          : 'hover:bg-slate-50 border border-transparent'
                        }`}
                    >
                      <div className="min-w-0 flex-1">
                        <h3
                          className={`text-xs font-bold truncate leading-tight ${isSelected ? 'text-teal-dark' : 'text-slate-900'
                            }`}
                        >
                          {story.title}
                        </h3>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {story.associatedExperience
                            ? `${story.associatedExperience.jobTitle} · ${story.associatedExperience.companyName}`
                            : 'Pengalaman Terkait · Story Vault'}
                        </p>
                      </div>

                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${metricCount > 0
                            ? 'bg-teal-soft text-teal-dark'
                            : 'bg-amber-50 text-amber-700'
                          }`}
                      >
                        {metricCount > 0 ? `${metricCount} metrik` : 'Belum ada metrik'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          {/* Kolom Kanan: Detail STAR Story Terpilih */}
          <section className="bg-white rounded-2xl border border-[#E3EAE8] p-6 shadow-card min-h-[450px]">
            {isLoading ? (
              <div className="h-64 flex flex-col items-center justify-center text-xs text-slate-400 gap-2">
                <RefreshCw className="w-5 h-5 animate-spin text-teal-primary" />
                <span>Memuat detail story...</span>
              </div>
            ) : !selectedStory ? (
              <div className="h-64 flex flex-col items-center justify-center text-center p-6">
                <Sparkles className="w-8 h-8 text-slate-300 mb-2" />
                <h3 className="text-sm font-bold text-slate-700">Pilih Story dari Daftar</h3>
                <p className="text-xs text-slate-400 mt-1 max-w-sm">
                  Setiap butir pengalaman kandidat diuraikan dalam format Situasi, Tugas, Aksi, dan
                  Hasil untuk verifikasi AI.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Header Story Terpilih */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E3EAE8]">
                  <div>
                    <h2 className="text-xl font-extrabold text-slate-900 tracking-tight leading-snug">
                      {selectedStory.title}
                    </h2>
                    <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
                      {selectedStory.associatedExperience && (
                        <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                          <Building2 className="w-3.5 h-3.5 text-slate-400" />
                          {selectedStory.associatedExperience.companyName}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                        <Calendar className="w-3.5 h-3.5" />
                        {new Date(selectedStory.createdAt || Date.now()).toLocaleDateString('id-ID')}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-xs">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Terverifikasi
                    </span>
                  </div>
                </div>

                {/* Uraian 4 Pilar STAR */}
                <div className="space-y-4 text-xs">
                  {/* S - Situasi */}
                  <div className="flex items-start gap-4">
                    <span className="w-16 font-bold text-slate-900 shrink-0 text-right">
                      Situasi
                    </span>
                    <p className="flex-1 text-slate-700 leading-relaxed bg-slate-50/60 p-3 rounded-xl border border-slate-100">
                      {selectedStory.situation}
                    </p>
                  </div>

                  {/* T - Tugas */}
                  <div className="flex items-start gap-4">
                    <span className="w-16 font-bold text-slate-900 shrink-0 text-right">
                      Tugas
                    </span>
                    <p className="flex-1 text-slate-700 leading-relaxed bg-slate-50/60 p-3 rounded-xl border border-slate-100">
                      {selectedStory.task}
                    </p>
                  </div>

                  {/* A - Aksi */}
                  <div className="flex items-start gap-4">
                    <span className="w-16 font-bold text-slate-900 shrink-0 text-right">
                      Aksi
                    </span>
                    <p className="flex-1 text-slate-700 leading-relaxed bg-slate-50/60 p-3 rounded-xl border border-slate-100">
                      {selectedStory.action}
                    </p>
                  </div>

                  {/* R - Hasil */}
                  <div className="flex items-start gap-4">
                    <span className="w-16 font-bold text-slate-900 shrink-0 text-right">
                      Hasil
                    </span>
                    <p className="flex-1 text-slate-700 leading-relaxed bg-slate-50/60 p-3 rounded-xl border border-slate-100 font-medium">
                      {selectedStory.result}
                    </p>
                  </div>

                  {/* Refleksi */}
                  {selectedStory.reflection && (
                    <div className="flex items-start gap-4">
                      <span className="w-16 font-bold text-slate-500 shrink-0 text-right">
                        Refleksi
                      </span>
                      <p className="flex-1 text-slate-600 italic leading-relaxed p-3 rounded-xl bg-amber-50/40 border border-amber-100">
                        &ldquo;{selectedStory.reflection}&rdquo;
                      </p>
                    </div>
                  )}
                </div>

                {/* Metrik Terverifikasi (Pills Kuantitatif) */}
                <div className="pt-4 border-t border-[#EEF3F1] space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 mr-2 flex items-center gap-1.5">
                      <BarChart3 className="w-4 h-4 text-teal-primary" />
                      Metrik terverifikasi:
                    </span>

                    {Array.isArray(selectedStory.verifiedMetrics) &&
                      selectedStory.verifiedMetrics.length > 0 ? (
                      selectedStory.verifiedMetrics.map((metric, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-teal-soft text-teal-dark border border-teal-primary/20 shadow-xs"
                        >
                          {formatMetricDisplay(metric)}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-slate-400 italic">
                        Belum ada metrik angka kuantitatif
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                    <span>Dipakai di butir resume · Tervalidasi di Story Vault</span>
                    {selectedStory.tags && selectedStory.tags.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <Tag className="w-3 h-3 text-slate-400" />
                        {selectedStory.tags.map((t, idx) => (
                          <span key={idx} className="text-slate-600 font-medium">
                            #{t.name || String(t)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* MODALS */}
      <EditProfileModal
        isOpen={isEditProfileOpen}
        onClose={() => setIsEditProfileOpen(false)}
        onSuccess={() => fetchProfile()}
        currentProfile={profile}
      />

      <NewExperienceModal
        isOpen={isNewExperienceOpen}
        onClose={() => setIsNewExperienceOpen(false)}
        onSuccess={() => fetchProfile()}
      />

      <NewEducationModal
        isOpen={isNewEducationOpen}
        onClose={() => setIsNewEducationOpen(false)}
        onSuccess={() => fetchProfile()}
      />

      <NewSkillModal
        isOpen={isNewSkillOpen}
        onClose={() => setIsNewSkillOpen(false)}
        onSuccess={() => fetchProfile()}
      />

      <NewStoryModal
        isOpen={isNewStoryOpen}
        onClose={() => setIsNewStoryOpen(false)}
        onCreated={handleStoryCreated}
        workExperiences={profile?.workExperiences || []}
        initialAction={initialStoryAction}
        initialMetricValue={initialStoryMetric}
      />

      {/* MODAL IMPOR PROFIL DARI CV */}
      {isImportCvOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-floating border border-app-border w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-app-border bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-softest text-teal-primary flex items-center justify-center">
                  <Upload className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-base">
                    Impor Data Karier dari CV
                  </h3>
                  <p className="text-xs text-slate-500">
                    Ekstrak Pengalaman, Pendidikan & Skill via AI (1 Kredit)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsImportCvOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleImportFromCvSubmit} className="p-6 overflow-y-auto space-y-4">
              {importError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{importError}</span>
                </div>
              )}

              {isLoadingCvDocs ? (
                <div className="py-8 flex flex-col items-center justify-center text-slate-500 gap-2 text-xs">
                  <Loader2 className="w-5 h-5 animate-spin text-teal-primary" />
                  <span>Memuat daftar dokumen CV Anda...</span>
                </div>
              ) : cvDocuments.length === 0 ? (
                <div className="p-5 rounded-xl bg-slate-50 border border-app-border text-center space-y-3">
                  <FileText className="w-8 h-8 text-slate-400 mx-auto" />
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-slate-800">
                      Belum ada dokumen CV yang diunggah
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Unggah file PDF atau DOCX Anda terlebih dahulu di halaman Analisis CV untuk mengisi profil otomatis.
                    </p>
                  </div>
                  <Link
                    href="/cv"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-colors"
                  >
                    <span>Unggah CV Sekarang</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Pilih Dokumen CV Sumber
                    </label>
                    <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                      {cvDocuments.map((doc) => {
                        const isSelected = selectedCvId === doc.id;
                        return (
                          <label
                            key={doc.id}
                            className={`flex items-center justify-between gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                              isSelected
                                ? 'border-teal-primary bg-teal-softest/50'
                                : 'border-app-border hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <input
                                type="radio"
                                name="selectedCvId"
                                value={doc.id}
                                checked={isSelected}
                                onChange={() => setSelectedCvId(doc.id)}
                                className="text-teal-primary focus:ring-teal-primary"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-800 truncate">
                                  {doc.originalFilename}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {Math.max(1, Math.round((doc.fileSizeBytes || 1024) / 1024))} KB · Status:{' '}
                                  {doc.status}
                                </p>
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overwriteProfileFields}
                      onChange={(e) => setOverwriteProfileFields(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-teal-primary focus:ring-teal-primary"
                    />
                    <span className="text-xs text-slate-700 leading-relaxed">
                      <strong>Timpa Ringkasan &amp; Headline Profil jika sudah terisi</strong>
                      <span className="block text-[11px] text-slate-500">
                        Pengalaman kerja &amp; pendidikan duplikat tetap dilewati otomatis; STAR Story tidak akan dibuat atau diubah.
                      </span>
                    </span>
                  </label>
                </>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-app-border">
                <button
                  type="button"
                  onClick={() => setIsImportCvOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Batal
                </button>
                {cvDocuments.length > 0 && (
                  <button
                    type="submit"
                    disabled={isImportingCv || !selectedCvId}
                    className="px-4 py-2 text-xs font-bold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-colors flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {isImportingCv ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Mengekstrak Profil...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                        <span>Ekstrak ke Profil (1 Kredit)</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
