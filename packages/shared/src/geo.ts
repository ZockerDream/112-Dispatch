export interface LatLng { lat: number; lng: number }

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

/** Luftlinie in Metern (Haversine). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Punkt auf der Strecke a nach b, t zwischen 0 und 1. */
export function interpolate(a: LatLng, b: LatLng, t: number): LatLng {
  const k = Math.min(1, Math.max(0, t));
  return { lat: a.lat + (b.lat - a.lat) * k, lng: a.lng + (b.lng - a.lng) * k };
}

/** Echte Dauer der Fahrt in Millisekunden, durch die Zeitraffung geteilt. */
export function travelMillis(meters: number, speedKmh: number, compression: number): number {
  const seconds = meters / (speedKmh / 3.6);
  return Math.round((seconds * 1000) / Math.max(1, compression));
}
