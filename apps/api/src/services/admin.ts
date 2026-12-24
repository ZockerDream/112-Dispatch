import { eq } from "drizzle-orm";
import { characters, crewSeats, incidentReports, tickets, users, type Db } from "@dispatch/db";
import { notFound } from "../errors.js";
import { audit } from "./audit.js";

export async function listTickets(db: Db) {
  return db.select().from(tickets).orderBy(tickets.createdAt);
}

export async function setTicketStatus(db: Db, id: string, status: "offen" | "beantwortet" | "erledigt", actor: { id: string; username: string }) {
  const [t] = await db.update(tickets).set({ status }).where(eq(tickets.id, id)).returning();
  if (!t) throw notFound("ticket_not_found");
  await audit(db, { actorUserId: actor.id, actorLabel: actor.username, action: "ticket.status", targetType: "ticket", targetId: id, details: { status } });
  return t;
}

/**
 * Löschwunsch ausführen: Berichte bleiben, der Verfasser wird anonymisiert,
 * Konto, Charaktere, Sitzungen und Protokolleinträge mit Charakterbezug werden gelöscht.
 */
export async function anonymiseAndDeleteUser(db: Db, userId: string, actor: { id: string; username: string }) {
  const u = (await db.select().from(users).where(eq(users.id, userId)).limit(1))[0];
  if (!u) throw notFound("user_not_found");
  await db.transaction(async (tx) => {
    const chars = await tx.select({ id: characters.id }).from(characters).where(eq(characters.userId, userId));
    for (const c of chars) {
      await tx.update(incidentReports).set({ authorLabel: "Gelöschter Nutzer", authorCharacterId: null }).where(eq(incidentReports.authorCharacterId, c.id));
      await tx.update(crewSeats).set({ npcName: "Ersatzkraft" }).where(eq(crewSeats.characterId, c.id));
    }
    await tx.delete(users).where(eq(users.id, userId));
  });
  // Das Audit-Log nennt nur die ID, nicht den Namen.
  await audit(db, { actorUserId: actor.id, actorLabel: actor.username, action: "user.deleted", targetType: "user", targetId: userId });
}
