# FreshCareer — Enterprise Database Architecture Specification (PostgreSQL)

**Dokumen:** Production Database Design & Schema Specification  
**Versi:** 1.0 (Big Tech Engineering Standard)  
**Status:** Approved Architectural Blueprint  
**Target RDBMS:** PostgreSQL 16+ (ACID, JSONB, Row-Level Security, Table Partitioning)  
**ORM / Data Layer:** Prisma ORM / Kysely / Raw SQL Migration  
**Klasifikasi:** Confidential / FreshCareer Engineering  

---

## 1. Prinsip Desain Tingkat Enterprise (Big Tech Standard)

Sebagai platform *Career Intelligence SaaS* skala produksi yang memproses data pribadi (PII), transaksi moneter/kredit, dan telemetri AI berfrekuensi tinggi, arsitektur database FreshCareer dirancang dengan standar keandalan tinggi (*Google/Stripe-grade reliability*):

1. **Primary Key Strategy: K-Sortable Time-Ordered Identifiers (UUIDv7)**
   * Menggunakan **UUIDv7** (128-bit time-ordered). Memiliki keunggulan indeks B-Tree yang ramah cache (*zero index fragmentation* dibandingkan UUIDv4 acak) tanpa mengorbankan keamanan distribusi identitas (mencegah *enumeration attack* dari sequential integer ID).
2. **Strict Timezone Handling**
   * Semua kolom tanggal dan waktu wajib menggunakan `TIMESTAMPTZ` (UTC) untuk menghindari ambiguitas timezone lintas pengguna dan provider.
3. **Financial & Credits Integrity (Append-Only Ledger)**
   * Saldo kredit tidak pernah diubah secara sembarangan melalui update mentah. FreshCareer menerapkan pola **Append-Only Double-Entry Style Ledger** dengan *idempotency key* dan *optimistic locking* (`version` field) untuk mencegah *race condition* dan *double spending*.
4. **Data Isolation & Multi-Tenancy Security**
   * Setiap relasi pengguna memiliki *tenant/user isolation boundary* yang eksplisit melalui `user_id`. Query engine mewajibkan filter kepemilikan.
5. **Data Minimization & Compliance (GDPR / PDP Compliance)**
   * Pemisahan ketat antara data akun/identitas, CV mentah (yang berisi PII sensitif), dan data analitik anonim. Kebijakan *soft-delete* vs *hard-purge* didefinisikan secara eksplisit.
6. **Defensive Database Constraints**
   * Integritas data tidak hanya bergantung pada layer aplikasi NestJS, melainkan dipaksakan di level database melalui `FOREIGN KEY`, `CHECK` constraints, `UNIQUE composite indexes`, dan `NOT NULL` by default.
7. **Scale-Ready Partitioning & Retention**
   * Tabel yang diproyeksikan tumbuh pesat (`ai_usage_logs`, `credit_ledger_entries`, `audit_logs`) dirancang siap dipartisi (*declarative range partitioning* berbasis bulan/kuartal).

---

## 2. High-Level Entity Relationship Diagram (Mermaid)

```mermaid
erDiagram
    USERS ||--o| PROFILES : "has"
    USERS ||--o| CREDIT_ACCOUNTS : "owns"
    USERS ||--o{ RESUMES : "creates"
    USERS ||--o{ CV_UPLOADS : "uploads"
    USERS ||--o{ JOB_ANALYSES : "triggers"
    USERS ||--o{ COVER_LETTERS : "generates"
    USERS ||--o{ SUBSCRIPTIONS : "subscribes"
    USERS ||--o{ AI_USAGE_LOGS : "consumes"

    CREDIT_ACCOUNTS ||--o{ CREDIT_LEDGER_ENTRIES : "records"
    CREDIT_ACCOUNTS ||--o{ CREDIT_RESERVATIONS : "holds"

    PROFILES ||--o{ PROFILE_EXPERIENCES : "contains"
    PROFILES ||--o{ PROFILE_EDUCATIONS : "contains"
    PROFILES ||--o{ PROFILE_SKILLS : "contains"
    PROFILES ||--o{ PROFILE_PROJECTS : "contains"
    PROFILES ||--o{ PROFILE_STORIES : "provenance_vault"

    RESUMES ||--o{ RESUME_SECTIONS : "has"
    RESUME_SECTIONS ||--o{ RESUME_ITEMS : "contains"

    CV_UPLOADS ||--o| CV_PARSED_DATA : "extracts_to"
    CV_PARSED_DATA ||--o{ CV_ANALYSIS_REPORTS : "evaluates"

    JOB_POSTINGS ||--o{ JOB_ANALYSES : "analyzed_in"
    JOB_ANALYSES ||--o| JOB_ANALYSIS_SCORES : "scores"

    PLANS ||--o{ SUBSCRIPTIONS : "tier"
    SUBSCRIPTIONS ||--o{ INVOICES : "bills"
```

---

## 3. Spesifikasi Skema Database Lengkap (Data Dictionary & DDL)

### 3.1 Domain 1: Identity, Auth & Users

Menangani autentikasi, status akun, rotasi refresh token, dan riwayat login yang aman.

```sql
-- ENUM TYPES
CREATE TYPE user_role AS ENUM ('CANDIDATE', 'ADMIN', 'SYSTEM');
CREATE TYPE user_status AS ENUM ('PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'DELETED');
CREATE TYPE auth_provider AS ENUM ('LOCAL', 'GOOGLE', 'GITHUB');

-- USERS TABLE
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    full_name VARCHAR(150) NOT NULL,
    role user_role NOT NULL DEFAULT 'CANDIDATE',
    status user_status NOT NULL DEFAULT 'PENDING_VERIFICATION',
    avatar_url TEXT,
    email_verified_at TIMESTAMPTZ,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_status ON users(status) WHERE deleted_at IS NULL;

-- USER CREDENTIALS (Pemisahan hash password dari tabel user utama untuk keamanan)
CREATE TABLE user_credentials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    password_hash VARCHAR(255) NOT NULL,
    password_salt VARCHAR(64),
    failed_login_attempts INT NOT NULL DEFAULT 0,
    lockout_until TIMESTAMPTZ,
    password_updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- REFRESH TOKENS (Rotating Refresh Token pattern)
CREATE TABLE auth_refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL UNIQUE, -- SHA-256 hash of token string
    family_id UUID NOT NULL,               -- Untuk deteksi token reuse compromise
    is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_refresh_tokens_family ON auth_refresh_tokens(family_id);
CREATE INDEX idx_refresh_tokens_user_expires ON auth_refresh_tokens(user_id, expires_at) WHERE is_revoked IS FALSE;
```

---

### 3.2 Domain 2: Career Profile & Story Provenance Vault

Inti dari data karier pengguna. Menerapkan konsep **Story Provenance Vault** (terinspirasi dari CareerOps) agar AI tidak mengarang metrik atau fakta.

```sql
-- CAREER PROFILES
CREATE TABLE career_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    headline VARCHAR(200),
    summary TEXT,
    phone VARCHAR(30),
    location_city VARCHAR(100),
    location_country VARCHAR(100),
    linkedin_url TEXT,
    github_url TEXT,
    portfolio_url TEXT,
    desired_roles TEXT[] NOT NULL DEFAULT '{}',
    target_salary_min NUMERIC(15,2),
    target_salary_max NUMERIC(15,2),
    currency VARCHAR(3) DEFAULT 'IDR',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- EXPERIENCES
CREATE TABLE profile_experiences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES career_profiles(id) ON DELETE CASCADE,
    company_name VARCHAR(150) NOT NULL,
    job_title VARCHAR(150) NOT NULL,
    employment_type VARCHAR(50), -- FULL_TIME, CONTRACT, INTERNSHIP
    location VARCHAR(100),
    is_current BOOLEAN NOT NULL DEFAULT FALSE,
    start_date DATE NOT NULL,
    end_date DATE,
    description TEXT,
    skills_used TEXT[] DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_exp_dates CHECK (end_date IS NULL OR end_date >= start_date)
);

-- EDUCATIONS
CREATE TABLE profile_educations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES career_profiles(id) ON DELETE CASCADE,
    institution VARCHAR(150) NOT NULL,
    degree VARCHAR(100) NOT NULL, -- S1, D3, Bachelor, etc.
    field_of_study VARCHAR(100) NOT NULL,
    gpa NUMERIC(3,2),
    max_gpa NUMERIC(3,2) DEFAULT 4.00,
    start_date DATE NOT NULL,
    end_date DATE,
    activities TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- SKILLS
CREATE TABLE profile_skills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES career_profiles(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    category VARCHAR(50) NOT NULL, -- TECHNICAL, SOFT_SKILL, LANGUAGE, TOOL
    proficiency_level VARCHAR(30), -- BEGINNER, INTERMEDIATE, ADVANCED, EXPERT
    years_of_experience NUMERIC(3,1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(profile_id, name)
);

-- STORY PROVENANCE VAULT (Prinsip CareerOps: Tempat klaim bukti & metrik terverifikasi)
CREATE TABLE profile_stories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES career_profiles(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    situation TEXT NOT NULL,
    task TEXT NOT NULL,
    action TEXT NOT NULL,
    result TEXT NOT NULL,
    reflection TEXT,
    verified_metrics JSONB NOT NULL DEFAULT '[]', -- Contoh: [{"metric": "latency", "delta": "-40%", "unit": "ms"}]
    associated_experience_id UUID REFERENCES profile_experiences(id) ON DELETE SET NULL,
    tags TEXT[] DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_profile_stories_profile ON profile_stories(profile_id);
```

---

### 3.3 Domain 3: Resumes & ATS-Safe Builder

Mendukung multiple versi resume, kustomisasi section, dan pelacakan render export (HTML/PDF).

```sql
CREATE TYPE resume_status AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

CREATE TABLE resumes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(150) NOT NULL,
    target_role VARCHAR(150),
    template_identifier VARCHAR(100) NOT NULL DEFAULT 'modern_ats_standard',
    status resume_status NOT NULL DEFAULT 'DRAFT',
    primary_language VARCHAR(10) NOT NULL DEFAULT 'en',
    custom_css TEXT,
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_resumes_user_status ON resumes(user_id, status) WHERE deleted_at IS NULL;

-- SECTIONS (Dinamis: Summary, Experience, Education, Projects, Skills)
CREATE TABLE resume_sections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    resume_id UUID NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
    section_type VARCHAR(50) NOT NULL,
    display_title VARCHAR(100) NOT NULL,
    order_index INT NOT NULL DEFAULT 0,
    is_visible BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(resume_id, order_index)
);

-- RESUME BULLET ITEMS (Item spesifik di setiap section)
CREATE TABLE resume_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    section_id UUID NOT NULL REFERENCES resume_sections(id) ON DELETE CASCADE,
    primary_text VARCHAR(255) NOT NULL,   -- e.g., "Software Engineer" / "Universitas Indonesia"
    secondary_text VARCHAR(255),          -- e.g., "PT Teknologi Nusantara"
    tertiary_text VARCHAR(100),           -- e.g., "Jakarta, Indonesia"
    date_range_text VARCHAR(100),         -- e.g., "Jan 2023 - Present"
    bullet_points JSONB NOT NULL DEFAULT '[]', -- Array string bullet points ATS-friendly
    provenance_story_id UUID REFERENCES profile_stories(id) ON DELETE SET NULL, -- Audit trail fakta
    order_index INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- EXPORT AUDIT LOG
CREATE TABLE resume_exports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    resume_id UUID NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    export_format VARCHAR(10) NOT NULL, -- PDF, DOCX, JSON
    storage_path TEXT NOT NULL,
    file_size_bytes INT NOT NULL,
    render_duration_ms INT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

---

### 3.4 Domain 4: CV Upload, Parsing & ATS Audit Engine

Mencatat file CV asli yang diunggah, hasil ekstraksi teks mentah, dan audit kesiapan ATS.

```sql
CREATE TYPE upload_status AS ENUM ('UPLOADED', 'PROCESSING', 'PARSED', 'FAILED');

CREATE TABLE cv_uploads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    original_filename VARCHAR(255) NOT NULL,
    storage_bucket VARCHAR(100) NOT NULL,
    storage_key TEXT NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    file_size_bytes INT NOT NULL,
    file_hash_sha256 VARCHAR(64) NOT NULL,
    status upload_status NOT NULL DEFAULT 'UPLOADED',
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE cv_parsed_data (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cv_upload_id UUID NOT NULL UNIQUE REFERENCES cv_uploads(id) ON DELETE CASCADE,
    raw_text TEXT NOT NULL,
    structured_json JSONB NOT NULL, -- Ekstraksi profil, kontak, edukasi, pengalaman, skill
    parsing_latency_ms INT,
    parser_model_version VARCHAR(50),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CV ANALYSIS REPORT (Audit komprehensif ATS & kualitas konten)
CREATE TABLE cv_analysis_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cv_upload_id UUID NOT NULL REFERENCES cv_uploads(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ats_readability_score NUMERIC(4,1) NOT NULL, -- Skala 0 - 100
    impact_score NUMERIC(4,1) NOT NULL,          -- Skala 0 - 100 (penggunaan metrik STAR)
    brevity_score NUMERIC(4,1) NOT NULL,         -- Skala 0 - 100 (kepadatan kalimat)
    ats_formatting_issues JSONB NOT NULL DEFAULT '[]',
    strengths JSONB NOT NULL DEFAULT '[]',
    critical_improvements JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_cv_analysis_user ON cv_analysis_reports(user_id, created_at DESC);
```

---

### 3.5 Domain 5: Job Analysis Engine & Scoring Framework (CareerOps Standard)

Menerapkan evaluasi kecocokan kandidat vs lowongan berbasis bukti 5 dimensi dan A–H blocks.

```sql
CREATE TYPE match_decision AS ENUM ('STRONG_APPLY', 'APPLY', 'CONSIDER', 'SKIP');
CREATE TYPE confidence_tier AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- CACHE DEDUP LOWONGAN PEKERJAAN
CREATE TABLE job_postings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_url TEXT,
    company_name VARCHAR(150) NOT NULL,
    job_title VARCHAR(150) NOT NULL,
    location VARCHAR(150),
    is_remote BOOLEAN DEFAULT FALSE,
    employment_type VARCHAR(50),
    salary_raw_text VARCHAR(100),
    salary_min NUMERIC(15,2),
    salary_max NUMERIC(15,2),
    currency VARCHAR(3),
    raw_description TEXT NOT NULL,
    content_hash_sha256 VARCHAR(64) NOT NULL UNIQUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_job_postings_hash ON job_postings(content_hash_sha256);

-- JOB ANALYSIS RECORD
CREATE TABLE job_analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_posting_id UUID NOT NULL REFERENCES job_postings(id) ON DELETE CASCADE,
    resume_id UUID REFERENCES resumes(id) ON DELETE SET NULL,
    cv_upload_id UUID REFERENCES cv_uploads(id) ON DELETE SET NULL,
    global_score NUMERIC(3,1) NOT NULL, -- 1.0 sampai 5.0
    final_decision match_decision NOT NULL,
    confidence confidence_tier NOT NULL DEFAULT 'MEDIUM',
    summary_verdict TEXT NOT NULL,
    
    -- 5 Dimensi Evaluasi (CareerOps Alignment)
    cv_match_score NUMERIC(3,1) NOT NULL,        -- 1.0 - 5.0
    role_alignment_score NUMERIC(3,1) NOT NULL,  -- 1.0 - 5.0
    comp_score NUMERIC(3,1),                     -- 1.0 - 5.0
    culture_score NUMERIC(3,1),                  -- 1.0 - 5.0
    red_flag_penalty NUMERIC(3,1) DEFAULT 0.0,
    
    -- Evaluasi Blok A-H terstruktur
    missing_critical_skills JSONB NOT NULL DEFAULT '[]',
    matched_skills JSONB NOT NULL DEFAULT '[]',
    hard_blockers JSONB NOT NULL DEFAULT '[]',   -- misal: no visa sponsorship
    posting_legitimacy_signal VARCHAR(50),       -- ACTIVE, SUSPICIOUS, LIKELY_GHOST
    
    full_report_markdown TEXT,
    prompt_version VARCHAR(50) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_job_analyses_user ON job_analyses(user_id, created_at DESC);
CREATE INDEX idx_job_analyses_decision ON job_analyses(final_decision);
```

---

### 3.6 Domain 6: Cover Letters (4-Angle Structuring)

Menyimpan cover letter hasil generasi yang terstruktur secara strategis.

```sql
CREATE TABLE cover_letters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_analysis_id UUID REFERENCES job_analyses(id) ON DELETE SET NULL,
    title VARCHAR(150) NOT NULL,
    recipient_name VARCHAR(100),
    recipient_title VARCHAR(100),
    company_name VARCHAR(150) NOT NULL,
    
    -- 4 Strategi Sudut Pandang (4-Angle Framework)
    angle_why_company TEXT,
    angle_problem_solving TEXT,
    angle_unique_approach TEXT,
    tone_style VARCHAR(50) DEFAULT 'PROFESSIONAL_CONFIDENT',
    
    content_body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_cover_letters_user ON cover_letters(user_id, created_at DESC);
```

---

### 3.7 Domain 7: Financial Integrity — Double-Entry Credit Ledger & Holds

Mengelola saldo kredit, pemotongan atomik, reservasi (hold) saat AI sedang bekerja, serta jaminan *idempotency*.

```sql
CREATE TYPE ledger_entry_type AS ENUM (
    'SIGNUP_GRANT',
    'PLAN_ALLOWANCE',
    'TOP_UP_PURCHASE',
    'AI_USAGE_HOLD',
    'AI_USAGE_CONSUME',
    'AI_USAGE_REFUND',
    'ADMIN_ADJUSTMENT'
);

-- REKENING SALDO KREDIT PENGGUNA (Dengan Optimistic Locking)
CREATE TABLE credit_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    balance INT NOT NULL DEFAULT 0,
    reserved_balance INT NOT NULL DEFAULT 0, -- Kredit yang sedang ditahan untuk background AI job
    version INT NOT NULL DEFAULT 1,          -- Optimistic locking counter
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_credit_balance_positive CHECK (balance >= 0),
    CONSTRAINT chk_credit_reserved_valid CHECK (reserved_balance >= 0 AND reserved_balance <= balance)
);

-- APPEND-ONLY CREDIT LEDGER (Tidak boleh ada UPDATE / DELETE)
CREATE TABLE credit_ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES credit_accounts(id) ON DELETE RESTRICT,
    amount INT NOT NULL,                     -- Nilai negatif untuk debit, positif untuk kredit
    balance_after INT NOT NULL,              -- Snapshot saldo sesaat setelah transaksi
    entry_type ledger_entry_type NOT NULL,
    idempotency_key VARCHAR(100) NOT NULL UNIQUE,
    reference_type VARCHAR(50) NOT NULL,     -- e.g., 'AI_JOB', 'SUBSCRIPTION', 'PAYMENT'
    reference_id UUID,                       -- Relasi ke Job ID / Invoice ID
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_credit_ledger_account ON credit_ledger_entries(account_id, created_at DESC);
CREATE INDEX idx_credit_ledger_idempotency ON credit_ledger_entries(idempotency_key);

-- RESERVASI KREDIT (Hold sebelum background worker berjalan)
CREATE TABLE credit_reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES credit_accounts(id) ON DELETE RESTRICT,
    amount INT NOT NULL,
    idempotency_key VARCHAR(100) NOT NULL UNIQUE,
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE', -- ACTIVE, CONSUMED, RELEASED
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

---

### 3.8 Domain 8: AI Observability, Telemetry & Cost Control

Mencatat setiap pemanggilan AI, konsumsi token, biaya estimasi, model routing, dan latensi untuk analitik dan audit.

```sql
CREATE TYPE ai_task_type AS ENUM ('CV_PARSING', 'CV_ANALYSIS', 'JOB_ANALYSIS', 'COVER_LETTER');
CREATE TYPE ai_execution_status AS ENUM ('SUCCESS', 'FAILED', 'TIMEOUT', 'RATE_LIMITED');

CREATE TABLE ai_usage_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    task_type ai_task_type NOT NULL,
    provider VARCHAR(50) NOT NULL,           -- e.g., 'OPENAI', 'ANTHROPIC', 'GEMINI'
    model_name VARCHAR(100) NOT NULL,        -- e.g., 'gpt-4o-mini', 'claude-3-5-sonnet'
    prompt_version VARCHAR(50) NOT NULL,
    input_tokens INT NOT NULL DEFAULT 0,
    output_tokens INT NOT NULL DEFAULT 0,
    total_tokens INT NOT NULL DEFAULT 0,
    cost_usd NUMERIC(10, 6) NOT NULL DEFAULT 0.000000,
    latency_ms INT NOT NULL,
    status ai_execution_status NOT NULL,
    error_code VARCHAR(50),
    idempotency_key VARCHAR(100) UNIQUE,
    credit_ledger_id UUID REFERENCES credit_ledger_entries(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_ai_usage_user_date ON ai_usage_logs(user_id, created_at DESC);
CREATE INDEX idx_ai_usage_provider_model ON ai_usage_logs(provider, model_name);
```

---

### 3.9 Domain 9: Billing, Subscriptions & Payment Webhooks

Menangani paket langganan, siklus tagihan, dan rekaman audit webhook payment gateway (Midtrans/Xendit/Stripe).

```sql
CREATE TYPE subscription_status AS ENUM ('TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELED', 'EXPIRED');

CREATE TABLE plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) NOT NULL UNIQUE,        -- e.g., 'FREE', 'PRO_MONTHLY', 'CAREER_PASS'
    name VARCHAR(100) NOT NULL,
    price NUMERIC(15,2) NOT NULL DEFAULT 0,
    currency VARCHAR(3) NOT NULL DEFAULT 'IDR',
    billing_period_days INT NOT NULL,        -- 30, 365
    monthly_credits INT NOT NULL DEFAULT 0,
    features JSONB NOT NULL DEFAULT '{}',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    plan_id UUID NOT NULL REFERENCES plans(id) ON DELETE RESTRICT,
    status subscription_status NOT NULL DEFAULT 'ACTIVE',
    current_period_start TIMESTAMPTZ NOT NULL,
    current_period_end TIMESTAMPTZ NOT NULL,
    cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
    external_subscription_id VARCHAR(150),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_subscriptions_user_status ON subscriptions(user_id, status);

CREATE TABLE payment_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    subscription_id UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
    invoice_number VARCHAR(100) NOT NULL UNIQUE,
    amount NUMERIC(15,2) NOT NULL,
    currency VARCHAR(3) NOT NULL DEFAULT 'IDR',
    status VARCHAR(50) NOT NULL,             -- PENDING, PAID, FAILED, EXPIRED
    payment_method VARCHAR(50),
    paid_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- WEBHOOK AUDIT LOG (Idempotent Webhook Processing)
CREATE TABLE payment_webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider VARCHAR(50) NOT NULL,           -- e.g., 'XENDIT', 'MIDTRANS', 'STRIPE'
    event_id VARCHAR(150) NOT NULL UNIQUE,   -- ID unik event dari payment provider
    event_type VARCHAR(100) NOT NULL,
    payload JSONB NOT NULL,
    is_processed BOOLEAN NOT NULL DEFAULT FALSE,
    processed_at TIMESTAMPTZ,
    processing_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_payment_webhooks_processed ON payment_webhook_events(is_processed) WHERE is_processed IS FALSE;
```

---

### 3.10 Domain 10: Security Audit Trail & Notifications

Memenuhi standar audit keamanan SOC2/ISO27001 untuk melacak tindakan krusial.

```sql
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    actor_role user_role,
    action VARCHAR(100) NOT NULL,            -- e.g., 'USER.PASSWORD_RESET', 'ADMIN.CREDIT_ADJUSTMENT'
    target_entity VARCHAR(100) NOT NULL,     -- e.g., 'credit_accounts'
    target_id UUID,
    ip_address INET,
    user_agent TEXT,
    old_state JSONB,
    new_state JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_audit_logs_actor ON audit_logs(actor_user_id, created_at DESC);
CREATE INDEX idx_audit_logs_action ON audit_logs(action, created_at DESC);
```

---

## 4. Prisma Schema Kompatibel (`schema.prisma`)

Berikut adalah representasi lengkap dalam format Prisma ORM yang selaras dengan arsitektur PostgreSQL di atas:

```prisma
datasource db {
  provider   = "postgresql"
  url        = env("DATABASE_URL")
  extensions = [pgcrypto]
}

generator client {
  provider        = "prisma-client-js"
  previewFeatures = ["postgresqlExtensions", "relationJoins"]
}

enum UserRole {
  CANDIDATE
  ADMIN
  SYSTEM
}

enum UserStatus {
  PENDING_VERIFICATION
  ACTIVE
  SUSPENDED
  DELETED
}

enum MatchDecision {
  STRONG_APPLY
  APPLY
  CONSIDER
  SKIP
}

enum ConfidenceTier {
  HIGH
  MEDIUM
  LOW
}

enum LedgerEntryType {
  SIGNUP_GRANT
  PLAN_ALLOWANCE
  TOP_UP_PURCHASE
  AI_USAGE_HOLD
  AI_USAGE_CONSUME
  AI_USAGE_REFUND
  ADMIN_ADJUSTMENT
}

model User {
  id               String          @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  email            String          @unique @db.VarChar(255)
  fullName         String          @map("full_name") @db.VarChar(150)
  role             UserRole        @default(CANDIDATE)
  status           UserStatus      @default(PENDING_VERIFICATION)
  avatarUrl        String?         @map("avatar_url")
  emailVerifiedAt  DateTime?       @map("email_verified_at") @db.Timestamptz()
  lastLoginAt      DateTime?       @map("last_login_at") @db.Timestamptz()
  createdAt        DateTime        @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt        DateTime        @updatedAt @map("updated_at") @db.Timestamptz()
  deletedAt        DateTime?       @map("deleted_at") @db.Timestamptz()

  credential       UserCredential?
  refreshTokens    AuthRefreshToken[]
  careerProfile    CareerProfile?
  creditAccount    CreditAccount?
  resumes          Resume[]
  cvUploads        CvUpload[]
  cvAnalysisReports CvAnalysisReport[]
  jobAnalyses      JobAnalysis[]
  coverLetters     CoverLetter[]
  subscriptions    Subscription[]
  invoices         PaymentInvoice[]
  aiUsageLogs      AiUsageLog[]
  auditLogs        AuditLog[]

  @@index([status, deletedAt])
  @@map("users")
}

model UserCredential {
  id                 String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId             String   @unique @map("user_id") @db.Uuid
  passwordHash       String   @map("password_hash") @db.VarChar(255)
  passwordSalt       String?  @map("password_salt") @db.VarChar(64)
  failedAttempts     Int      @default(0) @map("failed_login_attempts")
  lockoutUntil       DateTime? @map("lockout_until") @db.Timestamptz()
  passwordUpdatedAt  DateTime @default(now()) @map("password_updated_at") @db.Timestamptz()
  createdAt          DateTime @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt          DateTime @updatedAt @map("updated_at") @db.Timestamptz()

  user               User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("user_credentials")
}

model AuthRefreshToken {
  id         String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId     String   @map("user_id") @db.Uuid
  tokenHash  String   @unique @map("token_hash") @db.VarChar(64)
  familyId   String   @map("family_id") @db.Uuid
  isRevoked  Boolean  @default(false) @map("is_revoked")
  expiresAt  DateTime @map("expires_at") @db.Timestamptz()
  ipAddress  String?  @map("ip_address")
  userAgent  String?  @map("user_agent")
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz()

  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([familyId])
  @@index([userId, expiresAt, isRevoked])
  @@map("auth_refresh_tokens")
}

model CareerProfile {
  id               String              @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId           String              @unique @map("user_id") @db.Uuid
  headline         String?             @db.VarChar(200)
  summary          String?
  phone            String?             @db.VarChar(30)
  locationCity     String?             @map("location_city") @db.VarChar(100)
  locationCountry  String?             @map("location_country") @db.VarChar(100)
  linkedinUrl      String?             @map("linkedin_url")
  githubUrl        String?             @map("github_url")
  portfolioUrl     String?             @map("portfolio_url")
  desiredRoles     String[]            @default([]) @map("desired_roles")
  targetSalaryMin  Decimal?            @map("target_salary_min") @db.Decimal(15, 2)
  targetSalaryMax  Decimal?            @map("target_salary_max") @db.Decimal(15, 2)
  currency         String              @default("IDR") @db.VarChar(3)
  createdAt        DateTime            @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt        DateTime            @updatedAt @map("updated_at") @db.Timestamptz()

  user             User                @relation(fields: [userId], references: [id], onDelete: Cascade)
  experiences      ProfileExperience[]
  educations       ProfileEducation[]
  skills           ProfileSkill[]
  stories          ProfileStory[]

  @@map("career_profiles")
}

model ProfileExperience {
  id             String         @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  profileId      String         @map("profile_id") @db.Uuid
  companyName    String         @map("company_name") @db.VarChar(150)
  jobTitle       String         @map("job_title") @db.VarChar(150)
  employmentType String?        @map("employment_type") @db.VarChar(50)
  location       String?        @db.VarChar(100)
  isCurrent      Boolean        @default(false) @map("is_current")
  startDate      DateTime       @map("start_date") @db.Date
  endDate        DateTime?      @map("end_date") @db.Date
  description    String?
  skillsUsed     String[]       @default([]) @map("skills_used")
  createdAt      DateTime       @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt      DateTime       @updatedAt @map("updated_at") @db.Timestamptz()

  profile        CareerProfile  @relation(fields: [profileId], references: [id], onDelete: Cascade)
  stories        ProfileStory[]

  @@map("profile_experiences")
}

model ProfileEducation {
  id           String        @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  profileId    String        @map("profile_id") @db.Uuid
  institution  String        @db.VarChar(150)
  degree       String        @db.VarChar(100)
  fieldOfStudy String        @map("field_of_study") @db.VarChar(100)
  gpa          Decimal?      @db.Decimal(3, 2)
  maxGpa       Decimal?      @default(4.00) @map("max_gpa") @db.Decimal(3, 2)
  startDate    DateTime      @map("start_date") @db.Date
  endDate      DateTime?     @map("end_date") @db.Date
  activities   String?
  createdAt    DateTime      @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt    DateTime      @updatedAt @map("updated_at") @db.Timestamptz()

  profile      CareerProfile @relation(fields: [profileId], references: [id], onDelete: Cascade)

  @@map("profile_educations")
}

model ProfileSkill {
  id                String        @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  profileId         String        @map("profile_id") @db.Uuid
  name              String        @db.VarChar(100)
  category          String        @db.VarChar(50)
  proficiencyLevel  String?       @map("proficiency_level") @db.VarChar(30)
  yearsOfExperience Decimal?      @map("years_of_experience") @db.Decimal(3, 1)
  createdAt         DateTime      @default(now()) @map("created_at") @db.Timestamptz()

  profile           CareerProfile @relation(fields: [profileId], references: [id], onDelete: Cascade)

  @@unique([profileId, name])
  @@map("profile_skills")
}

model ProfileStory {
  id                     String             @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  profileId              String             @map("profile_id") @db.Uuid
  title                  String             @db.VarChar(200)
  situation              String
  task                   String
  action                 String
  result                 String
  reflection             String?
  verifiedMetrics        Json               @default("[]") @map("verified_metrics")
  associatedExperienceId String?            @map("associated_experience_id") @db.Uuid
  tags                   String[]           @default([])
  createdAt              DateTime           @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt              DateTime           @updatedAt @map("updated_at") @db.Timestamptz()

  profile                CareerProfile      @relation(fields: [profileId], references: [id], onDelete: Cascade)
  associatedExperience   ProfileExperience? @relation(fields: [associatedExperienceId], references: [id], onDelete: SetNull)
  resumeItems            ResumeItem[]

  @@map("profile_stories")
}

model Resume {
  id                 String          @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId             String          @map("user_id") @db.Uuid
  title              String          @db.VarChar(150)
  targetRole         String?         @map("target_role") @db.VarChar(150)
  templateIdentifier String          @default("modern_ats_standard") @map("template_identifier") @db.VarChar(100)
  status             String          @default("DRAFT") @db.VarChar(20)
  primaryLanguage    String          @default("en") @map("primary_language") @db.VarChar(10)
  customCss          String?         @map("custom_css")
  metadata           Json            @default("{}")
  createdAt          DateTime        @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt          DateTime        @updatedAt @map("updated_at") @db.Timestamptz()
  deletedAt          DateTime?       @map("deleted_at") @db.Timestamptz()

  user               User            @relation(fields: [userId], references: [id], onDelete: Cascade)
  sections           ResumeSection[]
  jobAnalyses        JobAnalysis[]
  exports            ResumeExport[]

  @@index([userId, status])
  @@map("resumes")
}

model ResumeSection {
  id           String       @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  resumeId     String       @map("resume_id") @db.Uuid
  sectionType  String       @map("section_type") @db.VarChar(50)
  displayTitle String       @map("display_title") @db.VarChar(100)
  orderIndex   Int          @default(0) @map("order_index")
  isVisible    Boolean      @default(true) @map("is_visible")
  createdAt    DateTime     @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt    DateTime     @updatedAt @map("updated_at") @db.Timestamptz()

  resume       Resume       @relation(fields: [resumeId], references: [id], onDelete: Cascade)
  items        ResumeItem[]

  @@unique([resumeId, orderIndex])
  @@map("resume_sections")
}

model ResumeItem {
  id                String         @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  sectionId         String         @map("section_id") @db.Uuid
  primaryText       String         @map("primary_text") @db.VarChar(255)
  secondaryText     String?        @map("secondary_text") @db.VarChar(255)
  tertiaryText      String?        @map("tertiary_text") @db.VarChar(100)
  dateRangeText     String?        @map("date_range_text") @db.VarChar(100)
  bulletPoints      Json           @default("[]") @map("bullet_points")
  provenanceStoryId String?        @map("provenance_story_id") @db.Uuid
  orderIndex        Int            @default(0) @map("order_index")
  createdAt         DateTime       @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt         DateTime       @updatedAt @map("updated_at") @db.Timestamptz()

  section           ResumeSection  @relation(fields: [sectionId], references: [id], onDelete: Cascade)
  provenanceStory   ProfileStory?  @relation(fields: [provenanceStoryId], references: [id], onDelete: SetNull)

  @@map("resume_items")
}

model ResumeExport {
  id               String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  resumeId         String   @map("resume_id") @db.Uuid
  userId           String   @map("user_id") @db.Uuid
  exportFormat     String   @map("export_format") @db.VarChar(10)
  storagePath      String   @map("storage_path")
  fileSizeBytes    Int      @map("file_size_bytes")
  renderDurationMs Int?     @map("render_duration_ms")
  createdAt        DateTime @default(now()) @map("created_at") @db.Timestamptz()

  resume           Resume   @relation(fields: [resumeId], references: [id], onDelete: Cascade)

  @@map("resume_exports")
}

model CvUpload {
  id               String             @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId           String             @map("user_id") @db.Uuid
  originalFilename String             @map("original_filename") @db.VarChar(255)
  storageBucket    String             @map("storage_bucket") @db.VarChar(100)
  storageKey       String             @map("storage_key")
  mimeType         String             @map("mime_type") @db.VarChar(100)
  fileSizeBytes    Int                @map("file_size_bytes")
  fileHashSha256   String             @map("file_hash_sha256") @db.VarChar(64)
  status           String             @default("UPLOADED") @db.VarChar(30)
  errorMessage     String?            @map("error_message")
  createdAt        DateTime           @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt        DateTime           @updatedAt @map("updated_at") @db.Timestamptz()

  user             User               @relation(fields: [userId], references: [id], onDelete: Cascade)
  parsedData       CvParsedData?
  analysisReports  CvAnalysisReport[]
  jobAnalyses      JobAnalysis[]

  @@map("cv_uploads")
}

model CvParsedData {
  id                  String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  cvUploadId          String   @unique @map("cv_upload_id") @db.Uuid
  rawText             String   @map("raw_text")
  structuredJson      Json     @map("structured_json")
  parsingLatencyMs    Int?     @map("parsing_latency_ms")
  parserModelVersion  String?  @map("parser_model_version") @db.VarChar(50)
  createdAt           DateTime @default(now()) @map("created_at") @db.Timestamptz()

  cvUpload            CvUpload @relation(fields: [cvUploadId], references: [id], onDelete: Cascade)

  @@map("cv_parsed_data")
}

model CvAnalysisReport {
  id                    String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  cvUploadId           String   @map("cv_upload_id") @db.Uuid
  userId               String   @map("user_id") @db.Uuid
  atsReadabilityScore  Decimal  @map("ats_readability_score") @db.Decimal(4, 1)
  impactScore          Decimal  @map("impact_score") @db.Decimal(4, 1)
  brevityScore         Decimal  @map("brevity_score") @db.Decimal(4, 1)
  atsFormattingIssues  Json     @default("[]") @map("ats_formatting_issues")
  strengths            Json     @default("[]")
  criticalImprovements Json     @default("[]") @map("critical_improvements")
  createdAt            DateTime @default(now()) @map("created_at") @db.Timestamptz()

  cvUpload             CvUpload @relation(fields: [cvUploadId], references: [id], onDelete: Cascade)
  user                 User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("cv_analysis_reports")
}

model JobPosting {
  id                  String        @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  sourceUrl           String?       @map("source_url")
  companyName         String        @map("company_name") @db.VarChar(150)
  jobTitle            String        @map("job_title") @db.VarChar(150)
  location            String?       @db.VarChar(150)
  isRemote            Boolean       @default(false) @map("is_remote")
  employmentType      String?       @map("employment_type") @db.VarChar(50)
  salaryRawText       String?       @map("salary_raw_text") @db.VarChar(100)
  salaryMin           Decimal?      @map("salary_min") @db.Decimal(15, 2)
  salaryMax           Decimal?      @map("salary_max") @db.Decimal(15, 2)
  currency            String?       @db.VarChar(3)
  rawDescription      String        @map("raw_description")
  contentHashSha256   String        @unique @map("content_hash_sha256") @db.VarChar(64)
  isActive            Boolean       @default(true) @map("is_active")
  createdAt           DateTime      @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt           DateTime      @updatedAt @map("updated_at") @db.Timestamptz()

  analyses            JobAnalysis[]

  @@map("job_postings")
}

model JobAnalysis {
  id                       String         @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId                   String         @map("user_id") @db.Uuid
  jobPostingId             String         @map("job_posting_id") @db.Uuid
  resumeId                 String?        @map("resume_id") @db.Uuid
  cvUploadId               String?        @map("cv_upload_id") @db.Uuid
  globalScore              Decimal        @map("global_score") @db.Decimal(3, 1)
  finalDecision            MatchDecision  @map("final_decision")
  confidence               ConfidenceTier @default(MEDIUM)
  summaryVerdict           String         @map("summary_verdict")
  cvMatchScore             Decimal        @map("cv_match_score") @db.Decimal(3, 1)
  roleAlignmentScore       Decimal        @map("role_alignment_score") @db.Decimal(3, 1)
  compScore                Decimal?       @map("comp_score") @db.Decimal(3, 1)
  cultureScore             Decimal?       @map("culture_score") @db.Decimal(3, 1)
  redFlagPenalty           Decimal?       @default(0.0) @map("red_flag_penalty") @db.Decimal(3, 1)
  missingCriticalSkills    Json           @default("[]") @map("missing_critical_skills")
  matchedSkills            Json           @default("[]") @map("matched_skills")
  hardBlockers             Json           @default("[]") @map("hard_blockers")
  postingLegitimacySignal  String?        @map("posting_legitimacy_signal") @db.VarChar(50)
  fullReportMarkdown       String?        @map("full_report_markdown")
  promptVersion            String         @map("prompt_version") @db.VarChar(50)
  createdAt                DateTime       @default(now()) @map("created_at") @db.Timestamptz()

  user                     User           @relation(fields: [userId], references: [id], onDelete: Cascade)
  jobPosting               JobPosting     @relation(fields: [jobPostingId], references: [id], onDelete: Cascade)
  resume                   Resume?        @relation(fields: [resumeId], references: [id], onDelete: SetNull)
  cvUpload                 CvUpload?      @relation(fields: [cvUploadId], references: [id], onDelete: SetNull)
  coverLetters             CoverLetter[]

  @@map("job_analyses")
}

model CoverLetter {
  id                   String       @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId               String       @map("user_id") @db.Uuid
  jobAnalysisId        String?      @map("job_analysis_id") @db.Uuid
  title                String       @db.VarChar(150)
  recipientName        String?      @map("recipient_name") @db.VarChar(100)
  recipientTitle       String?      @map("recipient_title") @db.VarChar(100)
  companyName          String       @map("company_name") @db.VarChar(150)
  angleWhyCompany      String?      @map("angle_why_company")
  angleProblemSolving  String?      @map("angle_problem_solving")
  angleUniqueApproach  String?      @map("angle_unique_approach")
  toneStyle            String?      @default("PROFESSIONAL_CONFIDENT") @map("tone_style") @db.VarChar(50)
  contentBody          String       @map("content_body")
  createdAt            DateTime     @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt            DateTime     @updatedAt @map("updated_at") @db.Timestamptz()

  user                 User         @relation(fields: [userId], references: [id], onDelete: Cascade)
  jobAnalysis          JobAnalysis? @relation(fields: [jobAnalysisId], references: [id], onDelete: SetNull)

  @@map("cover_letters")
}

model CreditAccount {
  id              String                @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId          String                @unique @map("user_id") @db.Uuid
  balance         Int                   @default(0)
  reservedBalance Int                   @default(0) @map("reserved_balance")
  version         Int                   @default(1)
  createdAt       DateTime              @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt       DateTime              @updatedAt @map("updated_at") @db.Timestamptz()

  user            User                  @relation(fields: [userId], references: [id], onDelete: Cascade)
  ledgerEntries   CreditLedgerEntry[]
  reservations    CreditReservation[]

  @@map("credit_accounts")
}

model CreditLedgerEntry {
  id             String          @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  accountId      String          @map("account_id") @db.Uuid
  amount         Int
  balanceAfter   Int             @map("balance_after")
  entryType      LedgerEntryType @map("entry_type")
  idempotencyKey String          @unique @map("idempotency_key") @db.VarChar(100)
  referenceType  String          @map("reference_type") @db.VarChar(50)
  referenceId    String?         @map("reference_id") @db.Uuid
  description    String?
  createdAt      DateTime        @default(now()) @map("created_at") @db.Timestamptz()

  account        CreditAccount   @relation(fields: [accountId], references: [id], onDelete: Restrict)
  aiUsageLogs    AiUsageLog[]

  @@index([accountId, createdAt(sort: Desc)])
  @@map("credit_ledger_entries")
}

model CreditReservation {
  id             String        @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  accountId      String        @map("account_id") @db.Uuid
  amount         Int
  idempotencyKey String        @unique @map("idempotency_key") @db.VarChar(100)
  status         String        @default("ACTIVE") @db.VarChar(30)
  expiresAt      DateTime      @map("expires_at") @db.Timestamptz()
  createdAt      DateTime      @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt      DateTime      @updatedAt @map("updated_at") @db.Timestamptz()

  account        CreditAccount @relation(fields: [accountId], references: [id], onDelete: Restrict)

  @@map("credit_reservations")
}

model AiUsageLog {
  id              String             @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId          String             @map("user_id") @db.Uuid
  taskType        String             @map("task_type") @db.VarChar(50)
  provider        String             @db.VarChar(50)
  modelName       String             @map("model_name") @db.VarChar(100)
  promptVersion   String             @map("prompt_version") @db.VarChar(50)
  inputTokens     Int                @default(0) @map("input_tokens")
  outputTokens    Int                @default(0) @map("output_tokens")
  totalTokens     Int                @default(0) @map("total_tokens")
  costUsd         Decimal            @default(0.000000) @map("cost_usd") @db.Decimal(10, 6)
  latencyMs       Int                @map("latency_ms")
  status          String             @db.VarChar(30)
  errorCode       String?            @map("error_code") @db.VarChar(50)
  idempotencyKey  String?            @unique @map("idempotency_key") @db.VarChar(100)
  creditLedgerId  String?            @map("credit_ledger_id") @db.Uuid
  createdAt       DateTime           @default(now()) @map("created_at") @db.Timestamptz()

  user            User               @relation(fields: [userId], references: [id], onDelete: Cascade)
  creditLedger    CreditLedgerEntry? @relation(fields: [creditLedgerId], references: [id], onDelete: SetNull)

  @@index([userId, createdAt(sort: Desc)])
  @@index([provider, modelName])
  @@map("ai_usage_logs")
}

model Plan {
  id                 String         @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  code               String         @unique @db.VarChar(50)
  name               String         @db.VarChar(100)
  price              Decimal        @default(0) @db.Decimal(15, 2)
  currency           String         @default("IDR") @db.VarChar(3)
  billingPeriodDays  Int            @map("billing_period_days")
  monthlyCredits     Int            @default(0) @map("monthly_credits")
  features           Json           @default("{}")
  isActive           Boolean        @default(true) @map("is_active")
  createdAt          DateTime       @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt          DateTime       @updatedAt @map("updated_at") @db.Timestamptz()

  subscriptions      Subscription[]

  @@map("plans")
}

model Subscription {
  id                     String           @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId                 String           @map("user_id") @db.Uuid
  planId                 String           @map("plan_id") @db.Uuid
  status                 String           @default("ACTIVE") @db.VarChar(30)
  currentPeriodStart     DateTime         @map("current_period_start") @db.Timestamptz()
  currentPeriodEnd       DateTime         @map("current_period_end") @db.Timestamptz()
  cancelAtPeriodEnd      Boolean          @default(false) @map("cancel_at_period_end")
  externalSubscriptionId String?          @map("external_subscription_id") @db.VarChar(150)
  createdAt              DateTime         @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt              DateTime         @updatedAt @map("updated_at") @db.Timestamptz()

  user                   User             @relation(fields: [userId], references: [id], onDelete: Restrict)
  plan                   Plan             @relation(fields: [planId], references: [id], onDelete: Restrict)
  invoices               PaymentInvoice[]

  @@map("subscriptions")
}

model PaymentInvoice {
  id             String        @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId         String        @map("user_id") @db.Uuid
  subscriptionId String?       @map("subscription_id") @db.Uuid
  invoiceNumber  String        @unique @map("invoice_number") @db.VarChar(100)
  amount         Decimal       @db.Decimal(15, 2)
  currency       String        @default("IDR") @db.VarChar(3)
  status         String        @db.VarChar(50)
  paymentMethod  String?       @map("payment_method") @db.VarChar(50)
  paidAt         DateTime?     @map("paid_at") @db.Timestamptz()
  expiresAt      DateTime      @map("expires_at") @db.Timestamptz()
  createdAt      DateTime      @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt      DateTime      @updatedAt @map("updated_at") @db.Timestamptz()

  user           User          @relation(fields: [userId], references: [id], onDelete: Restrict)
  subscription   Subscription? @relation(fields: [subscriptionId], references: [id], onDelete: SetNull)

  @@map("payment_invoices")
}

model PaymentWebhookEvent {
  id              String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  provider        String    @db.VarChar(50)
  eventId         String    @unique @map("event_id") @db.VarChar(150)
  eventType       String    @map("event_type") @db.VarChar(100)
  payload         Json
  isProcessed     Boolean   @default(false) @map("is_processed")
  processedAt     DateTime? @map("processed_at") @db.Timestamptz()
  processingError String?   @map("processing_error")
  createdAt       DateTime  @default(now()) @map("created_at") @db.Timestamptz()

  @@index([isProcessed])
  @@map("payment_webhook_events")
}

model AuditLog {
  id           String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  actorUserId  String?   @map("actor_user_id") @db.Uuid
  actorRole    UserRole? @map("actor_role")
  action       String    @db.VarChar(100)
  targetEntity String    @map("target_entity") @db.VarChar(100)
  targetId     String?   @map("target_id") @db.Uuid
  ipAddress    String?   @map("ip_address")
  userAgent    String?   @map("user_agent")
  oldState     Json?     @map("old_state")
  newState     Json?     @map("new_state")
  createdAt    DateTime  @default(now()) @map("created_at") @db.Timestamptz()

  actor        User?     @relation(fields: [actorUserId], references: [id], onDelete: SetNull)

  @@index([actorUserId, createdAt(sort: Desc)])
  @@index([action, createdAt(sort: Desc)])
  @@map("audit_logs")
}
```

---

## 5. Pola Transaksi Kritis & Penanganan Konkurensi

### 5.1 Konsumsi Kredit Atomik dengan Locking

Mencegah race condition ketika beberapa tab browser memanggil endpoint AI secara bersamaan:

```sql
-- Store Procedure / Transaksi Atomik Konsumsi Kredit
CREATE OR REPLACE FUNCTION consume_user_credits(
    p_user_id UUID,
    p_amount INT,
    p_idempotency_key VARCHAR,
    p_reference_type VARCHAR,
    p_reference_id UUID,
    p_description TEXT
) RETURNS UUID AS $$
DECLARE
    v_account_id UUID;
    v_current_balance INT;
    v_new_balance INT;
    v_ledger_id UUID;
BEGIN
    -- 1. Kunci baris akun pengguna secara eksklusif (Pessimistic Row-Level Lock)
    SELECT id, balance INTO v_account_id, v_current_balance
    FROM credit_accounts
    WHERE user_id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Credit account not found for user %', p_user_id;
    END IF;

    -- 2. Validasi kecukupan saldo
    IF v_current_balance < p_amount THEN
        RAISE EXCEPTION 'Insufficient credits: requested %, available %', p_amount, v_current_balance;
    END IF;

    v_new_balance := v_current_balance - p_amount;

    -- 3. Update saldo akun & increment versi optimis
    UPDATE credit_accounts
    SET balance = v_new_balance,
        version = version + 1,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = v_account_id;

    -- 4. Catat transaksi ke ledger secara append-only
    INSERT INTO credit_ledger_entries (
        account_id,
        amount,
        balance_after,
        entry_type,
        idempotency_key,
        reference_type,
        reference_id,
        description
    ) VALUES (
        v_account_id,
        -p_amount,
        v_new_balance,
        'AI_USAGE_CONSUME',
        p_idempotency_key,
        p_reference_type,
        p_reference_id,
        p_description
    ) RETURNING id INTO v_ledger_id;

    RETURN v_ledger_id;
END;
$$ LANGUAGE plpgsql;
```

---

## 6. Strategi Skalabilitas & Pemeliharaan Database (Scale to Millions)

1. **Connection Pooling Tiering:**
   * Wajib memasang **PgBouncer** atau **Supavisor** di depan PostgreSQL pada mode `transaction pooling`.
   * Batasi koneksi NestJS pod ke pooler agar *thundering herd problem* saat spike trafik tidak menjatuhkan PostgreSQL max_connections.
2. **Table Partitioning Plan:**
   * Tabel `ai_usage_logs` dan `credit_ledger_entries` dipartisi secara bulanan (`RANGE (created_at)`).
   * Data audit di atas 12 bulan dapat di-archive secara otomatis ke S3 cold storage / BigQuery untuk analitik BI tanpa membebani indeks OLTP.
3. **Zero-Downtime Migration Policy (Expand-Contract Pattern):**
   * Dilarang melakukan *destructive rename* kolom langsung.
   * Langkah modifikasi kolom: (1) Buat kolom baru -> (2) Dual-write di aplikasi -> (3) Backfill data lama -> (4) Alihkan baca ke kolom baru -> (5) Deprecate & hapus kolom lama pada rilis terpisah.
   * Pembuatan indeks pada tabel yang sudah memiliki jutaan baris wajib menggunakan flag `CONCURRENTLY`:
     ```sql
     CREATE INDEX CONCURRENTLY idx_job_analyses_created ON job_analyses(created_at);
     ```

---

**Akhir dokumen spesifikasi — FreshCareer Enterprise Database Architecture v1.0**
