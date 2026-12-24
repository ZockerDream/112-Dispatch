import { and, asc, eq, inArray, lt, sql } from "drizzle-orm";
import { assignments, characters, crewSeats, incidentNotes, incidentReports, incidents, protocolEntries, ratingEvents, stations, vehicles } from "@dispatch/db";
import { canMoveIncident, chooseVehicle, distanceMeters, leadSeatIndex, queueExpired, ratingAfter, vehicleTypeOf, type Candidate, type Faction, type FmsCode, type RatingEvent } from "@dispatch/shared";
import type { z } from "zod";
import type { noteSchema, protocolEntrySchema, reportSchema } from "@dispatch/shared";
import type { Ctx } from "../context.js";
import { badRequest, conflict, forbidden, notFound } from "./../errors.js";
import { type CharRow } from "./characters.js";
import { emitToCrew } from "./events.js";
import { startLeg } from "./movement.js";
import { activeAssignmentOf, seatOf } from "./vehicles.js";
import { npcSteps } from "../sim/npc.js";

const OPEN = ["queued", "offered", "accepted"] as const;

export async function createIncident(ctx: Ctx, faction: Faction) {
  const g = await ctx.generator.generate(faction);
  const number = `E-${ctx.now().toISOString().slice(0, 10).replaceAll("-", "")}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  const [row] = await ctx.db.insert(incidents).values({
    number, faction, keyword: g.keyword, reportText: g.reportText, address: g.address, district: g.district,
    lat: g.lat, lng: g.lng, urgency: g.urgency, hints: g.hints, hazard: g.hazard, patient: g.patient ?? null, createdAt: ctx.now()
  }).returning();
  return row!;
}

export async function openIncidentCount(ctx: Ctx): Promise<number> {
  const r = await ctx.db.select({ n: sql<number>`count(*)::int` }).from(incidents).where(inArray(incidents.state, [...OPEN]));
  return r[0]?.n ?? 0;
}

/** Bewertung der nächsten Wache der Fraktion anpassen und festhalten. */
export async function rate(ctx: Ctx, stationId: string, incidentId: string | null, event: RatingEvent) {
  const st = (await ctx.db.select().from(stations).where(eq(stations.id, stationId)).limit(1))[0];
  if (!st) return;
  const after = ratingAfter(st.rating, event);
  await ctx.db.update(stations).set({ rating: after }).where(eq(stations.id, stationId));
  await ctx.db.insert(ratingEvents).values({ stationId, incidentId, event, before: st.rating, after });
}

async function nearestStation(ctx: Ctx, faction: Faction, p: { lat: number; lng: number }) {
  const list = await ctx.db.select().from(stations).where(eq(stations.faction, faction));
  return list.sort((a, b) => distanceMeters(p, a) - distanceMeters(p, b))[0] ?? null;
}

/** Wartende Einsätze nach einer Stunde verwerfen, die Bewertung der nächsten Wache sinkt. */
export async function expireQueued(ctx: Ctx): Promise<number> {
  const now = ctx.now().getTime();
  const queued = await ctx.db.select().from(incidents).where(eq(incidents.state, "queued"));
  let n = 0;
  for (const inc of queued) {
    if (!queueExpired(inc.createdAt.getTime(), now, ctx.config.queueTtlMinutes)) continue;
    const [u] = await ctx.db.update(incidents).set({ state: "expired", closedAt: ctx.now() }).where(and(eq(incidents.id, inc.id), eq(incidents.state, "queued"))).returning();
    if (!u) continue;
    const st = await nearestStation(ctx, inc.faction, inc);
    if (st) await rate(ctx, st.id, inc.id, "expired");
    n++;
  }
  return n;
}

/** Unbeantwortete Angebote gelten nach OFFER_TIMEOUT_SECONDS als abgelehnt. Der Einsatz geht an den nächsten. */
export async function expireOffers(ctx: Ctx): Promise<number> {
  const limit = new Date(ctx.now().getTime() - ctx.config.offerTimeoutSeconds * 1000);
  const rows = await ctx.db.select().from(assignments).where(and(eq(assignments.state, "offered"), lt(assignments.offeredAt, limit)));
  for (const a of rows) {
    const [u] = await ctx.db.update(assignments).set({ state: "declined", decidedAt: ctx.now() }).where(and(eq(assignments.id, a.id), eq(assignments.state, "offered"))).returning();
    if (!u) continue;
    await ctx.db.update(incidents).set({ state: "queued" }).where(eq(incidents.id, a.incidentId));
    await emitToCrew(ctx, a.vehicleId, "incident.timeout", { incidentId: a.incidentId });
  }
  return rows.length;
}

/** NPC-Disponent: wartende Einsätze dem nächsten freien Fahrzeug mit Spieler als Fahrzeugführer anbieten. */
export async function dispatchQueued(ctx: Ctx): Promise<number> {
  const queued = await ctx.db.select().from(incidents).where(eq(incidents.state, "queued")).orderBy(asc(incidents.createdAt));
  let offered = 0;
  for (const inc of queued) {
    const vs = await ctx.db.select().from(vehicles).where(eq(vehicles.active, true));
    const seats = await ctx.db.select().from(crewSeats);
    const declined = new Set((await ctx.db.select({ v: assignments.vehicleId }).from(assignments).where(and(eq(assignments.incidentId, inc.id), eq(assignments.state, "declined")))).map((r) => r.v));
    const candidates: Candidate[] = vs.map((v) => {
      const vt = vehicleTypeOf(v.typeCode);
      const lead = seats.find((s) => s.vehicleId === v.id && s.seatIndex === leadSeatIndex(vt));
      return { vehicleId: v.id, faction: vt.faction, status: v.status as FmsCode, hasPlayerLead: !!lead?.characterId, distanceMeters: distanceMeters(v, inc) };
    });
    const pick = chooseVehicle(inc.faction, candidates, declined);
    if (!pick) continue;
    try {
      await ctx.db.transaction(async (tx) => {
        const [a] = await tx.insert(assignments).values({ incidentId: inc.id, vehicleId: pick.vehicleId, offeredAt: ctx.now() }).returning();
        await tx.update(incidents).set({ state: "offered" }).where(and(eq(incidents.id, inc.id), eq(incidents.state, "queued")));
        return a;
      });
    } catch {
      continue; // Fahrzeug hat schon einen Einsatz
    }
    offered++;
    await emitToCrew(ctx, pick.vehicleId, "incident.offered", { incidentId: inc.id, number: inc.number, keyword: inc.keyword, address: inc.address, urgency: inc.urgency });
  }
  return offered;
}

async function leadContext(ctx: Ctx, char: CharRow, assignmentId: string) {
  const asg = (await ctx.db.select().from(assignments).where(eq(assignments.id, assignmentId)).limit(1))[0];
  if (!asg) throw notFound("assignment_not_found");
  const seat = await seatOf(ctx, char.id);
  if (!seat || seat.vehicle.id !== asg.vehicleId) throw forbidden("not_in_vehicle");
  if (seat.seat.seatIndex !== leadSeatIndex(vehicleTypeOf(seat.vehicle.typeCode))) throw forbidden("lead_only");
  const inc = (await ctx.db.select().from(incidents).where(eq(incidents.id, asg.incidentId)).limit(1))[0]!;
  return { asg, seat, inc };
}

export async function accept(ctx: Ctx, char: CharRow, assignmentId: string) {
  const { asg, seat, inc } = await leadContext(ctx, char, assignmentId);
  if (asg.state !== "offered" || !canMoveIncident(inc.state, "accepted") && inc.state !== "offered") throw conflict("not_offered");
  const vt = vehicleTypeOf(seat.vehicle.typeCode);
  await ctx.db.update(assignments).set({ state: "accepted", decidedAt: ctx.now(), decidedBy: char.id }).where(eq(assignments.id, asg.id));
  await ctx.db.update(incidents).set({ state: "accepted" }).where(eq(incidents.id, inc.id));
  await ctx.db.update(vehicles).set({ status: 3, updatedAt: ctx.now() }).where(eq(vehicles.id, seat.vehicle.id));
  const leg = await startLeg(ctx, asg.id, { lat: seat.vehicle.lat, lng: seat.vehicle.lng }, inc, !!vt.aircraft, "scene");
  await emitToCrew(ctx, seat.vehicle.id, "vehicle.status", { vehicleId: seat.vehicle.id, status: 3 });
  return { assignmentId: asg.id, etaMs: leg.durationMs };
}

export async function decline(ctx: Ctx, char: CharRow, assignmentId: string) {
  const { asg, inc } = await leadContext(ctx, char, assignmentId);
  if (asg.state !== "offered") throw conflict("not_offered");
  await ctx.db.update(assignments).set({ state: "declined", decidedAt: ctx.now(), decidedBy: char.id }).where(eq(assignments.id, asg.id));
  await ctx.db.update(incidents).set({ state: "queued" }).where(eq(incidents.id, inc.id));
  // Der NPC-Disponent vergibt den Einsatz sofort neu.
  await dispatchQueued(ctx);
}

async function requireCrewAssignment(ctx: Ctx, char: CharRow) {
  const seat = await seatOf(ctx, char.id);
  if (!seat) throw forbidden("not_in_vehicle");
  const asg = await activeAssignmentOf(ctx, seat.vehicle.id);
  if (!asg || asg.state !== "accepted") throw conflict("no_active_incident");
  return { seat, asg };
}

export async function addProtocol(ctx: Ctx, char: CharRow, input: z.infer<typeof protocolEntrySchema>) {
  const { seat, asg } = await requireCrewAssignment(ctx, char);
  if (seat.vehicle.status < 4 || seat.vehicle.status === 5 || seat.vehicle.status === 6) throw conflict("not_on_scene");
  if (asg.careMode === "npc") throw conflict("npc_treating");
  const [row] = await ctx.db.insert(protocolEntries).values({ incidentId: asg.incidentId, assignmentId: asg.id, kind: input.kind, data: input.data, by: "player", characterId: char.id, at: ctx.now() }).returning();
  await emitToCrew(ctx, seat.vehicle.id, "protocol.entry", row);
  return row!;
}

export async function addNote(ctx: Ctx, char: CharRow, input: z.infer<typeof noteSchema>) {
  const { seat, asg } = await requireCrewAssignment(ctx, char);
  const [row] = await ctx.db.insert(incidentNotes).values({ incidentId: asg.incidentId, characterId: char.id, category: input.category, text: input.text, at: ctx.now() }).returning();
  await emitToCrew(ctx, seat.vehicle.id, "incident.note", row);
  return row!;
}

/** Behandlung selbst übernehmen ("self") oder dem NPC überlassen ("npc"). Der Wechsel ist jederzeit möglich. */
export async function setCareMode(ctx: Ctx, char: CharRow, mode: "self" | "npc") {
  const { asg } = await requireCrewAssignment(ctx, char);
  const next = mode === "npc" ? new Date(ctx.now().getTime() + ctx.config.npcStepSeconds * 1000) : null;
  await ctx.db.update(assignments).set({ careMode: mode, npcNextAt: next }).where(eq(assignments.id, asg.id));
  return { careMode: mode };
}

/** Ein NPC-Behandlungsschritt für jeden Einsatz im Modus "npc", der an der Einsatzstelle ist. */
export async function runNpcCare(ctx: Ctx): Promise<number> {
  const now = ctx.now();
  const rows = await ctx.db.select({ a: assignments, v: vehicles, f: incidents.faction }).from(assignments)
    .innerJoin(vehicles, eq(vehicles.id, assignments.vehicleId))
    .innerJoin(incidents, eq(incidents.id, assignments.incidentId))
    .where(and(eq(assignments.state, "accepted"), eq(assignments.careMode, "npc")));
  let n = 0;
  for (const { a, v, f } of rows) {
    if (v.status !== 4 || !a.npcNextAt || a.npcNextAt > now) continue;
    const steps = npcSteps(f);
    const step = steps[a.npcStep];
    if (!step) continue;
    const [entry] = await ctx.db.insert(protocolEntries).values({ incidentId: a.incidentId, assignmentId: a.id, kind: step.kind, data: { ...step.data, text: step.log }, by: "npc", at: now }).returning();
    await ctx.db.update(assignments).set({ npcStep: a.npcStep + 1, npcNextAt: new Date(now.getTime() + ctx.config.npcStepSeconds * 1000) }).where(eq(assignments.id, a.id));
    await emitToCrew(ctx, v.id, "protocol.entry", entry);
    n++;
  }
  return n;
}

/** Einsatzbericht schreiben und den Einsatz abschließen. Das Fahrzeug kehrt auf die Wache zurück (Status 2). */
export async function finish(ctx: Ctx, char: CharRow, assignmentId: string, input: z.infer<typeof reportSchema>) {
  const { asg, seat, inc } = await leadContext(ctx, char, assignmentId);
  if (asg.state !== "accepted") throw conflict("not_accepted");
  const vt = vehicleTypeOf(seat.vehicle.typeCode);
  const st = seat.vehicle.status;
  const ready = st === 4 || (vt.faction === "rd" && st === 8);
  if (!ready) throw conflict("finish_on_scene_or_destination");
  const protocol = await ctx.db.select().from(protocolEntries).where(eq(protocolEntries.assignmentId, asg.id)).orderBy(asc(protocolEntries.at));
  const station = (await ctx.db.select().from(stations).where(eq(stations.id, seat.vehicle.stationId)).limit(1))[0]!;
  await ctx.db.insert(incidentReports).values({
    incidentId: inc.id, assignmentId: asg.id, authorCharacterId: char.id, authorLabel: char.name,
    fields: { lage: input.lage, remark: input.remark, keyword: inc.keyword, address: inc.address, vehicle: seat.vehicle.callsign, protocol: protocol.map((p) => ({ kind: p.kind, by: p.by, data: p.data, at: p.at })) },
    result: input.result
  });
  await ctx.db.update(assignments).set({ state: "closed" }).where(eq(assignments.id, asg.id));
  await ctx.db.update(incidents).set({ state: "closed", closedAt: ctx.now() }).where(eq(incidents.id, inc.id));
  await ctx.db.update(vehicles).set({ status: 2, lat: station.lat, lng: station.lng, updatedAt: ctx.now() }).where(eq(vehicles.id, seat.vehicle.id));
  await rate(ctx, station.id, inc.id, input.result === "success" ? "success" : "failure");
  await emitToCrew(ctx, seat.vehicle.id, "vehicle.status", { vehicleId: seat.vehicle.id, status: 2 });
  return { incidentId: inc.id };
}

export async function incidentDetail(ctx: Ctx, char: CharRow) {
  const seat = await seatOf(ctx, char.id);
  if (!seat) return null;
  const asg = await activeAssignmentOf(ctx, seat.vehicle.id);
  if (!asg) return null;
  const inc = (await ctx.db.select().from(incidents).where(eq(incidents.id, asg.incidentId)).limit(1))[0]!;
  const protocol = await ctx.db.select().from(protocolEntries).where(eq(protocolEntries.assignmentId, asg.id)).orderBy(asc(protocolEntries.at));
  const notes = await ctx.db.select().from(incidentNotes).where(eq(incidentNotes.incidentId, inc.id)).orderBy(asc(incidentNotes.at));
  return { assignment: asg, incident: inc, protocol, notes };
}

export async function myReports(ctx: Ctx, char: CharRow) {
  return ctx.db.select().from(incidentReports).where(eq(incidentReports.authorCharacterId, char.id)).orderBy(incidentReports.createdAt);
}
export { badRequest, characters };
