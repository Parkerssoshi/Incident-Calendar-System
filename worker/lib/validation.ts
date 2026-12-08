import type { Context } from "hono";
import type { IncidentStatus, Severity, UserRole } from "../types";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

export const USER_ROLES: readonly UserRole[] = ["admin", "member", "viewer"];
export const SEVERITIES: readonly Severity[] = ["critical", "high", "medium", "low"];
export const INCIDENT_STATUSES: readonly IncidentStatus[] = [
  "investigating",
  "mitigated",
  "resolved",
];

/**
 * Safely parse a JSON object body from a Hono request, returning `null` on invalid JSON or non-object payload.
 */
export async function parseJsonObject(
  c: Context
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await c.req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return null;
    }
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Normalize and validate an email address.
 */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const email = raw.trim().toLowerCase();
  if (email.length === 0 || email.length > 254 || !EMAIL_REGEX.test(email)) {
    return null;
  }
  return email;
}

/**
 * Validate a 6-digit `#RRGGBB` hex color string.
 */
export function isValidHexColor(raw: unknown): raw is string {
  return typeof raw === "string" && HEX_COLOR_REGEX.test(raw.trim());
}

/**
 * Trim a required string and verify length bounds.
 */
export function normalizeRequiredString(
  raw: unknown,
  minLen: number,
  maxLen: number
): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    return null;
  }
  return trimmed;
}

/**
 * Normalize an optional nullable string field; empty strings map to `null`.
 * Returns `undefined` when invalid type or exceeding `maxLen`.
 */
export function normalizeOptionalString(
  raw: unknown,
  maxLen: number
): string | null | undefined {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== "string") {
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > maxLen) {
    return undefined;
  }
  return trimmed;
}

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === "string" && (USER_ROLES as readonly string[]).includes(value);
}

export function isSeverity(value: unknown): value is Severity {
  return typeof value === "string" && (SEVERITIES as readonly string[]).includes(value);
}

export function isIncidentStatus(value: unknown): value is IncidentStatus {
  return (
    typeof value === "string" &&
    (INCIDENT_STATUSES as readonly string[]).includes(value)
  );
}

/**
 * Detect SQLite / D1 UNIQUE constraint violations cleanly across runtimes.
 */
export function isUniqueConstraintError(err: unknown): boolean {
  if (!(err instanceof Error)) {
    return false;
  }
  const msg = err.message.toLowerCase();
  return msg.includes("unique constraint failed") || msg.includes("sqlite_constraint_unique");
}

/**
 * Escape `%`, `_`, and `\` for parameterized SQLite `LIKE ... ESCAPE '\'` queries.
 */
export function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, "\\$&");
}

/**
 * Parse a strict integer within `[min, max]`.
 */
export function parseIntInRange(
  raw: string | undefined,
  min: number,
  max: number
): number | null {
  if (raw === undefined || !/^-?\d+$/.test(raw.trim())) {
    return null;
  }
  const parsed = Number(raw.trim());
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    return null;
  }
  return parsed;
}
