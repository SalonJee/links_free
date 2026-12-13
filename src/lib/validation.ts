export const THEMES = ["stage", "paper", "sunset"] as const;
export type ThemeId = (typeof THEMES)[number];

export const RESERVED_USERNAMES = new Set([
  "login",
  "signup",
  "register",
  "logout",
  "dashboard",
  "admin",
  "api",
  "assets",
  "static",
  "health",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
  "about",
  "help",
  "privacy",
  "terms",
  "settings",
  "account",
  "auth",
  "well-known",
]);

const USERNAME_RE = /^[a-z0-9][a-z0-9_-]{1,30}[a-z0-9]$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function suggestUsernameFromEmail(email: string): string {
  const local = (email.split("@")[0] ?? "").toLowerCase();
  const cleaned = local
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 32)
    .replace(/^[-_]+|[-_]+$/g, "");
  if (cleaned.length >= 3 && validateUsername(cleaned) === null) {
    return cleaned;
  }
  return "";
}

export function validateUsername(username: string): string | null {
  if (username.length < 3 || username.length > 32) {
    return "Username must be between 3 and 32 characters.";
  }
  if (!USERNAME_RE.test(username)) {
    return "Username must start and end with a letter or number, and only contain lowercase letters, numbers, hyphens, or underscores.";
  }
  if (RESERVED_USERNAMES.has(username)) {
    return "That username is reserved. Please choose another.";
  }
  return null;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateEmail(email: string): string | null {
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return "Please enter a valid email address.";
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (password.length < 8) {
    return "Password must be at least 8 characters.";
  }
  if (password.length > 128) {
    return "Password must be 128 characters or fewer.";
  }
  return null;
}

const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

export function normalizeAndValidateHttpUrl(
  rawUrl: string
): { url: string; error: null } | { url: ""; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { url: "", error: "URL must be between 1 and 2048 characters." };
  }
  if (/\s/.test(trimmed)) {
    return { url: "", error: "URL cannot contain spaces." };
  }

  let candidate = trimmed;
  if (!SCHEME_RE.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { url: "", error: "URL must start with http:// or https://." };
    }
    if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")) {
      return { url: "", error: "Please enter a valid domain or URL (e.g. monkeytype.com)." };
    }
    return { url: parsed.toString(), error: null };
  } catch {
    return { url: "", error: "Please enter a valid URL (e.g. monkeytype.com)." };
  }
}

export function validateHttpUrl(rawUrl: string): string | null {
  return normalizeAndValidateHttpUrl(rawUrl).error;
}

export function normalizeAndValidateOptionalHttpUrl(
  rawUrl: string
): { url: string; error: null } | { url: ""; error: string } {
  if (!rawUrl.trim()) return { url: "", error: null };
  return normalizeAndValidateHttpUrl(rawUrl);
}

export function validateOptionalHttpUrl(rawUrl: string): string | null {
  return normalizeAndValidateOptionalHttpUrl(rawUrl).error;
}

export function parseTheme(raw: string | undefined): ThemeId {
  if (raw && (THEMES as readonly string[]).includes(raw)) {
    return raw as ThemeId;
  }
  return "stage";
}
