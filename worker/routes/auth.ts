import { Hono } from "hono";
import {
  generateOtpCode,
  generateSessionToken,
  getSessionSecret,
  hashOtp,
  hashSessionToken,
  timingSafeEqualHex,
} from "../lib/crypto";
import { normalizeEmail, parseJsonObject } from "../lib/validation";
import {
  clearSessionCookie,
  requireAuth,
  SESSION_TTL_SECONDS,
  setSessionCookie,
} from "../middleware/auth";
import { sendOtpEmail } from "../services/email";
import { mapUserRow, type AppEnv, type OtpCodeRow, type UserRow } from "../types";

const OTP_TTL_MINUTES = 10;
const OTP_COOLDOWN_SECONDS = 60;
const OTP_MAX_ATTEMPTS = 5;
const OTP_CODE_REGEX = /^\d{6}$/;

export const authRoutes = new Hono<AppEnv>();

/**
 * POST /api/auth/request-otp
 * Validates whitelist membership (auto-bootstrapping INITIAL_ADMIN_EMAIL on first use),
 * enforces a 60-second resend cooldown, stores a SHA-256 hashed 6-digit OTP, and dispatches email.
 */
authRoutes.post("/request-otp", async (c) => {
  const body = await parseJsonObject(c);
  if (!body) {
    return c.json({ error: "รูปแบบข้อมูล JSON ไม่ถูกต้อง" }, 400);
  }

  const email = normalizeEmail(body.email);
  if (!email) {
    return c.json({ error: "กรุณากรอกอีเมลให้ถูกต้อง" }, 400);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Auto-bootstrap initial admin ONLY if no admin exists in users table yet
  const initialAdminEmail = normalizeEmail(c.env.INITIAL_ADMIN_EMAIL);
  if (initialAdminEmail && email === initialAdminEmail) {
    const existingAdmin = await c.env.DB.prepare(
      `SELECT 1 AS ok FROM users WHERE role = 'admin' LIMIT 1`
    ).first<{ ok: number }>();

    if (!existingAdmin) {
      await c.env.DB.prepare(
        `INSERT OR IGNORE INTO users (id, email, name, role, is_active, created_at, updated_at)
         VALUES (?, ?, ?, 'admin', 1, ?, ?)`
      )
        .bind(crypto.randomUUID(), email, "System Admin", nowIso, nowIso)
        .run();
    }
  }

  const user = await c.env.DB.prepare(
    `SELECT id, email, name, role, is_active, last_login_at, created_at, updated_at
     FROM users
     WHERE email = ?
     LIMIT 1`
  )
    .bind(email)
    .first<UserRow>();

  if (!user || user.is_active !== 1) {
    return c.json(
      { error: "อีเมลนี้ไม่ได้รับอนุญาตให้เข้าใช้งาน หรือบัญชีถูกระงับการใช้งาน" },
      403
    );
  }

  // Enforce 60-second resend cooldown per email
  const latestOtp = await c.env.DB.prepare(
    `SELECT id, created_at
     FROM otp_codes
     WHERE email = ?
     ORDER BY created_at DESC
     LIMIT 1`
  )
    .bind(email)
    .first<{ id: string; created_at: string }>();

  if (latestOtp) {
    const elapsedMs = nowMs - Date.parse(latestOtp.created_at);
    if (Number.isFinite(elapsedMs) && elapsedMs < OTP_COOLDOWN_SECONDS * 1000) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((OTP_COOLDOWN_SECONDS * 1000 - elapsedMs) / 1000)
      );
      c.header("Retry-After", String(retryAfterSeconds));
      return c.json(
        {
          error: `กรุณารอ ${retryAfterSeconds} วินาทีก่อนขอรหัส OTP ใหม่`,
          retryAfterSeconds,
        },
        429
      );
    }
  }

  const secret = getSessionSecret(c.env);
  const code = generateOtpCode();
  const codeHash = await hashOtp(email, code, secret);
  const otpId = crypto.randomUUID();
  const expiresAt = new Date(nowMs + OTP_TTL_MINUTES * 60_000).toISOString();

  // Invalidate any previously unconsumed OTPs for this email before creating a fresh one
  await c.env.DB.prepare(
    `UPDATE otp_codes SET consumed_at = ? WHERE email = ? AND consumed_at IS NULL`
  )
    .bind(nowIso, email)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO otp_codes (id, email, code_hash, expires_at, attempts, consumed_at, created_at)
     VALUES (?, ?, ?, ?, 0, NULL, ?)`
  )
    .bind(otpId, email, codeHash, expiresAt, nowIso)
    .run();

  try {
    const delivery = await sendOtpEmail(c.env, {
      to: email,
      code,
      expiresMinutes: OTP_TTL_MINUTES,
    });

    const isDevConsole =
      c.env.ENVIRONMENT === "development" &&
      (c.env.EMAIL_PROVIDER || "console").trim().toLowerCase() === "console";

    return c.json({
      ok: true,
      message: "ส่งรหัส OTP ไปยังอีเมลเรียบร้อยแล้ว",
      expiresInMinutes: OTP_TTL_MINUTES,
      cooldownSeconds: OTP_COOLDOWN_SECONDS,
      ...(isDevConsole && delivery.devOtp ? { devOtp: delivery.devOtp } : {}),
    });
  } catch (err) {
    // Roll back OTP record if email delivery failed so user isn't blocked by cooldown
    await c.env.DB.prepare(`DELETE FROM otp_codes WHERE id = ?`)
      .bind(otpId)
      .run();
    console.error(
      JSON.stringify({
        message: "Failed to dispatch OTP email",
        email,
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return c.json(
      { error: "ไม่สามารถส่งอีเมล OTP ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง" },
      502
    );
  }
});

/**
 * POST /api/auth/verify-otp
 * Verifies a 6-digit OTP against its SHA-256 hash using constant-time comparison,
 * enforces a 5-attempt lockout, creates a 7-day D1 session, and sets HttpOnly cookie.
 */
authRoutes.post("/verify-otp", async (c) => {
  const body = await parseJsonObject(c);
  if (!body) {
    return c.json({ error: "รูปแบบข้อมูล JSON ไม่ถูกต้อง" }, 400);
  }

  const email = normalizeEmail(body.email);
  const rawCode = typeof body.code === "string" ? body.code.trim() : "";

  if (!email || !OTP_CODE_REGEX.test(rawCode)) {
    return c.json({ error: "กรุณากรอกอีเมลและรหัส OTP 6 หลักให้ถูกต้อง" }, 400);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const otp = await c.env.DB.prepare(
    `SELECT id, email, code_hash, expires_at, attempts, consumed_at, created_at
     FROM otp_codes
     WHERE email = ?
     ORDER BY created_at DESC
     LIMIT 1`
  )
    .bind(email)
    .first<OtpCodeRow>();

  if (!otp) {
    return c.json({ error: "รหัส OTP ไม่ถูกต้องหรือหมดอายุแล้ว" }, 400);
  }

  const isExpired =
    !Number.isFinite(Date.parse(otp.expires_at)) ||
    Date.parse(otp.expires_at) <= nowMs;

  if (isExpired) {
    return c.json({ error: "รหัส OTP หมดอายุแล้ว กรุณาขอรหัสใหม่" }, 400);
  }

  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    if (otp.consumed_at === null) {
      await c.env.DB.prepare(
        `UPDATE otp_codes SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL`
      )
        .bind(nowIso, otp.id)
        .run();
    }
    return c.json(
      { error: "กรอกรหัส OTP ผิดเกินจำนวนครั้งที่กำหนด กรุณาขอรหัส OTP ใหม่" },
      429
    );
  }

  if (otp.consumed_at !== null) {
    return c.json({ error: "รหัส OTP ถูกใช้งานแล้ว กรุณาขอรหัส OTP ใหม่" }, 400);
  }

  const secret = getSessionSecret(c.env);
  const providedHash = await hashOtp(email, rawCode, secret);
  const isValid = await timingSafeEqualHex(providedHash, otp.code_hash);

  if (!isValid) {
    const updatedOtp = await c.env.DB.prepare(
      `UPDATE otp_codes
       SET attempts = attempts + 1,
           consumed_at = CASE WHEN attempts + 1 >= ? THEN ? ELSE consumed_at END
       WHERE id = ? AND consumed_at IS NULL AND attempts < ?
       RETURNING attempts`
    )
      .bind(OTP_MAX_ATTEMPTS, nowIso, otp.id, OTP_MAX_ATTEMPTS)
      .first<{ attempts: number }>();

    if (!updatedOtp || updatedOtp.attempts >= OTP_MAX_ATTEMPTS) {
      return c.json(
        { error: "กรอกรหัส OTP ผิดครบ 5 ครั้งแล้ว กรุณาขอรหัส OTP ใหม่" },
        429
      );
    }

    return c.json(
      {
        error: "รหัส OTP ไม่ถูกต้อง",
        remainingAttempts: OTP_MAX_ATTEMPTS - updatedOtp.attempts,
      },
      400
    );
  }

  // Atomically consume OTP to prevent concurrent replay or race against max attempts
  const consumeResult = await c.env.DB.prepare(
    `UPDATE otp_codes
     SET consumed_at = ?
     WHERE id = ? AND consumed_at IS NULL AND attempts < ?`
  )
    .bind(nowIso, otp.id, OTP_MAX_ATTEMPTS)
    .run();

  if (consumeResult.meta.changes !== 1) {
    return c.json({ error: "รหัส OTP ถูกใช้งานแล้ว กรุณาขอรหัส OTP ใหม่" }, 400);
  }

  const user = await c.env.DB.prepare(
    `SELECT id, email, name, role, is_active, last_login_at, created_at, updated_at
     FROM users
     WHERE email = ?
     LIMIT 1`
  )
    .bind(email)
    .first<UserRow>();

  if (!user || user.is_active !== 1) {
    return c.json(
      { error: "อีเมลนี้ไม่ได้รับอนุญาตให้เข้าใช้งาน หรือบัญชีถูกระงับการใช้งาน" },
      403
    );
  }

  const rawSessionToken = generateSessionToken();
  const sessionTokenHash = await hashSessionToken(rawSessionToken, secret);
  const sessionId = crypto.randomUUID();
  const sessionExpiresAt = new Date(
    nowMs + SESSION_TTL_SECONDS * 1000
  ).toISOString();

  await c.env.DB.prepare(
    `UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?`
  )
    .bind(nowIso, nowIso, user.id)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`
  )
    .bind(sessionId, user.id, sessionTokenHash, sessionExpiresAt, nowIso)
    .run();

  setSessionCookie(c, rawSessionToken);

  const updatedUser: UserRow = {
    ...user,
    last_login_at: nowIso,
    updated_at: nowIso,
  };

  return c.json({ user: mapUserRow(updatedUser) });
});

/**
 * POST /api/auth/logout
 * Revokes the current session in D1 and clears the session cookie.
 */
authRoutes.post("/logout", requireAuth, async (c) => {
  const sessionId = c.get("sessionId");
  await c.env.DB.prepare(`DELETE FROM sessions WHERE id = ?`)
    .bind(sessionId)
    .run();
  clearSessionCookie(c);
  return c.json({ ok: true });
});

/**
 * GET /api/auth/me
 * Returns the currently authenticated user profile and RBAC role.
 */
authRoutes.get("/me", requireAuth, (c) => {
  return c.json({ user: c.get("user") });
});
