import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../index";
import {
  generateOtpCode,
  getSessionSecret,
  timingSafeEqualHex,
} from "../lib/crypto";
import type { WorkerBindings } from "../types";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = resolve(__dirname, "../../migrations");

/**
 * Lightweight D1Database adapter backed by Node 24's built-in `node:sqlite` (`DatabaseSync`),
 * executing the exact project SQL migrations with `PRAGMA foreign_keys = ON`.
 */
function createSqliteD1Adapter(): { db: D1Database; raw: DatabaseSync } {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  const initSql = readFileSync(resolve(MIGRATIONS_DIR, "0001_init.sql"), "utf8");
  const seedSql = readFileSync(
    resolve(MIGRATIONS_DIR, "0002_seed_systems.sql"),
    "utf8"
  );
  sqlite.exec(initSql);
  sqlite.exec(seedSql);

  const makeStatement = (
    sql: string,
    params: SQLInputValue[] = []
  ): D1PreparedStatement => {
    const stmt: D1PreparedStatement = {
      bind(...values: unknown[]) {
        const bound = values.map((v) => {
          if (v === undefined) {
            throw new Error("D1_TYPE_ERROR: undefined is not supported in bind()");
          }
          if (typeof v === "boolean") {
            throw new Error("D1_TYPE_ERROR: boolean is not supported in bind()");
          }
          return v as SQLInputValue;
        });
        return makeStatement(sql, bound);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const prepared = sqlite.prepare(sql);
        const row = prepared.get(...params) as Record<string, unknown> | undefined;
        if (!row) {
          return null;
        }
        if (colName !== undefined) {
          return (row[colName] as T) ?? null;
        }
        return row as T;
      },
      async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        const prepared = sqlite.prepare(sql);
        const rows = prepared.all(...params) as T[];
        return {
          results: rows,
          success: true,
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: rows.length,
            rows_written: 0,
            last_row_id: 0,
            changed_db: false,
            changes: 0,
          },
        };
      },
      async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        const prepared = sqlite.prepare(sql);
        const info = prepared.run(...params);
        return {
          results: [] as T[],
          success: true,
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: 0,
            rows_written: Number(info.changes),
            last_row_id: Number(info.lastInsertRowid),
            changed_db: Number(info.changes) > 0,
            changes: Number(info.changes),
          },
        };
      },
      raw: (async <T = unknown[]>(options?: {
        columnNames?: boolean;
      }): Promise<T[] | [string[], ...T[]]> => {
        const prepared = sqlite.prepare(sql);
        const rows = prepared.all(...params) as Record<string, unknown>[];
        const values = rows.map((row) => Object.values(row)) as T[];
        if (options?.columnNames) {
          const cols =
            rows.length > 0 ? Object.keys(rows[0] as Record<string, unknown>) : [];
          return [cols, ...values];
        }
        return values;
      }) as D1PreparedStatement["raw"],
    };
    return stmt;
  };

  const d1: D1Database = {
    prepare(query: string) {
      return makeStatement(query);
    },
    async batch<T = unknown>(
      statements: D1PreparedStatement[]
    ): Promise<D1Result<T>[]> {
      const results: D1Result<T>[] = [];
      for (const s of statements) {
        results.push((await s.run()) as D1Result<T>);
      }
      return results;
    },
    async exec(query: string): Promise<D1ExecResult> {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    },
    withSession() {
      return d1 as unknown as D1DatabaseSession;
    },
    async dump(): Promise<ArrayBuffer> {
      return new ArrayBuffer(0);
    },
  };

  return { db: d1, raw: sqlite };
}

function createTestEnv(
  db: D1Database,
  overrides: Partial<WorkerBindings> = {}
): WorkerBindings {
  return {
    DB: db,
    EMAIL_PROVIDER: "console",
    EMAIL_FROM: "noreply@example.com",
    EMAIL_FROM_NAME: "Incident Calendar",
    INITIAL_ADMIN_EMAIL: "admin@example.com",
    ENVIRONMENT: "development",
    SESSION_SECRET: "test-session-secret-32-chars-minimum-ok",
    ...overrides,
  };
}

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) {
    throw new Error("Expected Set-Cookie header in response");
  }
  const match = /ic_session=([^;]+)/.exec(setCookie);
  if (!match) {
    throw new Error(`ic_session cookie not found in Set-Cookie: ${setCookie}`);
  }
  return `ic_session=${match[1]}`;
}

async function loginWithOtp(
  env: WorkerBindings,
  email: string
): Promise<{ cookie: string; user: { id: string; email: string; role: string } }> {
  const reqOtp = await app.request(
    "/api/auth/request-otp",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    },
    env
  );
  expect(reqOtp.status).toBe(200);
  const reqBody = (await reqOtp.json()) as { devOtp?: string };
  expect(reqBody.devOtp).toMatch(/^\d{6}$/);

  const verifyOtp = await app.request(
    "/api/auth/verify-otp",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code: reqBody.devOtp }),
    },
    env
  );
  expect(verifyOtp.status).toBe(200);
  const verifyBody = (await verifyOtp.json()) as {
    user: { id: string; email: string; role: string };
  };
  return {
    cookie: extractSessionCookie(verifyOtp),
    user: verifyBody.user,
  };
}

describe("Incident Calendar Worker API", () => {
  let db: D1Database;
  let sqlite: DatabaseSync;
  let env: WorkerBindings;

  beforeEach(() => {
    const adapter = createSqliteD1Adapter();
    db = adapter.db;
    sqlite = adapter.raw;
    env = createTestEnv(db);
  });

  it("exposes health endpoint with security headers", async () => {
    const res = await app.request("/api/health", {}, env);
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
    expect(res.headers.get("Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin"
    );
    const body = (await res.json()) as { ok: boolean; database: string };
    expect(body.ok).toBe(true);
    expect(body.database).toBe("connected");
  });

  it("enforces crypto helpers and production SESSION_SECRET requirement", async () => {
    const otp = generateOtpCode();
    expect(otp).toMatch(/^\d{6}$/);
    expect(await timingSafeEqualHex("abc123", "abc123")).toBe(true);
    expect(await timingSafeEqualHex("abc123", "abc124")).toBe(false);
    expect(await timingSafeEqualHex("short", "much-longer-value")).toBe(false);

    expect(() =>
      getSessionSecret(
        createTestEnv(db, { ENVIRONMENT: "production", SESSION_SECRET: "" })
      )
    ).toThrow(/SESSION_SECRET/);
  });

  it("handles OTP whitelist, bootstrap, cooldown, max attempts lockout, cookie flags, and logout", async () => {
    // Unauthenticated access rejected
    const meUnauth = await app.request("/api/auth/me", {}, env);
    expect(meUnauth.status).toBe(401);

    // Non-whitelisted email rejected
    const outsiderRes = await app.request(
      "/api/auth/request-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "outsider@example.com" }),
      },
      env
    );
    expect(outsiderRes.status).toBe(403);

    // Initial admin auto-bootstraps and receives devOtp in development console mode
    const reqRes = await app.request(
      "/api/auth/request-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "ADMIN@Example.com" }),
      },
      env
    );
    expect(reqRes.status).toBe(200);
    const reqBody = (await reqRes.json()) as { devOtp?: string };
    expect(reqBody.devOtp).toMatch(/^\d{6}$/);

    // Resend within 60 seconds hits 429 cooldown
    const cooldownRes = await app.request(
      "/api/auth/request-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@example.com" }),
      },
      env
    );
    expect(cooldownRes.status).toBe(429);
    expect(cooldownRes.headers.get("Retry-After")).toBeTruthy();

    // 4 wrong attempts return 400; 5th wrong attempt locks out with 429
    const wrongCode = reqBody.devOtp === "000000" ? "111111" : "000000";
    for (let i = 1; i <= 4; i++) {
      const badTry = await app.request(
        "/api/auth/verify-otp",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "admin@example.com", code: wrongCode }),
        },
        env
      );
      expect(badTry.status).toBe(400);
    }

    const fifthBadTry = await app.request(
      "/api/auth/verify-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@example.com", code: wrongCode }),
      },
      env
    );
    expect(fifthBadTry.status).toBe(429);

    // Subsequent attempt even with the correct code is locked out (429)
    const lockedOutTry = await app.request(
      "/api/auth/verify-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "admin@example.com",
          code: reqBody.devOtp,
        }),
      },
      env
    );
    expect(lockedOutTry.status).toBe(429);

    // Backdate created_at past 60s so admin can request a fresh OTP
    sqlite.exec(
      `UPDATE otp_codes SET created_at = '2026-01-01T00:00:00.000Z'`
    );

    const freshReq = await app.request(
      "/api/auth/request-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@example.com" }),
      },
      env
    );
    expect(freshReq.status).toBe(200);
    const freshBody = (await freshReq.json()) as { devOtp: string };

    // Verify via HTTPS request URL to confirm Secure flag is set when HTTPS
    const verifyRes = await app.request(
      "https://incident-calendar.workers.dev/api/auth/verify-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "admin@example.com",
          code: freshBody.devOtp,
        }),
      },
      env
    );
    expect(verifyRes.status).toBe(200);
    const setCookieHeader = verifyRes.headers.get("set-cookie") ?? "";
    expect(setCookieHeader).toContain("HttpOnly");
    expect(setCookieHeader).toContain("SameSite=Lax");
    expect(setCookieHeader).toContain("Secure");

    const cookie = extractSessionCookie(verifyRes);

    // Replaying the same OTP fails
    const replayRes = await app.request(
      "/api/auth/verify-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "admin@example.com",
          code: freshBody.devOtp,
        }),
      },
      env
    );
    expect(replayRes.status).toBe(400);

    // /api/auth/me works
    const meRes = await app.request(
      "/api/auth/me",
      { headers: { Cookie: cookie } },
      env
    );
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as {
      user: { email: string; role: string; last_login_at: string | null };
    };
    expect(meBody.user.email).toBe("admin@example.com");
    expect(meBody.user.role).toBe("admin");
    expect(meBody.user.last_login_at).toBeTruthy();

    // Logout clears session and invalidates cookie
    const logoutRes = await app.request(
      "/api/auth/logout",
      { method: "POST", headers: { Cookie: cookie } },
      env
    );
    expect(logoutRes.status).toBe(200);

    const afterLogout = await app.request(
      "/api/auth/me",
      { headers: { Cookie: cookie } },
      env
    );
    expect(afterLogout.status).toBe(401);
  });

  it("does not leak devOtp when ENVIRONMENT is production", async () => {
    const prodEnv = createTestEnv(db, { ENVIRONMENT: "production" });
    const res = await app.request(
      "/api/auth/request-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@example.com" }),
      },
      prodEnv
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.devOtp).toBeUndefined();
  });

  it("enforces RBAC across admin, member, and viewer and protects last active admin", async () => {
    const adminSession = await loginWithOtp(env, "admin@example.com");

    // Admin creates member and viewer users
    const createMember = await app.request(
      "/api/admin/users",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({
          email: "member@example.com",
          name: "Member One",
          role: "member",
        }),
      },
      env
    );
    expect(createMember.status).toBe(201);

    const createViewer = await app.request(
      "/api/admin/users",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({
          email: "viewer@example.com",
          name: "Viewer One",
          role: "viewer",
        }),
      },
      env
    );
    expect(createViewer.status).toBe(201);

    // Duplicate email rejected
    const dupUser = await app.request(
      "/api/admin/users",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({
          email: "MEMBER@example.com",
          name: "Dup",
          role: "viewer",
        }),
      },
      env
    );
    expect(dupUser.status).toBe(409);

    // Last admin cannot be demoted, disabled, or self-deleted
    const demoteAdmin = await app.request(
      `/api/admin/users/${adminSession.user.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({ role: "member" }),
      },
      env
    );
    expect(demoteAdmin.status).toBe(400);

    const disableAdmin = await app.request(
      `/api/admin/users/${adminSession.user.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({ is_active: false }),
      },
      env
    );
    expect(disableAdmin.status).toBe(400);

    const selfDelete = await app.request(
      `/api/admin/users/${adminSession.user.id}`,
      {
        method: "DELETE",
        headers: { Cookie: adminSession.cookie },
      },
      env
    );
    expect(selfDelete.status).toBe(400);

    const memberSession = await loginWithOtp(env, "member@example.com");
    const viewerSession = await loginWithOtp(env, "viewer@example.com");

    // Viewer cannot create incidents, systems, or view admin users
    const viewerCreateInc = await app.request(
      "/api/incidents",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: viewerSession.cookie,
        },
        body: JSON.stringify({
          title: "Test",
          system_id: "sys_iloan",
          severity: "high",
          status: "investigating",
          occurred_at: "2026-03-01T10:00:00+07:00",
        }),
      },
      env
    );
    expect(viewerCreateInc.status).toBe(403);

    const viewerAdminUsers = await app.request(
      "/api/admin/users",
      { headers: { Cookie: viewerSession.cookie } },
      env
    );
    expect(viewerAdminUsers.status).toBe(403);

    // Member cannot access admin users or create systems
    const memberAdminUsers = await app.request(
      "/api/admin/users",
      { headers: { Cookie: memberSession.cookie } },
      env
    );
    expect(memberAdminUsers.status).toBe(403);

    const memberCreateSys = await app.request(
      "/api/systems",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: memberSession.cookie,
        },
        body: JSON.stringify({ name: "Billing", color: "#112233" }),
      },
      env
    );
    expect(memberCreateSys.status).toBe(403);

    // Admin creates an incident; member cannot delete admin's incident
    const adminInc = await app.request(
      "/api/incidents",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({
          title: "Admin Created Outage",
          system_id: "sys_iloan",
          severity: "critical",
          status: "investigating",
          occurred_at: "2026-03-01T10:00:00+07:00",
        }),
      },
      env
    );
    expect(adminInc.status).toBe(201);
    const adminIncBody = (await adminInc.json()) as {
      incident: { id: string };
    };

    const memberDeleteAdminInc = await app.request(
      `/api/incidents/${adminIncBody.incident.id}`,
      {
        method: "DELETE",
        headers: { Cookie: memberSession.cookie },
      },
      env
    );
    expect(memberDeleteAdminInc.status).toBe(403);

    // Member creates and deletes their own incident
    const memberInc = await app.request(
      "/api/incidents",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: memberSession.cookie,
        },
        body: JSON.stringify({
          title: "Member Created Issue",
          system_id: "sys_core_api",
          severity: "low",
          status: "resolved",
          occurred_at: "2026-03-02T09:00:00+07:00",
          resolved_at: "2026-03-02T09:30:00+07:00",
        }),
      },
      env
    );
    expect(memberInc.status).toBe(201);
    const memberIncBody = (await memberInc.json()) as {
      incident: { id: string; duration_minutes: number | null };
    };
    expect(memberIncBody.incident.duration_minutes).toBe(30);

    const memberDeleteOwn = await app.request(
      `/api/incidents/${memberIncBody.incident.id}`,
      {
        method: "DELETE",
        headers: { Cookie: memberSession.cookie },
      },
      env
    );
    expect(memberDeleteOwn.status).toBe(200);

    // Re-create an incident as member, then disable member -> member's session immediately revoked
    const memberInc2 = await app.request(
      "/api/incidents",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: memberSession.cookie,
        },
        body: JSON.stringify({
          title: "Persists After User Delete",
          system_id: "sys_iloan",
          severity: "medium",
          status: "investigating",
          occurred_at: "2026-03-03T10:00:00+07:00",
        }),
      },
      env
    );
    expect(memberInc2.status).toBe(201);
    const memberInc2Body = (await memberInc2.json()) as {
      incident: { id: string };
    };

    const disableMember = await app.request(
      `/api/admin/users/${memberSession.user.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({ is_active: false }),
      },
      env
    );
    expect(disableMember.status).toBe(200);

    const memberAfterDisable = await app.request(
      "/api/auth/me",
      { headers: { Cookie: memberSession.cookie } },
      env
    );
    expect(memberAfterDisable.status).toBe(401);

    // Delete disabled member -> incident history remains intact (created_by becomes null via ON DELETE SET NULL)
    const deleteMember = await app.request(
      `/api/admin/users/${memberSession.user.id}`,
      {
        method: "DELETE",
        headers: { Cookie: adminSession.cookie },
      },
      env
    );
    expect(deleteMember.status).toBe(200);

    const preservedInc = await app.request(
      `/api/incidents/${memberInc2Body.incident.id}`,
      { headers: { Cookie: adminSession.cookie } },
      env
    );
    expect(preservedInc.status).toBe(200);
    const preservedBody = (await preservedInc.json()) as {
      incident: { created_by: string | null; title: string };
    };
    expect(preservedBody.incident.created_by).toBeNull();
    expect(preservedBody.incident.title).toBe("Persists After User Delete");
  });

  it("handles Incident CRUD, validation, Bangkok timezone month boundaries, and Dashboard aggregation", async () => {
    const adminSession = await loginWithOtp(env, "admin@example.com");

    // Reject resolved_at < occurred_at
    const badTiming = await app.request(
      "/api/incidents",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({
          title: "Invalid Timing",
          system_id: "sys_iloan",
          severity: "high",
          status: "resolved",
          occurred_at: "2026-04-01T12:00:00+07:00",
          resolved_at: "2026-04-01T11:59:00+07:00",
        }),
      },
      env
    );
    expect(badTiming.status).toBe(400);

    // 1. Jan 1 00:15 Bangkok (= 2025-12-31T17:15:00Z) -> must belong to Bangkok 2026 Month 1
    const janBoundary = await app.request(
      "/api/incidents",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({
          title: "I-Loan Midnight New Year Timeout",
          system_id: "sys_iloan",
          severity: "critical",
          status: "resolved",
          occurred_at: "2025-12-31T17:15:00.000Z",
          resolved_at: "2025-12-31T19:00:00.000Z",
          description: "100% latency spike on DB",
          root_cause: "Connection pool exhaustion",
          resolution: "Increased pool limit",
        }),
      },
      env
    );
    expect(janBoundary.status).toBe(201);
    const janBody = (await janBoundary.json()) as {
      incident: { id: string; duration_minutes: number | null };
    };
    expect(janBody.incident.duration_minutes).toBe(105);

    // 2. Feb 1 01:30 Bangkok (= 2026-01-31T18:30:00Z) -> must belong to Bangkok 2026 Month 2
    const febBoundary = await app.request(
      "/api/incidents",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({
          title: "I-Loan Payment Gateway Delay",
          system_id: "sys_iloan",
          severity: "high",
          status: "investigating",
          occurred_at: "2026-01-31T18:30:00.000Z",
        }),
      },
      env
    );
    expect(febBoundary.status).toBe(201);

    // 3. Another system (Core API) in March 2026
    const coreInc = await app.request(
      "/api/incidents",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({
          title: "Core API Token Refresh Slowdown",
          system_id: "sys_core_api",
          severity: "medium",
          status: "resolved",
          occurred_at: "2026-03-15T09:00:00+07:00",
          resolved_at: "2026-03-15T09:15:00+07:00",
        }),
      },
      env
    );
    expect(coreInc.status).toBe(201);

    // Filter by Bangkok year=2026 & month=1 => only Jan 1 Bangkok incident
    const janListRes = await app.request(
      "/api/incidents?year=2026&month=1",
      { headers: { Cookie: adminSession.cookie } },
      env
    );
    expect(janListRes.status).toBe(200);
    const janList = (await janListRes.json()) as {
      incidents: Array<{ title: string }>;
    };
    expect(janList.incidents.map((i) => i.title)).toEqual([
      "I-Loan Midnight New Year Timeout",
    ]);

    // Filter by Bangkok year=2026 & month=2 => only Feb 1 Bangkok incident
    const febListRes = await app.request(
      "/api/incidents?year=2026&month=2",
      { headers: { Cookie: adminSession.cookie } },
      env
    );
    expect(febListRes.status).toBe(200);
    const febList = (await febListRes.json()) as {
      incidents: Array<{ title: string }>;
    };
    expect(febList.incidents.map((i) => i.title)).toEqual([
      "I-Loan Payment Gateway Delay",
    ]);

    // LIKE escape test (`100%` literal match must NOT match Core API or Gateway Delay)
    const searchPercent = await app.request(
      "/api/incidents?q=" + encodeURIComponent("100%"),
      { headers: { Cookie: adminSession.cookie } },
      env
    );
    expect(searchPercent.status).toBe(200);
    const searchPercentBody = (await searchPercent.json()) as {
      incidents: Array<{ title: string }>;
    };
    expect(searchPercentBody.incidents).toHaveLength(1);
    expect(searchPercentBody.incidents[0]?.title).toBe(
      "I-Loan Midnight New Year Timeout"
    );

    // PATCH incident recomputes duration_minutes, and clearing resolved_at sets duration_minutes to null
    const patchRes = await app.request(
      `/api/incidents/${janBody.incident.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({
          resolved_at: "2025-12-31T18:15:00.000Z",
        }),
      },
      env
    );
    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as {
      incident: { duration_minutes: number | null };
    };
    expect(patchBody.incident.duration_minutes).toBe(60);

    // Dashboard summary filtered by year=2026 & systemId=sys_iloan
    const dashRes = await app.request(
      "/api/dashboard/summary?year=2026&systemId=sys_iloan",
      { headers: { Cookie: adminSession.cookie } },
      env
    );
    expect(dashRes.status).toBe(200);
    const dashBody = (await dashRes.json()) as {
      year: number;
      systemId: string | null;
      kpis: {
        total: number;
        criticalAndHigh: number;
        critical: number;
        high: number;
        openCount: number;
        resolvedCount: number;
        mttrMinutes: number | null;
      };
      monthly: Array<{
        month: number;
        total: number;
        critical: number;
        high: number;
      }>;
      bySystem: Array<{ systemId: string; total: number }>;
    };

    expect(dashBody.year).toBe(2026);
    expect(dashBody.systemId).toBe("sys_iloan");
    expect(dashBody.kpis.total).toBe(2);
    expect(dashBody.kpis.criticalAndHigh).toBe(2);
    expect(dashBody.kpis.critical).toBe(1);
    expect(dashBody.kpis.high).toBe(1);
    expect(dashBody.kpis.openCount).toBe(1);
    expect(dashBody.kpis.resolvedCount).toBe(1);
    expect(dashBody.kpis.mttrMinutes).toBe(60);
    expect(dashBody.monthly[0]?.total).toBe(1);
    expect(dashBody.monthly[0]?.critical).toBe(1);
    expect(dashBody.monthly[1]?.total).toBe(1);
    expect(dashBody.monthly[1]?.high).toBe(1);
    expect(dashBody.bySystem).toHaveLength(1);
    expect(dashBody.bySystem[0]?.systemId).toBe("sys_iloan");

    // Clearing resolved_at sets duration_minutes back to null
    const clearResolvedRes = await app.request(
      `/api/incidents/${janBody.incident.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({
          status: "investigating",
          resolved_at: null,
        }),
      },
      env
    );
    expect(clearResolvedRes.status).toBe(200);
    const clearedBody = (await clearResolvedRes.json()) as {
      incident: { duration_minutes: number | null; resolved_at: string | null };
    };
    expect(clearedBody.incident.resolved_at).toBeNull();
    expect(clearedBody.incident.duration_minutes).toBeNull();

    // Date-only `from` and `to` filters respect Asia/Bangkok bounds
    const fromToRes = await app.request(
      "/api/incidents?from=2026-01-01&to=2026-01-31",
      { headers: { Cookie: adminSession.cookie } },
      env
    );
    expect(fromToRes.status).toBe(200);
    const fromToBody = (await fromToRes.json()) as {
      incidents: Array<{ title: string }>;
    };
    expect(fromToBody.incidents.map((i) => i.title)).toEqual([
      "I-Loan Midnight New Year Timeout",
    ]);
  });

  it("rejects expired OTP, supports second admin lifecycle, and rolls back OTP on email delivery failure", async () => {
    // 1. Expired OTP rejected even with correct code
    const reqOtp = await app.request(
      "/api/auth/request-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@example.com" }),
      },
      env
    );
    expect(reqOtp.status).toBe(200);
    const { devOtp } = (await reqOtp.json()) as { devOtp: string };

    sqlite.exec(`UPDATE otp_codes SET expires_at = '2020-01-01T00:00:00.000Z'`);
    const verifyExpired = await app.request(
      "/api/auth/verify-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@example.com", code: devOtp }),
      },
      env
    );
    expect(verifyExpired.status).toBe(400);

    // 2. Email delivery failure rolls back OTP so cooldown does not lock out user
    sqlite.exec(`DELETE FROM otp_codes`);
    const brokenBrevoEnv = createTestEnv(db, {
      EMAIL_PROVIDER: "brevo",
      BREVO_API_KEY: "",
    });
    const failedSend = await app.request(
      "/api/auth/request-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@example.com" }),
      },
      brokenBrevoEnv
    );
    expect(failedSend.status).toBe(502);

    const retryImmediate = await app.request(
      "/api/auth/request-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@example.com" }),
      },
      env
    );
    expect(retryImmediate.status).toBe(200);

    // 3. Second active admin can be created, then demoted/deleted while primary admin remains protected
    sqlite.exec(`DELETE FROM otp_codes`);
    const adminSession = await loginWithOtp(env, "admin@example.com");

    const createAdmin2 = await app.request(
      "/api/admin/users",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({
          email: "admin2@example.com",
          name: "Backup Admin",
          role: "admin",
        }),
      },
      env
    );
    expect(createAdmin2.status).toBe(201);
    const admin2Body = (await createAdmin2.json()) as {
      user: { id: string };
    };

    const demoteAdmin2 = await app.request(
      `/api/admin/users/${admin2Body.user.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({ role: "viewer" }),
      },
      env
    );
    expect(demoteAdmin2.status).toBe(200);

    // Now primary admin is once again the last active admin -> cannot disable primary admin
    const disablePrimary = await app.request(
      `/api/admin/users/${adminSession.user.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({ is_active: false }),
      },
      env
    );
    expect(disablePrimary.status).toBe(400);
  });

  it("manages systems CRUD, hex validation, duplicate rejection, and activeOnly filtering", async () => {
    const adminSession = await loginWithOtp(env, "admin@example.com");

    const listSeeded = await app.request(
      "/api/systems",
      { headers: { Cookie: adminSession.cookie } },
      env
    );
    expect(listSeeded.status).toBe(200);
    const seededBody = (await listSeeded.json()) as {
      systems: Array<{ id: string; name: string }>;
    };
    expect(seededBody.systems.map((s) => s.name)).toEqual([
      "Core API",
      "I-Loan",
      "Mobile App",
      "Web Portal",
    ]);

    const badColor = await app.request(
      "/api/systems",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({ name: "Payment", color: "blue" }),
      },
      env
    );
    expect(badColor.status).toBe(400);

    const dupName = await app.request(
      "/api/systems",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({ name: "i-loan", color: "#123456" }),
      },
      env
    );
    expect(dupName.status).toBe(409);

    const createdSys = await app.request(
      "/api/systems",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({
          name: "Settlement Engine",
          color: "#14b8a6",
          description: "Batch settlement service",
        }),
      },
      env
    );
    expect(createdSys.status).toBe(201);
    const createdBody = (await createdSys.json()) as {
      system: { id: string; color: string; is_active: boolean };
    };
    expect(createdBody.system.color).toBe("#14B8A6");
    expect(createdBody.system.is_active).toBe(true);

    // Deactivate system
    const patchSys = await app.request(
      `/api/systems/${createdBody.system.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminSession.cookie,
        },
        body: JSON.stringify({ is_active: false }),
      },
      env
    );
    expect(patchSys.status).toBe(200);

    const activeOnlyRes = await app.request(
      "/api/systems?activeOnly=1",
      { headers: { Cookie: adminSession.cookie } },
      env
    );
    const activeOnlyBody = (await activeOnlyRes.json()) as {
      systems: Array<{ id: string }>;
    };
    expect(
      activeOnlyBody.systems.find((s) => s.id === createdBody.system.id)
    ).toBeUndefined();
  });

  it("does not resurrect deleted INITIAL_ADMIN_EMAIL when another admin exists", async () => {
    const primaryAdmin = await loginWithOtp(env, "admin@example.com");

    // Create a second active admin
    const createSecondAdmin = await app.request(
      "/api/admin/users",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: primaryAdmin.cookie,
        },
        body: JSON.stringify({
          email: "second-admin@example.com",
          name: "Second Admin",
          role: "admin",
        }),
      },
      env
    );
    expect(createSecondAdmin.status).toBe(201);

    // Log in as second admin and delete INITIAL_ADMIN_EMAIL
    const secondAdmin = await loginWithOtp(env, "second-admin@example.com");
    const deleteInitialAdmin = await app.request(
      `/api/admin/users/${primaryAdmin.user.id}`,
      {
        method: "DELETE",
        headers: { Cookie: secondAdmin.cookie },
      },
      env
    );
    expect(deleteInitialAdmin.status).toBe(200);

    // Requesting OTP for deleted INITIAL_ADMIN_EMAIL must NOT resurrect it (403)
    const resurrectAttempt = await app.request(
      "/api/auth/request-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@example.com" }),
      },
      env
    );
    expect(resurrectAttempt.status).toBe(403);
  });

  it("rejects impossible calendar dates, non-standard ISO-8601 years, and handles empty year/month filters", async () => {
    const adminSession = await loginWithOtp(env, "admin@example.com");

    for (const invalidTimestamp of [
      "2026-02-30T10:00:00+07:00",
      "+010000-01-01T00:00:00Z",
      "2026-03-10T25:00:00+07:00",
      "2026-03-10T10:00:00+25:00",
      "2026-03-10T10:00:00",
    ]) {
      const badDateRes = await app.request(
        "/api/incidents",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: adminSession.cookie,
          },
          body: JSON.stringify({
            title: "Bad Date Incident",
            system_id: "sys_iloan",
            severity: "low",
            status: "investigating",
            occurred_at: invalidTimestamp,
          }),
        },
        env
      );
      expect(badDateRes.status).toBe(400);
    }

    // Empty year & month query strings are treated as omitted
    const emptyFilterRes = await app.request(
      "/api/incidents?year=&month=",
      { headers: { Cookie: adminSession.cookie } },
      env
    );
    expect(emptyFilterRes.status).toBe(200);

    // Non-empty month with empty year still fails with 400
    const monthWithoutYearRes = await app.request(
      "/api/incidents?year=&month=3",
      { headers: { Cookie: adminSession.cookie } },
      env
    );
    expect(monthWithoutYearRes.status).toBe(400);
  });

  it("enforces atomic OTP attempt counter and never exceeds max attempts under concurrency", async () => {
    const reqOtp = await app.request(
      "/api/auth/request-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@example.com" }),
      },
      env
    );
    expect(reqOtp.status).toBe(200);
    const { devOtp } = (await reqOtp.json()) as { devOtp: string };
    const wrongCode = devOtp === "000000" ? "111111" : "000000";

    // Fire 8 concurrent wrong attempts simultaneously
    const responses = await Promise.all(
      Array.from({ length: 8 }, () =>
        app.request(
          "/api/auth/verify-otp",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "admin@example.com", code: wrongCode }),
          },
          env
        )
      )
    );

    const status400 = responses.filter((r) => r.status === 400).length;
    const status429 = responses.filter((r) => r.status === 429).length;
    expect(status400).toBe(4);
    expect(status429).toBe(4);

    // Verify DB attempts stopped strictly at 5 and consumed_at is set
    const row = sqlite
      .prepare(`SELECT attempts, consumed_at FROM otp_codes WHERE email = ?`)
      .get("admin@example.com") as { attempts: number; consumed_at: string | null };
    expect(row.attempts).toBe(5);
    expect(row.consumed_at).toBeTruthy();

    // Even supplying the correct code afterward is rejected with 429
    const afterLockout = await app.request(
      "/api/auth/verify-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@example.com", code: devOtp }),
      },
      env
    );
    expect(afterLockout.status).toBe(429);
  });
});
