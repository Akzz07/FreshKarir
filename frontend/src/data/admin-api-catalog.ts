import { ApiEndpointDoc, ApiModuleMeta } from '@/types/api-docs';
import { CORE_API_ENDPOINTS } from './api-docs/core-endpoints';
import { JOBS_AND_APPS_ENDPOINTS } from './api-docs/jobs-and-apps-endpoints';
import { FINANCE_AI_ADMIN_ENDPOINTS } from './api-docs/finance-ai-admin-endpoints';

export const API_MODULES: readonly ApiModuleMeta[] = [
  {
    id: 'admin',
    label: 'Admin Back Office',
    basePath: '/admin',
    description: 'Overview platform, telemetri AI, rekonsiliasi ledger, audit SOC2, billing summary, & kontrol user.',
  },
  {
    id: 'auth',
    label: 'Auth & Security',
    basePath: '/auth',
    description: 'Registrasi Argon2id, verifikasi email, JWT dual-token login, rotasi token & deteksi fraud reuse.',
  },
  {
    id: 'career-profile',
    label: 'Career Profile & Vault',
    basePath: '/career-profile',
    description: 'Profil karir terstruktur, pengalaman, pendidikan, skill, dan Story Vault (STAR).',
  },
  {
    id: 'resumes',
    label: 'Resumes & Tailoring',
    basePath: '/resumes',
    description: 'Manajemen CV ATS builder, reorder sections, export ATS text/PDF, dan AI tailoring.',
  },
  {
    id: 'cv-analysis',
    label: 'CV Upload & ATS Audit',
    basePath: '/cv',
    description: 'Upload PDF/DOCX (maks 5MB), ekstraksi teks, audit ATS AI, dan sinkronisasi profil.',
  },
  {
    id: 'job-analysis',
    label: 'Jobs & Live Radar',
    basePath: '/jobs',
    description: 'Evaluasi 5D lowongan AI, verifikasi liveness URL anti-SSRF 0-token, dan radar multi-sumber.',
  },
  {
    id: 'cover-letters',
    label: 'Cover Letters',
    basePath: '/cover-letters',
    description: 'Pembuatan dan pengelolaan surat lamaran 4-sudut berbasis AI Gateway.',
  },
  {
    id: 'applications',
    label: 'Kanban Applications',
    basePath: '/applications',
    description: 'Pipeline tracker lamaran kerja (SAVED -> OFFER/REJECTED) dan metrik funnel.',
  },
  {
    id: 'credits',
    label: 'Credits & Ledger',
    basePath: '/credits',
    description: 'Saldo tri-metric, mutasi append-only ledger, dan siklus 2-phase commit hold.',
  },
  {
    id: 'billing',
    label: 'Billing & Webhooks',
    basePath: '/billing',
    description: 'Paket langganan kanonikal, checkout invoice, simulasi bayar, dan webhook HMAC SHA-256.',
  },
  {
    id: 'ai',
    label: 'AI Gateway',
    basePath: '/ai',
    description: 'Eksekusi AI terstandarisasi, telemetri token/biaya per eksekusi, dan katalog model.',
  },
  {
    id: 'health',
    label: 'Health & Probes',
    basePath: '/health',
    description: 'Liveness & readiness probes untuk Docker/Kubernetes tanpa autentikasi.',
  },
];

export const API_ENDPOINTS: readonly ApiEndpointDoc[] = [
  ...CORE_API_ENDPOINTS,
  ...JOBS_AND_APPS_ENDPOINTS,
  ...FINANCE_AI_ADMIN_ENDPOINTS,
];

export const AI_CREDIT_COST_TABLE = [
  {
    taskType: 'CV_PARSING',
    credits: 1,
    defaultRoute: 'Fast Model (gemini-2.5-flash)',
    endpoints: 'POST /cv/:cvId/extract-profile, POST /ai/execute-task',
  },
  {
    taskType: 'CV_ANALYSIS',
    credits: 2,
    defaultRoute: 'Fast / Pro sesuai tier pengguna',
    endpoints: 'POST /cv/:cvId/audit, POST /resumes/tailor',
  },
  {
    taskType: 'COVER_LETTER',
    credits: 2,
    defaultRoute: 'Fast / Pro sesuai tier pengguna',
    endpoints: 'POST /cover-letters/generate',
  },
  {
    taskType: 'JOB_ANALYSIS',
    credits: 3,
    defaultRoute: 'Fast / Pro sesuai tier pengguna',
    endpoints: 'POST /jobs/analyze',
  },
] as const;

export const API_GLOBAL_ENVELOPES = {
  successEnvelope: `{
  "success": true,
  "statusCode": 200,
  "message": "Operation successful",
  "data": { ... },
  "meta": {
    "timestamp": "2026-12-15T12:40:00.000Z",
    "traceId": "trace-uuid-v4"
  }
}`,
  errorEnvelope: `{
  "success": false,
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Validation failed",
  "errors": ["reason must be longer than or equal to 5 characters"],
  "meta": {
    "timestamp": "2026-12-15T12:40:00.000Z",
    "path": "/api/v1/admin/users/user-1/adjust-credits",
    "traceId": "trace-uuid-v4"
  }
}`,
} as const;

