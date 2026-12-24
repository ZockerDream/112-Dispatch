export interface Config {
  port: number;
  host: string;
  databaseUrl: string;
  sessionTtlHours: number;
  cookieSecure: boolean;
  /** Vorläufig: Admin ist, wer hier steht. Die Admin-Rollen sind noch nicht entschieden (CONCEPT.md, Abschnitt 11). */
  adminUsernames: string[];
  /** Zeitraffung der Fahrt, 5 heißt: fünfmal schneller als in echt. */
  timeCompression: number;
  generatorIntervalSeconds: number;
  maxOpenIncidents: number;
  queueTtlMinutes: number;
  npcStepSeconds: number;
  /** Sekunden, bis ein unbeantworteter Einsatz als abgelehnt gilt. */
  offerTimeoutSeconds: number;
  llmUrl: string | null;
  llmModel: string;
  routingUrl: string | null;
  simulationEnabled: boolean;
}

function num(v: string | undefined, d: number): number {
  const n = v === undefined || v === "" ? NaN : Number(v);
  return Number.isFinite(n) ? n : d;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL fehlt (.env prüfen).");
  return {
    port: num(env.API_PORT, 3000),
    host: env.API_HOST ?? "0.0.0.0",
    databaseUrl,
    sessionTtlHours: num(env.SESSION_TTL_HOURS, 24 * 14),
    cookieSecure: env.COOKIE_SECURE === "true",
    adminUsernames: (env.ADMIN_USERNAMES ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
    timeCompression: num(env.TIME_COMPRESSION, 5),
    generatorIntervalSeconds: num(env.GENERATOR_INTERVAL_SECONDS, 240),
    maxOpenIncidents: num(env.MAX_OPEN_INCIDENTS, 8),
    queueTtlMinutes: num(env.QUEUE_TTL_MINUTES, 60),
    npcStepSeconds: num(env.NPC_STEP_SECONDS, 4),
    offerTimeoutSeconds: num(env.OFFER_TIMEOUT_SECONDS, 120),
    llmUrl: env.LLM_URL || null,
    llmModel: env.LLM_MODEL ?? "gemma-4-26b-a4b",
    routingUrl: env.ROUTING_URL || null,
    simulationEnabled: env.SIMULATION_ENABLED !== "false"
  };
}
