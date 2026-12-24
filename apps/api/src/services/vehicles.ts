import { and, eq, inArray, isNull } from "drizzle-orm";
import { assignments, characters, crewSeats, incidents, stations, statusLog, vehicles } from "@dispatch/db";
import { FMS_CODES, canSetStatus, canTakeSeat, distanceMeters, leadSeatIndex, vehicleTypeOf, type FmsCode } from "@dispatch/shared";
import type { Ctx } from "../context.js";
import { badRequest, conflict, forbidden, notFound } from "../errors.js";
import { emitToCrew } from "./events.js";
import { qualified, type CharRow } from "./characters.js";
import { startLeg } from "./movement.js";

export async function listVehicles(ctx: Ctx) {
  const vs = await ctx.db.select().from(vehicles).where(eq(vehicles.active, true)).orderBy(vehicles.callsign);
  const seats = await ctx.db
    .select({ vehicleId: crewSeats.vehicleId, seatIndex: crewSeats.seatIndex, characterId: crewSeats.characterId, npcName: crewSeats.npcName, charName: characters.name })
    .from(crewSeats)
    .leftJoin(characters, eq(characters.id, crewSeats.characterId))
    .orderBy(crewSeats.seatIndex);
  return vs.map((v) => {
    const vt = vehicleTypeOf(v.typeCode);
    return {
      ...v,
      type: { code: vt.code, name: vt.name, faction: vt.faction, aircraft: !!vt.aircraft },
      seats: seats.filter((s) => s.vehicleId === v.id).map((s) => ({
        index: s.seatIndex,
        role: vt.seats[s.seatIndex]?.role,
        lead: !!vt.seats[s.seatIndex]?.lead,
        occupant: s.characterId ? { type: "player" as const, name: s.charName } : { type: "npc" as const, name: s.npcName }
      }))
    };
  });
}

export async function seatOf(ctx: Ctx, charId: string) {
  const row = (await ctx.db.select({ seat: crewSeats, vehicle: vehicles }).from(crewSeats).innerJoin(vehicles, eq(vehicles.id, crewSeats.vehicleId)).where(eq(crewSeats.characterId, charId)).limit(1))[0];
  return row ?? null;
}

export async function activeAssignmentOf(ctx: Ctx, vehicleId: string) {
  const rows = await ctx.db.select().from(assignments).where(and(eq(assignments.vehicleId, vehicleId), inArray(assignments.state, ["offered", "accepted"]))).limit(1);
  return rows[0] ?? null;
}

export async function joinSeat(ctx: Ctx, char: CharRow, vehicleId: string, seatIndex: number) {
  if (char.role !== "einsatzkraft") throw forbidden("not_einsatzkraft");
  const v = (await ctx.db.select().from(vehicles).where(eq(vehicles.id, vehicleId)).limit(1))[0];
  if (!v || !v.active) throw notFound("vehicle_not_found");
  if (await seatOf(ctx, char.id)) throw conflict("already_seated");
  const vt = vehicleTypeOf(v.typeCode);
  const seat = (await ctx.db.select().from(crewSeats).where(and(eq(crewSeats.vehicleId, vehicleId), eq(crewSeats.seatIndex, seatIndex))).limit(1))[0];
  if (!seat) throw badRequest("no_such_seat");
  const check = canTakeSeat(await qualified(ctx.db, char), vt, seatIndex, seat.characterId !== null);
  if (!check.ok) throw badRequest(check.reason);
  const [taken] = await ctx.db.update(crewSeats).set({ characterId: char.id, npcName: null }).where(and(eq(crewSeats.id, seat.id), isNull(crewSeats.characterId))).returning();
  if (!taken) throw conflict("seat_taken");
  return taken;
}

export async function leaveSeat(ctx: Ctx, char: CharRow, npcName = "Ersatzkraft") {
  const s = await seatOf(ctx, char.id);
  if (!s) throw notFound("not_seated");
  if (await activeAssignmentOf(ctx, s.vehicle.id)) throw conflict("active_incident");
  await ctx.db.update(crewSeats).set({ characterId: null, npcName }).where(eq(crewSeats.id, s.seat.id));
}

/**
 * Beim Abmelden werden alle Plätze des Kontos frei. Geht der Fahrzeugführer, wandert ein offener Einsatz
 * zurück in die Warteschlange und das Fahrzeug steht wieder auf der Wache.
 */
export async function releaseSeats(ctx: Ctx, userId: string) {
  const rows = await ctx.db
    .select({ seat: crewSeats, vehicle: vehicles })
    .from(crewSeats)
    .innerJoin(vehicles, eq(vehicles.id, crewSeats.vehicleId))
    .innerJoin(characters, eq(characters.id, crewSeats.characterId))
    .where(eq(characters.userId, userId));
  for (const { seat, vehicle } of rows) {
    await ctx.db.update(crewSeats).set({ characterId: null, npcName: "Ersatzkraft" }).where(eq(crewSeats.id, seat.id));
    if (seat.seatIndex !== leadSeatIndex(vehicleTypeOf(vehicle.typeCode))) continue;
    const asg = await activeAssignmentOf(ctx, vehicle.id);
    if (asg) {
      await ctx.db.update(assignments).set({ state: "declined", decidedAt: ctx.now() }).where(eq(assignments.id, asg.id));
      await ctx.db.update(incidents).set({ state: "queued" }).where(eq(incidents.id, asg.incidentId));
    }
    const station = (await ctx.db.select().from(stations).where(eq(stations.id, vehicle.stationId)).limit(1))[0]!;
    await ctx.db.update(vehicles).set({ status: 2, lat: station.lat, lng: station.lng, updatedAt: ctx.now() }).where(eq(vehicles.id, vehicle.id));
    await emitToCrew(ctx, vehicle.id, "vehicle.status", { vehicleId: vehicle.id, status: 2 });
  }
}

/** Setzt den FMS-Status. Nur der Fahrzeugführer darf das, der Status 7 startet die Fahrt zum nächsten Krankenhaus. */
export async function setStatus(ctx: Ctx, char: CharRow, target: number) {
  if (!(FMS_CODES as readonly number[]).includes(target)) throw badRequest("invalid_status");
  const to = target as FmsCode;
  const s = await seatOf(ctx, char.id);
  if (!s) throw notFound("not_seated");
  const v = s.vehicle;
  const vt = vehicleTypeOf(v.typeCode);
  const asg = await activeAssignmentOf(ctx, v.id);
  const active = asg?.state === "accepted";
  const now = ctx.now().getTime();
  const res = canSetStatus(v.status as FmsCode, to, {
    isLead: s.seat.seatIndex === leadSeatIndex(vt),
    faction: vt.faction,
    activeAssignment: active,
    arrivedScene: !!asg?.arrivedSceneAt && asg.arrivedSceneAt.getTime() <= now,
    atDestination: !!asg?.arrivedDestAt && asg.arrivedDestAt.getTime() <= now
  });
  if (!res.ok) throw badRequest(res.reason);
  if (to === 7 && asg) {
    const hosp = await ctx.db.select().from(stations).where(eq(stations.kind, "klinik"));
    const from = { lat: v.lat, lng: v.lng };
    const nearest = hosp.sort((a, b) => distanceMeters(from, a) - distanceMeters(from, b))[0];
    if (!nearest) throw conflict("no_hospital");
    await startLeg(ctx, asg.id, from, nearest, !!vt.aircraft, "dest");
  }
  await ctx.db.update(vehicles).set({ status: to, updatedAt: ctx.now() }).where(eq(vehicles.id, v.id));
  await ctx.db.insert(statusLog).values({ vehicleId: v.id, status: to, characterId: char.id });
  await emitToCrew(ctx, v.id, "vehicle.status", { vehicleId: v.id, status: to });
  return { vehicleId: v.id, status: to };
}

export async function incidentForVehicle(ctx: Ctx, vehicleId: string) {
  const asg = await activeAssignmentOf(ctx, vehicleId);
  if (!asg) return null;
  const inc = (await ctx.db.select().from(incidents).where(eq(incidents.id, asg.incidentId)).limit(1))[0];
  return inc ? { assignment: asg, incident: inc } : null;
}
