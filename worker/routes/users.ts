import { Hono } from "hono";
import {
  isUniqueConstraintError,
  isUserRole,
  normalizeEmail,
  normalizeRequiredString,
  parseJsonObject,
} from "../lib/validation";
import { requireAuth, requireRole } from "../middleware/auth";
import { mapUserRow, type AppEnv, type UserRow } from "../types";

export const userRoutes = new Hono<AppEnv>();

userRoutes.use("*", requireAuth, requireRole("admin"));

async function countActiveAdmins(db: D1Database): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1`
    )
    .first<{ count: number }>();
  return Number(row?.count ?? 0);
}

/**
 * GET /api/admin/users
 * Lists all whitelisted users (`admin` only).
 */
userRoutes.get("/", async (c) => {
  const result = await c.env.DB.prepare(
    `SELECT id, email, name, role, is_active, last_login_at, created_at, updated_at
     FROM users
     ORDER BY is_active DESC, role ASC, created_at ASC`
  ).all<UserRow>();

  return c.json({
    users: result.results.map(mapUserRow),
  });
});

/**
 * POST /api/admin/users
 * Adds a new user to the login whitelist (`admin` only).
 */
userRoutes.post("/", async (c) => {
  const body = await parseJsonObject(c);
  if (!body) {
    return c.json({ error: "รูปแบบข้อมูล JSON ไม่ถูกต้อง" }, 400);
  }

  const email = normalizeEmail(body.email);
  if (!email) {
    return c.json({ error: "กรุณาระบุอีเมลให้ถูกต้อง" }, 400);
  }

  const name = normalizeRequiredString(body.name, 1, 100);
  if (!name) {
    return c.json({ error: "กรุณาระบุชื่อผู้ใช้งาน (ไม่เกิน 100 ตัวอักษร)" }, 400);
  }

  if (!isUserRole(body.role)) {
    return c.json({ error: "สิทธิ์ผู้ใช้งาน (role) ต้องเป็น admin, member หรือ viewer" }, 400);
  }

  let isActive = 1;
  if ("is_active" in body) {
    if (typeof body.is_active !== "boolean") {
      return c.json({ error: "is_active ต้องเป็น boolean" }, 400);
    }
    isActive = body.is_active ? 1 : 0;
  }

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  try {
    await c.env.DB.prepare(
      `INSERT INTO users (id, email, name, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(id, email, name, body.role, isActive, nowIso, nowIso)
      .run();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return c.json({ error: "อีเมลนี้มีอยู่ในระบบแล้ว" }, 409);
    }
    throw err;
  }

  const created = await c.env.DB.prepare(
    `SELECT id, email, name, role, is_active, last_login_at, created_at, updated_at
     FROM users
     WHERE id = ?
     LIMIT 1`
  )
    .bind(id)
    .first<UserRow>();

  return c.json({ user: created ? mapUserRow(created) : null }, 201);
});

/**
 * PATCH /api/admin/users/:id
 * Updates user name/role/active status, revokes sessions if disabled,
 * and prevents demoting or disabling the last active admin.
 */
userRoutes.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const existing = await c.env.DB.prepare(
    `SELECT id, email, name, role, is_active, last_login_at, created_at, updated_at
     FROM users
     WHERE id = ?
     LIMIT 1`
  )
    .bind(id)
    .first<UserRow>();

  if (!existing) {
    return c.json({ error: "ไม่พบผู้ใช้งานที่ต้องการแก้ไข" }, 404);
  }

  const body = await parseJsonObject(c);
  if (!body) {
    return c.json({ error: "รูปแบบข้อมูล JSON ไม่ถูกต้อง" }, 400);
  }

  let nextName = existing.name;
  if ("name" in body) {
    const parsedName = normalizeRequiredString(body.name, 1, 100);
    if (!parsedName) {
      return c.json({ error: "ชื่อผู้ใช้งานต้องไม่ว่างและไม่เกิน 100 ตัวอักษร" }, 400);
    }
    nextName = parsedName;
  }

  let nextRole = existing.role;
  if ("role" in body) {
    if (!isUserRole(body.role)) {
      return c.json({ error: "สิทธิ์ผู้ใช้งาน (role) ไม่ถูกต้อง" }, 400);
    }
    nextRole = body.role;
  }

  let nextIsActive = existing.is_active;
  if ("is_active" in body) {
    if (typeof body.is_active !== "boolean") {
      return c.json({ error: "is_active ต้องเป็น boolean" }, 400);
    }
    nextIsActive = body.is_active ? 1 : 0;
  }

  const isRemovingActiveAdmin =
    existing.role === "admin" &&
    existing.is_active === 1 &&
    (nextRole !== "admin" || nextIsActive !== 1);

  if (isRemovingActiveAdmin) {
    const activeAdmins = await countActiveAdmins(c.env.DB);
    if (activeAdmins <= 1) {
      return c.json(
        { error: "ไม่สามารถลดสิทธิ์หรือปิดการใช้งาน Admin คนสุดท้ายของระบบได้" },
        400
      );
    }
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE users
     SET name = ?, role = ?, is_active = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(nextName, nextRole, nextIsActive, nowIso, id)
    .run();

  if (nextIsActive === 0) {
    await c.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?`)
      .bind(id)
      .run();
  }

  const updated = await c.env.DB.prepare(
    `SELECT id, email, name, role, is_active, last_login_at, created_at, updated_at
     FROM users
     WHERE id = ?
     LIMIT 1`
  )
    .bind(id)
    .first<UserRow>();

  return c.json({ user: updated ? mapUserRow(updated) : null });
});

/**
 * DELETE /api/admin/users/:id
 * Deletes a user (`admin` only), preventing self-deletion or deleting the last active admin.
 */
userRoutes.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const currentUser = c.get("user");

  if (id === currentUser.id) {
    return c.json({ error: "ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่ของตนเองได้" }, 400);
  }

  const existing = await c.env.DB.prepare(
    `SELECT id, role, is_active FROM users WHERE id = ? LIMIT 1`
  )
    .bind(id)
    .first<{ id: string; role: string; is_active: number }>();

  if (!existing) {
    return c.json({ error: "ไม่พบผู้ใช้งานที่ต้องการลบ" }, 404);
  }

  if (existing.role === "admin" && existing.is_active === 1) {
    const activeAdmins = await countActiveAdmins(c.env.DB);
    if (activeAdmins <= 1) {
      return c.json({ error: "ไม่สามารถลบ Admin คนสุดท้ายของระบบได้" }, 400);
    }
  }

  await c.env.DB.prepare(`DELETE FROM users WHERE id = ?`).bind(id).run();
  return c.json({ ok: true, id });
});
