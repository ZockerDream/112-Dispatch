import { eq } from "drizzle-orm";
import { crewSeats, stations, vehicles, type Db } from "@dispatch/db";
import { VEHICLE_TYPES, type Faction } from "@dispatch/shared";
import seedData from "./seed/osnabrueck.json" with { type: "json" };

/** Erfundene Namen für NPC-Besatzung. */
const NPC_NAMES = ["Jan Becker", "Lena Hartmann", "Tim Albers", "Sarah Voss", "Jonas Meyer", "Mara Lindner", "Felix Brandt", "Nora Kuhlmann", "Ben Wiese", "Clara Ostermann", "Paul Hinz", "Anna Rolfes"];

/** Fiktive Fahrzeuge je Wache. Die Wachen selbst stammen aus OpenStreetMap. */
function fleetFor(faction: Faction | null, kind: string, name: string): string[] {
  if (faction === "fw") return name.includes("Wache 1") ? ["LF", "HLF", "DLK", "MTW"] : ["LF", "HLF"];
  if (faction === "pol") return name.includes("Kollegienwall") ? ["STREIFE", "STREIFE", "ZIVIL", "K9", "EK"] : ["STREIFE", "STREIFE"];
  if (faction === "rd") return name.includes("NEF") ? ["NEF"] : name.includes("ASB") ? ["RTW", "KTW"] : ["RTW"];
  if (!faction && kind === "klinik" && name === "Klinikum Osnabrück") return ["RTH"];
  return [];
}

const PREFIX: Record<string, string> = { fw: "Florian OS", pol: "Streife OS", rd: "Rettung OS", klinik: "Christoph OS" };

/** Legt Wachen, Fahrzeuge und NPC-besetzte Sitze an, wenn noch keine Wachen existieren. Gibt die Zahl neuer Wachen zurück. */
export async function seedIfEmpty(db: Db): Promise<number> {
  const existing = await db.select({ id: stations.id }).from(stations).limit(1);
  if (existing.length > 0) return 0;
  const counters = new Map<string, number>();
  let npc = 0;
  for (const s of seedData.stations) {
    const faction = (s.faction ?? null) as Faction | null;
    const [st] = await db.insert(stations).values({ faction, kind: s.kind, name: s.name, osmId: s.osmId, lat: s.lat, lng: s.lng }).returning();
    if (!st) continue;
    for (const code of fleetFor(faction, s.kind, s.name)) {
      const vt = VEHICLE_TYPES[code]!;
      const key = faction ?? s.kind;
      const n = (counters.get(key) ?? 0) + 1;
      counters.set(key, n);
      const callsign = `${PREFIX[key] ?? "OS"} ${n}-${code}`;
      const [v] = await db.insert(vehicles).values({ stationId: st.id, callsign, typeCode: code, status: 2, lat: st.lat, lng: st.lng }).returning();
      if (!v) continue;
      await db.insert(crewSeats).values(vt.seats.map((_, i) => ({ vehicleId: v.id, seatIndex: i, npcName: NPC_NAMES[npc++ % NPC_NAMES.length]! })));
    }
  }
  return seedData.stations.length;
}

export const SEED_ATTRIBUTION: string = seedData.attribution;
export async function stationCount(db: Db): Promise<number> {
  return (await db.select({ id: stations.id }).from(stations).where(eq(stations.kind, "wache"))).length;
}
