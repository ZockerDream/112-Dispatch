import { eq } from "drizzle-orm";
import { characters, crewSeats } from "@dispatch/db";
import type { Ctx } from "../context.js";

/** Schickt ein Ereignis an alle Spieler, die im Fahrzeug sitzen. */
export async function emitToCrew(ctx: Ctx, vehicleId: string, type: string, data: unknown): Promise<void> {
  const rows = await ctx.db
    .select({ userId: characters.userId })
    .from(crewSeats)
    .innerJoin(characters, eq(characters.id, crewSeats.characterId))
    .where(eq(crewSeats.vehicleId, vehicleId));
  for (const r of rows) ctx.hub.emit(r.userId, type, data);
}
