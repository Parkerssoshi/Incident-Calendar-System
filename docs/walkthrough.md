# Walkthrough: ระบบ Incident Calendar (100% Free Tier บน Cloudflare Workers)

ระบบ **Incident Calendar** พัฒนาและผ่านการตรวจสอบครบทั้ง 4 เฟสภายใต้การทำงานร่วมกันของ **3 Agents** (**Agent 1: Orchestrator**, **Agent 2: Coding**, และ **Agent 3: Debug / QA / UAT / Security Review**) เรียบร้อยแล้วครับ

---

## สรุปฟีเจอร์และไฟล์ที่พัฒนา

### 1. โครงสร้างพื้นฐานและฐานข้อมูล Cloudflare D1 (Free Tier 100%)
- **[wrangler.jsonc](../wrangler.jsonc)**: ตั้งค่า Cloudflare Worker + Workers Static Assets (`single-page-application` + `run_worker_first: ["/api/*"]`), D1 Binding (`DB`), และ `observability` (Logs + Traces)
- **[migrations/0001_init.sql](../migrations/0001_init.sql)**: ตาราง `users`, `otp_codes`, `sessions`, `systems`, `incidents` พร้อม `CHECK` constraints, `COLLATE NOCASE`, Foreign Keys และ 7 Indexes
- **[migrations/0002_seed_systems.sql](../migrations/0002_seed_systems.sql)**: ข้อมูลระบบเริ่มต้น (`I-Loan`, `Core API`, `Mobile App`, `Web Portal`)

### 2. Backend API & ระบบ Email OTP (`worker/`)
- **Auth OTP & Whitelist ([worker/routes/auth.ts](../worker/routes/auth.ts), [worker/lib/crypto.ts](../worker/lib/crypto.ts), [worker/middleware/auth.ts](../worker/middleware/auth.ts))**:
  - สร้าง OTP 6 หลักด้วย CSPRNG (zero modulo bias), เก็บแบบ SHA-256 hash, อายุ 10 นาที, คูลดาวน์ขอใหม่ 60 วินาที, ล็อกอัตโนมัติเมื่อกรอกผิดครบ 5 ครั้งแบบ Atomic SQL
  - อนุญาตเฉพาะอีเมลที่อยู่ใน Whitelist และ `is_active = 1` (พร้อม auto-bootstrap `INITIAL_ADMIN_EMAIL` เฉพาะเมื่อยังไม่มี Admin ในระบบ)
  - Session Cookie แบบ `HttpOnly`, `SameSite=Lax`, `Secure` บน HTTPS (อายุ 7 วัน) และตัด Session ทันทีเมื่อปิดใช้งาน User
- **Email Service ([worker/services/email.ts](../worker/services/email.ts))**: รองรับ **Brevo Free Tier** (ฟรี 300 อีเมล/วัน ไม่ต้องมีโดเมน), **Resend** (เมื่อมีโดเมน), และ **Console Dev Mode** (สำหรับทดสอบในเครื่อง)
- **Incidents, Dashboard, Systems & Admin Users API**:
  - [worker/routes/incidents.ts](../worker/routes/incidents.ts): CRUD + คำนวณ `duration_minutes` อัตโนมัติ + ตรวจสอบ `resolved_at >= occurred_at` + กรองตามโซนเวลา `Asia/Bangkok`
  - [worker/routes/dashboard.ts](../worker/routes/dashboard.ts): สรุป KPI รายปี/รายระบบ (เช่น `I-Loan`), นับเคสสำคัญ (`Critical + High`), MTTR, กราฟรายเดือน 12 เดือน และแยกตามระบบ
  - [worker/routes/systems.ts](../worker/routes/systems.ts) และ [worker/routes/users.ts](../worker/routes/users.ts): จัดการระบบและผู้ใช้งาน (`admin` / `member` / `viewer`) พร้อมระบบป้องกันการลบหรือลดสิทธิ์ Admin คนสุดท้าย

### 3. หน้าจอ React UI (`src/`)
- **หน้า Login OTP ([src/pages/LoginPage.tsx](../src/pages/LoginPage.tsx))**: กรอกอีเมล → รับรหัส OTP 6 หลัก (รองรับการวาง Paste ทั้ง 6 หลัก + นับถอยหลังส่งซ้ำ + Dev Mode helper)
- **หน้าปฏิทิน Incident ([src/pages/CalendarPage.tsx](../src/pages/CalendarPage.tsx))**: สลับได้ทั้ง **รายวัน ([DayView.tsx](../src/components/calendar/DayView.tsx))**, **รายเดือน ([MonthView.tsx](../src/components/calendar/MonthView.tsx))**, และ **รายปี ([YearView.tsx](../src/components/calendar/YearView.tsx))** พร้อม [DayDetailDrawer.tsx](../src/components/calendar/DayDetailDrawer.tsx) กดดูเคสในแต่ละวันและบันทึกเพิ่มได้ทันที
- **ฟอร์มบันทึก/แก้ไข Incident ([src/components/incidents/IncidentFormModal.tsx](../src/components/incidents/IncidentFormModal.tsx))**: กรอกชื่อปัญหา, ระบบ, Severity, สถานะ, เวลาเกิดเหตุ, เวลาแก้ไขเสร็จ (คำนวณ Downtime แบบ Real-time), รายละเอียด, สาเหตุ, แนวทางแก้ไข
- **หน้า Dashboard ภาพรวม ([src/pages/DashboardPage.tsx](../src/pages/DashboardPage.tsx))**: กรองตามปี/ระบบ (เช่น `I-Loan`)/Severity, 4 KPI Cards, กราฟ Recharts รายเดือนและรายระบบ, ตารางสรุปทั้งปี และ **Export CSV** (รองรับภาษาไทยบน Excel + ป้องกัน CSV Formula Injection ใน [src/lib/csv.ts](../src/lib/csv.ts))
- **หน้า Setup ผู้ใช้งานและระบบ ([src/pages/AdminPage.tsx](../src/pages/AdminPage.tsx))**: เฉพาะ `admin` สำหรับเพิ่ม/แก้ไข/เปิด-ปิด/ลบ User และจัดการรายชื่อระบบพร้อมสีประจำระบบ

---

## ผลการตรวจสอบ Phase-Gate และบั๊คที่ตรวจพบและแก้ไขแล้ว

| Phase | Agent 3 (Debug) Findings | การแก้ไขโดย Agent 2 (Coding) | ผล Gate สุดท้าย |
| :--- | :--- | :--- | :---: |
| **Phase 1** | ตรวจ D1 Schema, FK, CHECK, Wrangler Config, Build | ผ่านตั้งแต่รอบแรก | **PASS** |
| **Phase 2** | พบ 4 จุด: (1) `INITIAL_ADMIN_EMAIL` ฟื้นสิทธิ์ได้หลังถูกลบ (HIGH), (2) Race condition ตัวนับ OTP ผิด (HIGH), (3) `normalizeIsoTimestamp` รับวันที่ rollover เช่น 30 ก.พ. (MEDIUM), (4) empty `year/month` query (LOW) | แก้ครบทั้ง 4 จุด + เพิ่ม 3 Regression Tests (รวมทดสอบ 8 concurrent wrong OTPs และ `RETURNING` บน `workerd` D1 จริง) | **PASS** |
| **Phase 3** | พบ 3 จุด: (1) `IncidentFormModal` รีเซ็ตฟอร์มเมื่อ `systems` โหลดเสร็จ async (HIGH), (2) Stale async fetch race ใน Calendar/Dashboard (MEDIUM), (3) Self-demotion sync, keyboard button, CSV filename slug, `<dialog onClose>` guard (LOW) | แก้ครบทั้ง 3 จุด | **PASS** |
| **Phase 4** | ทดสอบ **Live End-to-End UAT** 8 สถานการณ์บน `wrangler dev --local` + ตรวจ `README.md` + รัน Automated Checks ทั้งหมด | ผ่านทั้งหมด 100% | **PASS** |

---

## ผลการทดสอบอัตโนมัติและ UAT ล่าสุด

- `npm.cmd run typecheck`: **PASS** (exit `0` — ตรวจครบ `tsconfig.app.json`, `tsconfig.worker.json`, `tsconfig.test.json`)
- `npm.cmd test`: **PASS** (**17/17 tests passed** — Backend API & Security Integration 11/11 + Frontend Date & CSV Security 6/6)
- `npm.cmd run build`: **PASS** (exit `0` — Worker bundle `122.40 kB` + Code-split Client SPA)
- **Live E2E UAT (`wrangler dev --local`)**: **PASS** ครบทั้ง 8 Flow (Health, SPA Fallback, 401 Auth Guard, Admin OTP Login + HttpOnly Cookie, Create `I-Loan` Critical Incident + Auto Downtime 45 นาที, Dashboard `I-Loan` Summary, Viewer RBAC `403` Guard, และ Clean DB Cleanup)

---

## วิธีเริ่มต้นใช้งานและ Deploy ฟรี

อ่านคู่มือทีละขั้นตอนได้ที่ **[README.md](../README.md)** ครับ:

1. **ทดลองรันในเครื่อง (Local Dev — ใช้ Console OTP ไม่ต้องต่อเมลจริง):**
   ```powershell
   npm.cmd run db:migrate:local
   npm.cmd run dev
   ```
   เปิดเบราว์เซอร์แล้วเข้าสู่ระบบด้วยอีเมล `admin@example.com` (รหัส OTP จะแสดงบนหน้าจอ Dev Mode และใน Terminal)
2. **Deploy ออนไลน์ฟรีบน Cloudflare Workers + D1 + Brevo Free Tier (300 อีเมล/วัน):**
   ทำตามขั้นตอนในหัวข้อ *"การ Deploy ออนไลน์ฟรี"* ใน [README.md](../README.md) (`wrangler login` → `wrangler d1 create` → `db:migrate:remote` → ตั้ง `SESSION_SECRET` & `BREVO_API_KEY` → `wrangler deploy`)
