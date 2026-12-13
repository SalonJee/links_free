import { Hono } from "hono";
import { requireAuthApi, requireAuthPage, verifySameOrigin } from "../lib/auth";
import {
  createLink,
  deleteLink,
  getLinksByUserId,
  reorderLinks,
  updateLink,
  updateUserProfile,
} from "../lib/db";
import { publishUserPage } from "../lib/staticPage";
import {
  normalizeAndValidateHttpUrl,
  normalizeAndValidateOptionalHttpUrl,
  parseTheme,
} from "../lib/validation";
import type { AppEnv } from "../types";
import { DashboardPage } from "../views/dashboard";

export const dashboardRoutes = new Hono<AppEnv>();

function getPublicOrigin(reqUrl: string, hostHeader?: string): string {
  const parsed = new URL(reqUrl);
  const host = (hostHeader || parsed.host).replace(/^0\.0\.0\.0(?=:|$)/, "localhost");
  return `${parsed.protocol}//${host}`;
}

dashboardRoutes.get("/dashboard", requireAuthPage, async (c) => {
  const user = c.get("user")!;
  const links = await getLinksByUserId(c.env.DB, user.id);
  const origin = getPublicOrigin(c.req.url, c.req.header("Host"));

  return c.html(
    <DashboardPage
      appName={c.env.APP_NAME || "LinkFree"}
      origin={origin}
      user={user}
      links={links}
    />
  );
});

dashboardRoutes.use("/api/*", requireAuthApi, async (c, next) => {
  if (c.req.method !== "GET" && !verifySameOrigin(c)) {
    return c.json({ error: "Invalid request origin" }, 403);
  }
  await next();
});

dashboardRoutes.put("/api/profile", async (c) => {
  const user = c.get("user")!;
  const body = await c.req.json<{
    displayName?: string;
    bio?: string;
    avatarUrl?: string;
    theme?: string;
  }>().catch(() => null);

  if (!body) {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const displayName = (body.displayName ?? "").trim();
  const bio = (body.bio ?? "").trim();
  const avatarCheck = normalizeAndValidateOptionalHttpUrl(body.avatarUrl ?? "");
  const theme = parseTheme(body.theme);

  if (!displayName || displayName.length > 80) {
    return c.json({ error: "Display name must be between 1 and 80 characters." }, 400);
  }
  if (bio.length > 240) {
    return c.json({ error: "Bio must be 240 characters or fewer." }, 400);
  }
  if (avatarCheck.error) {
    return c.json({ error: `Avatar URL: ${avatarCheck.error}` }, 400);
  }

  await updateUserProfile(c.env.DB, user.id, { displayName, bio, avatarUrl: avatarCheck.url, theme });
  return c.json({ ok: true });
});

dashboardRoutes.post("/api/links", async (c) => {
  const user = c.get("user")!;
  const body = await c.req.json<{ title?: string; url?: string }>().catch(() => null);
  if (!body) {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const title = (body.title ?? "").trim();
  const urlCheck = normalizeAndValidateHttpUrl(body.url ?? "");

  if (!title || title.length > 100) {
    return c.json({ error: "Link title must be between 1 and 100 characters." }, 400);
  }
  if (urlCheck.error) {
    return c.json({ error: urlCheck.error }, 400);
  }

  const link = await createLink(c.env.DB, {
    id: crypto.randomUUID(),
    userId: user.id,
    title,
    url: urlCheck.url,
  });

  return c.json(
    {
      link: {
        id: link.id,
        title: link.title,
        url: link.url,
        isEnabled: link.is_enabled === 1,
      },
    },
    201
  );
});

dashboardRoutes.patch("/api/links/:id", async (c) => {
  const user = c.get("user")!;
  const linkId = c.req.param("id");
  const body = await c.req
    .json<{ title?: string; url?: string; isEnabled?: boolean }>()
    .catch(() => null);

  if (!body) {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const updates: { title?: string; url?: string; isEnabled?: boolean } = {};
  if (body.title !== undefined) {
    const title = body.title.trim();
    if (!title || title.length > 100) {
      return c.json({ error: "Link title must be between 1 and 100 characters." }, 400);
    }
    updates.title = title;
  }
  if (body.url !== undefined) {
    const urlCheck = normalizeAndValidateHttpUrl(body.url);
    if (urlCheck.error) {
      return c.json({ error: urlCheck.error }, 400);
    }
    updates.url = urlCheck.url;
  }
  if (body.isEnabled !== undefined) {
    updates.isEnabled = Boolean(body.isEnabled);
  }

  const updated = await updateLink(c.env.DB, user.id, linkId, updates);
  if (!updated) {
    return c.json({ error: "Link not found" }, 404);
  }
  return c.json({ ok: true, url: updates.url });
});

dashboardRoutes.delete("/api/links/:id", async (c) => {
  const user = c.get("user")!;
  const linkId = c.req.param("id");
  const deleted = await deleteLink(c.env.DB, user.id, linkId);
  if (!deleted) {
    return c.json({ error: "Link not found" }, 404);
  }
  return c.json({ ok: true });
});

dashboardRoutes.post("/api/links/reorder", async (c) => {
  const user = c.get("user")!;
  const body = await c.req.json<{ orderedIds?: unknown }>().catch(() => null);
  if (!body || !Array.isArray(body.orderedIds) || !body.orderedIds.every((id) => typeof id === "string")) {
    return c.json({ error: "orderedIds must be an array of link IDs" }, 400);
  }

  const ok = await reorderLinks(c.env.DB, user.id, body.orderedIds);
  if (!ok) {
    return c.json({ error: "Invalid link order payload" }, 400);
  }
  return c.json({ ok: true });
});

dashboardRoutes.post("/api/publish", async (c) => {
  const user = c.get("user")!;
  const result = await publishUserPage(c.env, user.id);
  if (!result) {
    return c.json({ error: "Account not active or missing" }, 404);
  }
  return c.json({
    ok: true,
    publishedAt: result.publishedAt,
    path: `/${result.username}`,
  });
});
