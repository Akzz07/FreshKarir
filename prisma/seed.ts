import {
  PrismaClient,
  UserRole,
  UserStatus,
  SkillCategory,
  ProficiencyLevel,
  LedgerEntryType,
  ReservationStatus,
  ApplicationStage,
} from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  console.log('🌱 Starting FreshCareer Enterprise Database Seeding...');

  // 1. Seed Role Permissions
  console.log('1. Seeding Default Roles & Permissions...');
  const rolePermissions = [
    {
      role: UserRole.CANDIDATE,
      permission: 'profile:read_write',
      description: 'Manage own profile & career story vault',
    },
    {
      role: UserRole.CANDIDATE,
      permission: 'resumes:manage',
      description: 'Create and export ATS-safe resumes',
    },
    {
      role: UserRole.CANDIDATE,
      permission: 'cv:analyze',
      description: 'Upload and audit CV against ATS',
    },
    {
      role: UserRole.CANDIDATE,
      permission: 'jobs:evaluate',
      description: 'Run multi-dimensional job match analysis',
    },
    {
      role: UserRole.CANDIDATE,
      permission: 'cover_letters:create',
      description: 'Generate structured 4-angle cover letters',
    },
    {
      role: UserRole.ADMIN,
      permission: 'admin:audit_logs:read',
      description: 'View SOC2 compliant system audit logs',
    },
    {
      role: UserRole.ADMIN,
      permission: 'admin:credit:adjust',
      description: 'Perform manual credit adjustments with audit trail',
    },
    {
      role: UserRole.SUPER_ADMIN,
      permission: 'admin:full_access',
      description: 'Unrestricted enterprise administrative access',
    },
  ];

  for (const rp of rolePermissions) {
    await prisma.rolePermission.upsert({
      where: {
        role_permission: {
          role: rp.role,
          permission: rp.permission,
        },
      },
      update: { description: rp.description },
      create: rp,
    });
  }

  // 2. Seed Model Cost Catalog (Gemini & GPT-4o-mini)
  console.log('2. Seeding Model Cost Catalog in ModelCostCard...');
  const modelCostCards = [
    {
      provider: 'gemini',
      modelName: 'gemini-2.5-flash',
      costPer1kInputToken: 0.00015,
      costPer1kOutputToken: 0.0006,
      contextWindowTokens: 1048576,
      isActive: true,
    },
    {
      provider: 'gemini',
      modelName: 'gemini-2.5-pro',
      costPer1kInputToken: 0.00125,
      costPer1kOutputToken: 0.01,
      contextWindowTokens: 1048576,
      isActive: true,
    },
    {
      provider: 'gemini',
      modelName: 'gemini-2.0-flash',
      costPer1kInputToken: 0.0001,
      costPer1kOutputToken: 0.0004,
      contextWindowTokens: 1048576,
      isActive: true,
    },
    {
      provider: 'gemini',
      modelName: 'gemini-3.8-flash',
      costPer1kInputToken: 0.00015,
      costPer1kOutputToken: 0.0006,
      contextWindowTokens: 1048576,
      isActive: true,
    },
    {
      provider: 'gemini',
      modelName: 'gemini-1.5-flash',
      costPer1kInputToken: 0.000075,
      costPer1kOutputToken: 0.0003,
      contextWindowTokens: 1048576,
      isActive: true,
    },
    {
      provider: 'gemini',
      modelName: 'gemini-1.5-pro',
      costPer1kInputToken: 0.00125,
      costPer1kOutputToken: 0.005,
      contextWindowTokens: 2097152,
      isActive: true,
    },
    {
      provider: 'OPENAI',
      modelName: 'gpt-4o-mini',
      costPer1kInputToken: 0.00015,
      costPer1kOutputToken: 0.0006,
      contextWindowTokens: 128000,
      isActive: true,
    },
    {
      provider: 'ANTHROPIC',
      modelName: 'claude-3-5-sonnet',
      costPer1kInputToken: 0.003,
      costPer1kOutputToken: 0.015,
      contextWindowTokens: 200000,
      isActive: true,
    },
  ];

  for (const card of modelCostCards) {
    await prisma.modelCostCard.upsert({
      where: {
        provider_modelName: {
          provider: card.provider,
          modelName: card.modelName,
        },
      },
      update: {
        costPer1kInputToken: card.costPer1kInputToken,
        costPer1kOutputToken: card.costPer1kOutputToken,
        contextWindowTokens: card.contextWindowTokens,
        isActive: card.isActive,
      },
      create: card,
    });
  }

  // 3. Seed Subscription Plans (Free vs Pro Bulanan vs Career Pass)
  console.log('3. Seeding Subscription Plans...');
  const canonicalPlans = [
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

  let proPlanId = '';
  for (const plan of canonicalPlans) {
    const upsertedPlan = await prisma.subscriptionPlan.upsert({
      where: { code: plan.code },
      update: {
        name: plan.name,
        price: plan.price,
        currency: plan.currency,
        billingPeriodDays: plan.billingPeriodDays,
        monthlyCredits: plan.monthlyCredits,
        features: plan.features,
        isActive: plan.isActive,
      },
      create: plan,
    });
    if (upsertedPlan.code === 'PRO_MONTHLY') {
      proPlanId = upsertedPlan.id;
    }
  }

  // 4. Seed Dummy Candidate Account (Aulia Rahma - Screens W02, W03, W07, W08)
  console.log('4. Seeding Dummy Candidate Account: Aulia Rahma...');
  const auliaEmail = 'aulia.rahma@mail.com';
  const realPasswordHash =
    '$argon2id$v=19$m=65536,t=3,p=4$6Q4T6Lf4QhaqYP9LhGMqOQ$GqJp+lokJCdZGlWipWMF9SDS93pMmWQPE+CB4Vb2QDI'; // Password123!
  const auliaUser = await prisma.user.upsert({
    where: { email: auliaEmail },
    update: {
      identity: {
        update: {
          passwordHash: realPasswordHash,
          failedAttempts: 0,
          lockoutUntil: null,
        },
      },
    },
    create: {
      email: auliaEmail,
      fullName: 'Aulia Rahma',
      role: UserRole.CANDIDATE,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date('2026-11-01T08:00:00Z'),
      lastLoginAt: new Date('2026-11-21T08:15:00Z'),
      identity: {
        create: {
          passwordHash: realPasswordHash,
          passwordSalt: 'dummySaltForSeedTestOnly',
          passwordUpdatedAt: new Date('2026-11-21T08:15:00Z'),
        },
      },
      profile: {
        create: {
          headline: 'Fresh Graduate Data Analyst | Python, SQL & Excel Specialist',
          summary:
            'Fresh graduate Ilmu Komputer Universitas Indonesia dengan fokus pada analisis data operasional dan pemodelan prediktif UMKM.',
          phone: '+6281234567890',
          locationCity: 'Jakarta',
          locationCountry: 'Indonesia',
          desiredRoles: ['Data Analyst', 'Junior Business Intelligence', 'Analytics Engineer'],
          targetSalaryMin: 7000000,
          targetSalaryMax: 9000000,
          currency: 'IDR',
          skills: {
            create: [
              {
                name: 'Python',
                category: SkillCategory.TECHNICAL,
                proficiencyLevel: ProficiencyLevel.ADVANCED,
                yearsOfExperience: 2,
              },
              {
                name: 'PostgreSQL',
                category: SkillCategory.TECHNICAL,
                proficiencyLevel: ProficiencyLevel.INTERMEDIATE,
                yearsOfExperience: 1.5,
              },
              {
                name: 'Data Storytelling',
                category: SkillCategory.SOFT_SKILL,
                proficiencyLevel: ProficiencyLevel.ADVANCED,
                yearsOfExperience: 2,
              },
            ],
          },
          workExperiences: {
            create: [
              {
                companyName: 'PT Lintas Data Nusantara',
                jobTitle: 'Data Analyst Intern',
                employmentType: 'INTERNSHIP',
                location: 'Jakarta, Indonesia',
                isCurrent: false,
                startDate: new Date('2023-01-01'),
                endDate: new Date('2023-06-30'),
                description:
                  'Mengembangkan otomatisasi laporan penjualan mingguan dan pivot template.',
                skillsUsed: ['Python', 'Pandas', 'Excel Pivot', 'PostgreSQL'],
              },
            ],
          },
          educations: {
            create: [
              {
                institution: 'Universitas Indonesia',
                degree: 'S1',
                fieldOfStudy: 'Ilmu Komputer',
                gpa: 3.82,
                maxGpa: 4.0,
                startDate: new Date('2019-08-01'),
                endDate: new Date('2023-08-01'),
                activities: 'Ketua Divisi Riset Data Science Club UI',
              },
            ],
          },
        },
      },
    },
    include: {
      profile: {
        include: {
          workExperiences: true,
        },
      },
    },
  });

  // 4b. Seed Superadmin Account: admin@freshcareer.id (Back Office & SOC2 Console)
  console.log('4b. Seeding Superadmin Account: admin@freshcareer.id...');
  const adminEmail = 'admin@freshcareer.id';
  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      role: UserRole.SUPER_ADMIN,
      identity: {
        update: {
          passwordHash: realPasswordHash,
          failedAttempts: 0,
          lockoutUntil: null,
        },
      },
    },
    create: {
      email: adminEmail,
      fullName: 'Super Administrator FreshCareer',
      role: UserRole.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date('2026-11-01T00:00:00Z'),
      lastLoginAt: new Date(),
      identity: {
        create: {
          passwordHash: realPasswordHash,
          passwordSalt: 'dummySaltForAdminSeedTestOnly',
          passwordUpdatedAt: new Date(),
        },
      },
      profile: {
        create: {
          headline: 'FreshCareer Chief Security & Platform Architect',
          summary: 'Super Administrator holding unrestricted SOC2 back office privileges.',
          currency: 'IDR',
        },
      },
      creditAccount: {
        create: {
          balance: 9999,
          reservedBalance: 0,
          version: 1,
        },
      },
    },
  });

  // 5. Seed Story Vault (STAR Story - Anti-Fabrication Single Source of Truth)
  console.log('5. Seeding Verified STAR Story in Story Provenance Vault...');
  if (auliaUser.profile) {
    const experienceId = auliaUser.profile.workExperiences[0]?.id;

    const starStory = await prisma.starStory.create({
      data: {
        profileId: auliaUser.profile.id,
        title: 'Otomatisasi Pipeline Laporan Penjualan Mingguan Lintas Data',
        situation:
          'Penyusunan laporan penjualan mingguan cabang di PT Lintas Data Nusantara membutuhkan waktu 12 jam manual per minggu dengan tingkat revisi data tinggi.',
        task: 'Merancang pipeline otomatisasi verifikasi data dan kalkulasi agregat penjualan agar durasi pembuatan laporan berkurang minimal 30%.',
        action:
          'Membangun skrip otomatisasi Python dengan validasi skema data dan template Excel pivot otomatis yang terintegrasi langsung ke PostgreSQL.',
        result:
          'Memangkas waktu penyusunan laporan mingguan sebesar 40% (dari 12 jam menjadi 7 jam) serta menurunkan revisi kalkulasi data berulang hingga 0%.',
        reflection:
          'Konsistensi validasi data di hulu jauh lebih efektif daripada memperbaiki inkonsistensi laporan di hilir.',
        verifiedMetrics: [
          {
            metric: 'efficiency_improvement',
            value: 40,
            unit: 'percent',
            baseline: '12h',
            achieved: '7h',
          },
          { metric: 'calculation_revision_rate', value: 0, unit: 'percent' },
        ],
        associatedExperienceId: experienceId,
        tags: {
          create: [
            { name: 'STAR+R' },
            { name: 'Automation' },
            { name: 'Python' },
            { name: 'Verified' },
          ],
        },
      },
    });

    // Seed 1 Sample Resume with Provenance Link to Star Story
    console.log('6. Seeding Resume with Provenance Bullet Point...');
    const resume = await prisma.resume.create({
      data: {
        userId: auliaUser.id,
        title: 'CV ATS Data Analyst - Lintas Data',
        targetRole: 'Junior Data Analyst',
        templateIdentifier: 'modern_ats_standard',
        status: 'DRAFT',
        primaryLanguage: 'id',
        metadata: { atsScoreTarget: 90 },
        sections: {
          create: [
            {
              sectionType: 'EXPERIENCE',
              displayTitle: 'Pengalaman Kerja',
              orderIndex: 0,
              isVisible: true,
              bulletPoints: {
                create: [
                  {
                    primaryText: 'Data Analyst Intern',
                    secondaryText: 'PT Lintas Data Nusantara',
                    tertiaryText: 'Jakarta, Indonesia',
                    dateRangeText: 'Jan 2023 - Jun 2023',
                    bulletPoints: [
                      'Mengembangkan skrip otomasi Python untuk pelaporan mingguan, memangkas waktu proses hingga 40%.',
                      'Mengurangi revisi kalkulasi data berulang hingga 0% dengan validasi skema berbasis PostgreSQL.',
                    ],
                    provenanceStoryId: starStory.id, // Provable Provenance Link!
                    orderIndex: 0,
                  },
                ],
              },
            },
          ],
        },
      },
    });

    console.log(`Created resume ${resume.id} linked to STAR story ${starStory.id}`);
  }

  // 7. Seed Credit Account & Strict Append-Only Ledger (Screen W08: 48 total, 6 hold, 42 tersedia)
  console.log('7. Seeding Credit Account & Append-Only Ledger (48 total, 6 hold, 42 available)...');
  const creditAccount = await prisma.creditAccount.upsert({
    where: { userId: auliaUser.id },
    update: {},
    create: {
      userId: auliaUser.id,
      balance: 48,
      reservedBalance: 6,
      version: 4,
    },
  });

  // Seed Ledger History hanya bila akun belum memiliki entri agar re-seed bersifat non-destruktif
  const existingLedgerCount = await prisma.creditLedgerEntry.count({
    where: { accountId: creditAccount.id },
  });

  if (existingLedgerCount === 0) {
    const ledgerEntries = [
      {
        accountId: creditAccount.id,
        amount: 30,
        balanceAfter: 54,
        entryType: LedgerEntryType.PLAN_ALLOWANCE,
        idempotencyKey: 'plan:261101:0f',
        referenceType: 'SUBSCRIPTION',
        referenceId: proPlanId,
        description: 'Pro Bulanan Plan Credit Allowance',
        createdAt: new Date('2026-11-01T00:00:00Z'),
      },
      {
        accountId: creditAccount.id,
        amount: -3,
        balanceAfter: 51,
        entryType: LedgerEntryType.AI_USAGE_CONSUME,
        idempotencyKey: 'job:7be251:aa',
        referenceType: 'AI_JOB',
        description: 'Analisis Lowongan Lintas Data',
        createdAt: new Date('2026-11-20T21:38:00Z'),
      },
      {
        accountId: creditAccount.id,
        amount: 3,
        balanceAfter: 54,
        entryType: LedgerEntryType.AI_USAGE_REFUND,
        idempotencyKey: 'refund:7be251:01',
        referenceType: 'AI_JOB_REFUND',
        description: 'Pengembalian Kredit: Analisis Timeout',
        createdAt: new Date('2026-11-20T21:40:00Z'),
      },
      {
        accountId: creditAccount.id,
        amount: -6,
        balanceAfter: 48,
        entryType: LedgerEntryType.AI_USAGE_HOLD,
        idempotencyKey: 'job:a41f89:c9',
        referenceType: 'AI_RESERVATION_HOLD',
        description: 'Tahan Kredit untuk Ekspor PDF + Analisis ATS',
        createdAt: new Date('2026-11-21T09:14:00Z'),
      },
    ];

    for (const entry of ledgerEntries) {
      await prisma.creditLedgerEntry.upsert({
        where: {
          idempotencyKey: entry.idempotencyKey,
        },
        update: {
          accountId: entry.accountId,
        },
        create: entry,
      });
    }

    // Active 6-credit Hold Reservation
    await prisma.creditReservationHold.upsert({
      where: { idempotencyKey: 'hold:job:a41f89:c9' },
      update: {},
      create: {
        accountId: creditAccount.id,
        amount: 6,
        idempotencyKey: 'hold:job:a41f89:c9',
        status: ReservationStatus.ACTIVE,
        expiresAt: new Date(Date.now() + 1000 * 60 * 30), // 30 minutes from now
      },
    });
  }

  // 8. Seed Sample Job Applications (Kanban Tracker - Idempotent non-destructive)
  console.log('8. Seeding Kanban Job Applications (if empty)...');
  const existingApplicationsCount = await prisma.jobApplication.count({
    where: { userId: auliaUser.id },
  });

  if (existingApplicationsCount === 0) {
    await prisma.jobApplication.createMany({
      data: [
        {
          userId: auliaUser.id,
          company: 'Arunika Bank',
          position: 'Junior Data Analyst',
          location: 'Jakarta (Hibrida)',
          salaryRange: 'Rp7.000.000 - Rp9.000.000',
          matchScore: 4.6,
          decision: 'Strong Apply',
          stage: ApplicationStage.INTERVIEW,
          appliedDate: '2026-11-22',
          interviewDate: '2026-12-02 (User Tech)',
          linkedResumeVersion: 'Harvard Classic ATS v3',
          linkedCoverLetter: true,
          notes: 'Lolos review HR. Persiapkan penjelasan formula Python dan pivot Excel.',
        },
        {
          userId: auliaUser.id,
          company: 'Nusantara Digital',
          position: 'Frontend Engineer',
          location: 'Bandung (Remote)',
          salaryRange: 'Rp8.000.000 - Rp11.000.000',
          matchScore: 4.2,
          decision: 'Apply',
          stage: ApplicationStage.SCREENING,
          appliedDate: '2026-11-24',
          linkedResumeVersion: 'Modern Tech ATS v2',
          linkedCoverLetter: true,
          notes: 'Tahap tes online HackerRank.',
        },
        {
          userId: auliaUser.id,
          company: 'Kopi Kita Tech',
          position: 'Product Associate',
          location: 'Jakarta Selatan',
          salaryRange: 'Rp6.500.000 - Rp8.500.000',
          matchScore: 3.4,
          decision: 'Consider',
          stage: ApplicationStage.APPLIED,
          appliedDate: '2026-11-26',
          linkedResumeVersion: 'Harvard Classic ATS v1',
          linkedCoverLetter: false,
        },
        {
          userId: auliaUser.id,
          company: 'Lintas Data Nusantara',
          position: 'Backend Engineer',
          location: 'Jakarta Pusat',
          salaryRange: 'Rp8.000.000 - Rp12.000.000',
          matchScore: 2.7,
          decision: 'Skip',
          stage: ApplicationStage.SAVED,
          notes: 'Periksa transparansi syarat lowongan (terdeteksi risiko ringan).',
        },
        {
          userId: auliaUser.id,
          company: 'FinTech Dinamika',
          position: 'Junior Growth Data Analyst',
          location: 'Jakarta (WFO)',
          salaryRange: 'Rp9.000.000 - Rp12.000.000',
          matchScore: 4.8,
          decision: 'Strong Apply',
          stage: ApplicationStage.OFFER,
          appliedDate: '2026-11-15',
          interviewDate: 'Selesai 2026-11-27',
          linkedResumeVersion: 'Tech Specialist ATS v1',
          linkedCoverLetter: true,
          notes: 'Offering letter diterima Rp10.5jt. Konfirmasi sebelum 5 Des.',
        },
      ],
    });
  }

  console.log('✅ Seeding completed successfully!');
}

main()
  .catch((e: unknown) => {
    console.error('❌ Error during database seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
