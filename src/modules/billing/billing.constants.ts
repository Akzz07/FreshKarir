export interface CanonicalSubscriptionPlanDefinition {
  readonly code: 'FREE' | 'PRO_MONTHLY' | 'CAREER_PASS';
  readonly name: string;
  readonly price: number;
  readonly currency: string;
  readonly billingPeriodDays: number;
  readonly monthlyCredits: number;
  readonly features: {
    readonly bulletList: string[];
    readonly [key: string]: unknown;
  };
  readonly isActive: boolean;
}

export const CANONICAL_SUBSCRIPTION_PLANS: readonly CanonicalSubscriptionPlanDefinition[] = [
  {
    code: 'FREE',
    name: 'Gratis',
    price: 0,
    currency: 'IDR',
    billingPeriodDays: 30,
    monthlyCredits: 10,
    features: {
      bulletList: [
        '1x Audit CV ATS dasar bulanan',
        'Eksplorasi Story Vault tanpa batas',
        'Ekspor Resume teks polos',
        'Dukungan komunitas',
      ],
      atsAuditLimitPerMonth: 1,
      storyVaultUnlimited: true,
      pdfExport: false,
    },
    isActive: true,
  },
  {
    code: 'PRO_MONTHLY',
    name: 'Pro Bulanan',
    price: 49000,
    currency: 'IDR',
    billingPeriodDays: 30,
    monthlyCredits: 30,
    features: {
      bulletList: [
        '30 kredit AI bulanan (Roll-over)',
        'Evaluasi 5D lowongan kerja instan',
        'Cover letter 4-sudut tanpa batas',
        'Audit CV ATS multi-dimensi prioritas',
      ],
      atsAuditUnlimited: true,
      jobMatchPerMonth: 30,
      pdfExportUnlimited: true,
      priorityAiQueue: true,
    },
    isActive: true,
  },
  {
    code: 'CAREER_PASS',
    name: 'Career Pass',
    price: 399000,
    currency: 'IDR',
    billingPeriodDays: 365,
    monthlyCredits: 40,
    features: {
      bulletList: [
        '480 kredit AI total setahun',
        'Akses prioritas model AI mutakhir',
        'Dukungan review berkas manusia',
        'Hemat 32% dibanding langganan bulanan',
      ],
      totalAnnualCredits: 480,
      priorityAiQueue: true,
      humanReviewSupport: true,
      pdfExportUnlimited: true,
    },
    isActive: true,
  },
];
