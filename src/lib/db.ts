import type { LinkRow, UserRow } from "../types";
import type { ThemeId } from "./validation";

export async function getUserById(db: D1Database, id: string): Promise<UserRow | null> {
  return db.prepare("SELECT * FROM users WHERE id = ? LIMIT 1").bind(id).first<UserRow>();
}

export async function getUserByUsername(db: D1Database, username: string): Promise<UserRow | null> {
  return db.prepare("SELECT * FROM users WHERE username = ? LIMIT 1").bind(username).first<UserRow>();
}

export async function getUserByEmail(db: D1Database, email: string): Promise<UserRow | null> {
  return db.prepare("SELECT * FROM users WHERE email = ? LIMIT 1").bind(email).first<UserRow>();
}

export async function getUserByGoogleId(db: D1Database, googleId: string): Promise<UserRow | null> {
  return db.prepare("SELECT * FROM users WHERE google_id = ? LIMIT 1").bind(googleId).first<UserRow>();
}

export async function getUserByLoginIdentifier(db: D1Database, identifier: string): Promise<UserRow | null> {
  const normalized = identifier.trim().toLowerCase();
  return db
    .prepare("SELECT * FROM users WHERE email = ? OR username = ? LIMIT 1")
    .bind(normalized, normalized)
    .first<UserRow>();
}

export async function createUser(
  db: D1Database,
  params: {
    userId: string;
    username: string;
    email: string;
    passwordHash: string;
    displayName: string;
  }
): Promise<boolean> {
  const res = await db
    .prepare(
      `INSERT INTO users (id, username, email, password_hash, display_name)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(params.userId, params.username, params.email, params.passwordHash, params.displayName)
    .run();

  return (res.meta.changes ?? 0) === 1;
}

export async function createGoogleUser(
  db: D1Database,
  params: {
    userId: string;
    username: string;
    email: string;
    googleId: string;
    displayName: string;
    avatarUrl: string;
  }
): Promise<boolean> {
  const res = await db
    .prepare(
      `INSERT INTO users (id, username, email, password_hash, google_id, email_verified, display_name, avatar_url)
       VALUES (?, ?, ?, '', ?, 1, ?, ?)`
    )
    .bind(params.userId, params.username, params.email, params.googleId, params.displayName, params.avatarUrl)
    .run();

  return (res.meta.changes ?? 0) === 1;
}

export async function linkGoogleAccount(
  db: D1Database,
  userId: string,
  googleId: string,
  avatarUrl: string
): Promise<void> {
  await db
    .prepare(
      `UPDATE users
       SET google_id = ?,
           email_verified = 1,
           avatar_url = CASE WHEN avatar_url = '' THEN ? ELSE avatar_url END,
           updated_at = datetime('now')
       WHERE id = ?`
    )
    .bind(googleId, avatarUrl, userId)
    .run();
}

export async function updateUserProfile(
  db: D1Database,
  userId: string,
  profile: {
    displayName: string;
    bio: string;
    avatarUrl: string;
    theme: ThemeId;
  }
): Promise<void> {
  await db
    .prepare(
      `UPDATE users
       SET display_name = ?, bio = ?, avatar_url = ?, theme = ?, updated_at = datetime('now')
       WHERE id = ?`
    )
    .bind(profile.displayName, profile.bio, profile.avatarUrl, profile.theme, userId)
    .run();
}

export async function markUserPublished(db: D1Database, userId: string): Promise<string> {
  const now = new Date().toISOString();
  await db
    .prepare("UPDATE users SET published_at = ?, updated_at = datetime('now') WHERE id = ?")
    .bind(now, userId)
    .run();
  return now;
}

export async function getLinksByUserId(db: D1Database, userId: string): Promise<LinkRow[]> {
  const res = await db
    .prepare("SELECT * FROM links WHERE user_id = ? ORDER BY position ASC, created_at ASC")
    .bind(userId)
    .all<LinkRow>();
  return res.results;
}

export async function createLink(
  db: D1Database,
  params: { id: string; userId: string; title: string; url: string }
): Promise<LinkRow> {
  const maxRow = await db
    .prepare("SELECT COALESCE(MAX(position), -1) AS max_pos FROM links WHERE user_id = ?")
    .bind(params.userId)
    .first<{ max_pos: number }>();
  const nextPos = (maxRow?.max_pos ?? -1) + 1;

  await db
    .prepare(
      `INSERT INTO links (id, user_id, title, url, position, is_enabled)
       VALUES (?, ?, ?, ?, ?, 1)`
    )
    .bind(params.id, params.userId, params.title, params.url, nextPos)
    .run();

  const created = await db.prepare("SELECT * FROM links WHERE id = ? LIMIT 1").bind(params.id).first<LinkRow>();
  if (!created) {
    throw new Error("Failed to load created link");
  }
  return created;
}

export async function updateLink(
  db: D1Database,
  userId: string,
  linkId: string,
  updates: { title?: string; url?: string; isEnabled?: boolean }
): Promise<boolean> {
  const existing = await db
    .prepare("SELECT * FROM links WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(linkId, userId)
    .first<LinkRow>();
  if (!existing) return false;

  const title = updates.title ?? existing.title;
  const url = updates.url ?? existing.url;
  const isEnabled = updates.isEnabled !== undefined ? (updates.isEnabled ? 1 : 0) : existing.is_enabled;

  const res = await db
    .prepare(
      `UPDATE links
       SET title = ?, url = ?, is_enabled = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    )
    .bind(title, url, isEnabled, linkId, userId)
    .run();

  return (res.meta.changes ?? 0) === 1;
}

export async function deleteLink(db: D1Database, userId: string, linkId: string): Promise<boolean> {
  const res = await db
    .prepare("DELETE FROM links WHERE id = ? AND user_id = ?")
    .bind(linkId, userId)
    .run();
  return (res.meta.changes ?? 0) === 1;
}

export async function reorderLinks(db: D1Database, userId: string, orderedIds: string[]): Promise<boolean> {
  const current = await getLinksByUserId(db, userId);
  const currentIds = new Set(current.map((l) => l.id));
  if (orderedIds.length !== current.length || orderedIds.some((id) => !currentIds.has(id))) {
    return false;
  }

  const statements = orderedIds.map((id, index) =>
    db
      .prepare("UPDATE links SET position = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?")
      .bind(index, id, userId)
  );
  await db.batch(statements);
  return true;
}
