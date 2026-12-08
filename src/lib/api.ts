export type UserRole = "admin" | "member" | "viewer";
export type Severity = "critical" | "high" | "medium" | "low";
export type IncidentStatus = "investigating" | "mitigated" | "resolved";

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

export interface SystemRecord {
  id: string;
  name: string;
  color: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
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

export interface MonthlyBucket {
  month: number;
  total: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
}

export interface SystemSummaryBucket {
  systemId: string;
  systemName: string;
  systemColor: string;
  total: number;
  criticalAndHigh: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  openCount: number;
}

export interface DashboardSummary {
  year: number;
  systemId: string | null;
  kpis: {
    total: number;
    criticalAndHigh: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
    openCount: number;
    resolvedCount: number;
    mttrMinutes: number | null;
  };
  monthly: MonthlyBucket[];
  bySystem: SystemSummaryBucket[];
  incidents: IncidentRecord[];
}

export interface RequestOtpResponse {
  ok: boolean;
  message: string;
  expiresInMinutes: number;
  cooldownSeconds: number;
  devOtp?: string;
}

export interface IncidentFilterParams {
  from?: string;
  to?: string;
  year?: number;
  month?: number;
  systemId?: string;
  severity?: Severity | "";
  status?: IncidentStatus | "";
  q?: string;
}

export interface IncidentMutationPayload {
  title: string;
  system_id: string;
  severity: Severity;
  status: IncidentStatus;
  occurred_at: string;
  resolved_at: string | null;
  description: string | null;
  root_cause: string | null;
  resolution: string | null;
}

export class ApiError extends Error {
  readonly status: number;
  readonly data: unknown;

  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
  });

  const contentType = response.headers.get("content-type") ?? "";
  let parsed: unknown = null;
  if (contentType.includes("application/json")) {
    parsed = await response.json().catch(() => null);
  }

  if (!response.ok) {
    const errorMessage =
      parsed &&
      typeof parsed === "object" &&
      "error" in parsed &&
      typeof (parsed as { error: unknown }).error === "string"
        ? (parsed as { error: string }).error
        : `เกิดข้อผิดพลาด (${response.status})`;
    throw new ApiError(response.status, errorMessage, parsed);
  }

  return parsed as T;
}

export const authApi = {
  requestOtp(email: string): Promise<RequestOtpResponse> {
    return request<RequestOtpResponse>("/api/auth/request-otp", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },
  verifyOtp(email: string, code: string): Promise<{ user: AuthUser }> {
    return request<{ user: AuthUser }>("/api/auth/verify-otp", {
      method: "POST",
      body: JSON.stringify({ email, code }),
    });
  },
  logout(): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
  },
  me(): Promise<{ user: AuthUser }> {
    return request<{ user: AuthUser }>("/api/auth/me");
  },
};

export const incidentsApi = {
  list(filters: IncidentFilterParams = {}): Promise<{ incidents: IncidentRecord[] }> {
    const params = new URLSearchParams();
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.year !== undefined) params.set("year", String(filters.year));
    if (filters.month !== undefined) params.set("month", String(filters.month));
    if (filters.systemId) params.set("systemId", filters.systemId);
    if (filters.severity) params.set("severity", filters.severity);
    if (filters.status) params.set("status", filters.status);
    if (filters.q) params.set("q", filters.q);
    const qs = params.toString();
    return request<{ incidents: IncidentRecord[] }>(
      `/api/incidents${qs ? `?${qs}` : ""}`
    );
  },
  get(id: string): Promise<{ incident: IncidentRecord }> {
    return request<{ incident: IncidentRecord }>(
      `/api/incidents/${encodeURIComponent(id)}`
    );
  },
  create(payload: IncidentMutationPayload): Promise<{ incident: IncidentRecord }> {
    return request<{ incident: IncidentRecord }>("/api/incidents", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  update(
    id: string,
    payload: Partial<IncidentMutationPayload>
  ): Promise<{ incident: IncidentRecord }> {
    return request<{ incident: IncidentRecord }>(
      `/api/incidents/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  },
  remove(id: string): Promise<{ ok: boolean; id: string }> {
    return request<{ ok: boolean; id: string }>(
      `/api/incidents/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
  },
};

export const dashboardApi = {
  summary(params: {
    year?: number;
    systemId?: string;
    severity?: Severity | "";
  }): Promise<DashboardSummary> {
    const search = new URLSearchParams();
    if (params.year !== undefined) search.set("year", String(params.year));
    if (params.systemId) search.set("systemId", params.systemId);
    if (params.severity) search.set("severity", params.severity);
    const qs = search.toString();
    return request<DashboardSummary>(`/api/dashboard/summary${qs ? `?${qs}` : ""}`);
  },
};

export const systemsApi = {
  list(activeOnly = false): Promise<{ systems: SystemRecord[] }> {
    const qs = activeOnly ? "?activeOnly=1" : "";
    return request<{ systems: SystemRecord[] }>(`/api/systems${qs}`);
  },
  create(payload: {
    name: string;
    color: string;
    description?: string | null;
  }): Promise<{ system: SystemRecord }> {
    return request<{ system: SystemRecord }>("/api/systems", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  update(
    id: string,
    payload: Partial<{
      name: string;
      color: string;
      description: string | null;
      is_active: boolean;
    }>
  ): Promise<{ system: SystemRecord }> {
    return request<{ system: SystemRecord }>(
      `/api/systems/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  },
};

export const usersApi = {
  list(): Promise<{ users: AuthUser[] }> {
    return request<{ users: AuthUser[] }>("/api/admin/users");
  },
  create(payload: {
    email: string;
    name: string;
    role: UserRole;
  }): Promise<{ user: AuthUser }> {
    return request<{ user: AuthUser }>("/api/admin/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  update(
    id: string,
    payload: Partial<{ name: string; role: UserRole; is_active: boolean }>
  ): Promise<{ user: AuthUser }> {
    return request<{ user: AuthUser }>(
      `/api/admin/users/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  },
  remove(id: string): Promise<{ ok: boolean; id: string }> {
    return request<{ ok: boolean; id: string }>(
      `/api/admin/users/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
  },
};
