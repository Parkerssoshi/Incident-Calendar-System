import type { WorkerBindings } from "../types";

const DEV_FALLBACK_SESSION_SECRET =
  "dev-only-incident-calendar-session-secret-do-not-use-in-production";

const OTP_MODULUS = 1_000_000;
// Rejection sampling bound to eliminate modulo bias over 32-bit unsigned integers.
const UINT32_RANGE = 0x1_0000_0000;
const OTP_REJECTION_LIMIT = Math.floor(UINT32_RANGE / OTP_MODULUS) * OTP_MODULUS;

/**
 * Resolve the secret used to domain-separate OTP and session hashes.
 * Falls back to a deterministic dev-only secret when ENVIRONMENT === "development".
 */
export function getSessionSecret(env: WorkerBindings): string {
  const configured = env.SESSION_SECRET?.trim();
  if (configured && configured.length > 0) {
    return configured;
  }
  if (env.ENVIRONMENT === "development") {
    return DEV_FALLBACK_SESSION_SECRET;
  }
  throw new Error(
    "SESSION_SECRET must be configured when ENVIRONMENT is not 'development'"
  );
}

/**
 * Generate a cryptographically secure 6-digit numeric OTP without modulo bias.
 */
export function generateOtpCode(): string {
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    const value = buf[0];
    if (value < OTP_REJECTION_LIMIT) {
      return String(value % OTP_MODULUS).padStart(6, "0");
    }
  }
}

/**
 * Generate a 256-bit cryptographically random base64url session token.
 */
export function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/**
 * Compute lowercase hexadecimal SHA-256 digest of a UTF-8 string.
 */
export async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (const b of bytes) {
    hex += b.toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Hash a 6-digit OTP bound to normalized email and server secret.
 */
export async function hashOtp(
  email: string,
  code: string,
  secret: string
): Promise<string> {
  const normalizedEmail = email.trim().toLowerCase();
  return sha256Hex(`otp:${secret}:${normalizedEmail}:${code}`);
}

/**
 * Hash a raw session cookie token bound to server secret.
 */
export async function hashSessionToken(
  token: string,
  secret: string
): Promise<string> {
  return sha256Hex(`session:${secret}:${token}`);
}

/**
 * Constant-time string comparison by hashing both inputs to fixed 32-byte digests
 * before comparing in constant time (avoids length leakage and timing side-channels).
 */
export async function timingSafeEqualHex(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [digestA, digestB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);

  const subtleWithTimingSafe = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (left: BufferSource, right: BufferSource) => boolean;
  };

  if (typeof subtleWithTimingSafe.timingSafeEqual === "function") {
    return subtleWithTimingSafe.timingSafeEqual(digestA, digestB);
  }

  const viewA = new Uint8Array(digestA);
  const viewB = new Uint8Array(digestB);
  let diff = 0;
  for (let i = 0; i < viewA.length; i++) {
    diff |= viewA[i] ^ viewB[i];
  }
  return diff === 0;
}
