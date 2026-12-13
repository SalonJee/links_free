import type { Context, Next } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../types";
import {
  signSessionToken,
  signSignedPayload,
  verifySessionToken,
  verifySignedPayload,
} from "./crypto";
import { getUserById } from "./db";

const SESSION_COOKIE_NAME = "linkfree_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export function getPublicOrigin(reqUrl: string, hostHeader?: string): string {
  const parsed = new URL(reqUrl);
  const host = (hostHeader || parsed.host).replace(/^0\.0\.0\.0(?=:|$)/, "localhost");
  return `${parsed.protocol}//${host}`;
}

export function getSessionSecret(env: Env): string {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) {
    throw new Error("SESSION_SECRET is missing or too short (set it in .dev.vars locally or via `wrangler secret put SESSION_SECRET`).");
  }
  return env.SESSION_SECRET;
}

export async function setSignedShortCookie<T extends Record<string, unknown>>(
  c: Context<AppEnv>,
  name: string,
  payload: T,
  ttlSeconds: number,
  path: string
): Promise<void> {
  const secret = getSessionSecret(c.env);
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const token = await signSignedPayload({ ...payload, exp }, secret);
  const isHttps = new URL(c.req.url).protocol === "https:";

  setCookie(c, name, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
    path,
    maxAge: ttlSeconds,
  });
}

export async function readSignedShortCookie<T extends { exp: number }>(
  c: Context<AppEnv>,
  name: string
): Promise<T | null> {
  const token = getCookie(c, name);
  if (!token || !c.env.SESSION_SECRET) return null;
  return verifySignedPayload<T>(token, c.env.SESSION_SECRET);
}

export function clearCookieAtPath(c: Context<AppEnv>, name: string, path: string): void {
  deleteCookie(c, name, { path });
}

export async function setSessionCookie(c: Context<AppEnv>, userId: string): Promise<void> {
  const secret = getSessionSecret(c.env);
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const token = await signSessionToken({ sub: userId, exp }, secret);
  const isHttps = new URL(c.req.url).protocol === "https:";

  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
}

export async function loadSessionMiddleware(c: Context<AppEnv>, next: Next): Promise<Response | void> {
  c.set("user", null);
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (token && c.env.SESSION_SECRET) {
    const payload = await verifySessionToken(token, c.env.SESSION_SECRET);
    if (payload) {
      const user = await getUserById(c.env.DB, payload.sub);
      if (user && user.is_active === 1) {
        c.set("user", user);
      }
    }
  }
  await next();
}

export async function requireAuthPage(c: Context<AppEnv>, next: Next): Promise<Response | void> {
  if (!c.get("user")) {
    return c.redirect("/login", 302);
  }
  await next();
}

export async function requireAuthApi(c: Context<AppEnv>, next: Next): Promise<Response | void> {
  if (!c.get("user")) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  await next();
}

export function verifySameOrigin(c: Context<AppEnv>): boolean {
  const requestUrl = new URL(c.req.url);
  const origin = c.req.header("Origin");
  if (origin) {
    try {
      return new URL(origin).origin === requestUrl.origin;
    } catch {
      return false;
    }
  }
  const referer = c.req.header("Referer");
  if (referer) {
    try {
      return new URL(referer).origin === requestUrl.origin;
    } catch {
      return false;
    }
  }
  return true;
}
