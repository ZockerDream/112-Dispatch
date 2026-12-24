import { SPEED_KMH, distanceMeters, type LatLng } from "@dispatch/shared";

export interface RouteResult { meters: number; seconds: number }
export interface Router {
  route(from: LatLng, to: LatLng, aircraft: boolean): Promise<RouteResult>;
}

/** Fallback ohne Routing-Dienst: Luftlinie, bei Bodenfahrzeugen mit Umwegfaktor. */
export class HaversineRouter implements Router {
  async route(from: LatLng, to: LatLng, aircraft: boolean): Promise<RouteResult> {
    const line = distanceMeters(from, to);
    const meters = aircraft ? line : line * 1.3;
    const kmh = aircraft ? SPEED_KMH.aircraft : SPEED_KMH.ground;
    return { meters, seconds: meters / (kmh / 3.6) };
  }
}

/** OSRM über HTTP. Bei Fehlern fällt es auf die Luftlinie zurück. Hubschrauber fliegen immer Luftlinie. */
export class OsrmRouter implements Router {
  private fallback = new HaversineRouter();
  constructor(private baseUrl: string, private timeoutMs = 3000) {}

  async route(from: LatLng, to: LatLng, aircraft: boolean): Promise<RouteResult> {
    if (aircraft) return this.fallback.route(from, to, true);
    try {
      const url = `${this.baseUrl.replace(/\/$/, "")}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false`;
      const res = await fetch(url, { signal: AbortSignal.timeout(this.timeoutMs) });
      if (!res.ok) throw new Error(`OSRM ${res.status}`);
      const body = (await res.json()) as { routes?: { distance: number; duration: number }[] };
      const r = body.routes?.[0];
      if (!r) throw new Error("keine Route");
      // OSRM rechnet mit normaler Fahrt. Einsatzfahrten sind etwas schneller.
      return { meters: r.distance, seconds: r.duration * 0.8 };
    } catch {
      return this.fallback.route(from, to, false);
    }
  }
}
