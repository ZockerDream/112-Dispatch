import { and, eq, inArray } from "drizzle-orm";
import { assignments, incidents, vehicles } from "@dispatch/db";
import { FACTIONS, leadSeatIndex, vehicleTypeOf, type Faction } from "@dispatch/shared";
import type { Ctx } from "../context.js";
import { dispatchQueued, createIncident, expireOffers, expireQueued, openIncidentCount, runNpcCare } from "../services/incidents.js";
import { positionAt } from "../services/movement.js";
import { crewSeats } from "@dispatch/db";
import { emitToCrew } from "../services/events.js";

export interface EngineState { lastGeneratedAt: number }

/** Fahrzeuge mit Spieler als Fahrzeugführer: nur diese bekommen Einsätze. */
async function playerLedFactions(ctx: Ctx): Promise<Faction[]> {
  const vs = await ctx.db.select().from(vehicles).where(eq(vehicles.active, true));
  const seats = await ctx.db.select().from(crewSeats);
  const out: Faction[] = [];
  for (const v of vs) {
    const vt = vehicleTypeOf(v.typeCode);
    const lead = seats.find((s) => s.vehicleId === v.id && s.seatIndex === leadSeatIndex(vt));
    if (lead?.characterId) out.push(vt.faction);
  }
  return out;
}

async function moveVehicles(ctx: Ctx): Promise<void> {
  const now = ctx.now();
  const rows = await ctx.db.select({ a: assignments, v: vehicles, i: incidents }).from(assignments)
    .innerJoin(vehicles, eq(vehicles.id, assignments.vehicleId))
    .innerJoin(incidents, eq(incidents.id, assignments.incidentId))
    .where(and(eq(assignments.state, "accepted"), inArray(vehicles.status, [3, 7])));
  for (const { a, v, i } of rows) {
    if (a.legFromLat === null || a.legFromLng === null || !a.legStartedAt || !a.legDurationMs) continue;
    const to = v.status === 3 ? i : a.destLat !== null && a.destLng !== null ? { lat: a.destLat, lng: a.destLng } : null;
    if (!to) continue;
    const p = positionAt({ lat: a.legFromLat, lng: a.legFromLng }, to, a.legStartedAt, a.legDurationMs, now);
    await ctx.db.update(vehicles).set({ lat: p.lat, lng: p.lng, updatedAt: now }).where(eq(vehicles.id, v.id));
    await emitToCrew(ctx, v.id, "vehicle.position", { vehicleId: v.id, lat: p.lat, lng: p.lng });
  }
}

/** Ein Simulationsschritt: Warteschlange, neue Einsätze, Vergabe, Fahrt, NPC-Behandlung. */
export async function tick(ctx: Ctx, state: EngineState): Promise<void> {
  await expireOffers(ctx);
  await expireQueued(ctx);
  const factions = await playerLedFactions(ctx);
  const interval = (ctx.config.generatorIntervalSeconds * 1000) / Math.max(1, factions.length);
  if (factions.length > 0 && ctx.now().getTime() - state.lastGeneratedAt >= interval && (await openIncidentCount(ctx)) < ctx.config.maxOpenIncidents) {
    const pool = factions.length ? factions : [...FACTIONS];
    await createIncident(ctx, pool[Math.floor(Math.random() * pool.length)]!);
    state.lastGeneratedAt = ctx.now().getTime();
  }
  await dispatchQueued(ctx);
  await moveVehicles(ctx);
  await runNpcCare(ctx);
}

export function startEngine(ctx: Ctx, onError: (e: unknown) => void, everyMs = 2000): () => void {
  const state: EngineState = { lastGeneratedAt: ctx.now().getTime() };
  let busy = false;
  const t = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await tick(ctx, state); } catch (e) { onError(e); } finally { busy = false; }
  }, everyMs);
  return () => clearInterval(t);
}
