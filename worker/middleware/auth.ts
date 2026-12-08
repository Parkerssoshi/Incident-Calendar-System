import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { getSessionSecret, hashSessionToken } from "../lib/crypto";
import { mapUserRow, type AppEnv, type UserRole, type UserRow } from "../types";

export const SESSION_COOKIE_NAME = "ic_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

interface SessionUserJoinRow extends UserRow {
  session_id: string;
}

function isHttpsRequest(c: Context<AppEnv>): boolean {
  try {
    const protocol = new URL(c.req.url).protocol;
    if (protocol === "https:") {
      return true;
    }
  } catch {
    // Ignore malformed URL and fall back to forwarded header check
  }
  const forwardedProto = c.req.header("x-forwarded-proto");
  if (!forwardedProto) {
    return false;
  }
  return forwardedProto.split(",")[0]?.trim().toLowerCase() === "https";
}

/**
 * Attach the authenticated `HttpOnly` session cookie to the response.
 */
export function setSessionCookie(c: Context<AppEnv>, rawToken: string): void {
  setCookie(c, SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    path: "/",
    sameSite: "Lax",
    maxAge: SESSION_TTL_SECONDS,
    secure: isHttpsRequest(c),
  });
}

/**
 * Expire the `ic_session` cookie on the client.
 */
export function clearSessionCookie(c: Context<AppEnv>): void {
  deleteCookie(c, SESSION_COOKIE_NAME, {
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
    secure: isHttpsRequest(c),
  });
}

/**
 * Require a valid, non-expired session cookie belonging to an active user.
 */
export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token) {
    return c.json({ error: "กรุณาเข้าสู่ระบบ" }, 401);
  }

  const secret = getSessionSecret(c.env);
  const tokenHash = await hashSessionToken(token, secret);
  const nowIso = new Date().toISOString();

  const row = await c.env.DB.prepare(
    `SELECT s.id AS session_id, u.id, u.email, u.name, u.role, u.is_active, u.last_login_at, u.created_at, u.updated_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.is_active = 1
     LIMIT 1`
  )
    .bind(tokenHash, nowIso)
    .first<SessionUserJoinRow>();

  if (!row) {
    return c.json(
      { error: "เซสชันหมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่" },
      401
    );
  }

  c.set("user", mapUserRow(row));
  c.set("sessionId", row.session_id);
  await next();
};

/**
 * Enforce that the authenticated user possesses one of the allowed RBAC roles.
 */
export function requireRole(...roles: UserRole[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.get("user");
    if (!user || !roles.includes(user.role)) {
      return c.json({ error: "คุณไม่มีสิทธิ์ดำเนินการนี้" }, 403);
    }
    await next();
  };
}
