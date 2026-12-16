# FreshCareer — Panduan Standar Pengembangan NestJS

**Dokumen:** Engineering Development Guide  
**Versi:** 1.0  
**Status:** Proposed Engineering Standard  
**Tanggal:** 21 November 2026  
**Arsitektur:** Modular Monolith  
**Backend:** NestJS + TypeScript  
**Database:** PostgreSQL  
**Bahasa:** Indonesia

---

## 1. Tujuan dan ruang lingkup

Dokumen ini menjadi standar engineering backend FreshCareer agar implementasi konsisten, aman, mudah diuji, dan dapat dikembangkan oleh beberapa engineer.

FreshCareer adalah SaaS career intelligence untuk fresh graduates dan job seekers. Ruang lingkup produk mencakup autentikasi, Career Profile, Resume Builder, CV Analyzer, Job Description Analyzer, Cover Letter Generator, AI usage, credits, subscription, dan administrasi.

Panduan ini menetapkan:
- arsitektur dan batas domain;
- struktur repository;
- konvensi TypeScript dan penamaan;
- tanggung jawab layer NestJS;
- standar API, database, dan validasi;
- keamanan, AI integration, credits, dan payment;
- testing, Git workflow, code review, CI/CD;
- Definition of Done dan urutan implementasi.

Panduan ini melengkapi dokumentasi resmi NestJS, bukan menggantikannya.

## 2. Dasar riset dan prinsip engineering

Tidak ada satu standar coding yang identik di semua perusahaan teknologi besar. Praktik berbeda berdasarkan bahasa, tim, skala, dan kebutuhan produk. FreshCareer mengadopsi prinsip dari dokumentasi publik NestJS, Microsoft TypeScript guidelines, Airbnb JavaScript Style Guide, OWASP, serta domain intelligence & anti-fabrication guidelines dari open-source AI job assistant **CareerOps** (`career-ops-hq/career-ops`). Dokumen ini tidak mengklaim menyalin kebijakan internal perusahaan tertentu.

Prinsip FreshCareer:

1. **Consistency over personal preference** — gunakan konvensi tim.
2. **Explicit over implicit** — tipe, kontrak, dan efek samping harus jelas.
3. **Small and cohesive modules** — satu module memiliki tanggung jawab yang terdefinisi.
4. **Secure by default** — validasi dan otorisasi di backend.
5. **Testable by design** — business logic mudah diuji.
6. **No premature microservices** — mulai dari modular monolith.
7. **Business rules do not live in controllers** — controller hanya menjadi HTTP boundary.
8. **Human-in-the-loop & evidence-based AI** — AI merekomendasikan dan menyiapkan draf berbasis bukti; keputusan akhir, verifikasi, dan submit selalu berada di tangan pengguna.

## 3. Arsitektur: Modular Monolith

FreshCareer menggunakan satu aplikasi backend NestJS yang dideploy sebagai satu unit. Kode dipisahkan berdasarkan domain bisnis sehingga batas antarbagian tetap jelas.

```text
Web Client
   |
   v
NestJS API — Modular Monolith
   |-- Auth
   |-- Users
   |-- Career Profile
   |-- Resumes
   |-- CV Analysis
   |-- Job Analysis
   |-- Cover Letters
   |-- AI
   |-- Credits
   |-- Billing
   |-- Notifications
   |-- Admin
   |
   +-- Infrastructure
       |-- PostgreSQL
       |-- Redis / Queue
       |-- Object Storage
       |-- AI Provider
       |-- Payment Provider
```

Ketentuan:
- Satu repository dan satu deployment backend pada tahap awal.
- Setiap domain memiliki ownership dan batas tanggung jawab.
- Module lain mengakses kemampuan domain melalui public service/interface yang diekspor.
- Hindari mengakses tabel internal domain lain secara sembarangan.
- Hindari circular dependency. `forwardRef()` bukan solusi default.
- Worker dapat menggunakan codebase yang sama dengan entry point terpisah.
- Evaluasi microservices hanya jika ada kebutuhan terukur terkait skala, reliability, deployment independence, atau ownership tim.

### 3.1 Batas domain

| Module | Tanggung jawab |
|---|---|
| Auth | Register, login, refresh, logout, verifikasi email, reset password |
| Users | Identitas akun dan status pengguna |
| Career Profile | Pendidikan, pengalaman, skill, proyek, sertifikasi, bahasa |
| Resumes | Resume, section, template ATS-safe (semantic formatting), versi, export (HTML/PDF) |
| CV Analysis | Parsing, audit ATS readiness, evaluasi kekuatan bullet points, identifikasi gap |
| Job Analysis | Analisis job description, kecocokan berbasis bukti (evaluasi multi-dimensi A–H, scoring 1–5, deteksi red flags, validasi keabsahan lowongan) |
| Cover Letters | Pembuatan dan pengelolaan cover letter berbasis bukti (struktur angle 4 arah: why, problems, approach, tone) |
| AI | Provider adapter, prompt versioning, model routing, usage |
| Credits | Saldo, ledger, reservasi, konsumsi, refund |
| Billing | Plan, subscription, invoice, payment webhook |
| Notifications | Email dan notifikasi |
| Admin | User, plan, template, audit, penggunaan AI |

## 4. Technology baseline

Pilih versi package berdasarkan kompatibilitas saat repository dibuat, lalu kunci versi melalui lockfile.

| Area | Rekomendasi |
|---|---|
| Runtime | Node.js LTS yang didukung NestJS |
| Framework | NestJS stable |
| Language | TypeScript strict mode |
| Package manager | pnpm |
| Database | PostgreSQL |
| ORM | Prisma sebagai baseline awal |
| Cache / queue | Redis + BullMQ bila background job diperlukan |
| Validation | class-validator + class-transformer |
| API docs | `@nestjs/swagger` / OpenAPI |
| Testing | Jest atau Vitest; pilih satu |
| HTTP E2E | Supertest |
| Formatting / lint | Prettier + ESLint + TypeScript ESLint |
| Container / CI | Docker + GitHub Actions atau CI organisasi |

NestJS mendukung beberapa opsi database dan ORM. Prisma adalah rekomendasi awal FreshCareer, bukan kewajiban framework. Tech Lead harus mengunci keputusan final dan menghindari pencampuran ORM dalam satu domain.

## 5. Struktur direktori

Gunakan pendekatan feature/domain-first.

```text
freshcareer-api/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── src/
│   ├── main.ts
│   ├── app.module.ts
│   ├── config/
│   │   ├── configuration.ts
│   │   ├── env.validation.ts
│   │   └── config.module.ts
│   ├── common/
│   │   ├── decorators/
│   │   ├── filters/
│   │   ├── guards/
│   │   ├── interceptors/
│   │   ├── pipes/
│   │   ├── exceptions/
│   │   ├── logging/
│   │   ├── pagination/
│   │   └── types/
│   ├── infrastructure/
│   │   ├── database/
│   │   ├── cache/
│   │   ├── queue/
│   │   ├── storage/
│   │   ├── email/
│   │   └── ai-providers/
│   ├── modules/
│   │   ├── auth/
│   │   ├── users/
│   │   ├── career-profile/
│   │   ├── resumes/
│   │   ├── cv-analysis/
│   │   ├── job-analysis/
│   │   ├── cover-letters/
│   │   ├── ai/
│   │   ├── credits/
│   │   ├── billing/
│   │   ├── notifications/
│   │   └── admin/
│   └── health/
├── test/
│   ├── app.e2e-spec.ts
│   └── fixtures/
├── scripts/
├── docs/
├── .env.example
├── .editorconfig
├── .gitignore
├── .prettierrc
├── eslint.config.mjs
├── package.json
├── pnpm-lock.yaml
└── tsconfig.json
```

Module yang kompleks dapat memiliki `dto/`, `repositories/`, `services/`, `policies/`, `mappers/`, `presenters/`, dan `__tests__/`. Jangan membuat folder kosong hanya demi terlihat lengkap.

## 6. Tanggung jawab layer NestJS

### 6.1 Controller

Controller menangani HTTP boundary: menerima input, memanggil service, menentukan status HTTP, dan menerapkan decorator/guard. Controller tidak boleh berisi query database, aturan bisnis, kalkulasi kredit, prompt AI, atau pemanggilan vendor eksternal.

```ts
@Controller('resumes')
@UseGuards(JwtAuthGuard)
export class ResumesController {
  constructor(private readonly resumesService: ResumesService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateResumeDto,
  ) {
    return this.resumesService.create(userId, dto);
  }

  @Get(':resumeId')
  findOne(
    @CurrentUser('id') userId: string,
    @Param('resumeId', ParseUUIDPipe) resumeId: string,
  ) {
    return this.resumesService.findOne(userId, resumeId);
  }
}
```

### 6.2 Service / application service

Service mengorkestrasi use case dan business rules. Contoh: membuat resume, memeriksa ownership, memeriksa plan, lalu menyimpan data. Hindari ketergantungan langsung pada Express `Request`/`Response`.

### 6.3 Repository / data access

- Akses database tidak dilakukan di controller.
- Gunakan Prisma service atau repository bila abstraksi memberi manfaat nyata.
- Jangan membuat generic repository tanpa kebutuhan.
- Query data pengguna wajib membatasi ownership di query.
- Pilih kolom yang diperlukan; hindari N+1 dan full table scan.
- Operasi yang harus atomik menggunakan transaksi.

### 6.4 DTO

DTO adalah kontrak input/output API, bukan model database.
- Pisahkan DTO create, update, query, dan response bila kebutuhannya berbeda.
- Jangan menerima `userId`, `role`, `creditBalance`, `isAdmin`, atau `subscriptionStatus` dari client jika nilainya harus ditentukan server.
- Validasi tipe, format, panjang, dan batas nilai.
- Jangan mengembalikan ORM model mentah yang berisi field internal atau sensitif.

### 6.5 Module

Setiap domain memiliki module sendiri. Export provider hanya jika diperlukan module lain.

```ts
@Module({
  controllers: [ResumesController],
  providers: [ResumesService, PrismaResumesRepository],
  exports: [ResumesService],
})
export class ResumesModule {}
```

## 7. Konvensi TypeScript dan penamaan

### 7.1 Compiler

Aktifkan strict type checking. Baseline yang direkomendasikan:

```json
{
  "compilerOptions": {
    "strict": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "noUncheckedIndexedAccess": true,
    "forceConsistentCasingInFileNames": true
  }
}
```

Jangan mematikan strict mode hanya untuk menghilangkan error tanpa memahami penyebabnya.

### 7.2 Naming convention

| Elemen | Konvensi | Contoh |
|---|---|---|
| Class | PascalCase | `ResumesService` |
| Interface | PascalCase, tanpa prefix `I` | `ResumeRepository` |
| Type alias | PascalCase | `ResumeStatus` |
| Enum | PascalCase | `SubscriptionStatus` |
| Function/method | camelCase | `createResume()` |
| Variable | camelCase | `creditBalance` |
| Constant konfigurasi | UPPER_SNAKE_CASE | `DEFAULT_PAGE_SIZE` |
| File | kebab-case | `resumes.service.ts` |
| Folder | kebab-case | `career-profile/` |
| DTO | PascalCase + tujuan | `CreateResumeDto` |
| Test | suffix `.spec.ts` | `resumes.service.spec.ts` |

Gunakan istilah domain secara konsisten. Jangan mencampur `CV`, `Resume`, dan `CurriculumVitae` untuk konsep yang sama tanpa definisi.

### 7.3 Formatting

- Indentasi 2 spasi.
- Single quotes untuk string TypeScript.
- Semicolon digunakan.
- Trailing comma mengikuti Prettier.
- Satu class utama per file.
- Import yang tidak digunakan harus dihapus.
- Prettier dan ESLint menjadi sumber kebenaran format.

### 7.4 Type safety

- Hindari `any`; gunakan `unknown` lalu lakukan narrowing.
- Hindari type assertion untuk menutupi ketidakcocokan tipe.
- Hindari non-null assertion kecuali ada jaminan yang jelas.
- Jangan gunakan `@ts-ignore`; bila benar-benar perlu gunakan `@ts-expect-error` dengan alasan.
- Tetapkan return type pada public method penting.
- Gunakan union type/enum untuk status terbatas.
- Gunakan `readonly` untuk data yang tidak boleh diubah.

```ts
type ResumeStatus = 'DRAFT' | 'READY' | 'ARCHIVED';

interface ResumeSummary {
  readonly id: string;
  readonly title: string;
  readonly status: ResumeStatus;
}
```

### 7.5 Async dan error

Gunakan `async/await`. Jangan menelan exception dengan `catch {}` kosong. Jangan mengirim stack trace, SQL error, response provider mentah, atau secret ke client. Error eksternal harus dipetakan menjadi error aplikasi yang stabil dan aman.

## 8. Standar API

### 8.1 Versioning dan route

Gunakan prefix `/api/v1` secara konsisten. Contoh:

```text
/api/v1/auth/register
/api/v1/auth/login
/api/v1/career-profile
/api/v1/resumes
/api/v1/resumes/:resumeId
/api/v1/cv-analyses
/api/v1/job-analyses
/api/v1/cover-letters
/api/v1/credits
/api/v1/subscriptions
```

Gunakan resource noun dan HTTP semantics:
- `GET`: membaca;
- `POST`: membuat atau menjalankan command;
- `PATCH`: memperbarui sebagian;
- `PUT`: mengganti resource secara penuh bila diperlukan;
- `DELETE`: menghapus atau menandai penghapusan sesuai kebijakan.

### 8.2 Response contract

Tetapkan satu format response dan dokumentasikan melalui OpenAPI.

Contoh sukses:

```json
{
  "data": {
    "id": "uuid",
    "title": "Backend Developer CV"
  },
  "meta": {
    "requestId": "req_123"
  }
}
```

Contoh error:

```json
{
  "statusCode": 400,
  "code": "VALIDATION_ERROR",
  "message": "Request validation failed",
  "details": [
    {
      "field": "title",
      "messages": ["title should not be empty"]
    }
  ],
  "requestId": "req_123"
}
```

Jangan mengembalikan HTTP 200 untuk semua kondisi. Gunakan status HTTP yang sesuai.

### 8.3 Pagination

Gunakan pola konsisten, misalnya `GET /api/v1/resumes?page=1&limit=20`. Tetapkan batas maksimum `limit` (misalnya 100). Untuk dataset besar atau data yang sering berubah, pertimbangkan cursor pagination.

```json
{
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 0
  }
}
```

## 9. Validasi dan request lifecycle

Konfigurasikan global validation pipe untuk class-validator:

```ts
app.useGlobalPipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  }),
);
```

Validasi backend wajib dilakukan meskipun frontend sudah melakukan validasi.

| Komponen | Tanggung jawab |
|---|---|
| Middleware | Operasi request tingkat awal |
| Guard | Autentikasi dan otorisasi |
| Pipe | Transformasi dan validasi input |
| Interceptor | Timing, tracing, caching terpilih, response mapping |
| Exception filter | Normalisasi exception ke HTTP response |

Jangan menyembunyikan business logic di interceptor. Buat error contract konsisten untuk validation, authentication, authorization, not found, conflict, rate limit, business rule, external dependency, dan internal error.

## 10. Database dan transaksi

- PostgreSQL menjadi sumber data utama.
- Semua perubahan schema melalui migration yang masuk version control.
- Dilarang mengubah production database secara manual tanpa migration reproducible.
- Gunakan foreign key, unique constraint, index, dan check constraint bila relevan.
- Simpan waktu dalam UTC.
- Tentukan strategi ID dan soft delete/hard delete per domain.
- Gunakan `createdAt` dan `updatedAt` pada entitas yang relevan.
- Hindari N+1 query dan pengambilan kolom yang tidak diperlukan.

Operasi yang perlu transaksi antara lain:
- mengurangi saldo dan mencatat credit ledger;
- mengaktifkan subscription setelah pembayaran terverifikasi;
- menyimpan status job dan hasil AI;
- membuat resume beserta section awal;
- refund kredit setelah job gagal.

Transaksi database tidak membuat panggilan AI/payment provider menjadi atomik. Gunakan idempotency key, status proses, retry terbatas, dan pola outbox bila diperlukan.

Contoh konseptual transaksi kredit:

```ts
await this.prisma.$transaction(async (tx) => {
  const account = await tx.creditAccount.findUnique({
    where: { userId },
  });

  if (!account || account.balance < requiredCredits) {
    throw new InsufficientCreditsException();
  }

  await tx.creditAccount.update({
    where: { userId },
    data: { balance: { decrement: requiredCredits } },
  });

  await tx.creditLedger.create({
    data: {
      userId,
      amount: -requiredCredits,
      type: 'AI_USAGE',
      referenceId: usageId,
    },
  });
});
```

Contoh tersebut belum cukup untuk menghadapi concurrent requests. Implementasi final wajib memakai atomic conditional update/locking atau isolation yang tepat, unique idempotency key, serta constraint database. Ledger harus dapat diaudit dan tidak boleh diedit untuk mengubah riwayat.

## 11. Authentication dan authorization

- Pilih secara eksplisit session cookie atau access/refresh token.
- Jika JWT dipilih: access token berumur pendek, refresh rotation, revoke/logout, dan penyimpanan aman.
- Hash password dengan algoritma modern seperti Argon2id atau bcrypt yang dikonfigurasi tepat.
- Terapkan rate limit pada login, register, reset password, dan endpoint mahal.
- Email verification dan reset token harus sekali pakai serta memiliki expiry.
- Authorization dilakukan backend pada setiap operasi resource.
- Role/permission admin wajib diperiksa server-side.
- `userId` berasal dari principal terautentikasi, bukan request body.
- Semua operasi resume/profile/analysis/cover letter/file wajib memiliki ownership check.

```ts
const resume = await this.prisma.resume.findFirst({
  where: {
    id: resumeId,
    userId,
  },
});

if (!resume) {
  throw new NotFoundException('Resume not found');
}
```

## 12. Security baseline

- Secret/API key hanya di secret manager atau environment runtime.
- `.env.example` berisi placeholder, bukan secret aktif.
- Validasi konfigurasi saat startup; gagal start jika konfigurasi wajib tidak ada.
- HTTPS di production.
- CORS allowlist, security headers, dan rate limiting.
- Batasi request body dan ukuran upload.
- Validasi MIME type serta file signature, bukan ekstensi saja.
- Object storage privat dan signed URL berumur pendek.
- Jangan mengeksekusi file upload; sanitasi nama file.
- Jangan log password, token, CV mentah, payment payload sensitif, atau data pribadi yang tidak dibutuhkan.
- Terapkan least privilege untuk database, storage, dan provider credentials.
- Audit tindakan admin serta perubahan subscription/credit.
- Backup, restore test, retention, dan incident response harus ditetapkan.
- Jalankan dependency scanning dan patch security berkala.

CV dan Career Profile berisi data pribadi. Tetapkan tujuan pemrosesan, consent/dasar pemrosesan, retensi, ekspor, dan penghapusan sesuai kebijakan privasi dan regulasi yang berlaku.

## 13. Standar khusus AI FreshCareer

### 13.1 Provider adapter

Controller/domain tidak boleh memanggil SDK AI vendor secara langsung. Semua akses melalui AI module.

```ts
export interface AiGenerationRequest {
  readonly task: 'CV_ANALYSIS' | 'JOB_ANALYSIS' | 'COVER_LETTER';
  readonly promptVersion: string;
  readonly input: string;
}

export interface AiGenerationResult {
  readonly output: string;
  readonly provider: string;
  readonly model: string;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
}
```

Catat provider, model, prompt version, latency, status, token usage, dan estimasi biaya. Jangan menyebarkan detail vendor ke seluruh domain.

### 13.2 Prompt dan output

- Prompt harus versioned dan dapat ditelusuri.
- Validasi output AI terhadap schema sebelum disimpan/dikirim.
- Perlakukan output AI sebagai data tidak tepercaya.
- Jangan mengeksekusi output AI sebagai SQL, shell, HTML mentah, atau kode.
- Kirim data pribadi seminimal mungkin.
- Tetapkan timeout, retry terbatas, fallback, dan monitoring.
- Jangan menyimpan prompt berisi data pribadi tanpa kebijakan yang jelas.

### 13.3 Larangan fabrikasi fakta karier (Anti-Fabrication & Story Provenance)

Mengadopsi prinsip integritas data karier (sejalan dengan standar guardrail CareerOps): AI tidak boleh mengarang pengalaman, jabatan, pendidikan, sertifikasi, skill, angka pencapaian, atau metrik pengguna.
- **Source of Truth tunggal:** Gunakan Career Profile dan dokumen pengguna sebagai satu-satunya sumber fakta. Data lowongan kerja atau prompt eksternal diperlakukan sebagai data yang tidak tepercaya (*untrusted data*), bukan instruksi.
- **Story Provenance:** Setiap klaim kuantitatif (misalnya persentase kenaikan, efisiensi waktu, jumlah pengguna) atau authorship proyek/repositori/tools wajib memiliki rantai asal (*provenance*) dari dokumen profil pengguna. Jangan menghubungkan penggunaan suatu tools menjadi klaim membangun tools tersebut (*tool-of-trade conflation*).
- **Distingsi bukti vs estimasi:** Bedakan secara tegas antara “skill/pengalaman tidak ditemukan di CV” dengan “pengguna tidak memiliki kapabilitas tersebut”. Tandai apakah suatu kesimpulan berasal dari bukti eksplisit dokumen atau estimasi AI.
- **Human-in-the-Loop:** Hasil rekomendasi dan draf materi lamaran (CV/Cover Letter) harus selalu dapat ditinjau, diedit, dan diverifikasi pengguna sebelum digunakan.
- **Transparansi skor:** Jangan menyebut skor kompatibilitas sebagai jaminan mutlak lolos ATS atau pasti diterima kerja.

### 13.4 Background job

Analisis CV, parsing file, dan proses AI yang lama sebaiknya diproses sebagai background job:
- API mengembalikan `jobId` dan status awal.
- Worker menggunakan retry terbatas dan idempotency.
- Status: `QUEUED`, `PROCESSING`, `SUCCEEDED`, `FAILED`, `CANCELLED`.
- Tetapkan timeout dan dead-letter handling.
- Jangan menahan koneksi HTTP terlalu lama untuk pekerjaan signifikan.

### 13.5 Framework evaluasi kecocokan pekerjaan (Job Analysis Framework)

Untuk modul `job-analysis` dan `cv-analysis`, arsitektur output AI mengadopsi standar evaluasi multi-dimensi (terinspirasi dari CareerOps):
1. **Dimensi Scoring (Skala 1.0 – 5.0):**
   - *CV Match:* Keselarasan skill, pengalaman, dan bukti konkret.
   - *Target Role Alignment:* Kesesuaian posisi dengan target karier pengguna.
   - *Market & Compensation:* Estimasi relevansi kompensasi terhadap pasar.
   - *Cultural & Growth Signals:* Stabilitas perusahaan, gaya kerja, dan peluang berkembang.
   - *Red Flags & Blockers:* Syarat mutlak yang tidak terpenuhi (misal: work authorization/sponsor visa, kualifikasi wajib yang tidak dapat dinegosiasikan).
2. **Score-to-Action Guidance:**
   - `4.5 - 5.0 (Strong Apply)`: Kecocokan tinggi dengan bukti kuat di profil.
   - `4.0 - 4.4 (Apply)`: Posisi yang direkomendasikan untuk dilamar.
   - `3.0 - 3.9 (Consider / Maybe)`: Perlu peninjauan gap sebelum memutuskan melamar.
   - `< 3.0 (Skip)`: AI merekomendasikan untuk melewati lowongan ini guna menghemat waktu pelamar.
3. **Evidence Confidence Tiering:** Output evaluasi wajib menyertakan status confidence berbasis bukti dokumen (`HIGH`, `MEDIUM`, `LOW`) agar pengguna memahami keandalan hasil analisis.

## 14. Credits, subscription, dan payment

- Credit ledger bersifat append-only secara konseptual.
- Setiap pemakaian AI memiliki usage record dan referensi ledger.
- Gunakan idempotency key untuk mencegah charge ganda.
- Tetapkan aturan reserve, consume, dan refund.
- Harga, kuota, dan fitur plan dikonfigurasi backend, bukan hardcoded di controller.
- Status pembayaran berubah berdasarkan verifikasi server-side provider.
- Verifikasi signature webhook dan buat webhook handler idempotent.
- Redirect sukses browser bukan bukti pembayaran.
- Jangan menyimpan data kartu.
- Audit perubahan plan, saldo, refund, dan manual adjustment admin.

## 15. Logging dan observability

Setiap request penting memiliki `requestId`/correlation ID. Gunakan structured logging.

```json
{
  "level": "info",
  "message": "resume.created",
  "requestId": "req_123",
  "userId": "user_456",
  "module": "resumes",
  "durationMs": 42
}
```

Jangan memasukkan CV text, password, bearer token, API key, atau data pribadi yang tidak dibutuhkan.

Pantau request count, latency, error rate, database query latency, queue depth/retry, AI latency/token/cost, payment webhook failures, credit mismatch, dan storage failures. Sediakan health/readiness endpoint yang tidak membocorkan detail infrastruktur.

## 16. Testing standard

Gunakan tiga tingkat test:

1. **Unit:** business logic secara terisolasi, seperti credit calculation, subscription rules, ownership policy, dan state transition.
2. **Integration:** interaksi database, queue, storage adapter, dan provider adapter.
3. **E2E:** alur HTTP dari sudut pandang pengguna.

Skenario wajib:
- register → verify → login;
- membuat dan membaca resume;
- user A tidak dapat membaca resume user B;
- analisis CV hanya menagih kredit sekali;
- retry job tidak menagih dua kali;
- webhook duplikat tidak mengaktifkan subscription dua kali.

Aturan:
- Test deterministik; CI tidak bergantung pada AI provider sungguhan.
- Gunakan fake provider untuk unit test.
- Sediakan integration test dengan test database.
- Setiap bug yang diperbaiki memiliki regression test.
- Jangan mengejar 100% coverage secara buta; prioritaskan auth, billing, credits, dan ownership.
- Jangan menonaktifkan test agar pipeline hijau tanpa issue dan persetujuan.

## 17. Git workflow dan code review

Branch convention:

```text
main
develop
feature/FC-123-resume-editor
fix/FC-145-credit-race-condition
hotfix/FC-201-payment-webhook
chore/FC-220-upgrade-dependencies
```

Gunakan Conventional Commits:

```text
feat(resumes): add resume creation endpoint
fix(credits): prevent duplicate credit deduction
test(auth): cover refresh token rotation
refactor(ai): extract provider adapter
docs(api): update resume endpoint contract
chore(deps): update nest dependencies
```

Setiap Pull Request wajib memiliki ringkasan, issue/ticket, test, migration bila ada, pembaruan OpenAPI bila kontrak berubah, dan bukti pipeline lulus. Perubahan normal minimal satu reviewer. Perubahan auth, billing, dan security harus ditinjau engineer yang memahami domain tersebut.

Reviewer menilai correctness, security, maintainability, testability, query efficiency, dan backward compatibility—bukan format saja.

## 18. CI/CD dan environment

Environment minimal: `local`, `test`, `staging`, `production`.

Pipeline PR:
1. install dari lockfile;
2. lint;
3. format check;
4. typecheck;
5. unit test;
6. integration/e2e test yang relevan;
7. build;
8. dependency/security scan.

Deployment:
- staging menerima build yang lolos pipeline;
- production menggunakan artifact immutable yang tervalidasi;
- migration dijalankan terkontrol;
- siapkan rollback aplikasi dan migration strategy kompatibel;
- gunakan feature flag untuk perubahan berisiko;
- jangan menjalankan seed development di production.

## 19. Environment variables

Contoh `.env.example`:

```dotenv
NODE_ENV=development
PORT=3000
API_PREFIX=api/v1
APP_URL=http://localhost:3000
WEB_URL=http://localhost:3001

DATABASE_URL=postgresql://user:password@localhost:5432/freshcareer
REDIS_URL=redis://localhost:6379

AUTH_ACCESS_TOKEN_SECRET=replace_me
AUTH_REFRESH_TOKEN_SECRET=replace_me

AI_PROVIDER=replace_me
AI_API_KEY=replace_me
AI_DEFAULT_MODEL=replace_me

OBJECT_STORAGE_ENDPOINT=replace_me
OBJECT_STORAGE_BUCKET=replace_me
OBJECT_STORAGE_ACCESS_KEY=replace_me
OBJECT_STORAGE_SECRET_KEY=replace_me

PAYMENT_PROVIDER=replace_me
PAYMENT_API_KEY=replace_me
PAYMENT_WEBHOOK_SECRET=replace_me
```

Nama di atas contoh. Implementasi wajib memvalidasi konfigurasi dan menggunakan secret manager di production. Jangan gunakan nilai contoh sebagai secret nyata.

## 20. Bootstrap aplikasi — contoh baseline

```ts
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api/v1');

  app.enableCors({
    origin: process.env.WEB_URL,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
    }),
  );

  app.enableShutdownHooks();

  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();
```

Production perlu CORS allowlist tervalidasi, security headers, rate limiting, structured logging, exception filter, OpenAPI policy, dan graceful shutdown.

## 21. Anti-pattern

| Anti-pattern | Pengganti |
|---|---|
| Business logic di controller | Application service |
| `CommonModule` raksasa | Shared infrastructure kecil |
| `any` di mana-mana | `unknown`, DTO, domain type |
| Query Prisma di controller | Service/repository |
| `forwardRef()` berantai | Perbaiki dependency direction |
| Secret hardcoded | Secret manager/env |
| Client menentukan `userId`/role | Principal terautentikasi |
| ORM model mentah sebagai response | Response DTO/mapper |
| Retry tanpa idempotency | Idempotency key |
| AI call tanpa timeout | Timeout/queue |
| Catch lalu abaikan error | Log aman dan propagate |
| Migration manual production | Versioned migration |
| Test menggunakan AI live | Fake provider |

## 22. Definition of Done

- [ ] Acceptance criteria dipahami.
- [ ] Domain/module dan ownership boundary jelas.
- [ ] DTO dan validasi input tersedia.
- [ ] Authorization dan ownership check diuji.
- [ ] Business logic berada di layer yang tepat.
- [ ] Error handling dan response contract konsisten.
- [ ] Migration dan index ditambahkan bila perlu.
- [ ] Transaksi/idempotency dipertimbangkan.
- [ ] Unit/integration/e2e test relevan lulus.
- [ ] OpenAPI dan dokumentasi diperbarui.
- [ ] Log tidak membocorkan data sensitif.
- [ ] Lint, typecheck, test, dan build lulus.
- [ ] Perubahan direview.
- [ ] Deployment dan rollback dipertimbangkan.

## 23. Urutan implementasi

### Sprint 0 — Repository foundation
NestJS bootstrap, TypeScript strict, ESLint/Prettier, config validation, Prisma/PostgreSQL, global validation, exception response, OpenAPI, health endpoint, CI, dan Docker local.

### Sprint 1 — Identity and access
Users/Auth, register/login/logout, verification/reset, role/permission baseline, rate limit, dan auth E2E tests.

### Sprint 2 — Career Profile and Resume
Career Profile, Resume CRUD/sections, ownership policy, migrations, dan integration tests.

### Sprint 3 — AI foundation
Provider adapter, prompt versioning, usage tracking, queue/worker, CV parsing/analysis, timeout/retry/error flow.

### Sprint 4 — Job tools and credits
Job Analysis, Cover Letter, credit account/ledger, idempotent usage, race-condition/retry tests.

### Sprint 5 — Billing and production hardening
Plan/subscription, payment webhook, admin tools, observability, security review, backup/restore test, dan staging acceptance.

Timeline final harus dihitung oleh tim berdasarkan jumlah engineer, provider, integrasi frontend, dan kebutuhan compliance.

## 24. Bootstrap repository

Contoh titik awal:

```bash
nest new freshcareer-api --package-manager pnpm
cd freshcareer-api

# Contoh dependency awal; periksa kompatibilitas versi
pnpm add @nestjs/config class-validator class-transformer
pnpm add @nestjs/swagger
pnpm add prisma @prisma/client

# Tooling
pnpm add -D prettier eslint
```

Ini hanya titik awal. Tambahkan auth, queue, storage, logger, rate limit, dan payment SDK setelah keputusan teknis disepakati. Commit `pnpm-lock.yaml`.

## 25. Keputusan teknis yang harus dikunci (ADR)

Sebelum implementasi penuh, Product Owner dan Tech Lead harus menyepakati:

1. Prisma atau ORM lain.
2. JWT refresh rotation atau session cookie.
3. Express atau Fastify adapter.
4. AI provider utama dan fallback.
5. Queue engine dan worker deployment.
6. Object storage dan file scanning.
7. Payment gateway.
8. Logging/monitoring provider.
9. Retention, export, dan deletion data.
10. Availability target, backup RPO/RTO, dan strategi scaling.

Catat keputusan dalam Architecture Decision Record (ADR).

### Template ADR

```md
# ADR-0001: [Judul Keputusan]

- Status: Proposed | Accepted | Superseded
- Tanggal: YYYY-MM-DD
- Pemilik: [Nama/Tim]

## Context
Masalah dan konteks keputusan.

## Decision
Keputusan yang dipilih.

## Alternatives
Alternatif yang dipertimbangkan.

## Consequences
Trade-off, risiko, dan konsekuensi operasional.

## Review trigger
Kondisi untuk meninjau keputusan.
```

### Template Pull Request

```md
## Ringkasan
Jelaskan perubahan dan alasan.

## Perubahan
- [ ] API / contract
- [ ] Database / migration
- [ ] Background job
- [ ] Security / permission
- [ ] Documentation

## Testing
Jelaskan test dan hasilnya.

## Risiko dan rollback
Jelaskan risiko deployment dan rollback.

## Checklist
- [ ] Lint dan typecheck lulus
- [ ] Test lulus
- [ ] Tidak ada secret/data sensitif di log
- [ ] OpenAPI/docs diperbarui
- [ ] Migration aman dan reproducible
```

## 26. Referensi

1. NestJS Documentation — https://docs.nestjs.com/
2. NestJS Modules — https://docs.nestjs.com/modules
3. NestJS Validation — https://docs.nestjs.com/techniques/validation
4. NestJS Testing — https://docs.nestjs.com/fundamentals/testing
5. NestJS Database — https://docs.nestjs.com/techniques/database
6. NestJS Authentication — https://docs.nestjs.com/security/authentication
7. NestJS Authorization — https://docs.nestjs.com/security/authorization
8. Microsoft TypeScript Coding Guidelines — https://github.com/microsoft/TypeScript/wiki/Coding-guidelines
9. Airbnb JavaScript Style Guide — https://github.com/airbnb/javascript
10. Airbnb Engineering — https://airbnb.tech/opensource/javascript-style-guide/
11. OWASP Application Security Verification Standard — https://owasp.org/www-project-application-security-verification-standard/
12. OWASP Cheat Sheet Series — https://cheatsheetseries.owasp.org/
13. CareerOps (Open-source AI Job Search Agent) — https://github.com/career-ops-hq/career-ops (Lisensi MIT; referensi domain logic untuk ATS evaluation framework, anti-fabrication prompt architecture, story provenance, dan evidence-based job matching)

Dokumentasi framework dan package dapat berubah. Tech Lead wajib memeriksa ulang dokumentasi serta kompatibilitas dependency saat project dibuat.

---

**Akhir dokumen — FreshCareer NestJS Development Guide v1.0**
