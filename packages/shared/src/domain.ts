/** Fachliche Grundlagen: Fraktionen, Ränge, Schulungen, Fahrzeugtypen, FMS-Status. Reine Daten, keine Abhängigkeiten. */

export const FACTIONS = ["rd", "fw", "pol"] as const;
export type Faction = (typeof FACTIONS)[number];

export const FACTION_NAMES: Record<Faction, string> = { rd: "Rettungsdienst", fw: "Feuerwehr", pol: "Polizei" };

/** Ränge je Fraktion, Stufe = Index + 1. CONCEPT.md, Abschnitt 10. */
export const RANKS: Record<Faction, readonly string[]> = {
  fw: ["Feuerwehrmann-Anwärter", "Feuerwehrmann", "Oberfeuerwehrmann", "Hauptfeuerwehrmann", "Brandmeister", "Oberbrandmeister", "Hauptbrandmeister"],
  rd: ["Azubi", "Rettungshelfer", "Rettungssanitäter", "Notfallsanitäter", "Notarzt"],
  pol: ["Polizeianwärter", "Polizeimeister", "Polizeiobermeister", "Polizeihauptmeister", "Polizeikommissar", "Polizeioberkommissar", "Polizeihauptkommissar"]
};

export const NOTARZT_LEVEL = 5;

export const TRAINING_IDS = ["fahrzeugfuehrer", "einsatzleiter", "luftrettung", "pilot", "sek", "k9", "atemschutz"] as const;
export type TrainingId = (typeof TRAINING_IDS)[number];

export interface TrainingDef {
  name: string;
  /** Mindeststufe je Fraktion; eine Fraktion ohne Eintrag kann die Schulung nicht erwerben. */
  minLevel: Partial<Record<Faction, number>>;
  requires?: TrainingId[];
}

export const TRAININGS: Record<TrainingId, TrainingDef> = {
  fahrzeugfuehrer: { name: "Fahrzeugführer", minLevel: { rd: 3, fw: 3, pol: 3 } },
  einsatzleiter: { name: "Einsatzleiter", minLevel: { rd: 4, fw: 5, pol: 5 } },
  luftrettung: { name: "Luftrettung", minLevel: { rd: 4 } },
  pilot: { name: "Pilot", minLevel: { rd: 4 }, requires: ["luftrettung"] },
  sek: { name: "SEK", minLevel: { pol: 4 } },
  k9: { name: "K9", minLevel: { pol: 3 } },
  atemschutz: { name: "Atemschutz", minLevel: { fw: 2 } }
};

export type SeatRole = "fahrzeugfuehrer" | "besatzung" | "maschinist" | "trupp" | "notarzt" | "notfallsanitaeter" | "pilot";

export interface Requirement {
  training?: TrainingId;
  minLevel?: number;
}

export interface SeatDef {
  role: SeatRole;
  /** Der Sitz des Fahrzeugführers. Er setzt den Status und entscheidet über Einsätze. */
  lead?: boolean;
  requires?: Requirement[];
}

export interface VehicleType {
  code: string;
  faction: Faction;
  name: string;
  seats: readonly SeatDef[];
  aircraft?: boolean;
  /** Gilt für jeden Sitz des Fahrzeugs. */
  vehicleRequires?: Requirement[];
}

const lead = (extra: Requirement[] = []): SeatDef => ({ role: "fahrzeugfuehrer", lead: true, requires: [{ training: "fahrzeugfuehrer" }, ...extra] });
const crew = (role: SeatRole = "besatzung", requires?: Requirement[]): SeatDef => ({ role, ...(requires ? { requires } : {}) });

export const VEHICLE_TYPES: Record<string, VehicleType> = {
  RTW: { code: "RTW", faction: "rd", name: "Rettungswagen", seats: [lead(), crew()] },
  KTW: { code: "KTW", faction: "rd", name: "Krankentransportwagen", seats: [lead(), crew()] },
  NEF: { code: "NEF", faction: "rd", name: "Notarzteinsatzfahrzeug", seats: [lead(), crew("notarzt")], vehicleRequires: [{ minLevel: NOTARZT_LEVEL }] },
  RTH: {
    code: "RTH", faction: "rd", name: "Rettungshubschrauber", aircraft: true,
    seats: [{ role: "pilot", lead: true, requires: [{ training: "pilot" }] }, crew("notfallsanitaeter"), crew("notarzt")],
    vehicleRequires: [{ training: "luftrettung" }]
  },
  ITH: {
    code: "ITH", faction: "rd", name: "Intensivtransporthubschrauber", aircraft: true,
    seats: [{ role: "pilot", lead: true, requires: [{ training: "pilot" }] }, crew("notfallsanitaeter"), crew("notarzt")],
    vehicleRequires: [{ training: "luftrettung" }]
  },
  LF: { code: "LF", faction: "fw", name: "Löschfahrzeug", seats: [lead(), crew("maschinist"), crew("trupp"), crew("trupp")] },
  HLF: { code: "HLF", faction: "fw", name: "Hilfeleistungslöschfahrzeug", seats: [lead(), crew("maschinist"), crew("trupp"), crew("trupp")] },
  DLK: { code: "DLK", faction: "fw", name: "Drehleiter", seats: [lead(), crew("maschinist")] },
  MTW: { code: "MTW", faction: "fw", name: "Mannschaftstransportwagen", seats: [lead(), crew()] },
  STREIFE: { code: "STREIFE", faction: "pol", name: "Streifenwagen", seats: [lead(), crew()] },
  ZIVIL: { code: "ZIVIL", faction: "pol", name: "Zivilstreife", seats: [lead(), crew()] },
  K9: { code: "K9", faction: "pol", name: "Diensthundeführer", seats: [lead(), crew()], vehicleRequires: [{ training: "k9" }] },
  EK: { code: "EK", faction: "pol", name: "Einsatzkommando", seats: [lead(), crew(), crew(), crew(), crew()], vehicleRequires: [{ training: "sek" }] }
};

/** Erlaubte Fahrzeuggeschwindigkeit im Durchschnitt (km/h), Sonderrechte eingerechnet. */
export const SPEED_KMH = { ground: 50, aircraft: 220 } as const;

export type FmsCode = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export const FMS_CODES: readonly FmsCode[] = [1, 2, 3, 4, 5, 6, 7, 8, 0];

export const FMS_STATUS: Record<FmsCode, string> = {
  0: "Notruf, Priorität Sprechwunsch",
  1: "Einsatzbereit über Funk",
  2: "Einsatzbereit auf Wache",
  3: "Einsatz übernommen, auf Anfahrt",
  4: "An der Einsatzstelle",
  5: "Sprechwunsch",
  6: "Nicht einsatzbereit",
  7: "Patient aufgenommen",
  8: "Am Transportziel"
};

export const URGENCIES = ["normal", "dringlich", "sehr_dringlich"] as const;
export type Urgency = (typeof URGENCIES)[number];
