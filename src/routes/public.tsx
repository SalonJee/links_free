import { Hono } from "hono";
import { getUserByUsername } from "../lib/db";
import { kvKeyForUsername, publishUserPage } from "../lib/staticPage";
import { normalizeUsername, validateUsername } from "../lib/validation";
import type { AppEnv } from "../types";
import { HomePage } from "../views/home";
import { AppLayout } from "../views/layout";

export const publicRoutes = new Hono<AppEnv>();

publicRoutes.get("/", (c) => {
  return c.html(<HomePage appName={c.env.APP_NAME || "LinkFree"} user={c.get("user")} />);
});

publicRoutes.get("/health", (c) => {
  return c.json({ ok: true });
});

function renderNotFoundPage(appName: string) {
  return (
    <AppLayout title={`Page Not Found | ${appName}`}>
      <div className="container" style="max-width: 480px; padding-top: 64px; text-align: center;">
        <div className="card" style="padding: 32px;">
          <h1 style="margin: 0 0 8px; font-size: 24px;">Page not found</h1>
          <p className="muted" style="margin: 0 0 20px;">
            This LinkFree page does not exist or has not been published.
          </p>
          <a className="btn" href="/">Back to home</a>
        </div>
      </div>
    </AppLayout>
  );
}

publicRoutes.get("/:username", async (c) => {
  const appName = c.env.APP_NAME || "LinkFree";
  const username = normalizeUsername(c.req.param("username"));

  if (validateUsername(username) !== null) {
    return c.html(renderNotFoundPage(appName), 404);
  }

  const key = kvKeyForUsername(username);
  let html = await c.env.PAGES_KV.get(key);

  if (html === null) {
    const user = await getUserByUsername(c.env.DB, username);
    if (user && user.is_active === 1) {
      await publishUserPage(c.env, user.id);
      html = await c.env.PAGES_KV.get(key);
    }
  }

  if (html === null) {
    return c.html(renderNotFoundPage(appName), 404);
  }

  return c.body(html, 200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=60, s-maxage=300",
    "X-Content-Type-Options": "nosniff",
  });
});
