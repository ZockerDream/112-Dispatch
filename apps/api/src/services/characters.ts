import { and, eq } from "drizzle-orm";
import { characterTrainings, characters, type Db } from "@dispatch/db";
import { TRAINING_IDS, canCreateCharacter, canGrantTraining, maxLevel, type Faction, type Qualified, type TrainingId } from "@dispatch/shared";
import { ApiError, badRequest, conflict, forbidden, notFound } from "../errors.js";
import { audit } from "./audit.js";

export type CharRow = typeof characters.$inferSelect;

export function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
}

export async function getChar(db: Db, id: string): Promise<CharRow> {
  const row = (await db.select().from(characters).where(eq(characters.id, id)).limit(1))[0];
  if (!row) throw notFound("character_not_found");
  return row;
}

/** Lädt den Charakter und stellt sicher, dass er dem Nutzer gehört. */
export async function ownChar(db: Db, userId: string, charId: string): Promise<CharRow> {
  const row = await getChar(db, charId);
  if (row.userId !== userId) throw forbidden("not_your_character");
  return row;
}

export async function trainingsOf(db: Db, charId: string): Promise<TrainingId[]> {
  const rows = await db.select({ t: characterTrainings.training }).from(characterTrainings).where(eq(characterTrainings.characterId, charId));
  return rows.map((r) => r.t).filter((t): t is TrainingId => (TRAINING_IDS as readonly string[]).includes(t));
}

export async function qualified(db: Db, row: CharRow): Promise<Qualified> {
  return { faction: row.faction, level: row.level, trainings: new Set(await trainingsOf(db, row.id)) };
}

export async function listCharacters(db: Db, userId: string) {
  const rows = await db.select().from(characters).where(eq(characters.userId, userId)).orderBy(characters.createdAt);
  return Promise.all(rows.map(async (r) => ({ ...r, trainings: await trainingsOf(db, r.id) })));
}

export interface NewChar { name: string; role: "einsatzkraft" | "disponent"; faction?: Faction | null; mode: "echtzeit" | "solo" }

export async function createCharacter(db: Db, user: { id: string; username: string }, input: NewChar): Promise<CharRow> {
  const existing = await db.select({ role: characters.role, faction: characters.faction }).from(characters).where(eq(characters.userId, user.id));
  const check = canCreateCharacter(existing, { role: input.role, faction: input.faction ?? null });
  if (!check.ok) throw badRequest(check.reason);
  try {
    const [row] = await db.insert(characters).values({ userId: user.id, name: input.name, role: input.role, faction: input.faction ?? null, mode: input.mode, level: 1 }).returning();
    if (!row) throw new ApiError(500, "insert_failed");
    await audit(db, { actorUserId: user.id, actorLabel: user.username, action: "character.created", targetType: "character", targetId: row.id, details: { role: row.role, faction: row.faction } });
    return row;
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict("character_limit_conflict");
    throw err;
  }
}

export async function grantTraining(db: Db, charId: string, training: TrainingId, actorLabel: string, actorUserId?: string): Promise<void> {
  const row = await getChar(db, charId);
  const check = canGrantTraining(await qualified(db, row), training);
  if (!check.ok) throw badRequest(check.reason);
  await db.insert(characterTrainings).values({ characterId: charId, training, grantedBy: actorLabel });
  await audit(db, { actorUserId, actorLabel, action: "training.granted", targetType: "character", targetId: charId, details: { training } });
}

export async function setLevel(db: Db, charId: string, level: number, actorLabel: string, actorUserId?: string): Promise<CharRow> {
  const row = await getChar(db, charId);
  if (!row.faction) throw badRequest("no_faction");
  if (level < 1 || level > maxLevel(row.faction)) throw badRequest("level_out_of_range");
  const [updated] = await db.update(characters).set({ level }).where(and(eq(characters.id, charId))).returning();
  await audit(db, { actorUserId, actorLabel, action: "character.level_set", targetType: "character", targetId: charId, details: { from: row.level, to: level } });
  return updated as CharRow;
}
