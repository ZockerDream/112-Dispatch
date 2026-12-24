import type { Faction } from "@dispatch/shared";

/** Schritte der NPC-Behandlung. Jeder Schritt wird als Protokolleintrag mit by = "npc" geschrieben. */
export interface NpcStep { kind: "massnahme" | "vitalwerte" | "diagnose" | "medikation" | "transport" | "lage"; data: Record<string, unknown>; log: string }

export function npcSteps(faction: Faction): NpcStep[] {
  if (faction === "rd") {
    return [
      { kind: "massnahme", data: { name: "Monitoring" }, log: "Monitoring angelegt" },
      { kind: "massnahme", data: { name: "12-Kanal-EKG" }, log: "12-Kanal-EKG geschrieben" },
      { kind: "massnahme", data: { name: "Sauerstoffgabe" }, log: "Sauerstoff 6 l/min" },
      { kind: "massnahme", data: { name: "i.v.-Zugang" }, log: "i.v.-Zugang gelegt" },
      { kind: "vitalwerte", data: { spo2: 96, puls: 94, sys: 150, dia: 88, af: 18, bz: 112, gcs: 15 }, log: "Kontrollmessung der Vitalwerte" },
      { kind: "diagnose", data: { name: "Akutes Koronarsyndrom" }, log: "Verdachtsdiagnose gestellt" },
      { kind: "medikation", data: { name: "Acetylsalicylsäure 250 mg i.v." }, log: "Medikament gegeben" },
      { kind: "transport", data: { ziel: "Klinikum", prioritaet: "sofort" }, log: "Transport mit Voranmeldung" }
    ];
  }
  if (faction === "fw") {
    return [
      { kind: "lage", data: { beurteilung: "Lage bestätigt" }, log: "Erste Lagebeurteilung" },
      { kind: "massnahme", data: { name: "Menschenrettung" }, log: "Menschenrettung eingeleitet" },
      { kind: "massnahme", data: { name: "Löschangriff" }, log: "Löschangriff vorgenommen" },
      { kind: "massnahme", data: { name: "Belüftung" }, log: "Belüftung hergestellt" },
      { kind: "lage", data: { beurteilung: "Lage geklärt" }, log: "Lage geklärt" }
    ];
  }
  return [
    { kind: "lage", data: { beurteilung: "Lage bestätigt" }, log: "Erste Lagebeurteilung" },
    { kind: "massnahme", data: { name: "Unfallstelle absichern" }, log: "Einsatzstelle abgesichert" },
    { kind: "massnahme", data: { name: "Zeugen befragt" }, log: "Zeugen befragt" },
    { kind: "massnahme", data: { name: "Personalien aufgenommen" }, log: "Personalien aufgenommen" },
    { kind: "lage", data: { beurteilung: "Lage geklärt" }, log: "Lage geklärt" }
  ];
}
