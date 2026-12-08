# Incident Calendar (Cloudflare Workers + D1 + Email OTP)

เว็บแอปพลิเคชัน **Incident Calendar** สำหรับบันทึก ติดตาม และวิเคราะห์เหตุการณ์ขัดข้อง (**Incident**) ของระบบต่างๆ ในองค์กร พัฒนาและรันทั้งหมดบน **Cloudflare Workers + Workers Static Assets + Cloudflare D1** (100% Free Tier)

---

## สถาปัตยกรรมระบบ (100% Free-Tier Stack)

- **Frontend:** React + TypeScript + Vite + Tailwind CSS + Recharts + Lucide Icons (เสิร์ฟผ่าน Workers Static Assets แบบ SPA)
- **Backend API:** Hono REST API รันบน Cloudflare Workers (`/api/*`)
- **Database:** Cloudflare D1 (SQLite Serverless — ฟรี 5M reads/วัน, 100K writes/วัน, 5 GB)
- **Authentication:** Email OTP 6 หลัก (Whitelist-only เฉพาะผู้ใช้งานที่ Admin เพิ่มไว้) + `HttpOnly` Session Cookie
- **Email Provider:**
  - **Console Mode** (`EMAIL_PROVIDER=console`) สำหรับทดสอบในเครื่อง (แสดง OTP ใน Terminal และหน้า Login)
  - **Brevo Free Tier** (`EMAIL_PROVIDER=brevo`) ส่งอีเมลฟรี 300 ฉบับ/วัน ใช้ Gmail ที่ยืนยันตัวตนแล้วเป็นผู้ส่งได้ ไม่ต้องมีโดเมนส่วนตัว
  - **Resend** (`EMAIL_PROVIDER=resend`) รองรับการสลับใช้งานเมื่อมีโดเมนของตัวเองในอนาคต

---

## ฟีเจอร์หลัก (Key Features)

1. **Email OTP Login & Whitelist Access Control**
   - เฉพาะอีเมลที่อยู่ในตาราง `users` และสถานะ `Active` เท่านั้นจึงจะขอ OTP และเข้าสู่ระบบได้
   - Auto-bootstrap Admin คนแรกจาก `INITIAL_ADMIN_EMAIL` (เฉพาะเมื่อยังไม่มี Admin ในระบบ)
   - Rate-limit ขอ OTP ซ้ำ 60 วินาที, OTP หมดอายุใน 10 นาที, ล็อกเมื่อกรอกผิดครบ 5 ครั้ง, เก็บ OTP และ Session Token แบบ SHA-256 hash
2. **Role-Based Access Control (RBAC)**
   - **`admin`**: ดูปฏิทิน/Dashboard, บันทึก/แก้ไข/ลบ Incident ทั้งหมด, จัดการผู้ใช้งาน และจัดการรายชื่อระบบ
   - **`member`**: ดูปฏิทิน/Dashboard, บันทึก/แก้ไข Incident และลบเฉพาะ Incident ที่ตัวเองสร้าง
   - **`viewer`**: ดูปฏิทินและ Dashboard อย่างเดียว
3. **ปฏิทิน Incident 3 มุมมอง (`Asia/Bangkok`, UTC+7)**
   - **รายวัน (Day View):** Timeline แสดงเวลาเกิดเหตุ–แก้ไขเสร็จ, Downtime, สาเหตุ และวิธีแก้ไข
   - **รายเดือน (Month View):** ตารางปฏิทิน 7 วัน ไฮไลต์วันที่มีเหตุ พร้อม **Day Detail Drawer** ด้านขวา
   - **รายปี (Year View):** ปฏิทิน 12 เดือนแบบ Heatmap แสดงสีตามความรุนแรงสูงสุดของวันนั้น คลิกชื่อเดือนเพื่อซูมเข้า Month View ได้
   - ค้นหาและกรองตาม **ระบบ**, **Severity** (`Critical` / `High` / `Medium` / `Low`), **Status** (`Investigating` / `Mitigated` / `Resolved`), และคำค้นหา
4. **Dashboard สรุปภาพรวมรายปี & Export CSV**
   - กรองตาม **ปี**, **ระบบ** (เช่น `I-Loan`), และ **Severity**
   - 4 KPI Cards: จำนวนทั้งหมด, เคสสำคัญ (`Critical + High`), เคสที่ยังไม่ปิด (`Open`), และเวลาแก้ไขเฉลี่ย (**MTTR**)
   - กราฟ Recharts: Stacked Bar Chart รายเดือน และกราฟเปรียบเทียบแยกตามระบบ
   - ตารางสรุปทั้งปี พร้อมปุ่ม **Export CSV** (UTF-8 BOM เปิดภาษาไทยใน Excel ได้ทันที + ป้องกัน CSV Formula Injection)
5. **Admin Setup (`/admin`)**
   - จัดการ Whitelist ผู้ใช้งาน (เพิ่ม, เปลี่ยน Role, เปิด/ปิด Active พร้อมเพิกถอน Session ทันที, ลบโดยป้องกันการลบ/ลดสิทธิ์ Admin คนสุดท้าย)
   - จัดการรายชื่อระบบและสีประจำระบบ (เริ่มต้นมี `I-Loan`, `Core API`, `Mobile App`, `Web Portal`)

---

## การรันทดสอบในเครื่อง (Local Development)

> **หมายเหตุสำหรับ Windows PowerShell:** หาก Execution Policy บล็อกสคริปต์ `npm.ps1` ให้ใช้ `npm.cmd` และ `npx.cmd` แทน `npm` และ `npx`

### 1. ติดตั้ง Dependencies

```powershell
npm.cmd install
```

### 2. สร้าง Database Schema & Seed ระบบเริ่มต้นบน Local D1

```powershell
npm.cmd run db:migrate:local
```

คำสั่งนี้จะรันไฟล์ใน `migrations/`:
- `0001_init.sql`: สร้างตาราง `users`, `otp_codes`, `sessions`, `systems`, `incidents` และ indexes
- `0002_seed_systems.sql`: เพิ่มระบบตัวอย่าง `I-Loan`, `Core API`, `Mobile App`, `Web Portal`

### 3. (ทางเลือก) ตั้งค่า `.dev.vars` สำหรับ Local Secrets

คัดลอก `.dev.vars.example` เป็น `.dev.vars` หากต้องการปรับค่าเฉพาะเครื่อง:

```powershell
Copy-Item .dev.vars.example .dev.vars
```

ค่าเริ่มต้นใน `wrangler.jsonc` ใช้ `EMAIL_PROVIDER=console` และ `INITIAL_ADMIN_EMAIL=admin@example.com` พร้อมใช้งานทันทีโดยไม่ต้องต่อ Email จริง

### 4. สตาร์ท Dev Server (Frontend + Worker API + Local D1)

```powershell
npm.cmd run dev
```

1. เปิดเบราว์เซอร์ไปที่ URL ที่ Vite แสดง (เช่น `http://localhost:5173`)
2. กรอกอีเมล `admin@example.com` แล้วกด **ส่งรหัส OTP**
3. ในโหมด Local Dev Console จะมีแถบ **Dev Mode OTP** แสดงรหัส 6 หลักพร้อมปุ่ม **กรอกอัตโนมัติ** (และแสดงใน terminal logs ด้วย)
4. เข้าสู่ระบบแล้วไปที่เมนู **ตั้งค่าผู้ใช้งาน & ระบบ** เพื่อเพิ่มผู้ใช้งานทีมและระบบขององค์กรได้ทันที

### 5. คำสั่งตรวจสอบโค้ด (Typecheck, Test, Build)

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

---

## คู่มือ Deploy ออนไลน์ฟรี 100% บน Cloudflare Workers

ทำตามขั้นตอนต่อไปนี้เพื่อนำระบบขึ้นใช้งานจริงที่ `https://incident-calendar.<your-subdomain>.workers.dev` (มี HTTPS อัตโนมัติ ไม่เสียค่าใช้จ่าย):

### ขั้นตอนที่ 1: เข้าสู่ระบบ Cloudflare CLI

```powershell
npx.cmd wrangler login
```

### ขั้นตอนที่ 2: สร้าง Cloudflare D1 Database บน Production

```powershell
npx.cmd wrangler d1 create incident-calendar-db
```

คัดลอกค่า `database_id` ที่ได้จากผลลัพธ์คำสั่ง มาแทนที่ `"00000000-0000-0000-0000-000000000000"` ในไฟล์ `wrangler.jsonc`:

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "incident-calendar-db",
    "database_id": "<YOUR_REAL_D1_DATABASE_ID>",
    "migrations_dir": "migrations"
  }
]
```

### ขั้นตอนที่ 3: รัน Migration ขึ้น Remote D1

```powershell
npm.cmd run db:migrate:remote
```

### ขั้นตอนที่ 4: สมัคร Brevo Free Tier สำหรับส่ง Email OTP (ฟรี 300 อีเมล/วัน)

1. สมัครบัญชีฟรีที่ [Brevo](https://www.brevo.com/)
2. ไปที่ **Senders, Domains & Dedicated IPs -> Senders** แล้วเพิ่มและยืนยันอีเมลผู้ส่ง (ใช้ Gmail ส่วนตัวหรืออีเมลองค์กรได้โดยไม่ต้องซื้อโดเมน)
3. ไปที่ **SMTP & API -> API Keys** แล้วสร้าง API Key ใหม่ (`xkeysib-...`)

### ขั้นตอนที่ 5: ตั้งค่า Secrets และ Environment Variables สำหรับ Production

ตั้งค่า Secret ผ่าน Wrangler (ห้ามใส่ค่า Secret ลงใน `wrangler.jsonc` โดยตรง):

```powershell
npx.cmd wrangler secret put SESSION_SECRET
# ใส่ข้อความสุ่มความยาวอย่างน้อย 32 ตัวอักษร เช่นจาก `node -e "console.log(crypto.randomBytes(32).toString('hex'))"`

npx.cmd wrangler secret put BREVO_API_KEY
# ใส่ Brevo API Key ที่สร้างไว้
```

จากนั้นอัปเดต `vars` ในไฟล์ `wrangler.jsonc` ให้ตรงกับ Production:

```jsonc
"vars": {
  "EMAIL_PROVIDER": "brevo",
  "EMAIL_FROM": "your-verified-sender@gmail.com",
  "EMAIL_FROM_NAME": "Incident Calendar",
  "INITIAL_ADMIN_EMAIL": "your-admin@company.com",
  "ENVIRONMENT": "production"
}
```

> **ข้อควรจำ:** หากแก้ไข binding ใน `wrangler.jsonc` สามารถรัน `npm.cmd run cf-typegen` เพื่ออัปเดต `worker-configuration.d.ts` ให้ตรงกันได้

### ขั้นตอนที่ 6: Build และ Deploy ขึ้น Cloudflare Workers

```powershell
npm.cmd run build
npx.cmd wrangler deploy
```

เมื่อ Deploy เสร็จสิ้น สามารถเปิด URL `https://incident-calendar.<your-subdomain>.workers.dev` แล้วเข้าสู่ระบบด้วยอีเมล `INITIAL_ADMIN_EMAIL` เพื่อรับ OTP จริงทางอีเมลได้ทันที

---

## การสลับไปใช้ Resend (เมื่อมีโดเมนส่วนตัวในอนาคต)

หากองค์กรมีโดเมนที่ยืนยัน DNS บน [Resend](https://resend.com/) แล้ว สามารถสลับ Provider ได้โดยไม่ต้องแก้โค้ด:

1. ตั้งค่า API Key ของ Resend:
   ```powershell
   npx.cmd wrangler secret put RESEND_API_KEY
   ```
2. เปลี่ยนค่าใน `wrangler.jsonc`:
   - `"EMAIL_PROVIDER": "resend"`
   - `"EMAIL_FROM": "noreply@yourdomain.com"`
3. รัน `npm.cmd run build` และ `npx.cmd wrangler deploy` อีกครั้ง
