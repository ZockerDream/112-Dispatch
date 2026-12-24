import { and, eq, gt } from "drizzle-orm";
import { sessions, users, type Db } from "@dispatch/db";
import { newToken, sha256 } from "./password.js";

export interface AuthUser { id: string; username: string; banned: boolean }

export async function createSession(db: Db, userId: string, ttlHours: number): Promise<string> {
  const token = newToken();
  await db.insert(sessions).values({ userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlHours * 3_600_000) });
  return token;
}

export async function resolveSession(db: Db, token: string | undefined): Promise<AuthUser | null> {
  if (!token) return null;
  const rows = await db
    .select({ id: users.id, username: users.username, banned: users.banned })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const u = rows[0];
  return u && !u.banned ? u : null;
}

export async function destroySession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
}

/** Token aus Cookie (Web) oder Authorization: Bearer (Handy-App). */
export function extractToken(headers: { authorization?: string }, cookieToken: string | undefined): string | undefined {
  const h = headers.authorization;
  if (h?.toLowerCase().startsWith("bearer ")) return h.slice(7).trim();
  return cookieToken;
}
