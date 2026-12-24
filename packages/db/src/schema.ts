import { sql } from "drizzle-orm";
import { bigserial, boolean, doublePrecision, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/** Fraktionen, Zustände und Rollen als Postgres-Enums. Die Werte müssen zu @dispatch/shared passen. */
export const factionEnum = pgEnum("faction", ["rd", "fw", "pol"]);
export const charRoleEnum = pgEnum("char_role", ["einsatzkraft", "disponent"]);
export const charModeEnum = pgEnum("char_mode", ["echtzeit", "solo"]);
export const incidentStateEnum = pgEnum("incident_state", ["queued", "offered", "accepted", "closed", "expired"]);
export const assignmentStateEnum = pgEnum("assignment_state", ["offered", "accepted", "declined", "closed", "cancelled"]);
export const ticketStatusEnum = pgEnum("ticket_status", ["offen", "beantwortet", "erledigt"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  username: text("username").notNull(),
  email: text("email"),
  passwordHash: text("password_hash").notNull(),
  banned: boolean("banned").notNull().default(false),
  createdAt: createdAt()
}, (t) => [uniqueIndex("users_username_uq").on(sql`lower(${t.username})`)]);

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  createdAt: createdAt(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull()
});

export const characters = pgTable("characters", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  role: charRoleEnum("role").notNull(),
  faction: factionEnum("faction"),
  mode: charModeEnum("mode").notNull().default("echtzeit"),
  level: integer("level").notNull().default(1),
  createdAt: createdAt()
}, (t) => [
  // Pro Nutzer nie dieselbe Fraktion doppelt und nur ein Disponent.
  uniqueIndex("characters_user_faction_uq").on(t.userId, t.faction).where(sql`${t.role} = 'einsatzkraft'`),
  uniqueIndex("characters_user_dispatcher_uq").on(t.userId).where(sql`${t.role} = 'disponent'`)
]);

export const characterTrainings = pgTable("character_trainings", {
  characterId: uuid("character_id").notNull().references(() => characters.id, { onDelete: "cascade" }),
  training: text("training").notNull(),
  grantedBy: text("granted_by").notNull().default("system"),
  grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow()
}, (t) => [primaryKey({ columns: [t.characterId, t.training] })]);

export const stations = pgTable("stations", {
  id: uuid("id").primaryKey().defaultRandom(),
  faction: factionEnum("faction"),
  kind: text("kind").notNull().default("wache"),
  name: text("name").notNull(),
  /** OpenStreetMap-ID, wenn der Standort von dort stammt. Ohne ID ist der Standort ein Platzhalter. */
  osmId: text("osm_id"),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  rating: doublePrecision("rating").notNull().default(4.5),
  createdAt: createdAt()
}, (t) => [uniqueIndex("stations_name_uq").on(t.name)]);

export const vehicles = pgTable("vehicles", {
  id: uuid("id").primaryKey().defaultRandom(),
  stationId: uuid("station_id").notNull().references(() => stations.id),
  callsign: text("callsign").notNull(),
  typeCode: text("type_code").notNull(),
  status: integer("status").notNull().default(2),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  active: boolean("active").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
}, (t) => [uniqueIndex("vehicles_callsign_uq").on(t.callsign)]);

export const crewSeats = pgTable("crew_seats", {
  id: uuid("id").primaryKey().defaultRandom(),
  vehicleId: uuid("vehicle_id").notNull().references(() => vehicles.id, { onDelete: "cascade" }),
  seatIndex: integer("seat_index").notNull(),
  /** Leer heißt: ein NPC besetzt den Sitz. */
  characterId: uuid("character_id").references(() => characters.id, { onDelete: "set null" }),
  npcName: text("npc_name")
}, (t) => [
  uniqueIndex("crew_seats_vehicle_seat_uq").on(t.vehicleId, t.seatIndex),
  // Ein Charakter sitzt in höchstens einem Fahrzeug.
  uniqueIndex("crew_seats_character_uq").on(t.characterId).where(sql`${t.characterId} is not null`)
]);

export const incidents = pgTable("incidents", {
  id: uuid("id").primaryKey().defaultRandom(),
  number: text("number").notNull(),
  faction: factionEnum("faction").notNull(),
  keyword: text("keyword").notNull(),
  reportText: text("report_text").notNull(),
  address: text("address").notNull(),
  district: text("district").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  urgency: text("urgency").notNull(),
  hints: jsonb("hints").$type<string[]>().notNull().default([]),
  hazard: text("hazard").notNull().default(""),
  patient: jsonb("patient").$type<Record<string, unknown> | null>(),
  state: incidentStateEnum("state").notNull().default("queued"),
  createdAt: createdAt(),
  closedAt: timestamp("closed_at", { withTimezone: true })
}, (t) => [uniqueIndex("incidents_number_uq").on(t.number), index("incidents_state_idx").on(t.state)]);

export const assignments = pgTable("assignments", {
  id: uuid("id").primaryKey().defaultRandom(),
  incidentId: uuid("incident_id").notNull().references(() => incidents.id, { onDelete: "cascade" }),
  vehicleId: uuid("vehicle_id").notNull().references(() => vehicles.id),
  state: assignmentStateEnum("state").notNull().default("offered"),
  offeredAt: timestamp("offered_at", { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decidedBy: uuid("decided_by").references(() => characters.id, { onDelete: "set null" }),
  /** Zeitpunkt, ab dem das Fahrzeug an der Einsatzstelle ist (vom System gesetzt). */
  arrivedSceneAt: timestamp("arrived_scene_at", { withTimezone: true }),
  /** Fahrt zum Transportziel: Ziel und Ankunftszeit. */
  destLat: doublePrecision("dest_lat"),
  destLng: doublePrecision("dest_lng"),
  arrivedDestAt: timestamp("arrived_dest_at", { withTimezone: true }),
  /** Spielzeit-Fenster der aktuellen Fahrt, für die Positionsberechnung. */
  legFromLat: doublePrecision("leg_from_lat"),
  legFromLng: doublePrecision("leg_from_lng"),
  legStartedAt: timestamp("leg_started_at", { withTimezone: true }),
  legDurationMs: integer("leg_duration_ms"),
  /** Wer behandelt: "self" (Spieler) oder "npc" (automatisch). npcStep zählt die erledigten NPC-Schritte. */
  careMode: text("care_mode").notNull().default("self"),
  npcStep: integer("npc_step").notNull().default(0),
  npcNextAt: timestamp("npc_next_at", { withTimezone: true })
}, (t) => [
  index("assignments_incident_idx").on(t.incidentId),
  // Pro Fahrzeug höchstens ein laufender Einsatz.
  uniqueIndex("assignments_vehicle_active_uq").on(t.vehicleId).where(sql`${t.state} in ('offered','accepted')`)
]);

export const protocolEntries = pgTable("protocol_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  incidentId: uuid("incident_id").notNull().references(() => incidents.id, { onDelete: "cascade" }),
  assignmentId: uuid("assignment_id").notNull().references(() => assignments.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  /** "player" oder "npc". Bei "player" steht der Charakter in character_id. */
  by: text("by").notNull().default("player"),
  characterId: uuid("character_id").references(() => characters.id, { onDelete: "set null" }),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow()
}, (t) => [index("protocol_assignment_idx").on(t.assignmentId)]);

export const incidentNotes = pgTable("incident_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  incidentId: uuid("incident_id").notNull().references(() => incidents.id, { onDelete: "cascade" }),
  characterId: uuid("character_id").references(() => characters.id, { onDelete: "set null" }),
  category: text("category").notNull(),
  text: text("text").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow()
});

export const incidentReports = pgTable("incident_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  incidentId: uuid("incident_id").notNull().references(() => incidents.id, { onDelete: "cascade" }),
  assignmentId: uuid("assignment_id").notNull().unique().references(() => assignments.id, { onDelete: "cascade" }),
  /** Wird bei einem Löschwunsch auf null gesetzt (Verfasser anonymisiert). */
  authorCharacterId: uuid("author_character_id").references(() => characters.id, { onDelete: "set null" }),
  authorLabel: text("author_label").notNull(),
  fields: jsonb("fields").$type<Record<string, unknown>>().notNull(),
  result: text("result").notNull(),
  createdAt: createdAt()
});

export const ratingEvents = pgTable("rating_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  stationId: uuid("station_id").notNull().references(() => stations.id),
  incidentId: uuid("incident_id").references(() => incidents.id, { onDelete: "set null" }),
  event: text("event").notNull(),
  before: doublePrecision("before").notNull(),
  after: doublePrecision("after").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow()
});

export const statusLog = pgTable("status_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  vehicleId: uuid("vehicle_id").notNull().references(() => vehicles.id, { onDelete: "cascade" }),
  status: integer("status").notNull(),
  characterId: uuid("character_id").references(() => characters.id, { onDelete: "set null" }),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow()
});

export const tickets = pgTable("tickets", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  category: text("category").notNull(),
  subject: text("subject").notNull(),
  message: text("message").notNull(),
  status: ticketStatusEnum("status").notNull().default("offen"),
  createdAt: createdAt()
});

/** Audit-Log: wird nie automatisch gelöscht, nur manuell durch einen Admin. */
export const auditLog = pgTable("audit_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  actorUserId: uuid("actor_user_id"),
  actorLabel: text("actor_label").notNull(),
  action: text("action").notNull(),
  targetType: text("target_type"),
  targetId: text("target_id"),
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({})
}, (t) => [index("audit_at_idx").on(t.at)]);
