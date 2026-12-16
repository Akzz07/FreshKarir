import { Injectable, Logger } from '@nestjs/common';
import { AiTaskType } from '@prisma/client';
import {
  AiGenerationRequest,
  AiGenerationResult,
  AiProviderAdapter,
} from '../interfaces/ai-provider.interface';

@Injectable()
export class MockAiProviderAdapter implements AiProviderAdapter {
  readonly providerName = 'mock';
  private readonly logger = new Logger(MockAiProviderAdapter.name);

  async generate(request: AiGenerationRequest): Promise<AiGenerationResult> {
    const startTime = Date.now();

    // 1. Simulasi error untuk kebutuhan pengujian ketahanan
    if (request.userPrompt.includes('SIMULATE_TIMEOUT')) {
      throw new Error('AI provider connection timed out after 30000ms');
    }
    if (request.userPrompt.includes('SIMULATE_RATE_LIMIT')) {
      throw new Error('Rate limit exceeded from AI provider (HTTP 429)');
    }
    if (request.userPrompt.includes('SIMULATE_ERROR')) {
      throw new Error('AI vendor service unavailable (HTTP 503)');
    }
    if (request.userPrompt.includes('SIMULATE_CORRUPT_JSON')) {
      return {
        content: '{ invalid_json: true,, corrupted }',
        provider: this.providerName,
        model: request.model,
        inputTokens: 120,
        outputTokens: 40,
        totalTokens: 160,
        latencyMs: 15,
        finishReason: 'STOP',
      };
    }

    // 2. Generate konten terstruktur sesuai taskType
    const content = this.getMockResponseByTask(request.taskType, request.userPrompt);
    const latencyMs = Math.max(10, Date.now() - startTime);

    const inputTokens = Math.max(
      30,
      Math.ceil((request.systemPrompt.length + request.userPrompt.length) / 4),
    );
    const outputTokens = Math.max(25, Math.ceil(content.length / 4));

    this.logger.debug(
      `[MockAi] Generated ${request.taskType} response in ${latencyMs}ms (${inputTokens}in/${outputTokens}out)`,
    );

    return {
      content,
      provider: this.providerName,
      model: request.model,
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      latencyMs,
      finishReason: 'STOP',
    };
  }

  private getMockResponseByTask(taskType: AiTaskType, userPrompt = ''): string {
    switch (taskType) {
      case AiTaskType.CV_PARSING:
        return this.buildContextAwareCvParsingMock(userPrompt);

      case AiTaskType.CV_ANALYSIS: {
        // Deteksi jika prompt memuat konteks resume tailoring (W03 & W04)
        if (
          userPrompt.includes('TARGET JOB DESCRIPTION') ||
          userPrompt.includes('tailoredHeadline') ||
          userPrompt.includes('Target Company:')
        ) {
          const compMatch = userPrompt.match(/Target Company:\s*([^\n\r]+)/i);
          const company =
            compMatch && compMatch[1]?.trim() ? compMatch[1].trim() : 'Perusahaan Target';
          const roleMatch = userPrompt.match(/Target Role Title:\s*([^\n\r]+)/i);
          const role =
            roleMatch && roleMatch[1]?.trim() ? roleMatch[1].trim() : 'Junior Data Analyst';

          return JSON.stringify({
            tailoredHeadline: `${role} · Data Analytics · BI Specialist`,
            professionalSummary: `Fresh graduate Statistika Universitas Merdeka dengan keahlian pembersihan data, SQL, dan otomasi visualisasi Tableau yang diselaraskan dengan kebutuhan ${company}. Berpengalaman magang di industri data mengoptimasi pelaporan operasional serta siap memberikan kontribusi terukur dalam analisis data bisnis.`,
            matchingKeywords: [
              {
                keyword: 'SQL',
                category: 'HARD_SKILL',
                matchedInSections: ['EXPERIENCE', 'SKILLS'],
              },
              {
                keyword: 'Python',
                category: 'HARD_SKILL',
                matchedInSections: ['EXPERIENCE', 'SKILLS'],
              },
              { keyword: 'Tableau', category: 'TOOL', matchedInSections: ['EXPERIENCE', 'SKILLS'] },
              {
                keyword: 'ETL Pipeline',
                category: 'METHODOLOGY',
                matchedInSections: ['EXPERIENCE'],
              },
            ],
            toolsBar: 'Tools: Python (Pandas, NumPy) · Tableau · PostgreSQL · Git',
            stackBar: 'Stack: Python · Streamlit · PostgreSQL · Plotly',
            tailoredBullets: {
              bullet1:
                'Memangkas waktu penyusunan laporan penjualan mingguan 40% melalui otomasi skrip Python dan template pivot Excel terstandarisasi.',
              bullet2:
                'Membangun dashboard performa penjualan regional menggunakan Tableau untuk tim sales, meningkatkan visibilitas KPI konversi hingga 25%.',
            },
            tailoringScore: {
              estimatedAtsMatchPercentage: 92,
              keywordCoverageScore: 89,
              impactStrengths: [
                'Kesesuaian tinggi pada otomasi pelaporan dan manipulasi dataset transaksi SQL.',
                'Metrik kuantitatif 40% efisiensi waktu terbukti otentik dari STAR Story Vault.',
              ],
              remainingGaps: ['Pemahaman dbt dan Data Warehousing skala petabyte.'],
            },
            atsPlainText: `AULIA RAHMA - ${role} · Data Analytics · BI Specialist\nJakarta, Indonesia | aulia.rahma@mail.com | linkedin.com/in/auliarahma\n\nRINGKASAN PROFESIONAL\nFresh graduate Statistika dengan keahlian pembersihan data, SQL, dan otomasi visualisasi Tableau untuk ${company}.\n\nPENGALAMAN KERJA\nData Analyst Intern | PT Lintas Data Nusantara | Jan 2024 - Agu 2024\nTools: Python (Pandas, NumPy) · Tableau · PostgreSQL · Git\n• Memangkas waktu penyusunan laporan penjualan mingguan 40% melalui otomasi skrip Python dan template pivot Excel terstandarisasi.\n• Membangun dashboard performa penjualan regional menggunakan Tableau untuk tim sales, meningkatkan visibilitas KPI konversi hingga 25%.\n\nPENDIDIKAN\nS1 Statistika | Universitas Merdeka | 2020 - 2024 | IPK: 3.82 / 4.00\n\nKEAHLIAN TEKNIS\n• Bahasa & Query: Python (Pandas, NumPy), SQL (PostgreSQL, MySQL)\n• BI & Visualisasi: Tableau, PowerBI, Looker Studio\n• Tools & DevOps: Excel Pivot, Git, Docker`,
          });
        }

        // Default: Audit ATS CV Komprehensif (REQ-CPA-003)
        return JSON.stringify({
          atsReadabilityScore: 88.0,
          impactScore: 82.0,
          brevityScore: 86.0,
          overallScore: 85.0,
          strengths: [
            'Format dokumen linier satu kolom tanpa tabel rumit memudahkan parsing sistem ATS',
            'Seksi pengalaman kerja tersusun kronologis terbalik secara konsisten',
            'Informasi kontak (email, LinkedIn, domisili) diletakkan di posisi standar header',
          ],
          atsFormattingIssues: [
            {
              id: 1,
              title: 'Tabel dua kolom pada bagian Keahlian berisiko membingungkan pemindai ATS',
              category: 'FORMAT',
              type: 'format',
              severity: 'high',
              suggestion:
                'Ubah tabel menjadi daftar bullet point 1-kolom standar agar parser membaca baris secara linier tanpa melompat.',
            },
            {
              id: 2,
              title: 'Butir "Bertanggung jawab atas laporan" tidak memiliki hasil terukur',
              category: 'CONTENT',
              type: 'content',
              severity: 'medium',
              suggestion:
                'Tulis ulang menggunakan formula Google XYZ: Accomplished [X] as measured by [Y] by doing [Z]. Sertakan angka riil.',
            },
            {
              id: 3,
              title: 'Format penanggalan pada riwayat magang tidak seragam',
              category: 'FORMAT',
              type: 'format',
              severity: 'medium',
              suggestion:
                'Gunakan format seragam "Bln Thn – Bln Thn", contoh: "Jan 2024 – Agu 2024" di seluruh riwayat kerja.',
            },
            {
              id: 4,
              title: 'Kata kerja pasif "Membantu" dipakai berulang kali',
              category: 'CONTENT',
              type: 'content',
              severity: 'medium',
              suggestion:
                'Ganti dengan Action Verb kuat seperti "Merancang", "Mengotomasi", "Memvalidasi", atau "Mengeksekusi".',
            },
            {
              id: 5,
              title: 'Margin atas header kontak terlalu sempit (<0.5 inci)',
              category: 'FORMAT',
              type: 'format',
              severity: 'low',
              suggestion:
                'Atur margin halaman standar 0.75 hingga 1.0 inci agar informasi kontak tidak terpotong saat dipindai mesin.',
            },
            {
              id: 6,
              title: 'Ringkasan Profesional melebihi 4 baris teks padat',
              category: 'CONTENT',
              type: 'content',
              severity: 'low',
              suggestion:
                'Padatkan menjadi 3 baris inti: Identitas peran, keahlian utama, dan nilai tambah tertinggi yang ditawarkan.',
            },
          ],
          bulletPointImprovements: [
            {
              originalBullet: 'Bertanggung jawab atas penyusunan laporan rutin mingguan',
              suggestedBullet:
                'Menyusun dan mengotomasi laporan penjualan mingguan menggunakan Python & SQL, memangkas waktu olah data sebesar 40%',
              metricAdded: 'Efisiensi waktu 40%',
            },
            {
              originalBullet: 'Membantu membuat visualisasi data untuk tim cabang',
              suggestedBullet:
                'Merancang 5 dashboard visualisasi interaktif Tableau untuk memonitor KPI operasional cabang',
              metricAdded: '5 dashboard interaktif',
            },
            {
              originalBullet: 'Melakukan pembersihan data sebelum diserahkan ke tim audit',
              suggestedBullet:
                'Memvalidasi integritas lebih dari 10.000 transaksi mikro per hari menggunakan skrip verifikasi otomatis dengan anomali 0%',
              metricAdded: '10.000+ data, anomali 0%',
            },
          ],
        });
      }

      case AiTaskType.JOB_ANALYSIS: {
        const isTech =
          userPrompt.toLowerCase().includes('frontend') ||
          userPrompt.toLowerCase().includes('engineer');
        return JSON.stringify({
          globalScore: 4.5,
          finalDecision: 'STRONG_APPLY',
          confidenceTier: 'HIGH',
          summaryVerdict: isTech
            ? 'Kecocokan teknis luar biasa dengan fokus pada sistem modular dan performa tinggi.'
            : 'Kecocokan 94% pada pembersihan data, SQL, dan automasi laporan analitika portofolio.',
          cvMatchScore: 4.6,
          targetRoleScore: 4.5,
          marketCompensationScore: 4.2,
          cultureGrowthScore: 4.4,
          redFlagPenalty: 0.0,
          skillsMatchPercentage: 92.5,
          experienceMatchPercentage: 88.0,
          educationMatchPercentage: 90.0,
          legitimacySignal: 'ACTIVE',
          ghostJobRiskLevel: 'LOW',
          matchedSkills: ['SQL', 'Python', 'Excel', 'Data Cleaning', 'Dashboarding'],
          missingSkills: ['dbt', 'Data Warehousing'],
          tabA_summary:
            'Peran berfokus pada analisis data transaksi dan automasi pelaporan berkala.',
          tabB_match:
            'Kecocokan 94% pada pembersihan data dan automasi laporan. Skill yang dipersyaratkan memiliki bukti terverifikasi di Story Vault.',
          tabC_level:
            'Posisi tingkat Junior (Entry/Associate). Beban kerja diarahkan pada automasi ETL sederhana dan penyusunan dashboard.',
          tabD_salary:
            'Rentang penawaran Rp7.000.000 – Rp9.000.000 berada di kuartil ke-75 pasar perbankan/fintech nasional.',
          tabE_angles:
            'Tonjolkan pengalaman efisiensi 40% di PT Lintas Data Nusantara dan riset UMKM dari skripsimu.',
          tabF_interview:
            'Pertanyaan prediksi: Query SQL multi-join, penanganan missing values di Pandas, dan validasi data transaksi.',
          tabG_legitimacy:
            'Domain resmi lowongan valid. Tidak ditemukan tanda-tanda ghost job atau pungutan biaya rekrutmen.',
          tabH_actionPlan:
            'Buat cover letter bertarget dengan sudut efisiensi pelaporan dan lengkapi resume ATS sebelum batas akhir lamaran.',
        });
      }

      case AiTaskType.COVER_LETTER: {
        let company = 'Arunika Bank';
        let role = 'Junior Data Analyst';
        let tone = 'PROFESSIONAL_CONFIDENT';
        let candidateName = 'Aulia Rahma';

        const compMatch = userPrompt.match(/Company(?: Name)?:\s*([^\n\r]+)/i);
        if (compMatch && compMatch[1]?.trim()) {
          company = compMatch[1].trim();
        }
        const roleMatch = userPrompt.match(/Role(?: Title)?:\s*([^\n\r]+)/i);
        if (roleMatch && roleMatch[1]?.trim()) {
          role = roleMatch[1].trim();
        }
        const toneMatch = userPrompt.match(/Tone(?: Style)?:\s*([^\n\r]+)/i);
        if (toneMatch && toneMatch[1]?.trim()) {
          tone = toneMatch[1].trim();
        }
        const nameMatch = userPrompt.match(/Candidate(?: Full)? Name:\s*([^\n\r]+)/i);
        if (nameMatch && nameMatch[1]?.trim()) {
          candidateName = nameMatch[1].trim();
        }

        const angleWhy = `Misi ${company} dalam memperluas ekosistem digital dan inklusi layanan finansial sangat selaras dengan riset skripsi saya mengenai pola analitika data UMKM.`;
        const angleProblem = `Semasa magang di PT Lintas Data Nusantara, saya memangkas waktu penyusunan laporan mingguan hingga 40% menggunakan otomasi skrip Python dan optimalisasi template pivot Excel.`;
        const angleUnique = `Saya memegang teguh prinsip disiplin validasi integritas skema data mentah sebelum merancang model atau visualisasi, mengeliminasi risiko anomali data hingga 0%.`;
        const content = `Yth. Tim Rekrutmen ${company},\n\nSkripsi saya mengenai analisis pola data transaksi mikro dan UMKM membuat saya melihat langsung bagaimana keteraturan data secara nyata dapat mentransformasi ketepatan keputusan bisnis. Berangkat dari latar belakang tersebut, komitmen ${company} dalam inovasi layanan berbasis data menjadi motivasi kuat ketertarikan saya untuk berkontribusi sebagai ${role}.\n\nSemasa magang di PT Lintas Data Nusantara, saya berhasil memangkas waktu penyusunan laporan penjualan mingguan sebesar 40% melalui otomatisasi skrip Python dan optimalisasi template pivot Excel. Kebiasaan saya dalam mengawali setiap inisiatif dari validasi integritas data terbukti efektif meminimalisasi siklus revisi berulang dan menjamin laporan yang 100% akurat.\n\nSaya sangat antusias untuk membawa kedisiplinan kerja, ketajaman analisis, dan etos berbasis bukti ini ke dalam tim ${company}.\n\nHormat saya,\n${candidateName}`;

        return JSON.stringify({
          title: `Surat Lamaran - ${role} di ${company}`,
          companyName: company,
          targetRole: role,
          recipientSalutation: `Yth. Tim Rekrutmen ${company},`,
          angleWhyCompany: angleWhy,
          angleProblemSolving: angleProblem,
          angleUniqueApproach: angleUnique,
          toneStyle: tone,
          contentBody: content,
          keyStoryAnchors: [
            {
              storyTitle: 'Otomasi Laporan Mingguan PT Lintas Data Nusantara',
              metricCited: 'Efisiensi waktu 40%',
            },
          ],
          matchingKeywords: ['Python', 'SQL', 'Excel Pivot', 'Data Validation', 'Automation'],
          authenticityChecklist: {
            zeroHallucinationVerified: true,
            quantifiedMetricPresent: true,
            clicheFreeScore: 98,
          },
        });
      }

      default:
        return JSON.stringify({
          success: true,
          message: 'Task executed successfully',
        });
    }
  }

  private buildContextAwareCvParsingMock(userPrompt: string): string {
    const startMarker = '=== RAW CV TEXT ===';
    const endMarker = '=== REQUIRED JSON OUTPUT SCHEMA ===';
    const startIdx = userPrompt.indexOf(startMarker);
    const rawSegment =
      startIdx >= 0
        ? (userPrompt.slice(startIdx + startMarker.length).split(endMarker)[0] ?? userPrompt)
        : userPrompt;
    const lower = rawSegment.toLowerCase();

    const looksBackendSpecific =
      lower.includes('nestjs') ||
      lower.includes('backend engineer') ||
      lower.includes('microservice') ||
      lower.includes('golang') ||
      lower.includes('spring boot');

    const looksDataAnalyst =
      !looksBackendSpecific &&
      (lower.includes('data analyst') ||
        lower.includes('business intelligence') ||
        lower.includes('statistika') ||
        lower.includes('tableau') ||
        lower.includes('powerbi') ||
        lower.includes('power bi') ||
        lower.includes('pandas') ||
        lower.includes('aulia') ||
        lower.includes('sql'));

    if (looksDataAnalyst) {
      return JSON.stringify({
        headline: 'Junior Data Analyst | Python, SQL, Tableau | Statistika',
        summary:
          'Fresh graduate Statistika dengan pengalaman pembersihan data, query SQL, dan visualisasi interaktif Tableau untuk mempercepat pelaporan bisnis.',
        locationCity: 'Jakarta',
        locationCountry: 'Indonesia',
        desiredRoles: ['Junior Data Analyst', 'Business Intelligence Analyst'],
        skills: [
          {
            name: 'SQL',
            category: 'TECHNICAL',
            proficiencyLevel: 'ADVANCED',
            yearsOfExperience: 2,
          },
          {
            name: 'Python',
            category: 'TECHNICAL',
            proficiencyLevel: 'ADVANCED',
            yearsOfExperience: 2,
          },
          {
            name: 'Tableau',
            category: 'TOOL',
            proficiencyLevel: 'ADVANCED',
            yearsOfExperience: 1,
          },
          {
            name: 'Excel Pivot',
            category: 'TOOL',
            proficiencyLevel: 'ADVANCED',
            yearsOfExperience: 2,
          },
          {
            name: 'Statistika',
            category: 'TECHNICAL',
            proficiencyLevel: 'ADVANCED',
            yearsOfExperience: 3,
          },
        ],
        experiences: [
          {
            companyName: 'PT Lintas Data Nusantara',
            jobTitle: 'Data Analyst Intern',
            employmentType: 'INTERNSHIP',
            location: 'Jakarta, Indonesia',
            isCurrent: false,
            startDate: '2024-01-15',
            endDate: '2024-08-31',
            description:
              'Mengotomasi laporan mingguan dengan Python & SQL serta membangun dashboard performa regional di Tableau.',
            skillsUsed: ['Python', 'SQL', 'Tableau', 'Excel Pivot'],
          },
        ],
        educations: [
          {
            institution: 'Universitas Merdeka',
            degree: 'S1',
            fieldOfStudy: 'Statistika',
            gpa: 3.82,
            startDate: '2020-08-01',
            endDate: '2024-07-31',
            activities: 'Riset skripsi analisis pola transaksi UMKM dan validasi kualitas data.',
          },
        ],
      });
    }

    const looksFrontend =
      lower.includes('frontend') ||
      lower.includes('react') ||
      lower.includes('next.js') ||
      lower.includes('nextjs') ||
      lower.includes('tailwind') ||
      lower.includes('vue');

    if (looksFrontend) {
      return JSON.stringify({
        headline: 'Frontend Engineer | React, Next.js, TypeScript',
        summary:
          'Frontend engineer yang fokus pada pengembangan antarmuka web responsif berbasis React, Next.js, TypeScript, dan Tailwind CSS.',
        locationCity: 'Bandung',
        locationCountry: 'Indonesia',
        desiredRoles: ['Frontend Engineer', 'Fullstack JavaScript Developer'],
        skills: [
          {
            name: 'TypeScript',
            category: 'TECHNICAL',
            proficiencyLevel: 'ADVANCED',
            yearsOfExperience: 2,
          },
          {
            name: 'React',
            category: 'TECHNICAL',
            proficiencyLevel: 'ADVANCED',
            yearsOfExperience: 2,
          },
          {
            name: 'Next.js',
            category: 'TECHNICAL',
            proficiencyLevel: 'INTERMEDIATE',
            yearsOfExperience: 1,
          },
          {
            name: 'Tailwind CSS',
            category: 'TOOL',
            proficiencyLevel: 'ADVANCED',
            yearsOfExperience: 2,
          },
        ],
        experiences: [
          {
            companyName: 'PT Kreasi Antarmuka Digital',
            jobTitle: 'Frontend Developer',
            employmentType: 'FULL_TIME',
            location: 'Bandung, Indonesia',
            isCurrent: true,
            startDate: '2023-03-01',
            endDate: null,
            description:
              'Mengembangkan komponen dashboard interaktif berbasis React/Next.js serta meningkatkan skor Core Web Vitals.',
            skillsUsed: ['TypeScript', 'React', 'Next.js', 'Tailwind CSS'],
          },
        ],
        educations: [
          {
            institution: 'Institut Teknologi Bandung',
            degree: 'S1',
            fieldOfStudy: 'Teknik Informatika',
            gpa: 3.74,
            startDate: '2019-08-01',
            endDate: '2023-07-31',
            activities: 'Asisten praktikum pengembangan aplikasi web modern.',
          },
        ],
      });
    }

    const looksProductOrDesign =
      lower.includes('product manager') ||
      lower.includes('product owner') ||
      lower.includes('ui/ux') ||
      lower.includes('ux designer') ||
      lower.includes('figma');

    if (looksProductOrDesign) {
      return JSON.stringify({
        headline: 'Associate Product Manager | Discovery, User Research & Figma',
        summary:
          'Talenta produk dengan latar belakang riset pengguna, penyusunan PRD, perancangan wireframe Figma, dan analitika retensi.',
        locationCity: 'Jakarta',
        locationCountry: 'Indonesia',
        desiredRoles: ['Associate Product Manager', 'UI/UX Designer'],
        skills: [
          {
            name: 'Product Management',
            category: 'TECHNICAL',
            proficiencyLevel: 'INTERMEDIATE',
            yearsOfExperience: 1,
          },
          {
            name: 'Figma',
            category: 'TOOL',
            proficiencyLevel: 'ADVANCED',
            yearsOfExperience: 2,
          },
          {
            name: 'User Research',
            category: 'SOFT_SKILL',
            proficiencyLevel: 'ADVANCED',
            yearsOfExperience: 1,
          },
        ],
        experiences: [
          {
            companyName: 'NusaPay Digital',
            jobTitle: 'Associate Product Intern',
            employmentType: 'INTERNSHIP',
            location: 'Jakarta, Indonesia',
            isCurrent: false,
            startDate: '2024-02-01',
            endDate: '2024-08-01',
            description:
              'Memimpin usability testing dan menyusun spesifikasi fitur onboarding merchant.',
            skillsUsed: ['Figma', 'User Research', 'Product Management'],
          },
        ],
        educations: [
          {
            institution: 'Universitas Gadjah Mada',
            degree: 'S1',
            fieldOfStudy: 'Sistem Informasi',
            gpa: 3.79,
            startDate: '2020-08-01',
            endDate: '2024-07-31',
            activities: 'Ketua komunitas riset produk dan desain digital kampus.',
          },
        ],
      });
    }

    return JSON.stringify({
      headline: 'Backend Engineer | TypeScript, NestJS, PostgreSQL',
      summary:
        'Backend engineer yang berpengalaman merancang layanan REST API modular dengan TypeScript, NestJS, PostgreSQL, Redis, dan Docker.',
      locationCity: 'Jakarta',
      locationCountry: 'Indonesia',
      desiredRoles: ['Backend Engineer', 'Software Engineer'],
      skills: [
        {
          name: 'TypeScript',
          category: 'TECHNICAL',
          proficiencyLevel: 'ADVANCED',
          yearsOfExperience: 3,
        },
        {
          name: 'NestJS',
          category: 'TECHNICAL',
          proficiencyLevel: 'ADVANCED',
          yearsOfExperience: 2,
        },
        {
          name: 'PostgreSQL',
          category: 'TOOL',
          proficiencyLevel: 'ADVANCED',
          yearsOfExperience: 3,
        },
        {
          name: 'Redis',
          category: 'TOOL',
          proficiencyLevel: 'INTERMEDIATE',
          yearsOfExperience: 2,
        },
        {
          name: 'Docker',
          category: 'TOOL',
          proficiencyLevel: 'INTERMEDIATE',
          yearsOfExperience: 2,
        },
      ],
      experiences: [
        {
          companyName: 'Tech Unicorn Indonesia',
          jobTitle: 'Backend Engineer',
          employmentType: 'FULL_TIME',
          location: 'Jakarta, Indonesia',
          isCurrent: false,
          startDate: '2022-01-01',
          endDate: '2024-06-30',
          description:
            'Membangun dan menskalakan microservice pembayaran berbasis NestJS, PostgreSQL, dan Redis.',
          skillsUsed: ['TypeScript', 'NestJS', 'PostgreSQL', 'Redis', 'Docker'],
        },
      ],
      educations: [
        {
          institution: 'Universitas Indonesia',
          degree: 'S1',
          fieldOfStudy: 'Ilmu Komputer',
          gpa: 3.78,
          startDate: '2018-08-01',
          endDate: '2022-07-31',
          activities: 'Pengembangan arsitektur backend terdistribusi.',
        },
      ],
    });
  }
}
