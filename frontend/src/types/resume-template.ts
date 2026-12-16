export type ResumeTemplateId =
  | 'harvard_classic'
  | 'tech_specialist'
  | 'modern_tech'
  | 'executive_serif'
  | 'compact_one_page';

export interface ResumeTemplateInfo {
  id: ResumeTemplateId;
  name: string;
  category: string;
  description: string;
  fontFamily: string;
  isPremium: boolean;
  recommendedFor: string;
  badgeLabel: string;
}

export const RESUME_TEMPLATES: ResumeTemplateInfo[] = [
  {
    id: 'harvard_classic',
    name: 'Harvard Classic ATS',
    category: 'Akademis & Korporat',
    description: 'Format formal Times New Roman dengan garis solid dan penanggalan rata kanan.',
    fontFamily: "'Times New Roman', Times, serif",
    isPremium: false,
    recommendedFor: 'BUMN, Bank Konvensional, FMCG, Bappenas',
    badgeLabel: 'GRATIS',
  },
  {
    id: 'tech_specialist',
    name: 'Tech Specialist ATS',
    category: 'Software & Engineering',
    description: 'Split header 2-kolom, sorotan Tools & Stack, proyek terpisah, dan grid keahlian 2-kolom.',
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    isPremium: true,
    recommendedFor: 'Software Engineer, Web Developer, QA, Data Analyst',
    badgeLabel: 'PRO',
  },
  {
    id: 'modern_tech',
    name: 'Modern Tech Clean',
    category: 'Teknologi & Digital',
    description: 'Tipografi modern sans-serif dengan aksen garis teal dan penataan skill rapi.',
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif",
    isPremium: true,
    recommendedFor: 'Startup Unicorn, Software House, Data Lab',
    badgeLabel: 'PRO',
  },
  {
    id: 'executive_serif',
    name: 'Executive Impact',
    category: 'Konsultan & FinTech',
    description: 'Format Georgia berkelas tinggi dengan penonjolan metrik angka kuantitatif.',
    fontFamily: "Georgia, Garamond, serif",
    isPremium: true,
    recommendedFor: 'Management Trainee, Big 4, Private Equity',
    badgeLabel: 'PRO',
  },
  {
    id: 'compact_one_page',
    name: 'Compact High-Density',
    category: 'Multi-Pengalaman',
    description: 'Desain efisien presisi tinggi untuk memadatkan banyak magang ke tepat 1 halaman A4.',
    fontFamily: "Arial, Helvetica, sans-serif",
    isPremium: true,
    recommendedFor: 'Fresh Graduate Aktif, Organisasi Kampus',
    badgeLabel: 'PRO',
  },
];
