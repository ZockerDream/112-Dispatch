import { generatedIncidentSchema, type Faction, type GeneratedIncident, type LatLng } from "@dispatch/shared";

export type NewIncident = GeneratedIncident & LatLng;

export interface IncidentGenerator {
  generate(faction: Faction): Promise<NewIncident>;
}

// Mittelpunkte der Stadtteile mit PLZ, © OpenStreetMap-Mitwirkende (ODbL), Overpass-Abfrage 2026-12-24.
// Straße und Hausnummer sind erfunden (Beispieldaten), bis eine OSM-Adresssuche folgt.
export const DISTRICTS = [
  { name: "Atter", lat: 52.2893, lng: 7.9595, plz: "49076" },
  { name: "Pye", lat: 52.3234, lng: 7.9939, plz: "49090" },
  { name: "Haste", lat: 52.3088, lng: 8.0562, plz: "49090" },
  { name: "Hafen", lat: 52.2984, lng: 8.0204, plz: "49090" },
  { name: "Eversburg", lat: 52.2992, lng: 8.0013, plz: "49090" },
  { name: "Innenstadt", lat: 52.2729, lng: 8.0501, plz: "49074" },
  { name: "Gartlage", lat: 52.2807, lng: 8.0573, plz: "49074" },
  { name: "Schinkel", lat: 52.2786, lng: 8.0763, plz: "49084" },
  { name: "Sonnenhügel", lat: 52.2930, lng: 8.0509, plz: "49088" },
  { name: "Widukindland", lat: 52.2925, lng: 8.0878, plz: "49086" },
  { name: "Dodesheide", lat: 52.2995, lng: 8.0799, plz: "49088" },
  { name: "Schinkel-Ost", lat: 52.2806, lng: 8.0973, plz: "49084" },
  { name: "Darum-Gretesch-Lüstringen", lat: 52.2810, lng: 8.1413, plz: "49086" },
  { name: "Voxtrup", lat: 52.2429, lng: 8.1106, plz: "49086" },
  { name: "Fledder", lat: 52.2653, lng: 8.0792, plz: "49084" },
  { name: "Schölerberg", lat: 52.2568, lng: 8.0695, plz: "49082" },
  { name: "Nahne", lat: 52.2419, lng: 8.0603, plz: "49082" },
  { name: "Kalkhügel", lat: 52.2539, lng: 8.0348, plz: "49080" },
  { name: "Sutthausen", lat: 52.2392, lng: 8.0248, plz: "49082" },
  { name: "Hellern", lat: 52.2594, lng: 7.9872, plz: "49078" },
  { name: "Wüste", lat: 52.2632, lng: 8.0289, plz: "49080" },
  { name: "Weststadt", lat: 52.2705, lng: 8.0163, plz: "49078" },
  { name: "Westerberg", lat: 52.2837, lng: 8.0156, plz: "49076" },
] as const;
const STREETS = ["Beispielstraße", "Beispielweg", "Beispielallee", "Musterstraße"];

function pick<T>(list: readonly T[], rnd: () => number): T {
  return list[Math.floor(rnd() * list.length)] as T;
}

interface Template { keyword: string; reportText: string; urgency: GeneratedIncident["urgency"]; hints: string[]; hazard: string; patient?: GeneratedIncident["patient"] }

const TEMPLATES: Record<Faction, Template[]> = {
  rd: [
    { keyword: "RD 2 · Internistischer Notfall", reportText: "Anrufer: Mann, ca. 60, starke Brustschmerzen und Atemnot, ansprechbar. Ehefrau ist vor Ort.", urgency: "dringlich", hints: ["Haus mit Hofeinfahrt", "Ehefrau öffnet die Tür", "Patient bekannt: Bluthochdruck"], hazard: "keine bekannt", patient: { summary: "männlich, 62 J., Brustschmerz, Atemnot", age: 62, sex: "m" } },
    { keyword: "RD 1 · Sturz mit Verletzung", reportText: "Anruferin: Seniorin ist in der Wohnung gestürzt, Schmerzen im Hüftbereich, kann nicht aufstehen.", urgency: "normal", hints: ["Wohnungstür ist angelehnt", "Aufzug vorhanden"], hazard: "keine bekannt", patient: { summary: "weiblich, 81 J., Sturz, Hüftschmerz", age: 81, sex: "w" } },
    { keyword: "RD 3 · Bewusstlose Person", reportText: "Passant: Person liegt reglos auf dem Gehweg, reagiert nicht auf Ansprache.", urgency: "sehr_dringlich", hints: ["Passant bleibt vor Ort", "Einsatzstelle gut zugänglich"], hazard: "Straßenverkehr", patient: { summary: "unbekannt, bewusstlos", sex: "d" } }
  ],
  fw: [
    { keyword: "B 2 · Wohnungsbrand, Person vermisst", reportText: "Anrufer: Rauch aus dem Fenster im 2. OG, eine Person wird vermisst. Treppenhaus ist verraucht.", urgency: "sehr_dringlich", hints: ["Zugang über den Hof, Tor offen", "Wohnung im 2. OG links", "Hydrant ca. 40 m vor dem Haus"], hazard: "Rauchgase, Standsicherheit unbekannt" },
    { keyword: "TH 1 · Türöffnung", reportText: "Nachbar meldet: Tür einer Wohnung ist zu, im Inneren läuft seit Stunden der Herd.", urgency: "dringlich", hints: ["Nachbar hat keinen Schlüssel", "Wohnung im Erdgeschoss"], hazard: "mögliche Brandgefahr" },
    { keyword: "B 1 · Mülleimerbrand", reportText: "Anrufer: Mülltonne brennt vor einem Mehrfamilienhaus, Flammen reichen bis zur Fassade.", urgency: "normal", hints: ["Fassade nicht betroffen", "Zugang frei"], hazard: "Funkenflug" }
  ],
  pol: [
    { keyword: "VU-P · Verkehrsunfall mit Verletzten", reportText: "Anrufer: Zwei Pkw kollidiert, eine Person klagt über Schmerzen, Straße teilweise blockiert.", urgency: "dringlich", hints: ["Straße zur Hälfte gesperrt", "Rettungsdienst bereits alarmiert"], hazard: "fließender Verkehr" },
    { keyword: "Ruhestörung", reportText: "Anrufer: Laute Musik und Streit in der Nachbarwohnung seit über einer Stunde.", urgency: "normal", hints: ["Anrufer möchte anonym bleiben"], hazard: "keine bekannt" },
    { keyword: "Diebstahl · Täter flüchtig", reportText: "Geschädigter: Fahrrad wurde vor wenigen Minuten gestohlen, Täter in Richtung Zentrum geflüchtet.", urgency: "normal", hints: ["Beschreibung: dunkle Jacke, Rucksack"], hazard: "keine bekannt" }
  ]
};

/** Würfelt den Stadtteil und leitet PLZ und Koordinaten (rund 200 m um den Mittelpunkt) daraus ab. */
function randomPlace(rnd: () => number) {
  const d = pick(DISTRICTS, rnd);
  return {
    district: d.name,
    address: `${pick(STREETS, rnd)} ${1 + Math.floor(rnd() * 90)}, ${d.plz} Osnabrück`,
    lat: d.lat + (rnd() - 0.5) * 0.004,
    lng: d.lng + (rnd() - 0.5) * 0.006
  };
}

/** Vorlagen-Generator: arbeitet ohne KI und ist der Fallback. Mit festem Zufall in Tests nutzbar. */
export class TemplateGenerator implements IncidentGenerator {
  constructor(private rnd: () => number = Math.random) {}

  async generate(faction: Faction): Promise<NewIncident> {
    const t = pick(TEMPLATES[faction], this.rnd);
    const { lat, lng, ...place } = randomPlace(this.rnd);
    const parsed = generatedIncidentSchema.parse({
      keyword: t.keyword, reportText: t.reportText, urgency: t.urgency, hints: t.hints, hazard: t.hazard, patient: t.patient,
      ...place
    });
    return { ...parsed, lat, lng };
  }
}

/** KI-Generator über eine OpenAI-kompatible Schnittstelle (llama.cpp). Die Antwort wird gegen das Schema geprüft. */
export class LlmGenerator implements IncidentGenerator {
  constructor(private baseUrl: string, private model: string, private rnd: () => number = Math.random, private timeoutMs = 30_000) {}

  async generate(faction: Faction): Promise<NewIncident> {
    const names = { rd: "Rettungsdienst", fw: "Feuerwehr", pol: "Polizei" } as const;
    const { lat, lng, ...place } = randomPlace(this.rnd);
    const prompt = `Erzeuge einen fiktiven Notruf für ${names[faction]} im Stadtteil ${place.district} von Osnabrück. Antworte nur mit JSON mit den Feldern keyword, reportText, address, district, urgency (normal|dringlich|sehr_dringlich), hints (Liste kurzer Hinweise), hazard${faction === "rd" ? ", patient {summary, age, sex(m|w|d)}" : ""}. Deutsch, realistisch, ohne echte Personen.`;
    const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: this.model, messages: [{ role: "user", content: prompt }], response_format: { type: "json_object" }, temperature: 0.9 }),
      signal: AbortSignal.timeout(this.timeoutMs)
    });
    if (!res.ok) throw new Error(`LLM ${res.status}`);
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = body.choices?.[0]?.message?.content ?? "";
    // Ort kommt immer von uns: Die KI kennt die Koordinaten nicht.
    const parsed = generatedIncidentSchema.parse({ ...JSON.parse(text), ...place });
    return { ...parsed, lat, lng };
  }
}

/** Probiert zuerst die KI und fällt bei Fehler oder ungültiger Antwort auf die Vorlagen zurück. */
export class FallbackGenerator implements IncidentGenerator {
  constructor(private primary: IncidentGenerator, private fallback: IncidentGenerator, private onFallback?: (err: unknown) => void) {}
  async generate(faction: Faction): Promise<NewIncident> {
    try {
      return await this.primary.generate(faction);
    } catch (err) {
      this.onFallback?.(err);
      return this.fallback.generate(faction);
    }
  }
}
