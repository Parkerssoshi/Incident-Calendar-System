import { Hono } from "hono";
import {
  isUniqueConstraintError,
  isValidHexColor,
  normalizeOptionalString,
  normalizeRequiredString,
  parseJsonObject,
} from "../lib/validation";
import { requireAuth, requireRole } from "../middleware/auth";
import { mapSystemRow, type AppEnv, type SystemRow } from "../types";

export const systemRoutes = new Hono<AppEnv>();

systemRoutes.use("*", requireAuth);

/**
 * GET /api/systems
 * Returns all systems (or active only when `activeOnly=1`).
 */
systemRoutes.get("/", async (c) => {
  const activeOnly = c.req.query("activeOnly");
  const filterClause =
    activeOnly === "1" || activeOnly === "true" ? "WHERE is_active = 1" : "";

  const result = await c.env.DB.prepare(
    `SELECT id, name, color, description, is_active, created_at
     FROM systems
     ${filterClause}
     ORDER BY is_active DESC, name ASC`
  ).all<SystemRow>();

  return c.json({
    systems: result.results.map(mapSystemRow),
  });
});

/**
 * POST /api/systems
 * Creates a new tracked system (`admin` only).
 */
systemRoutes.post("/", requireRole("admin"), async (c) => {
  const body = await parseJsonObject(c);
  if (!body) {
    return c.json({ error: "รูปแบบข้อมูล JSON ไม่ถูกต้อง" }, 400);
  }

  const name = normalizeRequiredString(body.name, 1, 80);
  if (!name) {
    return c.json({ error: "กรุณาระบุชื่อระบบ (ไม่เกิน 80 ตัวอักษร)" }, 400);
  }

  if (!isValidHexColor(body.color)) {
    return c.json({ error: "รหัสสีต้องอยู่ในรูปแบบ Hex เช่น #2563EB" }, 400);
  }
  const color = body.color.trim().toUpperCase();

  const description = normalizeOptionalString(body.description, 300);
  if (description === undefined) {
    return c.json({ error: "คำอธิบายระบบต้องไม่เกิน 300 ตัวอักษร" }, 400);
  }

  let isActive = 1;
  if ("is_active" in body) {
    if (typeof body.is_active !== "boolean") {
      return c.json({ error: "is_active ต้องเป็น boolean" }, 400);
    }
    isActive = body.is_active ? 1 : 0;
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  try {
    await c.env.DB.prepare(
      `INSERT INTO systems (id, name, color, description, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(id, name, color, description, isActive, createdAt)
      .run();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return c.json({ error: "มีชื่อระบบนี้อยู่ในระบบแล้ว" }, 409);
    }
    throw err;
  }

  const created = await c.env.DB.prepare(
    `SELECT id, name, color, description, is_active, created_at
     FROM systems
     WHERE id = ?
     LIMIT 1`
  )
    .bind(id)
    .first<SystemRow>();

  return c.json({ system: created ? mapSystemRow(created) : null }, 201);
});

/**
 * PATCH /api/systems/:id
 * Updates a system's name, color, description, or active status (`admin` only).
 */
systemRoutes.patch("/:id", requireRole("admin"), async (c) => {
  const id = c.req.param("id");
  const existing = await c.env.DB.prepare(
    `SELECT id, name, color, description, is_active, created_at
     FROM systems
     WHERE id = ?
     LIMIT 1`
  )
    .bind(id)
    .first<SystemRow>();

  if (!existing) {
    return c.json({ error: "ไม่พบระบบที่ต้องการแก้ไข" }, 404);
  }

  const body = await parseJsonObject(c);
  if (!body) {
    return c.json({ error: "รูปแบบข้อมูล JSON ไม่ถูกต้อง" }, 400);
  }

  let nextName = existing.name;
  if ("name" in body) {
    const parsedName = normalizeRequiredString(body.name, 1, 80);
    if (!parsedName) {
      return c.json({ error: "ชื่อระบบต้องไม่ว่างและไม่เกิน 80 ตัวอักษร" }, 400);
    }
    nextName = parsedName;
  }

  let nextColor = existing.color;
  if ("color" in body) {
    if (!isValidHexColor(body.color)) {
      return c.json({ error: "รหัสสีต้องอยู่ในรูปแบบ Hex เช่น #2563EB" }, 400);
    }
    nextColor = body.color.trim().toUpperCase();
  }

  let nextDescription = existing.description;
  if ("description" in body) {
    const parsedDesc = normalizeOptionalString(body.description, 300);
    if (parsedDesc === undefined) {
      return c.json({ error: "คำอธิบายระบบต้องไม่เกิน 300 ตัวอักษร" }, 400);
    }
    nextDescription = parsedDesc;
  }

  let nextIsActive = existing.is_active;
  if ("is_active" in body) {
    if (typeof body.is_active !== "boolean") {
      return c.json({ error: "is_active ต้องเป็น boolean" }, 400);
    }
    nextIsActive = body.is_active ? 1 : 0;
  }

  try {
    await c.env.DB.prepare(
      `UPDATE systems
       SET name = ?, color = ?, description = ?, is_active = ?
       WHERE id = ?`
    )
      .bind(nextName, nextColor, nextDescription, nextIsActive, id)
      .run();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return c.json({ error: "มีชื่อระบบนี้อยู่ในระบบแล้ว" }, 409);
    }
    throw err;
  }

  const updated = await c.env.DB.prepare(
    `SELECT id, name, color, description, is_active, created_at
     FROM systems
     WHERE id = ?
     LIMIT 1`
  )
    .bind(id)
    .first<SystemRow>();

  return c.json({ system: updated ? mapSystemRow(updated) : null });
});
