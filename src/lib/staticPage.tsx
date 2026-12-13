import type { LinkRow, UserRow } from "../types";
import { getLinksByUserId, getUserById, markUserPublished } from "./db";
import type { ThemeId } from "./validation";

export function kvKeyForUsername(username: string): string {
  return `page:${username.toLowerCase()}`;
}

interface ThemePalette {
  bg: string;
  fg: string;
  muted: string;
  cardBg: string;
  cardBorder: string;
  cardHover: string;
  avatarBg: string;
  avatarFg: string;
}

const THEME_PALETTES: Record<ThemeId, ThemePalette> = {
  stage: {
    bg: "#09090b",
    fg: "#f4f4f5",
    muted: "#a1a1aa",
    cardBg: "#18181b",
    cardBorder: "#27272a",
    cardHover: "#27272a",
    avatarBg: "#f59e0b",
    avatarFg: "#09090b",
  },
  paper: {
    bg: "#fafaf9",
    fg: "#1c1917",
    muted: "#57534e",
    cardBg: "#ffffff",
    cardBorder: "#d6d3d1",
    cardHover: "#f5f5f4",
    avatarBg: "#1c1917",
    avatarFg: "#fafaf9",
  },
  sunset: {
    bg: "#2b0916",
    fg: "#fff1f2",
    muted: "#fecdd3",
    cardBg: "#4c0519",
    cardBorder: "#881337",
    cardHover: "#6b0825",
    avatarBg: "#fcd34d",
    avatarFg: "#2b0916",
  },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function renderPublicPageHtml(user: UserRow, links: LinkRow[], appName: string): string {
  const palette = THEME_PALETTES[user.theme] ?? THEME_PALETTES.stage;
  const enabledLinks = links.filter((l) => l.is_enabled === 1);
  const initials = getInitials(user.display_name || user.username);

  const css = `
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: ${palette.bg};
      color: ${palette.fg};
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 48px 20px 32px;
      line-height: 1.5;
    }
    .wrap {
      width: 100%;
      max-width: 520px;
      text-align: center;
      flex: 1;
    }
    .avatar {
      width: 84px;
      height: 84px;
      border-radius: 9999px;
      margin: 0 auto 14px;
      background: ${palette.avatarBg};
      color: ${palette.avatarFg};
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 26px;
      overflow: hidden;
    }
    .avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    h1 {
      margin: 0;
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .handle {
      margin-top: 2px;
      font-size: 13px;
      color: ${palette.muted};
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .bio {
      margin: 12px auto 0;
      max-width: 420px;
      font-size: 14px;
      color: ${palette.muted};
      white-space: pre-line;
    }
    .links {
      margin-top: 28px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .link-btn {
      display: block;
      width: 100%;
      padding: 14px 18px;
      border-radius: 14px;
      background: ${palette.cardBg};
      border: 1px solid ${palette.cardBorder};
      color: ${palette.fg};
      text-decoration: none;
      font-size: 15px;
      font-weight: 600;
      transition: background-color 140ms ease, transform 140ms ease;
    }
    .link-btn:hover {
      background: ${palette.cardHover};
      transform: translateY(-1px);
    }
    .empty {
      padding: 24px;
      border-radius: 14px;
      border: 1px dashed ${palette.cardBorder};
      color: ${palette.muted};
      font-size: 14px;
    }
    footer {
      margin-top: 40px;
      font-size: 12px;
      color: ${palette.muted};
    }
    footer a {
      color: inherit;
      text-decoration: none;
    }
    footer a:hover {
      text-decoration: underline;
    }
  `;

  const doc = (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{`${user.display_name} (@${user.username}) | ${appName}`}</title>
        <meta name="description" content={user.bio || `${user.display_name}'s links on ${appName}`} />
        <meta property="og:title" content={`${user.display_name} (@${user.username})`} />
        <meta property="og:description" content={user.bio || `Check out ${user.display_name}'s links.`} />
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </head>
      <body>
        <main className="wrap">
          <div className="avatar">
            {user.avatar_url ? (
              <img src={user.avatar_url} alt={user.display_name} loading="lazy" />
            ) : (
              <span>{initials}</span>
            )}
          </div>
          <h1>{user.display_name}</h1>
          <div className="handle">{`@${user.username}`}</div>
          {user.bio ? <p className="bio">{user.bio}</p> : null}

          <div className="links">
            {enabledLinks.length > 0 ? (
              enabledLinks.map((link) => (
                <a className="link-btn" href={link.url} target="_blank" rel="noopener noreferrer">
                  {link.title}
                </a>
              ))
            ) : (
              <div className="empty">No active links published yet.</div>
            )}
          </div>
        </main>
        <footer>
          <a href="/">{`Powered by ${appName}`}</a>
        </footer>
      </body>
    </html>
  );

  return `<!DOCTYPE html>${doc.toString()}`;
}

export async function publishUserPage(env: Env, userId: string): Promise<{ username: string; publishedAt: string } | null> {
  const user = await getUserById(env.DB, userId);
  if (!user) return null;

  const key = kvKeyForUsername(user.username);
  if (user.is_active !== 1) {
    await env.PAGES_KV.delete(key);
    return null;
  }

  const links = await getLinksByUserId(env.DB, user.id);
  const html = renderPublicPageHtml(user, links, env.APP_NAME || "LinkFree");
  await env.PAGES_KV.put(key, html);
  const publishedAt = await markUserPublished(env.DB, user.id);

  return { username: user.username, publishedAt };
}
