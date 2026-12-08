import { Hono } from "hono";
import { authRoutes } from "./routes/auth";
import { dashboardRoutes } from "./routes/dashboard";
import { incidentRoutes } from "./routes/incidents";
import { systemRoutes } from "./routes/systems";
import { userRoutes } from "./routes/users";
import type { AppEnv } from "./types";

export const app = new Hono<AppEnv>();

// Security headers across all API responses
app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
});

app.get("/api/health", async (c) => {
  try {
    const result = await c.env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
    return c.json({
      ok: result?.ok === 1,
      service: "incident-calendar-api",
      environment: c.env.ENVIRONMENT,
      database: result?.ok === 1 ? "connected" : "unavailable",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error(
      JSON.stringify({
        message: "Health check failed",
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return c.json(
      {
        ok: false,
        service: "incident-calendar-api",
        database: "error",
        timestamp: new Date().toISOString(),
      },
      500
    );
  }
});

app.route("/api/auth", authRoutes);
app.route("/api/incidents", incidentRoutes);
app.route("/api/dashboard", dashboardRoutes);
app.route("/api/systems", systemRoutes);
app.route("/api/admin/users", userRoutes);

app.notFound((c) => {
  return c.json({ error: "Not Found" }, 404);
});

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      message: "Unhandled worker error",
      path: c.req.path,
      method: c.req.method,
      error: err instanceof Error ? err.message : String(err),
    })
  );
  return c.json({ error: "Internal Server Error" }, 500);
});

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> | Response {
    return app.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
