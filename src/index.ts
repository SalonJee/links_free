import { Hono } from "hono";
import { loadSessionMiddleware } from "./lib/auth";
import { authRoutes } from "./routes/auth";
import { dashboardRoutes } from "./routes/dashboard";
import { publicRoutes } from "./routes/public";
import type { AppEnv } from "./types";

const app = new Hono<AppEnv>();

app.use("*", loadSessionMiddleware);

app.onError((err, c) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(
    JSON.stringify({
      message: "unhandled worker error",
      error: message,
      method: c.req.method,
      path: new URL(c.req.url).pathname,
    })
  );
  if (new URL(c.req.url).pathname.startsWith("/api/")) {
    return c.json({ error: "Internal server error" }, 500);
  }
  return c.text("Internal server error", 500);
});

app.route("/", authRoutes);
app.route("/", dashboardRoutes);
app.route("/", publicRoutes);

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
