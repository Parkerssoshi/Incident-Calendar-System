import { Hono } from "hono";
import {
  computeDurationMinutes,
  getBangkokYearMonthBounds,
  normalizeIsoTimestamp,
  parseFromFilter,
  parseToFilter,
} from "../lib/date";
import {
  escapeLikePattern,
  isIncidentStatus,
  isSeverity,
  normalizeOptionalString,
  normalizeRequiredString,
  parseIntInRange,
  parseJsonObject,
} from "../lib/validation";
import { requireAuth, requireRole } from "../middleware/auth";
import type { AppEnv, IncidentRecord, IncidentRow } from "../types";

export const INCIDENT_SELECT_SQL = `
  SELECT
    i.id,
    i.title,
    i.system_id,
    s.name AS system_name,
    s.color AS system_color,
    i.severity,
    i.status,
    i.occurred_at,
    i.resolved_at,
    i.duration_minutes,
    i.description,
    i.root_cause,
    i.resolution,
    i.created_by,
    cu.name AS created_by_name,
    cu.email AS created_by_email,
    i.updated_by,
    uu.name AS updated_by_name,
    i.created_at,
    i.updated_at
  FROM incidents i
  INNER JOIN systems s ON s.id = i.system_id
  LEFT JOIN users cu ON cu.id = i.created_by
  LEFT JOIN users uu ON uu.id = i.updated_by
`;

export function mapIncidentRow(row: IncidentRow): IncidentRecord {
  return {
    id: row.id,
    title: row.title,
    system_id: row.system_id,
    system_name: row.system_name,
    system_color: row.system_color,
    severity: row.severity,
    status: row.status,
    occurred_at: row.occurred_at,
    resolved_at: row.resolved_at,
    duration_minutes: row.duration_minutes,
    description: row.description,
    root_cause: row.root_cause,
    resolution: row.resolution,
    created_by: row.created_by,
    created_by_name: row.created_by_name,
    created_by_email: row.created_by_email,
    updated_by: row.updated_by,
    updated_by_name: row.updated_by_name,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function fetchIncidentById(
  db: D1Database,
  id: string
): Promise<IncidentRecord | null> {
  const row = await db
    .prepare(`${INCIDENT_SELECT_SQL} WHERE i.id = ? LIMIT 1`)
    .bind(id)
    .first<IncidentRow>();
  return row ? mapIncidentRow(row) : null;
}

export const incidentRoutes = new Hono<AppEnv>();

incidentRoutes.use("*", requireAuth);

/**
 * GET /api/incidents
 * Lists incidents filtered by Bangkok calendar year/month or from/to range, systemId, severity, status, and search query `q`.
 */
incidentRoutes.get("/", async (c) => {
  const { from, to, year, month, systemId, severity, status, q } = c.req.query();
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  const trimmedYear = year?.trim();
  const trimmedMonth = month?.trim();

  if (trimmedMonth && !trimmedYear) {
    return c.json({ error: "กรุณาระบุปี (year) เมื่อกรองตามเดือน" }, 400);
  }

  if (trimmedYear) {
    const parsedYear = parseIntInRange(trimmedYear, 1970, 2100);
    if (parsedYear === null) {
      return c.json({ error: "ค่า year ไม่ถูกต้อง" }, 400);
    }

    let parsedMonth: number | undefined;
    if (trimmedMonth) {
      const m = parseIntInRange(trimmedMonth, 1, 12);
      if (m === null) {
        return c.json({ error: "ค่า month ต้องอยู่ระหว่าง 1 ถึง 12" }, 400);
      }
      parsedMonth = m;
    }

    const { startIso, endIso } = getBangkokYearMonthBounds(parsedYear, parsedMonth);
    conditions.push("i.occurred_at >= ?", "i.occurred_at < ?");
    params.push(startIso, endIso);
  }

  if (from !== undefined && from.trim() !== "") {
    const fromIso = parseFromFilter(from);
    if (!fromIso) {
      return c.json({ error: "รูปแบบวันที่ from ไม่ถูกต้อง" }, 400);
    }
    conditions.push("i.occurred_at >= ?");
    params.push(fromIso);
  }

  if (to !== undefined && to.trim() !== "") {
    const toIso = parseToFilter(to);
    if (!toIso) {
      return c.json({ error: "รูปแบบวันที่ to ไม่ถูกต้อง" }, 400);
    }
    conditions.push("i.occurred_at <= ?");
    params.push(toIso);
  }

  if (systemId !== undefined && systemId.trim() !== "") {
    conditions.push("i.system_id = ?");
    params.push(systemId.trim());
  }

  if (severity !== undefined && severity.trim() !== "") {
    if (!isSeverity(severity.trim())) {
      return c.json({ error: "ค่า severity ไม่ถูกต้อง" }, 400);
    }
    conditions.push("i.severity = ?");
    params.push(severity.trim());
  }

  if (status !== undefined && status.trim() !== "") {
    if (!isIncidentStatus(status.trim())) {
      return c.json({ error: "ค่า status ไม่ถูกต้อง" }, 400);
    }
    conditions.push("i.status = ?");
    params.push(status.trim());
  }

  if (q !== undefined && q.trim() !== "") {
    const pattern = `%${escapeLikePattern(q.trim())}%`;
    conditions.push(
      `(i.title LIKE ? ESCAPE '\\' OR COALESCE(i.description, '') LIKE ? ESCAPE '\\' OR COALESCE(i.root_cause, '') LIKE ? ESCAPE '\\' OR COALESCE(i.resolution, '') LIKE ? ESCAPE '\\')`
    );
    params.push(pattern, pattern, pattern, pattern);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const result = await c.env.DB.prepare(
    `${INCIDENT_SELECT_SQL} ${whereClause} ORDER BY i.occurred_at DESC, i.created_at DESC`
  )
    .bind(...params)
    .all<IncidentRow>();

  return c.json({
    incidents: result.results.map(mapIncidentRow),
  });
});

/**
 * GET /api/incidents/:id
 */
incidentRoutes.get("/:id", async (c) => {
  const id = c.req.param("id");
  const incident = await fetchIncidentById(c.env.DB, id);
  if (!incident) {
    return c.json({ error: "ไม่พบข้อมูล Incident" }, 404);
  }
  return c.json({ incident });
});

/**
 * POST /api/incidents
 * Creates a new incident (`admin` and `member` only) with automatic duration calculation.
 */
incidentRoutes.post("/", requireRole("admin", "member"), async (c) => {
  const body = await parseJsonObject(c);
  if (!body) {
    return c.json({ error: "รูปแบบข้อมูล JSON ไม่ถูกต้อง" }, 400);
  }

  const title = normalizeRequiredString(body.title, 1, 200);
  if (!title) {
    return c.json({ error: "กรุณาระบุหัวข้อปัญหา (title)" }, 400);
  }

  const systemId = normalizeRequiredString(body.system_id, 1, 100);
  if (!systemId) {
    return c.json({ error: "กรุณาเลือกระบบที่เกิดเหตุ (system_id)" }, 400);
  }

  if (!isSeverity(body.severity)) {
    return c.json({ error: "ระดับความสำคัญ (severity) ไม่ถูกต้อง" }, 400);
  }

  if (!isIncidentStatus(body.status)) {
    return c.json({ error: "สถานะ (status) ไม่ถูกต้อง" }, 400);
  }

  const occurredAt = normalizeIsoTimestamp(body.occurred_at);
  if (!occurredAt) {
    return c.json(
      { error: "รูปแบบเวลาเกิดเหตุ (occurred_at) ไม่ถูกต้อง ต้องเป็น ISO-8601 พร้อม Timezone" },
      400
    );
  }

  let resolvedAt: string | null = null;
  if (body.resolved_at !== undefined && body.resolved_at !== null && body.resolved_at !== "") {
    resolvedAt = normalizeIsoTimestamp(body.resolved_at);
    if (!resolvedAt) {
      return c.json(
        { error: "รูปแบบเวลาแก้ไขเสร็จ (resolved_at) ไม่ถูกต้อง ต้องเป็น ISO-8601 พร้อม Timezone" },
        400
      );
    }
  }

  const durationMinutes = computeDurationMinutes(occurredAt, resolvedAt);
  if (durationMinutes === -1) {
    return c.json(
      { error: "เวลาแก้ไขเสร็จ (resolved_at) ต้องไม่น้อยกว่าเวลาเกิดเหตุ (occurred_at)" },
      400
    );
  }

  const description = normalizeOptionalString(body.description, 4000);
  const rootCause = normalizeOptionalString(body.root_cause, 4000);
  const resolution = normalizeOptionalString(body.resolution, 4000);
  if (
    description === undefined ||
    rootCause === undefined ||
    resolution === undefined
  ) {
    return c.json({ error: "ข้อมูลรายละเอียดต้องเป็นข้อความไม่เกิน 4,000 ตัวอักษร" }, 400);
  }

  const system = await c.env.DB.prepare(
    `SELECT id, is_active FROM systems WHERE id = ? LIMIT 1`
  )
    .bind(systemId)
    .first<{ id: string; is_active: number }>();

  if (!system || system.is_active !== 1) {
    return c.json({ error: "ไม่พบระบบที่เลือก หรือระบบถูกปิดใช้งานอยู่" }, 400);
  }

  const user = c.get("user");
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO incidents (
      id, title, system_id, severity, status,
      occurred_at, resolved_at, duration_minutes,
      description, root_cause, resolution,
      created_by, updated_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      title,
      systemId,
      body.severity,
      body.status,
      occurredAt,
      resolvedAt,
      durationMinutes,
      description,
      rootCause,
      resolution,
      user.id,
      user.id,
      nowIso,
      nowIso
    )
    .run();

  const created = await fetchIncidentById(c.env.DB, id);
  return c.json({ incident: created }, 201);
});

/**
 * PATCH /api/incidents/:id
 * Partially updates an incident (`admin` and `member` only) and recomputes duration_minutes.
 */
incidentRoutes.patch("/:id", requireRole("admin", "member"), async (c) => {
  const id = c.req.param("id");
  const existing = await fetchIncidentById(c.env.DB, id);
  if (!existing) {
    return c.json({ error: "ไม่พบข้อมูล Incident" }, 404);
  }

  const body = await parseJsonObject(c);
  if (!body) {
    return c.json({ error: "รูปแบบข้อมูล JSON ไม่ถูกต้อง" }, 400);
  }

  let nextTitle = existing.title;
  if ("title" in body) {
    const parsedTitle = normalizeRequiredString(body.title, 1, 200);
    if (!parsedTitle) {
      return c.json({ error: "กรุณาระบุหัวข้อปัญหา (title) ให้ถูกต้อง" }, 400);
    }
    nextTitle = parsedTitle;
  }

  let nextSystemId = existing.system_id;
  if ("system_id" in body) {
    const parsedSystemId = normalizeRequiredString(body.system_id, 1, 100);
    if (!parsedSystemId) {
      return c.json({ error: "system_id ไม่ถูกต้อง" }, 400);
    }
    if (parsedSystemId !== existing.system_id) {
      const system = await c.env.DB.prepare(
        `SELECT id, is_active FROM systems WHERE id = ? LIMIT 1`
      )
        .bind(parsedSystemId)
        .first<{ id: string; is_active: number }>();
      if (!system || system.is_active !== 1) {
        return c.json({ error: "ไม่พบระบบที่เลือก หรือระบบถูกปิดใช้งานอยู่" }, 400);
      }
    }
    nextSystemId = parsedSystemId;
  }

  let nextSeverity = existing.severity;
  if ("severity" in body) {
    if (!isSeverity(body.severity)) {
      return c.json({ error: "ระดับความสำคัญ (severity) ไม่ถูกต้อง" }, 400);
    }
    nextSeverity = body.severity;
  }

  let nextStatus = existing.status;
  if ("status" in body) {
    if (!isIncidentStatus(body.status)) {
      return c.json({ error: "สถานะ (status) ไม่ถูกต้อง" }, 400);
    }
    nextStatus = body.status;
  }

  let nextOccurredAt = existing.occurred_at;
  if ("occurred_at" in body) {
    const parsedOccurred = normalizeIsoTimestamp(body.occurred_at);
    if (!parsedOccurred) {
      return c.json({ error: "รูปแบบเวลาเกิดเหตุ (occurred_at) ไม่ถูกต้อง" }, 400);
    }
    nextOccurredAt = parsedOccurred;
  }

  let nextResolvedAt = existing.resolved_at;
  if ("resolved_at" in body) {
    if (body.resolved_at === null || body.resolved_at === "") {
      nextResolvedAt = null;
    } else {
      const parsedResolved = normalizeIsoTimestamp(body.resolved_at);
      if (!parsedResolved) {
        return c.json({ error: "รูปแบบเวลาแก้ไขเสร็จ (resolved_at) ไม่ถูกต้อง" }, 400);
      }
      nextResolvedAt = parsedResolved;
    }
  }

  const nextDurationMinutes = computeDurationMinutes(nextOccurredAt, nextResolvedAt);
  if (nextDurationMinutes === -1) {
    return c.json(
      { error: "เวลาแก้ไขเสร็จ (resolved_at) ต้องไม่น้อยกว่าเวลาเกิดเหตุ (occurred_at)" },
      400
    );
  }

  let nextDescription = existing.description;
  if ("description" in body) {
    const parsed = normalizeOptionalString(body.description, 4000);
    if (parsed === undefined) {
      return c.json({ error: "description ต้องเป็นข้อความไม่เกิน 4,000 ตัวอักษร" }, 400);
    }
    nextDescription = parsed;
  }

  let nextRootCause = existing.root_cause;
  if ("root_cause" in body) {
    const parsed = normalizeOptionalString(body.root_cause, 4000);
    if (parsed === undefined) {
      return c.json({ error: "root_cause ต้องเป็นข้อความไม่เกิน 4,000 ตัวอักษร" }, 400);
    }
    nextRootCause = parsed;
  }

  let nextResolution = existing.resolution;
  if ("resolution" in body) {
    const parsed = normalizeOptionalString(body.resolution, 4000);
    if (parsed === undefined) {
      return c.json({ error: "resolution ต้องเป็นข้อความไม่เกิน 4,000 ตัวอักษร" }, 400);
    }
    nextResolution = parsed;
  }

  const user = c.get("user");
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `UPDATE incidents
     SET title = ?,
         system_id = ?,
         severity = ?,
         status = ?,
         occurred_at = ?,
         resolved_at = ?,
         duration_minutes = ?,
         description = ?,
         root_cause = ?,
         resolution = ?,
         updated_by = ?,
         updated_at = ?
     WHERE id = ?`
  )
    .bind(
      nextTitle,
      nextSystemId,
      nextSeverity,
      nextStatus,
      nextOccurredAt,
      nextResolvedAt,
      nextDurationMinutes,
      nextDescription,
      nextRootCause,
      nextResolution,
      user.id,
      nowIso,
      id
    )
    .run();

  const updated = await fetchIncidentById(c.env.DB, id);
  return c.json({ incident: updated });
});

/**
 * DELETE /api/incidents/:id
 * Admins can delete any incident; members can delete only incidents they created.
 */
incidentRoutes.delete("/:id", requireRole("admin", "member"), async (c) => {
  const id = c.req.param("id");
  const existing = await fetchIncidentById(c.env.DB, id);
  if (!existing) {
    return c.json({ error: "ไม่พบข้อมูล Incident" }, 404);
  }

  const user = c.get("user");
  if (user.role !== "admin" && existing.created_by !== user.id) {
    return c.json(
      { error: "คุณสามารถลบได้เฉพาะ Incident ที่ตนเองสร้างเท่านั้น" },
      403
    );
  }

  await c.env.DB.prepare(`DELETE FROM incidents WHERE id = ?`).bind(id).run();
  return c.json({ ok: true, id });
});
