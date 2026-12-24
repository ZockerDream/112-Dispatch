import { FACTIONS, NOTARZT_LEVEL, RANKS, TRAININGS, VEHICLE_TYPES, type Faction, type FmsCode, type Requirement, type TrainingId, type VehicleType } from "./domain.js";

export type Result = { ok: true } | { ok: false; reason: string };
const ok: Result = { ok: true };
const fail = (reason: string): Result => ({ ok: false, reason });

/* ---------- Charaktere ---------- */

export interface CharLike {
  role: "einsatzkraft" | "disponent";
  faction: Faction | null;
}

export const MAX_CHARACTERS = 3;

/** Höchstens 3 Charaktere: 1 Disponent und 2 Einsatzkräfte, nie dieselbe Fraktion doppelt. */
export function canCreateCharacter(existing: readonly CharLike[], next: CharLike): Result {
  if (existing.length >= MAX_CHARACTERS) return fail("max_characters");
  if (next.role === "disponent") {
    if (next.faction !== null) return fail("dispatcher_has_no_faction");
    if (existing.some((c) => c.role === "disponent")) return fail("one_dispatcher_only");
    return ok;
  }
  if (!next.faction || !FACTIONS.includes(next.faction)) return fail("faction_required");
  const ek = existing.filter((c) => c.role === "einsatzkraft");
  if (ek.length >= 2) return fail("max_einsatzkraefte");
  if (ek.some((c) => c.faction === next.faction)) return fail("faction_already_used");
  return ok;
}

/* ---------- Karriere ---------- */

export interface Qualified {
  faction: Faction | null;
  level: number;
  trainings: ReadonlySet<TrainingId>;
}

export function rankName(faction: Faction, level: number): string {
  const list = RANKS[faction];
  return list[Math.min(Math.max(level, 1), list.length) - 1] ?? "";
}

export function maxLevel(faction: Faction): number {
  return RANKS[faction].length;
}

/** Darf diese Schulung an den Charakter vergeben werden (Rang und Voraussetzungen)? */
export function canGrantTraining(c: Qualified, id: TrainingId): Result {
  const def = TRAININGS[id];
  if (!c.faction) return fail("no_faction");
  const min = def.minLevel[c.faction];
  if (min === undefined) return fail("training_not_for_faction");
  if (c.level < min) return fail("level_too_low");
  if (c.trainings.has(id)) return fail("already_granted");
  for (const r of def.requires ?? []) if (!c.trainings.has(r)) return fail(`requires_${r}`);
  return ok;
}

function meets(c: Qualified, r: Requirement): boolean {
  if (r.training && !c.trainings.has(r.training)) return false;
  if (r.minLevel !== undefined && c.level < r.minLevel) return false;
  return true;
}

export function isNotarzt(c: Qualified): boolean {
  return c.faction === "rd" && c.level >= NOTARZT_LEVEL;
}

/* ---------- Fahrzeuge und Sitze ---------- */

/** Kann der Charakter das Fahrzeug überhaupt benutzen (Fraktion, Fahrzeugsperre)? */
export function vehicleLock(c: Qualified, vt: VehicleType): Result {
  if (c.faction !== vt.faction) return fail("wrong_faction");
  for (const r of vt.vehicleRequires ?? []) if (!meets(c, r)) return fail(r.training ? `needs_training_${r.training}` : `needs_level_${r.minLevel}`);
  return ok;
}

export function leadSeatIndex(vt: VehicleType): number {
  return vt.seats.findIndex((s) => s.lead);
}

/**
 * Darf der Charakter diesen Sitz einnehmen?
 * Fahrzeugführer nur mit Schulung, im Hubschrauber ist der Pilot automatisch Führer und braucht die Schulung Pilot.
 * `occupied`: Sitz ist schon von einem Spieler belegt.
 */
export function canTakeSeat(c: Qualified, vt: VehicleType, seatIndex: number, occupied: boolean): Result {
  const seat = vt.seats[seatIndex];
  if (!seat) return fail("no_such_seat");
  if (occupied) return fail("seat_taken");
  const lock = vehicleLock(c, vt);
  if (!lock.ok) return lock;
  for (const r of seat.requires ?? []) if (!meets(c, r)) return fail(r.training ? `needs_training_${r.training}` : `needs_level_${r.minLevel}`);
  if (seat.role === "notarzt" && !isNotarzt(c)) return fail(`needs_level_${NOTARZT_LEVEL}`);
  return ok;
}

export function vehicleTypeOf(code: string): VehicleType {
  const vt = VEHICLE_TYPES[code];
  if (!vt) throw new Error(`Unbekannter Fahrzeugtyp ${code}`);
  return vt;
}

/* ---------- Status ---------- */

export interface StatusContext {
  isLead: boolean;
  faction: Faction;
  /** Es läuft ein angenommener Einsatz für dieses Fahrzeug. */
  activeAssignment: boolean;
  arrivedScene: boolean;
  atDestination: boolean;
}

/** Darf das Fahrzeug von `from` nach `to` wechseln? Nur der Fahrzeugführer setzt den Status. */
export function canSetStatus(from: FmsCode, to: FmsCode, ctx: StatusContext): Result {
  if (!ctx.isLead) return fail("lead_only");
  if (from === to) return fail("no_change");
  switch (to) {
    case 0:
    case 5:
      return ok;
    case 1:
    case 2:
    case 6:
      return ctx.activeAssignment ? fail("close_incident_first") : ok;
    case 3:
      // Status 3 setzt das System beim Annehmen. Manuell nur zurück auf Anfahrt, wenn ein Einsatz läuft.
      return ctx.activeAssignment ? ok : fail("no_incident");
    case 4:
      if (!ctx.activeAssignment) return fail("no_incident");
      return ctx.arrivedScene ? ok : fail("not_arrived");
    case 7:
      if (ctx.faction !== "rd") return fail("rd_only");
      return ctx.activeAssignment && from === 4 ? ok : fail("needs_status_4");
    case 8:
      if (ctx.faction !== "rd") return fail("rd_only");
      if (from !== 7) return fail("needs_status_7");
      return ctx.atDestination ? ok : fail("not_arrived");
  }
}

export function canReceiveIncident(status: FmsCode): boolean {
  return status === 1 || status === 2;
}

/* ---------- Einsatz-Lebenslauf ---------- */

export type IncidentState = "queued" | "offered" | "accepted" | "closed" | "expired";

const FLOW: Record<IncidentState, IncidentState[]> = {
  queued: ["offered", "expired"],
  offered: ["accepted", "queued"],
  accepted: ["closed"],
  closed: [],
  expired: []
};

export function canMoveIncident(from: IncidentState, to: IncidentState): boolean {
  return FLOW[from].includes(to);
}

export const QUEUE_TTL_MINUTES = 60;

export function queueExpired(createdAtMs: number, nowMs: number, ttlMinutes = QUEUE_TTL_MINUTES): boolean {
  return nowMs - createdAtMs >= ttlMinutes * 60_000;
}

/* ---------- Wachen-Bewertung ---------- */

export type RatingEvent = "success" | "failure" | "expired";
export const RATING_DELTA: Record<RatingEvent, number> = { success: 0.1, failure: -0.2, expired: -0.3 };

export function ratingAfter(current: number, event: RatingEvent): number {
  const next = current + RATING_DELTA[event];
  return Math.round(Math.min(5, Math.max(1, next)) * 10) / 10;
}

/* ---------- Disponent (NPC) ---------- */

export interface Candidate {
  vehicleId: string;
  faction: Faction;
  status: FmsCode;
  /** Nur Fahrzeuge mit einem Spieler als Fahrzeugführer bekommen Einsätze (erste Version). */
  hasPlayerLead: boolean;
  distanceMeters: number;
}

/** Der NPC-Disponent wählt das nächste einsatzbereite Fahrzeug der Fraktion, das noch nicht abgelehnt hat. */
export function chooseVehicle(faction: Faction, candidates: readonly Candidate[], declinedVehicleIds: ReadonlySet<string>): Candidate | null {
  const eligible = candidates
    .filter((c) => c.faction === faction && c.hasPlayerLead && canReceiveIncident(c.status) && !declinedVehicleIds.has(c.vehicleId))
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
  return eligible[0] ?? null;
}
