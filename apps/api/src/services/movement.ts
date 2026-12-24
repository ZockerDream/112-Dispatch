import { eq } from "drizzle-orm";
import { assignments } from "@dispatch/db";
import { interpolate, type LatLng } from "@dispatch/shared";
import type { Ctx } from "../context.js";

/** Startet eine Fahrt (zur Einsatzstelle oder zum Transportziel) und setzt die Ankunftszeit in Spielzeit. */
export async function startLeg(ctx: Ctx, assignmentId: string, from: LatLng, to: LatLng, aircraft: boolean, target: "scene" | "dest") {
  const r = await ctx.router.route(from, to, aircraft);
  const durationMs = Math.max(1000, Math.round((r.seconds * 1000) / ctx.config.timeCompression));
  const startedAt = ctx.now();
  const arrival = new Date(startedAt.getTime() + durationMs);
  await ctx.db.update(assignments).set(
    target === "scene"
      ? { legFromLat: from.lat, legFromLng: from.lng, legStartedAt: startedAt, legDurationMs: durationMs, arrivedSceneAt: arrival }
      : { legFromLat: from.lat, legFromLng: from.lng, legStartedAt: startedAt, legDurationMs: durationMs, destLat: to.lat, destLng: to.lng, arrivedDestAt: arrival }
  ).where(eq(assignments.id, assignmentId));
  return { durationMs, arrival, meters: r.meters };
}

export function positionAt(from: LatLng, to: LatLng, startedAt: Date, durationMs: number, now: Date): LatLng {
  const t = Math.min(1, Math.max(0, (now.getTime() - startedAt.getTime()) / durationMs));
  return interpolate(from, to, t);
}
