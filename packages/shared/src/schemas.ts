import { z } from "zod";
import { FACTIONS, URGENCIES } from "./domain.js";

export const factionSchema = z.enum(FACTIONS);

/** Ausgabe des Einsatzgenerators (KI oder Vorlage). */
export const generatedIncidentSchema = z.object({
  keyword: z.string().min(3).max(80),
  reportText: z.string().min(10).max(600),
  address: z.string().min(5).max(120),
  district: z.string().min(2).max(60),
  urgency: z.enum(URGENCIES),
  hints: z.array(z.string().min(2).max(160)).max(6),
  hazard: z.string().min(2).max(120),
  patient: z.object({ summary: z.string().max(160), age: z.number().int().min(0).max(110).optional(), sex: z.enum(["m", "w", "d"]).optional() }).optional()
});
export type GeneratedIncident = z.infer<typeof generatedIncidentSchema>;

export const registerSchema = z.object({
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9._-]+$/),
  password: z.string().min(8).max(200),
  email: z.string().email().max(200).optional()
});
export const loginSchema = z.object({ username: z.string().min(1), password: z.string().min(1) });

export const createCharacterSchema = z.object({
  name: z.string().min(2).max(40),
  role: z.enum(["einsatzkraft", "disponent"]),
  faction: factionSchema.nullable().optional(),
  mode: z.enum(["echtzeit", "solo"])
});

export const statusSchema = z.object({ status: z.number().int().min(0).max(8) });

export const protocolEntrySchema = z.object({
  kind: z.enum(["bewusstsein", "vitalwerte", "diagnose", "massnahme", "medikation", "transport", "lage", "personen"]),
  data: z.record(z.string(), z.unknown())
});

export const noteSchema = z.object({ category: z.enum(["info", "gefahr", "nachforderung", "uebergabe"]), text: z.string().min(1).max(500) });

export const reportSchema = z.object({
  lage: z.string().min(1).max(80),
  result: z.enum(["success", "failure"]),
  remark: z.string().max(500).default("")
});

export const ticketSchema = z.object({
  category: z.enum(["support", "datenschutz", "fehler"]),
  subject: z.string().min(3).max(120),
  message: z.string().min(1).max(4000)
});
