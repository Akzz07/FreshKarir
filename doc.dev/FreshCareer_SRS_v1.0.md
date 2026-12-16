# FreshCareer — Software Requirements Specification (SRS)

**Dokumen:** Software Requirements Specification (SRS)  
**Versi:** 1.0 (Enterprise / Big Tech Engineering Standard)  
**Standar Kepatuhan:** ISO/IEC/IEEE 29148:2018 & IEEE 830  
**Status:** Approved Engineering Baseline  
**Sistem:** FreshCareer SaaS — AI Career Intelligence Platform  
**Target Arsitektur:** NestJS Modular Monolith + PostgreSQL 16+ + Redis/BullMQ  
**Tanggal Rilis:** 21 November 2026  
**Klasifikasi:** Confidential / FreshCareer Engineering  

---

## 1. Pendahuluan (Introduction)

### 1.1 Tujuan Dokumen (Purpose)
Dokumen *Software Requirements Specification* (SRS) ini mendefinisikan secara formal spesifikasi fungsional, non-fungsional, batasan arsitektur, antarmuka eksternal, dan tolok ukur kualitas untuk platform **FreshCareer SaaS**. Dokumen ini menjadi kontrak tunggal kebenaran teknis (*single source of truth*) bagi Product Manager, Tech Lead, Software Engineer, QA Engineer, Security/Compliance Auditor, dan DevOps Engineer.

### 1.2 Ruang Lingkup Produk (Scope)
FreshCareer adalah platform *Career Intelligence SaaS* berstandar enterprise yang ditujukan bagi *fresh graduates* dan *job seekers*. Platform ini mengintegrasikan kecerdasan buatan (LLM) dengan prinsip ketat *anti-fabrication* dan *story provenance* (mengadopsi standar **CareerOps**). Ruang lingkup mencakup:
* Pengelolaan identitas, autentikasi multi-faktor, dan sesi berbasis token berotasi.
* Career Profile komprehensif yang dilengkapi dengan *Story Provenance Vault*.
* ATS-Safe Resume Builder dengan kompilasi PDF berbasis headless browser Playwright.
* Ekstraksi dan audit kelayakan CV terhadap sistem ATS (Applicant Tracking System).
* Engine analisis kesesuaian lowongan kerja (*Job Description Analysis*) multi-dimensi 1.0–5.0 beserta evaluasi blok A–H.
* Generator Cover Letter berbasis metodologi 4 sudut pandang strategis.
* Infrastruktur AI terabstraksi dengan *model routing*, telemetri latensi, dan pelacakan biaya token.
* Sistem finansial kredit pengguna berbasis *Append-Only Ledger* dengan *idempotency* dan penanganan konkurensi tingkat tinggi.
* Manajemen langganan, invoicing, dan integrasi webhook *payment gateway*.
* Audit trail kepatuhan SOC2/ISO27001 dan administrasi platform.

### 1.3 Definisi, Akronim, dan Singkatan
* **ATS:** *Applicant Tracking System* — Perangkat lunak penyaring CV otomatis yang digunakan oleh perekrut.
* **PII:** *Personally Identifiable Information* — Data identitas personal yang dilindungi regulasi privasi (GDPR/UU PDP).
* **Provenance:** Asal-usul data faktual; jaminan bahwa setiap klaim keterampilan/angka pencapaian bersumber dari pengalaman nyata kandidat.
* **Idempotency Key:** Pengidentifikasi unik untuk menjamin operasi finansial atau pemanggilan AI tidak dieksekusi ganda meskipun terjadi pengiriman ulang request HTTP.
* **P95 / P99:** Persentil ke-95 / ke-99 dari durasi respon sistem.
* **Ledger:** Buku besar pencatatan mutasi saldo yang bersifat *immutable* (hanya tambah/append-only).
* **STAR+R:** Metodologi narasi pencapaian karier (*Situation, Task, Action, Result, and Reflection*).

### 1.4 Referensi Dokumen
1. FreshCareer — Panduan Standar Pengembangan NestJS v1.0 (`FreshCareer_NestJS_Development_Guide_v1.0.md`).
2. FreshCareer — Enterprise Database Architecture Specification v1.0 (`FreshCareer_Database_Design_v1.0.md`).
3. ISO/IEC/IEEE 29148:2018 — *Systems and software engineering — Life cycle processes — Requirements engineering*.
4. OWASP Application Security Verification Standard (ASVS) 4.0.3 Level 2.
5. CareerOps Architecture & Anti-Fabrication Principles (`career-ops-hq/career-ops`).

---

## 2. Deskripsi Keseluruhan (Overall Description)

### 2.1 Perspektif Produk & Konteks Sistem
FreshCareer dibangun sebagai sistem *Cloud-Native Modular Monolith*. Backend diorkestrasi oleh NestJS yang terisolasi per batas domain logis, didukung oleh basis data PostgreSQL (ACID) untuk transaksi terstruktur dan Redis/BullMQ untuk pemrosesan asinkron berdurasi lama (*background job execution*).

```mermaid
flowchart TB
    Client[Web Client - Next.js / SPA] -->|HTTPS / TLS 1.3| APIGW[NestJS API Gateway Boundary]
    
    subgraph Modular_Monolith [FreshCareer Core Backend Application]
        APIGW --> AuthMod[Auth & Identity Module]
        APIGW --> ProfileMod[Career Profile Module]
        APIGW --> ResumeMod[Resume Builder Module]
        APIGW --> CVMod[CV Analysis Module]
        APIGW --> JobMod[Job Analysis Module]
        APIGW --> CoverMod[Cover Letter Module]
        APIGW --> CreditMod[Credit & Ledger Module]
        APIGW --> BillingMod[Billing & Subscription Module]
        
        JobMod & CVMod & CoverMod --> AIAdapter[AI Engine Module]
        CreditMod --> LedgerEngine[(PostgreSQL Ledger)]
    end

    subgraph Asynchronous_Workers [Queue & Background Processing]
        BullMQ[(Redis BullMQ Queue)]
        Worker[AI & PDF Rendering Worker Pods]
        BullMQ --> Worker
    end

    AIAdapter --> BullMQ
    ResumeMod --> BullMQ

    subgraph External_Services [Third-Party Providers]
        Worker --> LLM[LLM Providers - Anthropic / OpenAI / Gemini]
        Worker --> S3[Private Object Storage - S3 / GCS]
        BillingMod --> PaymentGW[Payment Gateway - Midtrans / Xendit]
    end
```

### 2.2 Karakteristik Pengguna (User Personas)
1. **Fresh Graduate / Job Seeker (End-User):** Pengguna utama yang memerlukan bimbingan penulisan CV terstandar ATS, analisis kecocokan terhadap lowongan, dan pembuatan surat lamaran berbasis bukti tanpa mengorbankan integritas data karier.
2. **Platform Administrator:** Tim internal yang bertindak memantau analitik penggunaan token AI, mengelola skema paket harga, meninjau log audit, dan melakukan investigasi sengketa kredit.
3. **Automated Auditor / Security Principal:** Entitas sistem/skrip yang melakukan pengecekan integritas ledger kredit, pemindaian kerentanan dependensi, dan verifikasi backup.

### 2.3 Batasan Perancangan & Implementasi (Design Constraints)
* **Kepatuhan Privasi Data:** CV dan data pribadi tidak boleh dikirimkan ke model AI publik untuk keperluan pelatihan (*zero data retention agreement* dengan vendor LLM).
* **Ketentuan Anti-Fabrikasi (Anti-Hallucination):** Dilarang keras bagi AI untuk menciptakan angka persentase, penghargaan, atau keahlian yang tidak terdapat dalam *Story Provenance Vault* pengguna (*Tool-of-Trade Conflation Prohibited*).
* **Strict Backend Ownership Verification:** Setiap operasi baca, ubah, atau hapus terhadap resume, analisis, atau profil wajib memvalidasi kecocokan `user_id` pada query database level terendah.

---

## 3. Spesifikasi Kebutuhan Fungsional (Functional Requirements)

Notasi identifikasi kebutuhan fungsional menggunakan format: `REQ-[DOMAIN]-[NOMOR]`.

### 3.1 Domain 1: Authentication & Identity Management (AIM)

#### REQ-AIM-001: Pendaftaran Akun & Verifikasi Email
* **Deskripsi:** Pengguna dapat mendaftarkan akun baru menggunakan email dan password yang memenuhi standar kompleksitas NIST.
* **Input:** `email` (RFC 5322), `full_name` (string 2-150 karakter), `password` (min. 8 karakter, kombinasi huruf besar, kecil, angka, dan simbol).
* **Pemrosesan:**
  1. Validasi keunikan email secara *case-insensitive*.
  2. Hashing password menggunakan algoritma **Argon2id** (konfigurasi: t=3, m=64MB, p=4) atau bcrypt (cost 12).
  3. Pembuatan akun dengan status `PENDING_VERIFICATION`.
  4. Pembuatan token verifikasi kriptografis berumur 24 jam dan pengiriman email asinkron.
* **Output:** HTTP 201 Created dengan pesan verifikasi terkirim.
* **Kriteria Penerimaan (Acceptance Criteria):**
  * *GIVEN* email belum terdaftar di sistem, *WHEN* pengguna mengirimkan formulir valid, *THEN* akun dibuat dengan status pending dan email verifikasi terkirim.
  * *GIVEN* email sudah terdaftar, *WHEN* pengguna mencoba mendaftar kembali, *THEN* sistem mengembalikan pesan error generik tanpa membocorkan eksistensi akun (anti-enumeration).

#### REQ-AIM-002: Autentikasi & Rotasi Refresh Token
* **Deskripsi:** Otentikasi pengguna terverifikasi menghasilkan pasangan Access Token (umur pendek) dan Refresh Token berotasi (*Rotating Refresh Token Family*).
* **Input:** `email`, `password`.
* **Pemrosesan:**
  1. Validasi kredensial pengguna.
  2. Penerbitan `accessToken` (JWT, masa berlaku 15 menit, algoritma RS256/ES256).
  3. Penerbitan `refreshToken` (kriptografis acak, masa berlaku 7 hari, disimpan dalam tabel `auth_refresh_tokens` dengan penanda `family_id`).
  4. Jika refresh token yang telah di-revoke dicoba untuk digunakan, sistem mendeteksi *token reuse compromise* dan membatalkan seluruh token dalam satu `family_id` tersebut.
* **Output:** HTTP 200 OK dengan payload token atau HttpOnly Secure Cookie.

#### REQ-AIM-003: Proteksi Brute-Force & Rate Limiting
* **Deskripsi:** Sistem harus menghentikan percobaan serangan *credential stuffing* pada endpoint autentikasi.
* **Aturan:** Maksimal 5 kali kegagalan login berturut-turut per IP/Email dalam jendela waktu 15 menit. Percobaan melebihi batas akan mengunci akun sementara selama 30 menit dan mengembalikan HTTP 429 Too Many Requests.

---

### 3.2 Domain 2: Career Profile & Story Provenance Vault (CPV)

#### REQ-CPV-001: Pengelolaan Data Profil Terstruktur
* **Deskripsi:** Pengguna dapat mengelola riwayat pendidikan, pengalaman kerja, proyek portofolio, sertifikasi, keahlian, dan target karier secara modular.
* **Validasi:** Tanggal akhir pengalaman kerja tidak boleh mendahului tanggal mulai. Gaji yang diharapkan harus bernilai positif.
* **Output:** Representasi DTO JSON profil terstruktur dengan sanitasi terhadap injeksi XSS.

#### REQ-CPV-002: Story Provenance Vault (STAR Stories)
* **Deskripsi:** Pengguna dapat mencatat dan memverifikasi cerita pencapaian karier menggunakan metodologi STAR (*Situation, Task, Action, Result, Reflection*) lengkap dengan metrik terkuantifikasi.
* **Input:** `title`, `situation`, `task`, `action`, `result`, `reflection`, dan array `verified_metrics` (berisi key-value metrik terverifikasi, misal: peningkatan efisiensi 25%).
* **Integritas:** Data dalam Story Vault ini menjadi satu-satunya dasar fakta yang diizinkan untuk dikonsumsi oleh modul AI dalam merumuskan butir-butir peluru resume dan surat lamaran.

---

### 3.3 Domain 3: ATS Resume Builder & Rendering Engine (RBE)

#### REQ-RBE-001: Pembuatan & Kustomisasi Resume Multi-Versi
* **Deskripsi:** Pengguna dapat membuat beberapa versi resume untuk target pekerjaan yang berbeda dari data Career Profile.
* **Fitur:** Penambahan, penyembunyian, dan pengaturan urutan section resume secara fleksibel (*drag-and-order index*).

#### REQ-RBE-002: Penyusunan Butir Peluru Berbasis Provenance
* **Deskripsi:** Setiap butir peluru (*bullet point*) pengalaman kerja pada resume dapat ditautkan ke `provenance_story_id` di Story Vault.
* **Aturan AI:** Rekomendasi perbaikan narasi dari AI hanya boleh memformat ulang atau memperjelas kalimat tanpa mengubah fakta dan angka asal.

#### REQ-RBE-003: Kompilasi Ekspor PDF ATS-Safe Asinkron
* **Deskripsi:** Sistem mengekspor resume ke format PDF berstandar ATS menggunakan browser Chromium headless (Playwright).
* **Pemrosesan:**
  1. Request ekspor dimasukkan ke dalam antrean background job BullMQ.
  2. Worker merender template HTML dengan CSS ramah parser ATS (tanpa tabel kompleks, grafis yang menutupi teks, atau font non-standar).
  3. Dokumen disimpan pada private object storage dan disajikan ke pengguna melalui *pre-signed URL* dengan durasi akses maksimal 15 menit.

---

### 3.4 Domain 4: CV Upload, Parsing & ATS Audit Engine (CPA)

#### REQ-CPA-001: Unggah Dokumen CV Multi-Format yang Aman
* **Deskripsi:** Menerima unggahan file CV pengguna dalam format PDF atau DOCX.
* **Validasi Keamanan:**
  1. Ukuran file maksimal 5 MB.
  2. Validasi *Magic Bytes* / File Signature (bukan sekadar ekstensi file).
  3. Penyimpanan file asli pada private S3 bucket dengan penamaan berbasis UUID yang teracak.

#### REQ-CPA-002: Parsing Asinkron & Ekstraksi Struktur Data
* **Deskripsi:** Dokumen yang diunggah diekstraksi teks mentahnya dan dikonversi menjadi representasi JSON terstruktur (kontak, pengalaman, pendidikan, skill).
* **Alur:** Status pemrosesan terpantau melalui state machine: `UPLOADED` → `PROCESSING` → `PARSED` (atau `FAILED`).

#### REQ-CPA-003: Audit Kesiapan ATS Komprehensif
* **Deskripsi:** Menganalisis file CV terhadap kriteria ATS dan menghasilkan laporan skor numerik 0–100 pada tiga metrik:
  * *ATS Readability Score:* Keterbacaan tata letak, hirarki heading, dan kompatibilitas font.
  * *Impact Score:* Kepadatan kata kerja aksi terukur dan penerapan formula pencapaian berbasis metrik.
  * *Brevity Score:* Efisiensi kata dan penghilangan repetisi.
* **Output:** Daftar masalah format yang dapat diperbaiki (*fixable issues*) dan rekomendasi perbaikan kalimat.

---

### 3.5 Domain 5: Job Description Analysis & CareerOps Engine (JAE)

#### REQ-JAE-001: Ingesti Deskripsi Lowongan & Deduplikasi Konten
* **Deskripsi:** Menerima teks atau URL lowongan kerja publik, memvalidasi keterbacaan, dan menghitung `content_hash_sha256` untuk mencegah duplikasi analisis pada lowongan yang sama.

#### REQ-JAE-002: Evaluasi Kesesuaian 5-Dimensi (Skala 1.0 – 5.0)
* **Deskripsi:** Menilai kompatibilitas antara profil pengguna dengan lowongan kerja menggunakan 5 dimensi independen terintegrasi (standar CareerOps):
  1. **CV Match (1.0–5.0):** Keselarasan teknis dan kompetensi riil.
  2. **Target Role Alignment (1.0–5.0):** Kecocokan dengan aspirasi target karier.
  3. **Market & Compensation (1.0–5.0):** Relevansi rentang gaji yang ditawarkan terhadap pasar.
  4. **Cultural & Growth Signals (1.0–5.0):** Potensi perkembangan dan stabilitas perusahaan.
  5. **Red Flags & Blockers (Pengurang Skor):** Deteksi syarat mutlak (misal: *no visa sponsorship*, lisensi khusus).
* **Global Score & Rekomendasi:**
  * `4.5 - 5.0`: **Strong Apply** (Sangat disarankan melamar).
  * `4.0 - 4.4`: **Apply** (Disarankan melamar).
  * `3.0 - 3.9`: **Consider** (Evaluasi gap kelemahan terlebih dahulu).
  * `< 3.0`: **Skip** (Tidak disarankan melamar; hemat kredit & waktu).

#### REQ-JAE-003: Evidence Confidence Tiering
* **Deskripsi:** Output analisis wajib mencantumkan tingkat keandalan bukti (`HIGH`, `MEDIUM`, `LOW`) berdasarkan ketersediaan fakta eksplisit di dokumen profil pengguna untuk membedakan hasil analisis berbasis fakta dengan inferensi probabilitas.

#### REQ-JAE-004: Deteksi Keabsahan Lowongan (Ghost Job / Legitimacy Signal)
* **Deskripsi:** AI mendeteksi anomali pada teks deskripsi pekerjaan (misal: deskripsi generik berlebihan tanpa detail tim, reposisi berulang, atau kontradiksi kualifikasi) dan menyematkan label sinyal (`ACTIVE`, `SUSPICIOUS`, `LIKELY_GHOST`).

---

### 3.6 Domain 6: Cover Letter Generation (CLG)

#### REQ-CLG-001: Pembuatan Draf Berbasis 4 Sudut Pandang Strategis
* **Deskripsi:** Menghasilkan draf surat lamaran pekerjaan yang disesuaikan secara khusus dengan JD target melalui formula 4 sudut pandang:
  * *Angle 1 (Why Company):* Motivasi rasional terhadap misi dan produk perusahaan.
  * *Angle 2 (Problem Solving):* Masalah spesifik di industri/perusahaan yang dapat diselesaikan oleh kapabilitas kandidat.
  * *Angle 3 (Unique Approach):* Perspektif unik kandidat dalam mengeksekusi tanggung jawab.
  * *Tone & Voice:* Penggunaan gaya bahasa profesional, lugas, dan bebas dari gaya bahasa AI generik (*anti-AI-slop*).

#### REQ-CLG-002: Human-in-the-Loop Review Gate
* **Deskripsi:** Sistem tidak menyediakan fitur pengiriman otomatis ke portal lowongan. Pengguna diwajibkan membaca, mengedit, dan mengekspor dokumen secara sadar (*user has the final call*).

---

### 3.7 Domain 7: Financial Integrity & Credit Ledger (FCL)

#### REQ-FCL-001: Pengelolaan Saldo Berbasis Append-Only Ledger
* **Deskripsi:** Setiap mutasi kredit wajib tercatat pada tabel `credit_ledger_entries`. Tidak diizinkan melakukan mutasi saldo tanpa catatan transaksi.
* **Aturan Mutasi:** Mutasi kredit bernilai negatif untuk pemotongan (debit) dan positif untuk pengisian/refund (kredit).

#### REQ-FCL-002: Siklus Reservasi Kredit (Hold-and-Consume)
* **Deskripsi:** Pada proses pemanggilan AI yang asinkron, sistem melakukan reservasi kredit terlebih dahulu:
  1. *Hold:* Mengunci sejumlah kredit tertentu pada saldo akun pengguna dengan durasi waktu kedaluwarsa (*expiry*).
  2. *Consume:* Mengubah status hold menjadi konsumsi permanen setelah worker berhasil menyelesaikan tugas AI.
  3. *Auto-Refund:* Melepaskan hold secara otomatis jika worker mengalami kegagalan permanen (*dead-letter*) atau melebihi batas waktu (*timeout*).

#### REQ-FCL-003: Penanganan Konkurensi & Idempotensi
* **Deskripsi:** Operasi pemotongan kredit wajib menggunakan transaksi PostgreSQL dengan *Pessimistic Row Locking* (`SELECT FOR UPDATE`) dan memeriksa keunikan `idempotency_key` untuk menggagalkan request ganda secara instan.

---

### 3.8 Domain 8: AI Infrastructure & Model Routing (AIM)

#### REQ-AIMR-001: Provider-Agnostic Adapter
* **Deskripsi:** Modul internal aplikasi tidak boleh bergantung pada SDK vendor AI tertentu. Semua request dialirkan melalui `AiServiceAdapter` yang mendukung multi-vendor (Anthropic Claude, OpenAI, Google Gemini, Ollama/Local).

#### REQ-AIMR-002: Model Routing Berbasis Spend Tier
* **Deskripsi:** Sistem merutekan tugas AI berdasarkan ketersediaan model dan tier langganan pengguna (*Economy*, *Standard*, *Premium*) dengan mekanisme *graceful fallback* jika vendor utama mengalami kegagalan.

#### REQ-AIMR-003: Telemetri, Latensi & Pelacakan Biaya Token
* **Deskripsi:** Setiap transaksi AI mencatat jumlah token input, token output, latensi eksekusi dalam milidetik, versi prompt yang digunakan, dan kalkulasi biaya USD secara presisi ke dalam `ai_usage_logs`.

---

### 3.9 Domain 9: Billing, Subscriptions & Webhook Processing (BSW)

#### REQ-BSW-001: Pengelolaan Paket Langganan & Kuota Kredit Bulanan
* **Deskripsi:** Sistem mengalokasikan kredit otomatis setiap siklus penagihan bulanan/tahunan berdasarkan paket langganan aktif pengguna (`FREE`, `PRO_MONTHLY`, `CAREER_PASS`).

#### REQ-BSW-002: Verifikasi Webhook Pembayaran Idempoten
* **Deskripsi:** Menerima notifikasi pembayaran dari payment gateway (Midtrans/Xendit/Stripe):
  1. Validasi signature kriptografis dari payload webhook sebelum diproses.
  2. Pemeriksaan status `event_id` pada tabel `payment_webhook_events`. Jika event sudah pernah diproses, sistem mengembalikan HTTP 200 OK seketika tanpa melakukan eksekusi ganda.

---

### 3.10 Domain 10: Security, Audit Trail & System Administration (SAA)

#### REQ-SAA-001: Immutable Audit Trail (Kepatuhan SOC2)
* **Deskripsi:** Setiap tindakan perubahan hak akses, penyesuaian kredit manual oleh admin, penghapusan data akun, atau modifikasi paket langganan wajib tercatat pada tabel `audit_logs` dengan informasi IP address, user agent, aktor, serta snapshot perubahan state (`old_state` dan `new_state`).

#### REQ-SAA-002: Role-Based Access Control (RBAC)
* **Deskripsi:** Hak akses sistem dikelompokkan menjadi peran `CANDIDATE`, `ADMIN`, dan `SYSTEM`. Verifikasi hak akses dijalankan di level NestJS Guard server-side pada setiap rute API.

---

## 4. Kebutuhan Antarmuka Eksternal (External Interface Requirements)

### 4.1 Antarmuka Pengguna (User Interface)
* Desain antarmuka responsif (Mobile, Tablet, Desktop) dengan tema visual modern berbasis token desain terkurasi, mendukung mode gelap (*dark mode*) dan kontras tinggi sesuai pedoman WCAG 2.1 Level AA.
* Seluruh elemen interaktif memiliki atribut penanda testing unik (`data-testid`) untuk automasi E2E testing.

### 4.2 Antarmuka Perangkat Lunak (Software Interfaces)
| Komponen Eksternal | Protokol / Format | Tujuan Integrasi |
|---|---|---|
| **PostgreSQL Database** | TCP / Port 5432 (SSL enabled) | Penyimpanan data relasional transaksional utama |
| **Redis Server** | TCP / Port 6379 (TLS enabled) | Message broker antrean tugas BullMQ dan session cache |
| **Vendor LLM (OpenAI / Anthropic / Gemini)** | HTTPS / REST / JSON | Ekstraksi, evaluasi kualitatif, dan penulisan konten |
| **Private Object Storage (S3 / GCS)** | HTTPS / AWS Signature v4 | Penyimpanan privat berkas PDF resume dan file CV asli |
| **Payment Gateway (Xendit / Midtrans / Stripe)** | HTTPS / Webhook Payload JSON | Otomasi verifikasi transaksi pembayaran |
| **Email Service (Resend / Mailgun / AWS SES)** | HTTPS / REST API | Pengiriman email verifikasi dan reset password |

### 4.3 Antarmuka Komunikasi (Communication Protocols)
* **API Endpoints:** RESTful API dengan format serialisasi data JSON, versi jalur `/api/v1`, dan kepatuhan terhadap spesifikasi OpenAPI 3.0 (Swagger).
* **Keamanan Jaringan:** Semua komunikasi wajib menggunakan enkripsi **TLS 1.3** dengan konfigurasi HSTS (*Strict-Transport-Security*).
* **Komunikasi Asinkron Klien:** WebSocket (WSS) atau Server-Sent Events (SSE) untuk streaming status pemrosesan background job kepada antarmuka pengguna secara real-time.

---

## 5. Kebutuhan Kualitas Non-Fungsional (Non-Functional Requirements)

### 5.1 Kinerja & Latensi (Performance & Latency Budgets)
* **NFR-PERF-001 (OLTP API Latency):** 95% request API non-AI (P95) harus diselesaikan dalam waktu kurang dari **200 ms**; P99 di bawah **500 ms** pada kondisi beban puncak.
* **NFR-PERF-002 (AI Background Throughput):** Waktu tunggu antrean background job untuk parsing CV atau analisis lowongan tidak boleh melebihi **15 detik** sebelum dijemput oleh worker pod.
* **NFR-PERF-003 (PDF Rendering Time):** Kompilasi file PDF resume dari HTML via Playwright harus selesai dalam waktu kurang dari **2.500 ms**.

### 5.2 Ketersediaan & Keandalan (Availability & Reliability)
* **NFR-REL-001 (SLA Target):** Sistem menjamin tingkat ketersediaan layanan (*uptime*) minimal **99.9%** per bulan kalender, di luar jendela pemeliharaan yang diumumkan sebelumnya.
* **NFR-REL-002 (RPO & RTO):**
  * *Recovery Point Objective (RPO):* Kurang dari 5 menit (menggunakan WAL archiving PostgreSQL).
  * *Recovery Time Objective (RTO):* Kurang dari 30 menit untuk failover otomatis multi-AZ.

### 5.3 Skalabilitas & Kapasitas (Scalability & Capacity)
* **NFR-SCAL-001 (Concurrent Users):** Arsitektur backend harus mampu melayani **10.000 pengguna aktif bersamaan** (*concurrent active users*) tanpa degradasi performa transaksi basis data dengan memanfaatkan connection pooler (PgBouncer).
* **NFR-SCAL-002 (Database Partitioning):** Tabel transaksi bervolume tinggi (`ai_usage_logs`, `credit_ledger_entries`, `audit_logs`) wajib mendukung partisi deklaratif rentang tanggal tanpa membutuhkan perubahan kode aplikasi.

### 5.4 Keamanan Informasi & Privasi (Security & Privacy)
* **NFR-SEC-001 (OWASP ASVS Alignment):** Memenuhi standar OWASP ASVS 4.0.3 Level 2 untuk seluruh modul sistem.
* **NFR-SEC-002 (Enkripsi Data):**
  * *Data in Transit:* Seluruh jalur komunikasi dienkripsi menggunakan TLS 1.3 dengan cipher suite modern.
  * *Data at Rest:* Enkripsi basis data dan penyimpanan objek menggunakan algoritma AES-256.
* **NFR-SEC-003 (PII Protection & Right to be Forgotten):** Sistem menyediakan endpoint pembersihan data pribadi secara permanen (*hard-purge*) sesuai regulasi GDPR Pasal 17 / UU PDP tanpa merusak integritas historis ledger keuangan (data transaksi dineralkan/dianonimkan).
* **NFR-SEC-004 (Input Sanitization):** Seluruh input API wajib melewati `ValidationPipe` global dengan aturan *whitelist* dan penolakan properti tidak terdaftar (*forbidNonWhitelisted: true*).

### 5.5 Keterpeliharaan & Observabilitas (Maintainability & Observability)
* **NFR-MAINT-001 (Structured Logging):** Semua log aplikasi dikeluarkan dalam format terstruktur JSON yang memuat `requestId`, `userId`, `module`, dan `durationMs` tanpa pernah mencatat secret, password, atau teks CV mentah.
* **NFR-MAINT-002 (OpenTelemetry Tracing):** Integrasi distributed tracing untuk memantau waktu eksekusi antarmuka dari API Gateway, antrean BullMQ, eksekusi query PostgreSQL, hingga respon vendor LLM eksternal.
* **NFR-MAINT-003 (Test Coverage Standard):** Cakupan pengujian (*code coverage*) minimal **85%** pada unit testing untuk modul kritikal (`auth`, `credits`, `billing`, dan `ai-adapter`).

---

## 6. Matriks Ketertelusuran Kebutuhan (Requirements Traceability Matrix)

| Kebutuhan SRS | Modul NestJS | Tabel Database Relasional | Tingkat Prioritas |
|---|---|---|---|
| **REQ-AIM-001** | `modules/auth` | `users`, `user_credentials` | P0 (Kritis) |
| **REQ-AIM-002** | `modules/auth` | `auth_refresh_tokens` | P0 (Kritis) |
| **REQ-AIM-003** | `common/guards` | `users.failed_login_attempts` | P0 (Kritis) |
| **REQ-CPV-001** | `modules/career-profile` | `career_profiles`, `profile_experiences` | P0 (Kritis) |
| **REQ-CPV-002** | `modules/career-profile` | `profile_stories` | P0 (Kritis) |
| **REQ-RBE-001** | `modules/resumes` | `resumes`, `resume_sections`, `resume_items` | P0 (Kritis) |
| **REQ-RBE-003** | `modules/resumes` + worker | `resume_exports` | P1 (Tinggi) |
| **REQ-CPA-001** | `modules/cv-analysis` | `cv_uploads` | P0 (Kritis) |
| **REQ-CPA-002** | `modules/cv-analysis` | `cv_parsed_data` | P0 (Kritis) |
| **REQ-CPA-003** | `modules/cv-analysis` | `cv_analysis_reports` | P1 (Tinggi) |
| **REQ-JAE-001** | `modules/job-analysis` | `job_postings` | P0 (Kritis) |
| **REQ-JAE-002** | `modules/job-analysis` | `job_analyses` | P0 (Kritis) |
| **REQ-CLG-001** | `modules/cover-letters` | `cover_letters` | P1 (Tinggi) |
| **REQ-FCL-001** | `modules/credits` | `credit_accounts`, `credit_ledger_entries` | P0 (Kritis) |
| **REQ-FCL-002** | `modules/credits` | `credit_reservations` | P0 (Kritis) |
| **REQ-AIMR-001**| `modules/ai` | `ai_usage_logs` | P0 (Kritis) |
| **REQ-BSW-001** | `modules/billing` | `plans`, `subscriptions` | P1 (Tinggi) |
| **REQ-BSW-002** | `modules/billing` | `payment_webhook_events`, `payment_invoices` | P0 (Kritis) |
| **REQ-SAA-001** | `common/logging` | `audit_logs` | P0 (Kritis) |

*Keterangan Prioritas:*
* **P0 (Kritis):** Prasyarat mutlak sistem; wajib lulus sebelum peluncuran versi minimum (MVP).
* **P1 (Tinggi):** Fitur nilai tambah utama; wajib tersedia pada versi produksi reguler.
* **P2 (Sedang):** Peningkatan kenyamanan pengguna dan optimasi operasional lanjutan.

---

## 7. Kriteria Verifikasi & Kelulusan Rilis (Quality Gates)

Setiap tahapan pengujian rilis (*release candidate*) wajib memenuhi tolok ukur kualitas berikut:
1. **Pipeline CI/CD Bersih:** Seluruh tahapan pemeriksaan linter, format Prettier, kompilasi TypeScript strict mode, dan security audit dependency (`pnpm audit`) lulus tanpa peringatan kritis.
2. **Uji Fungsional & E2E Lulus:** 100% skenario pengujian unit, integrasi basis data, dan simulasi alur pengguna *end-to-end* (Supertest) dinyatakan berhasil.
3. **Audit Ledger Finansial Bersih:** Uji simulasi konkurensi (100 request simultan pada operasi kredit pengguna yang sama) tidak menghasilkan ketidakcocokan saldo (*zero discrepancy* antara saldo akun dan kalkulasi agregat mutasi ledger).
4. **Verifikasi Anti-Fabrikasi AI:** Evaluasi 50 dataset resume dan lowongan uji memastikan tidak ada metrik atau pengalaman baru yang diciptakan oleh model LLM di luar fakta Story Vault.
5. **Persetujuan Tim Teknis:** Dokumen arsitektur dan perubahan kontrak API disetujui secara formal oleh Tech Lead melalui mekanisme Pull Request bertanda tangan kriptografis.

---

**Akhir Dokumen — FreshCareer Software Requirements Specification (SRS) v1.0**
