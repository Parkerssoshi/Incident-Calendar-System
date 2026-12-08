import { Hono } from "hono";
import {
  getBangkokYearAndMonth,
  getBangkokYearMonthBounds,
} from "../lib/date";
import { isSeverity, parseIntInRange } from "../lib/validation";
import { requireAuth } from "../middleware/auth";
import type { AppEnv, IncidentRecord, IncidentRow } from "../types";
import { INCIDENT_SELECT_SQL, mapIncidentRow } from "./incidents";

interface MonthlyBucket {
  month: number;
  total: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
}

interface SystemSummaryBucket {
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

export const dashboardRoutes = new Hono<AppEnv>();

dashboardRoutes.use("*", requireAuth);

/**
 * GET /api/dashboard/summary
 * Aggregates annual KPIs, monthly severity breakdown (in Asia/Bangkok UTC+7),
 * per-system comparison, and full incident list for the requested year/system/severity.
 */
dashboardRoutes.get("/summary", async (c) => {
  const { year: rawYear, systemId: rawSystemId, severity: rawSeverity } =
    c.req.query();

  const currentBangkokYear = getBangkokYearAndMonth(
    new Date().toISOString()
  ).year;

  let targetYear = currentBangkokYear;
  if (rawYear !== undefined && rawYear.trim() !== "") {
    const parsedYear = parseIntInRange(rawYear, 1970, 2100);
    if (parsedYear === null) {
      return c.json({ error: "ค่า year ไม่ถูกต้อง" }, 400);
    }
    targetYear = parsedYear;
  }

  const systemId =
    rawSystemId !== undefined && rawSystemId.trim() !== ""
      ? rawSystemId.trim()
      : null;

  let severityFilter: string | null = null;
  if (rawSeverity !== undefined && rawSeverity.trim() !== "") {
    if (!isSeverity(rawSeverity.trim())) {
      return c.json({ error: "ค่า severity ไม่ถูกต้อง" }, 400);
    }
    severityFilter = rawSeverity.trim();
  }

  const { startIso, endIso } = getBangkokYearMonthBounds(targetYear);
  const conditions = ["i.occurred_at >= ?", "i.occurred_at < ?"];
  const params: Array<string> = [startIso, endIso];

  if (systemId) {
    conditions.push("i.system_id = ?");
    params.push(systemId);
  }

  if (severityFilter) {
    conditions.push("i.severity = ?");
    params.push(severityFilter);
  }

  const result = await c.env.DB.prepare(
    `${INCIDENT_SELECT_SQL}
     WHERE ${conditions.join(" AND ")}
     ORDER BY i.occurred_at DESC, i.created_at DESC`
  )
    .bind(...params)
    .all<IncidentRow>();

  const incidents: IncidentRecord[] = result.results.map(mapIncidentRow);

  const monthly: MonthlyBucket[] = Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    total: 0,
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  }));

  const bySystemMap = new Map<string, SystemSummaryBucket>();

  let critical = 0;
  let high = 0;
  let medium = 0;
  let low = 0;
  let openCount = 0;
  let resolvedCount = 0;
  let durationSum = 0;
  let durationCount = 0;

  for (const incident of incidents) {
    if (incident.severity === "critical") critical++;
    else if (incident.severity === "high") high++;
    else if (incident.severity === "medium") medium++;
    else low++;

    if (incident.status === "resolved") {
      resolvedCount++;
    } else {
      openCount++;
    }

    if (incident.duration_minutes !== null) {
      durationSum += incident.duration_minutes;
      durationCount++;
    }

    const { month } = getBangkokYearAndMonth(incident.occurred_at);
    const monthBucket = monthly[month - 1];
    if (monthBucket) {
      monthBucket.total++;
      monthBucket[incident.severity]++;
    }

    let systemBucket = bySystemMap.get(incident.system_id);
    if (!systemBucket) {
      systemBucket = {
        systemId: incident.system_id,
        systemName: incident.system_name,
        systemColor: incident.system_color,
        total: 0,
        criticalAndHigh: 0,
        critical: 0,
        high: 0,
        medium: 0,
        low: 0,
        openCount: 0,
      };
      bySystemMap.set(incident.system_id, systemBucket);
    }

    systemBucket.total++;
    systemBucket[incident.severity]++;
    if (incident.severity === "critical" || incident.severity === "high") {
      systemBucket.criticalAndHigh++;
    }
    if (incident.status !== "resolved") {
      systemBucket.openCount++;
    }
  }

  const bySystem = Array.from(bySystemMap.values()).sort((a, b) => {
    if (b.total !== a.total) {
      return b.total - a.total;
    }
    return a.systemName.localeCompare(b.systemName);
  });

  const mttrMinutes =
    durationCount > 0 ? Math.round((durationSum / durationCount) * 10) / 10 : null;

  return c.json({
    year: targetYear,
    systemId,
    kpis: {
      total: incidents.length,
      criticalAndHigh: critical + high,
      critical,
      high,
      medium,
      low,
      openCount,
      resolvedCount,
      mttrMinutes,
    },
    monthly,
    bySystem,
    incidents,
  });
});
