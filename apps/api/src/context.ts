import type { Db } from "@dispatch/db";
import type { Config } from "./config.js";
import type { Hub } from "./hub.js";
import type { IncidentGenerator } from "./sim/generator.js";
import type { Router } from "./sim/router.js";

export interface Ctx {
  db: Db;
  config: Config;
  router: Router;
  generator: IncidentGenerator;
  hub: Hub;
  /** Uhr, in Tests austauschbar. */
  now: () => Date;
}

export interface Actor {
  userId: string;
  username: string;
}
