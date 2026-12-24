export interface Me { id: string; username: string; admin: boolean }
export interface Char { id: string; name: string; role: string; faction: "rd" | "fw" | "pol" | null; level: number; mode: string; rank: string | null; trainings: string[] }
export interface VehicleRow {
  id: string; callsign: string; typeCode: string; status: number; lat: number; lng: number;
  type: { code: string; name: string; faction: string; aircraft: boolean };
  seats: { index: number; role: string; lead: boolean; occupant: { type: "player" | "npc"; name: string | null } }[];
}
export interface Incident { id: string; number: string; keyword: string; reportText: string; address: string; district: string; lat: number; lng: number; urgency: string; hints: string[]; hazard: string; patient: { summary?: string; age?: number; sex?: string } | null; state: string }
export interface Assignment { id: string; state: string; careMode: string; arrivedSceneAt: string | null; arrivedDestAt: string | null }
export interface ProtocolRow { id: string; kind: string; by: string; data: Record<string, unknown>; at: string }
export interface NoteRow { id: string; category: string; text: string; at: string }
export interface Current { assignment: Assignment; incident: Incident; protocol: ProtocolRow[]; notes: NoteRow[] }
export interface SeatInfo { seatIndex: number; lead: boolean; vehicle: VehicleRow; type: { code: string; name: string; aircraft: boolean } }
export interface StationRow { id: string; name: string; lat: number; lng: number; faction: string | null; rating: number }
