import { describe, expect, it } from "vitest";
import {
  canCreateCharacter, canGrantTraining, canMoveIncident, canReceiveIncident, canSetStatus, canTakeSeat, chooseVehicle,
  distanceMeters, interpolate, leadSeatIndex, queueExpired, ratingAfter, travelMillis, vehicleLock, vehicleTypeOf,
  type Faction, type Qualified, type StatusContext, type TrainingId
} from "../src/index.js";

const q = (faction: Faction | null, level: number, ...t: TrainingId[]): Qualified => ({ faction, level, trainings: new Set(t) });

describe("Charaktere", () => {
  it("erlaubt eine Einsatzkraft", () => {
    expect(canCreateCharacter([], { role: "einsatzkraft", faction: "rd" }).ok).toBe(true);
  });
  it("blockt dieselbe Fraktion doppelt", () => {
    const r = canCreateCharacter([{ role: "einsatzkraft", faction: "rd" }], { role: "einsatzkraft", faction: "rd" });
    expect(r).toEqual({ ok: false, reason: "faction_already_used" });
  });
  it("erlaubt höchstens 2 Einsatzkräfte und 1 Disponent, zusammen 3", () => {
    const two = [{ role: "einsatzkraft" as const, faction: "rd" as const }, { role: "einsatzkraft" as const, faction: "fw" as const }];
    expect(canCreateCharacter(two, { role: "einsatzkraft", faction: "pol" })).toEqual({ ok: false, reason: "max_einsatzkraefte" });
    expect(canCreateCharacter(two, { role: "disponent", faction: null }).ok).toBe(true);
    const three = [...two, { role: "disponent" as const, faction: null }];
    expect(canCreateCharacter(three, { role: "disponent", faction: null })).toEqual({ ok: false, reason: "max_characters" });
  });
  it("blockt einen zweiten Disponenten und einen Disponenten mit Fraktion", () => {
    expect(canCreateCharacter([{ role: "disponent", faction: null }], { role: "disponent", faction: null })).toEqual({ ok: false, reason: "one_dispatcher_only" });
    expect(canCreateCharacter([], { role: "disponent", faction: "rd" })).toEqual({ ok: false, reason: "dispatcher_has_no_faction" });
  });
});

describe("Schulungen", () => {
  it("vergibt Fahrzeugführer ab Stufe 3", () => {
    expect(canGrantTraining(q("rd", 2), "fahrzeugfuehrer")).toEqual({ ok: false, reason: "level_too_low" });
    expect(canGrantTraining(q("rd", 3), "fahrzeugfuehrer").ok).toBe(true);
  });
  it("Pilot erst nach Luftrettung", () => {
    expect(canGrantTraining(q("rd", 4), "pilot")).toEqual({ ok: false, reason: "requires_luftrettung" });
    expect(canGrantTraining(q("rd", 4, "luftrettung"), "pilot").ok).toBe(true);
  });
  it("Schulung nur für passende Fraktion", () => {
    expect(canGrantTraining(q("fw", 7), "luftrettung")).toEqual({ ok: false, reason: "training_not_for_faction" });
    expect(canGrantTraining(q("pol", 4), "sek").ok).toBe(true);
  });
  it("doppelte Vergabe wird geblockt", () => {
    expect(canGrantTraining(q("pol", 4, "sek"), "sek")).toEqual({ ok: false, reason: "already_granted" });
  });
});

describe("Fahrzeuge und Sitze", () => {
  it("NEF braucht den Karrierestand Notarzt", () => {
    expect(vehicleLock(q("rd", 3, "fahrzeugfuehrer"), vehicleTypeOf("NEF"))).toEqual({ ok: false, reason: "needs_level_5" });
    expect(vehicleLock(q("rd", 5, "fahrzeugfuehrer"), vehicleTypeOf("NEF")).ok).toBe(true);
  });
  it("Hubschrauber braucht Luftrettung, der Pilotensitz zusätzlich Pilot", () => {
    const rth = vehicleTypeOf("RTH");
    expect(canTakeSeat(q("rd", 4), rth, 1, false)).toEqual({ ok: false, reason: "needs_training_luftrettung" });
    expect(canTakeSeat(q("rd", 4, "luftrettung"), rth, 0, false)).toEqual({ ok: false, reason: "needs_training_pilot" });
    expect(canTakeSeat(q("rd", 4, "luftrettung", "pilot"), rth, 0, false).ok).toBe(true);
    expect(canTakeSeat(q("rd", 4, "luftrettung"), rth, 1, false).ok).toBe(true);
  });
  it("im Hubschrauber ist der Pilotensitz der Führersitz", () => {
    expect(leadSeatIndex(vehicleTypeOf("RTH"))).toBe(0);
    expect(vehicleTypeOf("RTH").seats[0]?.role).toBe("pilot");
  });
  it("Fahrzeugführersitz braucht die Schulung, Besatzung nicht", () => {
    const rtw = vehicleTypeOf("RTW");
    expect(canTakeSeat(q("rd", 2), rtw, 0, false)).toEqual({ ok: false, reason: "needs_training_fahrzeugfuehrer" });
    expect(canTakeSeat(q("rd", 2), rtw, 1, false).ok).toBe(true);
    expect(canTakeSeat(q("rd", 3, "fahrzeugfuehrer"), rtw, 0, false).ok).toBe(true);
  });
  it("belegter Sitz und falsche Fraktion werden geblockt", () => {
    expect(canTakeSeat(q("rd", 3, "fahrzeugfuehrer"), vehicleTypeOf("RTW"), 0, true)).toEqual({ ok: false, reason: "seat_taken" });
    expect(canTakeSeat(q("fw", 3, "fahrzeugfuehrer"), vehicleTypeOf("RTW"), 0, false)).toEqual({ ok: false, reason: "wrong_faction" });
  });
  it("Einsatzkommando braucht SEK, K9 braucht K9", () => {
    expect(vehicleLock(q("pol", 3, "fahrzeugfuehrer"), vehicleTypeOf("EK"))).toEqual({ ok: false, reason: "needs_training_sek" });
    expect(vehicleLock(q("pol", 4, "sek"), vehicleTypeOf("EK")).ok).toBe(true);
    expect(vehicleLock(q("pol", 3), vehicleTypeOf("K9"))).toEqual({ ok: false, reason: "needs_training_k9" });
  });
  it("Notarztsitz nur für den Karrierestand Notarzt", () => {
    expect(canTakeSeat(q("rd", 4, "luftrettung"), vehicleTypeOf("RTH"), 2, false)).toEqual({ ok: false, reason: "needs_level_5" });
    expect(canTakeSeat(q("rd", 5, "luftrettung"), vehicleTypeOf("RTH"), 2, false).ok).toBe(true);
  });
});

describe("Status", () => {
  const base: StatusContext = { isLead: true, faction: "rd", activeAssignment: false, arrivedScene: false, atDestination: false };
  it("nur der Fahrzeugführer setzt den Status", () => {
    expect(canSetStatus(2, 6, { ...base, isLead: false })).toEqual({ ok: false, reason: "lead_only" });
    expect(canSetStatus(2, 6, base).ok).toBe(true);
  });
  it("Status 4 erst bei Ankunft", () => {
    const run = { ...base, activeAssignment: true };
    expect(canSetStatus(3, 4, run)).toEqual({ ok: false, reason: "not_arrived" });
    expect(canSetStatus(3, 4, { ...run, arrivedScene: true }).ok).toBe(true);
    expect(canSetStatus(2, 4, base)).toEqual({ ok: false, reason: "no_incident" });
  });
  it("7 und 8 nur im Rettungsdienst und in der richtigen Reihenfolge", () => {
    const run = { ...base, activeAssignment: true, arrivedScene: true };
    expect(canSetStatus(4, 7, run).ok).toBe(true);
    expect(canSetStatus(3, 7, run)).toEqual({ ok: false, reason: "needs_status_4" });
    expect(canSetStatus(7, 8, run)).toEqual({ ok: false, reason: "not_arrived" });
    expect(canSetStatus(7, 8, { ...run, atDestination: true }).ok).toBe(true);
    expect(canSetStatus(4, 7, { ...run, faction: "fw" })).toEqual({ ok: false, reason: "rd_only" });
  });
  it("während eines Einsatzes nicht auf 1, 2 oder 6", () => {
    const run = { ...base, activeAssignment: true };
    for (const to of [1, 2, 6] as const) expect(canSetStatus(3, to, run)).toEqual({ ok: false, reason: "close_incident_first" });
  });
  it("Sprechwunsch geht immer", () => {
    expect(canSetStatus(3, 5, { ...base, activeAssignment: true }).ok).toBe(true);
  });
  it("Einsätze nur bei Status 1 oder 2", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].filter((s) => canReceiveIncident(s as 0))).toEqual([1, 2]);
  });
});

describe("Einsatz, Warteschlange, Bewertung", () => {
  it("erlaubte Übergänge", () => {
    expect(canMoveIncident("queued", "offered")).toBe(true);
    expect(canMoveIncident("offered", "queued")).toBe(true);
    expect(canMoveIncident("offered", "accepted")).toBe(true);
    expect(canMoveIncident("accepted", "closed")).toBe(true);
    expect(canMoveIncident("closed", "offered")).toBe(false);
    expect(canMoveIncident("accepted", "queued")).toBe(false);
    expect(canMoveIncident("expired", "offered")).toBe(false);
  });
  it("Warteschlange verfällt nach 1 Stunde", () => {
    expect(queueExpired(0, 59 * 60_000)).toBe(false);
    expect(queueExpired(0, 60 * 60_000)).toBe(true);
  });
  it("Bewertung steigt und sinkt, begrenzt auf 1 bis 5", () => {
    expect(ratingAfter(4.6, "success")).toBe(4.7);
    expect(ratingAfter(4.6, "failure")).toBe(4.4);
    expect(ratingAfter(4.6, "expired")).toBe(4.3);
    expect(ratingAfter(4.95, "success")).toBe(5);
    expect(ratingAfter(1.1, "expired")).toBe(1);
  });
});

describe("NPC-Disponent", () => {
  const c = (id: string, status: number, hasPlayerLead: boolean, d: number, faction: Faction = "rd") => ({ vehicleId: id, faction, status: status as 1, hasPlayerLead, distanceMeters: d });
  it("wählt das nächste einsatzbereite Fahrzeug der Fraktion mit Spieler-Führer", () => {
    const list = [c("a", 6, true, 100), c("b", 2, true, 900), c("c", 1, true, 400), c("d", 1, false, 50), c("e", 1, true, 10, "fw")];
    expect(chooseVehicle("rd", list, new Set())?.vehicleId).toBe("c");
  });
  it("überspringt Fahrzeuge, die abgelehnt haben, und liefert null ohne Treffer", () => {
    const list = [c("a", 1, true, 100), c("b", 2, true, 200)];
    expect(chooseVehicle("rd", list, new Set(["a"]))?.vehicleId).toBe("b");
    expect(chooseVehicle("rd", list, new Set(["a", "b"]))).toBeNull();
  });
});

describe("Geo", () => {
  it("Luftlinie Osnabrück Hbf zu Dom ist unter 2 km", () => {
    const d = distanceMeters({ lat: 52.2726, lng: 8.0623 }, { lat: 52.2788, lng: 8.0443 });
    expect(d).toBeGreaterThan(1000);
    expect(d).toBeLessThan(2000);
  });
  it("interpoliert und begrenzt", () => {
    expect(interpolate({ lat: 0, lng: 0 }, { lat: 10, lng: 20 }, 0.5)).toEqual({ lat: 5, lng: 10 });
    expect(interpolate({ lat: 0, lng: 0 }, { lat: 10, lng: 20 }, 2)).toEqual({ lat: 10, lng: 20 });
  });
  it("Fahrtzeit mit Raffung: 5 km bei 50 km/h = 6 Min, gerafft 5-fach 72 s", () => {
    expect(travelMillis(5000, 50, 1)).toBe(360_000);
    expect(travelMillis(5000, 50, 5)).toBe(72_000);
  });
});
