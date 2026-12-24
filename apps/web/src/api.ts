const KEY = "dispatch.token";
const CHAR = "dispatch.char";

export const session = {
  get token() { return localStorage.getItem(KEY); },
  set token(v: string | null) { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); },
  get char() { return localStorage.getItem(CHAR); },
  set char(v: string | null) { v ? localStorage.setItem(CHAR, v) : localStorage.removeItem(CHAR); }
};

const TEXT: Record<string, string> = {
  invalid_credentials: "Name oder Passwort falsch.",
  username_taken: "Der Name ist schon vergeben.",
  unauthorized: "Bitte neu anmelden.",
  max_characters: "Du hast schon 3 Charaktere.",
  faction_already_used: "Diese Fraktion hast du schon.",
  max_einsatzkraefte: "Du hast schon 2 Einsatzkräfte.",
  dispatcher_not_available_yet: "Der Disponent kommt später.",
  already_seated: "Du sitzt schon in einem Fahrzeug.",
  seat_taken: "Der Platz ist belegt.",
  wrong_faction: "Falsche Fraktion für dieses Fahrzeug.",
  needs_training_fahrzeugfuehrer: "Dafür brauchst du die Schulung Fahrzeugführer.",
  needs_training_pilot: "Dafür brauchst du die Schulung Pilot.",
  needs_training_luftrettung: "Dafür brauchst du die Schulung Luftrettung.",
  needs_training_sek: "Dafür brauchst du die Schulung SEK.",
  needs_training_k9: "Dafür brauchst du die Schulung K9.",
  needs_level_5: "Dafür brauchst du Rang 5 (Notarzt).",
  lead_only: "Das darf nur der Fahrzeugführer.",
  close_incident_first: "Erst den Einsatz abschließen.",
  not_arrived: "Das Fahrzeug ist noch nicht angekommen.",
  no_incident: "Es läuft kein Einsatz.",
  needs_status_4: "Zuerst Status 4 setzen.",
  needs_status_7: "Zuerst Status 7 setzen.",
  rd_only: "Nur im Rettungsdienst.",
  not_on_scene: "Erst an der Einsatzstelle (Status 4).",
  npc_treating: "Der NPC behandelt gerade. Übernimm zuerst.",
  active_incident: "Du hast einen laufenden Einsatz.",
  finish_on_scene_or_destination: "Abschließen geht an der Einsatzstelle oder am Transportziel.",
  not_offered: "Der Einsatz ist nicht mehr offen."
};

export function errorText(code: string): string {
  return TEXT[code] ?? `Fehler: ${code}`;
}

export class ApiFail extends Error {
  constructor(public code: string, public status: number) { super(errorText(code)); }
}

export async function api<T = unknown>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (session.token) headers.authorization = `Bearer ${session.token}`;
  if (session.char) headers["x-character-id"] = session.char;
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`/api/v1${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiFail((data as { error?: string } | null)?.error ?? "unknown", res.status);
  return data as T;
}

export function openLive(onEvent: (type: string, data: unknown) => void): () => void {
  if (!session.token) return () => {};
  // Der Server liest das Token aus Cookie oder Header. Browser-WebSockets senden den Cookie, den setzt die Anmeldung.
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${proto}://${location.host}/api/v1/ws`);
  ws.onmessage = (m) => { try { const e = JSON.parse(m.data as string) as { type: string; data: unknown }; onEvent(e.type, e.data); } catch { /* ignorieren */ } };
  return () => ws.close();
}
