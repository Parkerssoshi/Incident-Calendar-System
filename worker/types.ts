export type UserRole = "admin" | "member" | "viewer";
export type Severity = "critical" | "high" | "medium" | "low";
export type IncidentStatus = "investigating" | "mitigated" | "resolved";
export type EmailProvider = "console" | "brevo" | "resend";

/**
 * Runtime bindings & environment variables for the Cloudflare Worker.
 * Extends generated `Env` from `worker-configuration.d.ts` while widening
 * string vars that may be overridden per environment and adding optional secrets.
 */
export interface WorkerBindings
  extends Omit<
    Env,
    | "EMAIL_PROVIDER"
    | "EMAIL_FROM"
    | "EMAIL_FROM_NAME"
    | "INITIAL_ADMIN_EMAIL"
    | "ENVIRONMENT"
  > {
  EMAIL_PROVIDER: string;
  EMAIL_FROM: string;
  EMAIL_FROM_NAME: string;
  INITIAL_ADMIN_EMAIL: string;
  ENVIRONMENT: string;
  SESSION_SECRET?: string;
  BREVO_API_KEY?: string;
  RESEND_API_KEY?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserRow {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  is_active: number;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OtpCodeRow {
  id: string;
  email: string;
  code_hash: string;
  expires_at: string;
  attempts: number;
  consumed_at: string | null;
  created_at: string;
}

export interface SystemRow {
  id: string;
  name: string;
  color: string;
  description: string | null;
  is_active: number;
  created_at: string;
}

export interface SystemRecord {
  id: string;
  name: string;
  color: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
}

export interface IncidentRow {
  id: string;
  title: string;
  system_id: string;
  system_name: string;
  system_color: string;
  severity: Severity;
  status: IncidentStatus;
  occurred_at: string;
  resolved_at: string | null;
  duration_minutes: number | null;
  description: string | null;
  root_cause: string | null;
  resolution: string | null;
  created_by: string | null;
  created_by_name: string | null;
  created_by_email: string | null;
  updated_by: string | null;
  updated_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface IncidentRecord {
  id: string;
  title: string;
  system_id: string;
  system_name: string;
  system_color: string;
  severity: Severity;
  status: IncidentStatus;
  occurred_at: string;
  resolved_at: string | null;
  duration_minutes: number | null;
  description: string | null;
  root_cause: string | null;
  resolution: string | null;
  created_by: string | null;
  created_by_name: string | null;
  created_by_email: string | null;
  updated_by: string | null;
  updated_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppEnv {
  Bindings: WorkerBindings;
  Variables: {
    user: AuthUser;
    sessionId: string;
  };
}

/** Map a raw D1 user row to the public API `AuthUser` shape. */
export function mapUserRow(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    is_active: row.is_active === 1,
    last_login_at: row.last_login_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** Map a raw D1 system row to the public API `SystemRecord` shape. */
export function mapSystemRow(row: SystemRow): SystemRecord {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    description: row.description,
    is_active: row.is_active === 1,
    created_at: row.created_at,
  };
}
