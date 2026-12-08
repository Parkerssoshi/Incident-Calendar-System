# แผนการพัฒนาระบบ Incident Calendar (100% Free Tier บน Cloudflare Workers)

## เป้าหมายของระบบ (Goal Description)
สร้างเว็บแอปพลิเคชัน **Incident Calendar** สำหรับบันทึก ติดตาม และวิเคราะห์เหตุการณ์ขัดข้อง (Incident) ของระบบต่างๆ ในองค์กร โดยสามารถใช้งานออนไลน์ได้ทันที รันทั้ง Frontend, Backend API และ Database บน **Cloudflare Workers + D1 (Free Tier 100%)** รองรับการเข้าสู่ระบบด้วย **Email OTP** (Whitelist เฉพาะผู้ใช้งานที่ Admin ตั้งค่าไว้) มีปฏิทินดูได้ทั้งแบบ **วัน / เดือน / ปี** และหน้า **Dashboard** สรุปภาพรวมรายปีและรายระบบ (เช่น ดูว่าระบบ `I-Loan` มี Incident สำคัญกี่ครั้งในปีนี้)

---

## การตัดสินใจด้านสถาปัตยกรรมและเครื่องมือฟรี (Architecture & Free-Tier Stack)

> [!IMPORTANT]
> **ยืนยัน: ระบบทั้งหมดสามารถเก็บและรันบน Cloudflare Workers ได้ 100% และใช้เครื่องมือฟรีทั้งหมด**
> - **Hosting & Backend API:** Cloudflare Workers + Workers Static Assets (ฟรี 100,000 requests/วัน, Static Assets ไม่จำกัด)
> - **Database:** Cloudflare D1 (SQLite Serverless — ฟรี 5 ล้าน reads/วัน, 100,000 writes/วัน, พื้นที่ 5 GB)
> - **URL ออนไลน์:** `https://<project-name>.<account>.workers.dev` (ฟรี มี HTTPS อัตโนมัติ ไม่ต้องซื้อโดเมน)
> - **Email OTP:** **Brevo Free Tier** (ฟรี 300 อีเมล/วัน ยิงผ่าน HTTP REST API จาก Worker โดยตรง ใช้ Gmail/อีเมลส่วนตัวที่ยืนยันตัวตนแล้วเป็นผู้ส่งได้ ไม่ต้องมีโดเมน) พร้อมรองรับ **Dev Mode** (แสดง OTP ใน Console สำหรับทดสอบในเครื่อง) และสลับไปใช้ **Resend** ได้หากมีโดเมนในอนาคต

```mermaid
flowchart LR
    User["ผู้ใช้งาน (Browser)"] -->|HTTPS| CFW["Cloudflare Worker"]
    CFW -->|"Static Files (/*)"| Assets["Workers Static Assets\n(React + Vite + Tailwind)"]
    CFW -->|"API (/api/*)"| Hono["Hono REST API"]
    Hono -->|SQL Binding| D1[("Cloudflare D1\n(SQLite Database)")]
    Hono -->|"POST /v3/smtp/email"| Brevo["Brevo Free API\n(ส่ง Email OTP)"]
    Brevo -->|Email 6-digit OTP| Inbox["อีเมลผู้ใช้งาน"]
```

### สิทธิ์ผู้ใช้งาน (Role-Based Access Control)
เฉพาะอีเมลที่ถูกเพิ่มในหน้า **Setup User** และมีสถานะ `Active` เท่านั้นจึงจะขอ OTP และเข้าสู่ระบบได้:

| สิทธิ์ (Role) | ดูปฏิทิน & Dashboard | บันทึก / แก้ไข Incident | ลบ Incident | จัดการ User & รายชื่อระบบ |
| :--- | :---: | :---: | :---: | :---: |
| **`admin`** | ได้ | ได้ | ได้ทั้งหมด | ได้ |
| **`member`** | ได้ | ได้ | ได้ (เฉพาะที่ตัวเองสร้าง) | ไม่ได้ |
| **`viewer`** | ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |

> [!NOTE]
> **Admin คนแรก (Bootstrap):** จะกำหนดผ่าน Environment Variable `INITIAL_ADMIN_EMAIL` (และมีสคริปต์ seed สำหรับ local) เพื่อป้องกันการล็อกตัวเองออกจากระบบเมื่อเปิดใช้งานครั้งแรก

---

## การออกแบบฐานข้อมูล (Cloudflare D1 Schema)

ไฟล์ Migration: `migrations/0001_init.sql`

```mermaid
erDiagram
    users ||--o{ sessions : "has"
    users ||--o{ incidents : "creates"
    systems ||--o{ incidents : "categorizes"

    users {
        text id PK
        text email UK
        text name
        text role "admin | member | viewer"
        integer is_active "1 | 0"
        text last_login_at
        text created_at
        text updated_at
    }

    otp_codes {
        text id PK
        text email
        text code_hash "SHA-256 hashed OTP"
        text expires_at "TTL 10 mins"
        integer attempts "Max 5"
        text consumed_at
        text created_at
    }

    sessions {
        text id PK
        text user_id FK
        text token_hash "SHA-256 session cookie"
        text expires_at "7 days"
        text created_at
    }

    systems {
        text id PK
        text name UK "เช่น I-Loan, Core API"
        text color "Hex color เช่น #3B82F6"
        text description
        integer is_active "1 | 0"
        text created_at
    }

    incidents {
        text id PK
        text title "ปัญหา/เรื่องที่เกิดเหตุ"
        text system_id FK
        text severity "critical | high | medium | low"
        text status "investigating | mitigated | resolved"
        text occurred_at "ISO-8601 เวลาเกิดเหตุ"
        text resolved_at "ISO-8601 เวลาแก้ไขเสร็จ (nullable)"
        integer duration_minutes "คำนวณอัตโนมัติ"
        text description "รายละเอียดปัญหา"
        text root_cause "สาเหตุ"
        text resolution "วิธีการแก้ไข"
        text created_by FK
        text updated_by FK
        text created_at
        text updated_at
    }
```

---

## การออกแบบ API Endpoints (Hono on Cloudflare Workers)

| กลุ่ม | Method & Path | หน้าที่ | สิทธิ์ |
| :--- | :--- | :--- | :--- |
| **Auth** | `POST /api/auth/request-otp` | ตรวจสอบอีเมลใน Whitelist, สร้าง OTP 6 หลัก (rate-limit 60 วินาที), ส่งอีเมล | Public |
| | `POST /api/auth/verify-otp` | ตรวจสอบ OTP (สูงสุด 5 ครั้ง, หมดอายุ 10 นาที), ตั้งค่า `HttpOnly` Session Cookie | Public |
| | `POST /api/auth/logout` | ลบ Session ใน D1 และล้าง Cookie | Authenticated |
| | `GET /api/auth/me` | ดึงข้อมูลผู้ใช้งานปัจจุบันและสิทธิ์ | Authenticated |
| **Incidents** | `GET /api/incidents` | ดึงรายการ Incident รองรับ filter `from`, `to`, `year`, `month`, `systemId`, `severity`, `status`, `q` | Authenticated |
| | `GET /api/incidents/:id` | ดูรายละเอียด Incident รายเคส | Authenticated |
| | `POST /api/incidents` | บันทึก Incident ใหม่ (คำนวณ `duration_minutes` อัตโนมัติ) | `admin`, `member` |
| | `PATCH /api/incidents/:id` | แก้ไข Incident | `admin`, `member` |
| | `DELETE /api/incidents/:id` | ลบ Incident | `admin`, หรือเจ้าของ (`member`) |
| **Dashboard** | `GET /api/dashboard/summary` | สรุป KPI รายปี (`year`, `systemId`): จำนวนทั้งหมด, Critical/High, Open, MTTR, กราฟรายเดือน, กราฟแยกตามระบบ | Authenticated |
| **Systems** | `GET /api/systems` | รายชื่อระบบทั้งหมด (ใช้ใน Dropdown และ Filter) | Authenticated |
| | `POST /api/systems` | เพิ่มระบบใหม่ (เช่น `I-Loan`) + เลือกสี | `admin` |
| | `PATCH /api/systems/:id` | แก้ไขชื่อ/สี/สถานะของระบบ | `admin` |
| **Users** | `GET /api/admin/users` | รายชื่อผู้ใช้งานทั้งหมด | `admin` |
| | `POST /api/admin/users` | เพิ่มอีเมลผู้ใช้งานใหม่ + กำหนด Role | `admin` |
| | `PATCH /api/admin/users/:id` | แก้ไขชื่อ/Role หรือเปิด-ปิดการใช้งาน (`is_active`, ปิดแล้ว revoke session ทันที) | `admin` |
| | `DELETE /api/admin/users/:id` | ลบผู้ใช้งาน (ป้องกันการลบ Admin คนสุดท้าย) | `admin` |

---

## โครงสร้างหน้าจอ (UI / UX Pages)

1. **หน้า Login (`/login`)**
   - Step 1: กรอกอีเมล → กด "ส่งรหัส OTP" (มีตัวนับถอยหลัง 60 วินาทีก่อนส่งซ้ำ)
   - Step 2: กรอกรหัส OTP 6 หลัก (รองรับการวาง Paste ทั้ง 6 หลัก) → เข้าสู่ระบบ
   - ใน Local Dev Mode หากตั้ง `EMAIL_PROVIDER=console` จะมีแถบแจ้งเตือนแสดงรหัส OTP ให้ทดสอบได้ทันทีโดยไม่ต้องต่อ Email จริง
2. **หน้าปฏิทิน Incident (`/calendar` — หน้าแรกหลัง Login)**
   - แถบเครื่องมือด้านบน: สลับมุมมอง **รายวัน (Day) / รายเดือน (Month) / รายปี (Year)**, ปุ่ม `< วันนี้ >`, ตัวกรองตาม **ระบบ**, **Severity**, **Status**, และช่องค้นหา
   - **Month View:** ตารางปฏิทิน 7 วัน วันที่มีเหตุจะไฮไลต์และแสดงแถบสีตามระดับ Severity + ชื่อระบบ/เรื่อง กดที่วันใดก็ได้จะเปิด **Day Detail Drawer** ด้านขวา แสดง Incident ทั้งหมดในวันนั้นพร้อมปุ่มบันทึกเพิ่มทันที
   - **Day View:** แสดงรายละเอียด Incident ของวันนั้นแบบ Timeline card (เวลาเกิดเหตุ – เวลาแก้ไขเสร็จ, ระยะเวลา, สาเหตุ, การแก้ไข)
   - **Year View:** แสดงปฏิทิน 12 เดือนแบบ Heatmap (สีเข้มตามความรุนแรงสูงสุดของวันนั้น) กดที่วันเพื่อดูเคส หรือกดที่ชื่อเดือนเพื่อซูมเข้า Month View
3. **Modal / ฟอร์มบันทึกและแก้ไข Incident**
   - ฟิลด์: เรื่องที่เกิดเหตุ, ระบบ (Dropdown เช่น `I-Loan`), ระดับความสำคัญ (`Critical` / `High` / `Medium` / `Low`), สถานะ (`Investigating` / `Mitigated` / `Resolved`), วัน-เวลาเกิดเหตุ (โซนเวลา `Asia/Bangkok`), วัน-เวลาแก้ไขเสร็จ (คำนวณ Downtime อัตโนมัติ), รายละเอียด/สาเหตุ/การแก้ไข
4. **หน้า Dashboard (`/dashboard`)**
   - ตัวกรอง: **ปี (Year)** และ **ระบบ (ทุกระบบ หรือเลือกเฉพาะระบบ เช่น `I-Loan`)**
   - **4 KPI Cards:** Incident ทั้งหมดในปีนี้, Incident สำคัญ (Critical + High), เคสที่ยังไม่ปิด, เวลาแก้ไขเฉลี่ย (MTTR)
   - **กราฟ (Recharts):**
     - Stacked Bar Chart: จำนวน Incident รายเดือน (ม.ค. – ธ.ค.) แยกสีตาม Severity
     - Bar Chart: เปรียบเทียบจำนวน Incident แยกตามระบบ
   - **ตารางรายการเคสทั้งปี:** ค้นหา กรอง และ **Export เป็นไฟล์ CSV** ได้ฟรี
5. **หน้าตั้งค่าระบบและผู้ใช้งาน (`/admin` — เฉพาะ `admin`)**
   - แท็บ **จัดการผู้ใช้งาน (Users Setup):** เพิ่ม/แก้ไข/เปิด-ปิด/ลบ ผู้ใช้งาน และดูเวลาเข้าสู่ระบบล่าสุด
   - แท็บ **จัดการรายชื่อระบบ (Systems Setup):** เพิ่ม/แก้ไขชื่อระบบและสีประจำระบบ (เริ่มด้วยระบบตัวอย่าง เช่น `I-Loan`, `Core Banking`, `Mobile App`, `Website / Portal`)

---

## โครงสร้างไฟล์ที่จะสร้าง (Proposed Changes)

โปรเจกต์ปัจจุบันยังเป็นโฟลเดอร์เริ่มต้น (มีเพียง `AGENTS.md` และ `docs/`) จึงจะสร้างโครงสร้างโปรเจกต์ใหม่ทั้งหมดใน `d:\Antigravity\Incident System`:

### 1. Project & Cloudflare Configuration
- #### [NEW] `package.json`
  ตั้งค่า dependencies: `react`, `react-dom`, `react-router-dom`, `hono`, `recharts`, `lucide-react`, `tailwindcss`, `@cloudflare/vite-plugin`, `wrangler`, `vitest`, `typescript`
- #### [NEW] `wrangler.jsonc`
  ตั้งค่า Cloudflare Worker, Static Assets (`not_found_handling: "single-page-application"`), D1 binding (`DB`), `observability: { enabled: true, traces: { enabled: true } }`, และ vars (`EMAIL_PROVIDER`, `EMAIL_FROM`, `INITIAL_ADMIN_EMAIL`)
- #### [NEW] `vite.config.ts` & `tsconfig.json` & `tsconfig.worker.json`
  ตั้งค่า Vite + `@cloudflare/vite-plugin` + Tailwind CSS เพื่อให้รัน Frontend และ Worker API พร้อมกันในคำสั่งเดียว
- #### [NEW] `.dev.vars.example` & `.gitignore`
  ตัวอย่างค่า Secret สำหรับ local (`BREVO_API_KEY`, `SESSION_SECRET`, `INITIAL_ADMIN_EMAIL`)

---

### 2. Database Migrations & Seed
- #### [NEW] `migrations/0001_init.sql`
  สร้างตาราง `users`, `otp_codes`, `sessions`, `systems`, `incidents` พร้อม Indexes สำหรับ query ตามวันที่ (`occurred_at`), ระบบ (`system_id`), และ severity
- #### [NEW] `migrations/0002_seed_systems.sql`
  ข้อมูลระบบเริ่มต้น (`I-Loan`, `Core API`, `Mobile App`, `Web Portal`) เพื่อให้พร้อมทดลองใช้งานทันที

---

### 3. Cloudflare Worker Backend (`worker/`)
- #### [NEW] `worker/index.ts`
  Entry point ของ Hono API พร้อม error handler, security headers, และ route mounting
- #### [NEW] `worker/types.ts`
  TypeScript types สำหรับ Cloudflare `Env` bindings, DB rows, และ Authenticated Context
- #### [NEW] `worker/lib/crypto.ts`
  ฟังก์ชัน Web Crypto API: สร้าง OTP 6 หลักแบบ cryptographically secure, hash SHA-256 สำหรับ OTP และ Session Token, สร้าง UUID
- #### [NEW] `worker/services/email.ts`
  Pluggable Email Sender รองรับ `brevo` (Free 300/day ไม่ต้องมีโดเมน), `resend` (สำหรับมีโดเมน), และ `console` (Local dev)
- #### [NEW] `worker/middleware/auth.ts`
  Middleware ตรวจสอบ Session Cookie จาก D1, แนบ `user` เข้า context, และ helper `requireRole('admin' | 'member')`
- #### [NEW] `worker/routes/auth.ts`
  Endpoint `/api/auth/*` (request-otp, verify-otp, logout, me) พร้อมระบบ auto-bootstrap `INITIAL_ADMIN_EMAIL`
- #### [NEW] `worker/routes/incidents.ts`
  CRUD สำหรับ `/api/incidents/*` พร้อม validation เวลาเกิดเหตุ/เวลาแก้ไขเสร็จ และคำนวณ `duration_minutes`
- #### [NEW] `worker/routes/dashboard.ts`
  Aggregation queries บน D1 สำหรับ `/api/dashboard/summary` (KPI, รายเดือน 12 เดือน, รายระบบ)
- #### [NEW] `worker/routes/systems.ts`
  CRUD สำหรับ `/api/systems/*`
- #### [NEW] `worker/routes/users.ts`
  CRUD สำหรับ `/api/admin/users/*` (ป้องกันการลบหรือปิดสิทธิ์ Admin คนสุดท้าย และ revoke session เมื่อปิด user)

---

### 4. React Frontend (`src/`)
- #### [NEW] `src/index.css` & `src/main.tsx` & `src/App.tsx`
  ธีมสีสะอาดทันสมัย (Light mode พร้อมสี Severity ชัดเจน: แดง/ส้ม/เหลือง/ฟ้า), Routing พร้อม ProtectedRoute และ AdminRoute
- #### [NEW] `src/lib/api.ts` & `src/lib/date.ts`
  Typed API client และฟังก์ชันจัดการวันที่/เวลา (Timezone `Asia/Bangkok`, แสดงชื่อเดือนภาษาไทย, คำนวณระยะเวลา Downtime)
- #### [NEW] `src/context/AuthContext.tsx`
  จัดการสถานะผู้ใช้งานปัจจุบัน, login/logout, และ role helpers
- #### [NEW] `src/components/Layout.tsx`
  Sidebar / Top navigation bar (ปฏิทิน, Dashboard, ตั้งค่าผู้ใช้งาน & ระบบ, ปุ่มบันทึก Incident ด่วน, ข้อมูลผู้ใช้ & ออกจากระบบ)
- #### [NEW] `src/pages/LoginPage.tsx`
  หน้ากรอกอีเมลรับ OTP และกรอกรหัส 6 หลัก
- #### [NEW] `src/pages/CalendarPage.tsx`
  หน้าหลักปฏิทินพร้อมตัวกรอง และสวิตช์สลับมุมมอง
- #### [NEW] `src/components/calendar/MonthView.tsx`, `DayView.tsx`, `YearView.tsx`, `DayDetailDrawer.tsx`
  คอมโพเนนต์ปฏิทินทั้ง 3 มุมมองและแผงแสดงรายการเคสประจำวัน
- #### [NEW] `src/components/incidents/IncidentFormModal.tsx`
  ฟอร์มบันทึกและแก้ไข Incident (พร้อมคำนวณระยะเวลาแก้ไขแบบ Real-time)
- #### [NEW] `src/pages/DashboardPage.tsx`
  หน้า Dashboard รายปี/รายระบบ พร้อม KPI Cards, Recharts กราฟรายเดือน/รายระบบ, ตารางสรุป และปุ่ม Export CSV
- #### [NEW] `src/pages/AdminPage.tsx`
  หน้า Setup User Login (Whitelist + Roles + Active/Inactive) และจัดการรายชื่อระบบ (Systems)

---

### 5. Documentation & Deployment Guide
- #### [NEW] `README.md`
  คู่มือการรันทดสอบในเครื่อง (Local Dev) และการ Deploy ขึ้น Cloudflare Workers ฟรีทีละขั้นตอน (สร้าง D1, รัน Migration, สมัคร Brevo Free API Key, ตั้งค่า Secrets, และ `wrangler deploy`)

---

## แผนการตรวจสอบและทดสอบ (Verification Plan)

### 1. Automated Tests & Typecheck
- รัน TypeScript type-check ทั้งฝั่ง Frontend และ Worker: `npm.cmd run typecheck`
- รัน Unit & API Integration Tests ด้วย Vitest (`worker/__tests__/`):
  - ทดสอบ Flow ขอ OTP → ตรวจสอบการ Reject อีเมลที่ไม่อยู่ใน Whitelist → ยืนยัน OTP → ได้ Session Cookie
  - ทดสอบสิทธิ์ RBAC (`viewer` สร้าง Incident ไม่ได้, `member` เข้าหน้า Admin ไม่ได้, `admin` จัดการ User ได้)
  - ทดสอบ CRUD Incident + คำนวณ `duration_minutes` + Dashboard summary aggregation (เช่น กรองระบบ `I-Loan` ประจำปี)
  - คำสั่ง: `npm.cmd test`
- ทดสอบ Production Build: `npm.cmd run build`

### 2. Local End-to-End Verification
- รัน local D1 migrations (`npx.cmd wrangler d1 migrations apply incident-calendar-db --local`)
- สตาร์ท dev server (`npm.cmd run dev`) และทดสอบจริงบนเบราว์เซอร์ทุก Flow:
  1. Login ด้วย `INITIAL_ADMIN_EMAIL` ผ่าน OTP (Dev Console Mode)
  2. ไปหน้า Admin เพิ่ม User ใหม่ (Member/Viewer) และเพิ่ม/ตรวจสอบระบบ `I-Loan`
  3. บันทึก Incident ตัวอย่างหลายเคสในหลายเดือนและหลายระดับ Severity (Critical/High/Medium/Low)
  4. ทดสอบปฏิทินทั้ง 3 มุมมอง (วัน / เดือน / ปี) และคลิกดูรายละเอียดในวันที่มีเหตุ
  5. เปิดหน้า Dashboard กรองเฉพาะระบบ `I-Loan` เพื่อดูจำนวน Incident สำคัญและกราฟภาพรวมทั้งปี + ทดสอบ Export CSV

---

## แผนแบ่งงาน Multi-Agent (3-Agent Execution Strategy)

> [!IMPORTANT]
> **ข้อสำคัญเรื่องการระบุ Model เฉพาะของแต่ละ Agent:**
> - ในโหมดแชทปกติ (`invoke_subagent`) ระบบรองรับการเลือกโมเดลเฉพาะระดับ tier (`inherit`, `flash_lite`, `flash`, `pro`) **ไม่สามารถระบุชื่อโมเดลเฉพาะ** อย่าง `Gemini 4 Carbon : High`, `Gemini 4 Hydrogen : Extra High`, หรือ `Gemini 4 Neon : High` ได้โดยตรง
> - **ทางเลือกที่ 1 (แนะนำหากต้องการปักหมุด Model รายตัวตามที่ระบุ):** หลังจากอนุมัติแผนนี้ ให้พิมพ์ **`/teamwork`** (หรือ **`/swarm`**) พร้อมอ้างอิงแผนนี้ เพื่อให้ระบบเปิดโหมดทีมที่สามารถปักหมุด Model ราย Agent จากรายการโมเดลที่ระบบรองรับได้จริง (และสามารถสลับโมเดลของ Coordinator เองได้ด้วย)
> - **ทางเลือกที่ 2 (รันต่อในแชทนี้ทันที):** แยกบทบาททำงาน 3 Agents เหมือนกัน โดยแชทหลักเป็น **Agent 1 (Orchestrator)** และเรียก Subagent แยกสำหรับ **Agent 2 (Coding)** และ **Agent 3 (Debug)** ด้วย model tier ที่สูงที่สุดที่มี (`pro` / `inherit`)

### บทบาทและความรับผิดชอบของแต่ละ Agent

| Agent | บทบาท (Role) | Target Model | หน้าที่รับผิดชอบหลัก |
| :--- | :--- | :--- | :--- |
| **Agent 1** | **Orchestrator** (Project Manager / Tech Lead) | `Gemini 4 Carbon : High` | คุมแผนงานทั้งหมด แบ่งงานเป็น 4 เฟส มอบหมายงานให้ Agent 2 และ Agent 3 ตรวจรับ Gate ของแต่ละเฟส ตัดสินใจเมื่อมีประเด็นทางเทคนิค และสรุป Walkthrough ส่งมอบ |
| **Agent 2** | **Coding** (Full-Stack Developer) | `Gemini 4 Hydrogen : Extra High` | เขียนโค้ดทั้งหมดของโปรเจกต์ (Config, D1 Migrations, Hono Worker API, Email OTP, React UI, Unit/Integration Tests, README) และแก้ไขโค้ดตามรายการบั๊คจาก Agent 3 |
| **Agent 3** | **Debug** (QA / UAT / Security Reviewer) | `Gemini 4 Neon : High` | ตรวจโค้ด รัน `typecheck` / `test` / `build` ตรวจหาบั๊ค ทำ UAT End-to-End ทุกฟีเจอร์ และทำ Security Review พร้อมออกรายงาน `PASS` / `FAIL` (ระบุจุดแก้ชัดเจนส่งกลับให้ Agent 2) |

### ลำดับการทำงานแบบ Phase-Gate (Workflow)

```mermaid
flowchart TD
    O1["Agent 1 (Orchestrator)\nกำหนดขอบเขต Phase & มอบหมายงาน"] --> C1["Agent 2 (Coding)\nเขียนโค้ด + Unit Tests ของ Phase นั้น"]
    C1 --> D1["Agent 3 (Debug)\nรัน Test / ตรวจบั๊ค / UAT / Security Review"]
    D1 -->|"พบ Bug หรือช่องโหว่ (FAIL)"| Fix["ส่ง Defect Report กลับ Agent 2"]
    Fix --> C1
    D1 -->|"ผ่านเกณฑ์ทั้งหมด (PASS)"| Gate{"Agent 1 (Orchestrator)\nตรวจรับ Phase Gate"}
    Gate -->|"ยังมี Phase ถัดไป"| O1
    Gate -->|"ครบทุก Phase"| Done["สรุปผลและสร้าง Walkthrough ส่งมอบ"]
```

### แผนการส่งมอบรายเฟส (4 Phases)

1. **Phase 1: Project Scaffold & D1 Database**
   - **Agent 2 (Coding):** สร้าง `package.json`, `wrangler.jsonc` (พร้อม `observability`), `vite.config.ts`, TypeScript configs, `migrations/0001_init.sql`, `migrations/0002_seed_systems.sql`, `.dev.vars.example`
   - **Agent 3 (Debug):** ตรวจ `npm.cmd install`, รัน local D1 migration, ตรวจ schema constraints & indexes
2. **Phase 2: Cloudflare Worker Backend API & Auth OTP**
   - **Agent 2 (Coding):** เขียน `worker/` ทั้งหมด (Hono routes: Auth OTP + Whitelist + RBAC, Incidents CRUD, Dashboard summary, Systems, Admin Users, Brevo/Resend/Console Email Service) และ Vitest API integration tests
   - **Agent 3 (Debug):** รัน `typecheck` + `npm.cmd test`, ทำ **Security Review** เฉพาะฝั่ง Backend (OTP brute-force/rate-limit/expiry, SHA-256 hashing, Cookie flags, Parameterized SQL, RBAC bypass, Admin lockout protection)
3. **Phase 3: React Frontend UI (Calendar, Dashboard, Admin, Login)**
   - **Agent 2 (Coding):** เขียน `src/` ทั้งหมด (Login OTP 2-step, Calendar Day/Month/Year + DayDetailDrawer, Incident Form Modal + Auto Downtime, Dashboard รายปี/รายระบบ + Recharts + Export CSV, Admin Setup Users & Systems)
   - **Agent 3 (Debug):** รัน `npm.cmd run build`, ตรวจ edge cases ของวันที่/Timezone `Asia/Bangkok` (ข้ามเดือน/ข้ามปี/ปีอธิกสุรทิน), ตรวจ XSS / CSV Formula Injection
4. **Phase 4: Full UAT, Final Security Sign-off & Deployment Docs**
   - **Agent 3 (Debug):** ทำ **UAT End-to-End** บน local server (`npm.cmd run dev`) ครบทุก User Journey (Login OTP → Admin Setup User/System → บันทึก Incident → ดูปฏิทิน Day/Month/Year → ดู Dashboard กรองระบบ `I-Loan` → ทดสอบสิทธิ์ `viewer`/`member` → Export CSV)
   - **Agent 2 (Coding):** เขียน `README.md` คู่มือ Deploy ฟรีบน Cloudflare Workers + D1 + Brevo และแก้จุดตกหล่นสุดท้าย (ถ้ามี)
   - **Agent 1 (Orchestrator):** ตรวจรับงานขั้นสุดท้ายและจัดทำ `walkthrough.md` พร้อมหลักฐานการทดสอบ

---

## จุดที่ขอให้ผู้ใช้ตรวจสอบก่อนเริ่มลงมือทำ (User Review Required)

> [!TIP]
> กรุณายืนยัน 2 เรื่องก่อนเริ่มลงมือทำครับ:
> 1. **รูปแบบการรัน 3 Agents:** ต้องการใช้ **`/teamwork`** เพื่อปักหมุด Model ราย Agent ตามที่ระบุ (แนะนำ) หรือให้รันต่อในแชทนี้ด้วย Subagent ปกติ (`pro`/`inherit`)?
> 2. **ฟิลด์ Incident:** ฟิลด์ที่ออกแบบไว้ครบถ้วนแล้ว หรือต้องการเพิ่มฟิลด์อื่น (เช่น ผู้รับผิดชอบ / ลิงก์ Ticket / ผลกระทบลูกค้า) เพิ่มเติมหรือไม่?

