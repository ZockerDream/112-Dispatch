import { createDb, runMigrations } from "@dispatch/db";
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import type { Ctx } from "./context.js";
import { Hub } from "./hub.js";
import { seedIfEmpty } from "./seed.js";
import { startEngine } from "./sim/engine.js";
import { FallbackGenerator, LlmGenerator, TemplateGenerator } from "./sim/generator.js";
import { HaversineRouter, OsrmRouter } from "./sim/router.js";

async function main() {
  const config = loadConfig();
  await runMigrations(config.databaseUrl);
  const { db } = createDb(config.databaseUrl);
  const seeded = await seedIfEmpty(db);
  if (seeded) console.log(`Wachen angelegt: ${seeded} (Daten © OpenStreetMap-Mitwirkende, ODbL)`);
  const templates = new TemplateGenerator();
  const ctx: Ctx = {
    db, config, hub: new Hub(), now: () => new Date(),
    router: config.routingUrl ? new OsrmRouter(config.routingUrl) : new HaversineRouter(),
    generator: config.llmUrl
      ? new FallbackGenerator(new LlmGenerator(config.llmUrl, config.llmModel), templates, (e) => console.warn("LLM nicht nutzbar, Vorlage genommen:", e instanceof Error ? e.message : "Fehler"))
      : templates
  };
  const app = await buildApp(ctx);
  if (config.simulationEnabled) startEngine(ctx, (e) => console.error("Simulationsfehler:", e instanceof Error ? e.message : e));
  await app.listen({ port: config.port, host: config.host });
  console.log(`API läuft auf ${config.host}:${config.port}`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
