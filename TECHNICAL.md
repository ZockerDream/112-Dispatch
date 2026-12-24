# 112-Dispatch – Technik

Status: Stack vom Auftraggeber bestätigt (2026-12-20). Weboberfläche umgesetzt, am 2026-12-24 im Browser getestet (Befunde: AGENTS.md, Offene Punkte 7).

## 1. Stack (bestätigt)

- Backend: TypeScript, Fastify.
- Web-App: React mit Vite.
- Datenbank: PostgreSQL mit PostGIS (Karte, Wachen, Fahrzeugpositionen). Immer als Container im Compose-Stack.
- Routenberechnung: OSRM oder Valhalla mit den OpenStreetMap-Daten für Osnabrück, selbst betrieben.
- Karte im Browser: MapLibre mit OpenStreetMap-Daten (Rasterkacheln von tile.openstreetmap.org).
- Live-Daten: WebSocket (Fahrzeugstatus, Einsätze, Positionen), dazu Abfrage alle 2 s.
- KI: eigener llama.cpp-Container mit Gemma (`gemma-4-26b-a4b`), Konfiguration über `LLM_MODEL` und `MODEL_NAME`.
- Handy-App später: nativ. Die API wird von Anfang an für Web und Handy gebaut, gemeinsame Typen in einem eigenen Paket.
- Docker Compose, pnpm-Monorepo (wie bei zd-c bot).

## 2. Architektur

Pnpm-Monorepo:

- `apps/api`: Fastify 5, REST unter `/api/v1` und WebSocket für Live-Daten. Die Simulation läuft im selben Prozess.
- `apps/web`: React-Oberfläche mit Vite. Anmeldung/Registrierung, Charaktere, Fahrzeug- und Sitzwahl, Cockpit (Karte, Statusleiste 1-8/0, Einsatz annehmen/ablehnen, Reiter Lage/Behandlung/Notizen, Behandlung selbst oder per NPC, Einsatzbericht), Berichte, Support-/Löschwunsch-Ticket, Admin (Rang/Schulung, Tickets, Konto löschen, Audit-Log). Dev-Server: Port 5173, Proxy auf 9210.
- `packages/shared`: reine Regeln und zod-Schemas, von Web und späterer Handy-App nutzbar.
- `packages/db`: Drizzle-Schema, Migration `0000`. PostGIS-Extension ist aktiv.

Simulation (`apps/api/src/sim/engine.ts`):

- Tick alle 2 s.
- Warteschlange: Einsätze verfallen nach 60 min (Bewertung -0,3).
- Neuer Einsatz im Abstand `GENERATOR_INTERVAL_SECONDS` geteilt durch die Anzahl spielergeführter Fahrzeuge.
- NPC-Disponent bietet den nächsten Einsatz dem nächsten freien Fahrzeug mit Spieler als Fahrzeugführer an. Ablehnen führt zur sofortigen Neuvergabe. Unbeantwortete Angebote gelten nach `OFFER_TIMEOUT_SECONDS` (Standard 120) als abgelehnt, der Einsatz geht an das nächste Fahrzeug.
- Fahrzeugbewegung im Zeitraffer 5x. NPC-Behandlung in Schritten.
- Bewertung: Erfolg +0,1, Misserfolg -0,2, abgelaufen -0,3. Grenzen 1 bis 5.

Austauschbare Dienste mit Rückfall:

- IncidentGenerator: LLM über OpenAI-kompatible Schnittstelle, Antwort wird mit zod geprüft. Sonst Vorlagen mit erfundenen Adressen („Beispielstraße N“).
- Router: OSRM. Ohne OSRM Luftlinie x1,3 bei 50 km/h. Hubschrauber 220 km/h geradlinig.

Daten:

- Positionen sind als lat/lng-Doubles gespeichert, Distanzen per Haversine in der App. Die PostGIS-Geometriespalten sind noch ungenutzt.
- Seed: 11 Wachen und Kliniken aus OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL, Overpass-Abfrage 2026-12-20). Fahrzeuge und NPC-Namen sind erfunden.
- Berichte bleiben bei Kontolöschung erhalten, der Verfasser wird anonymisiert („Gelöschter Nutzer“).

Auth:

- Passwörter mit scrypt. Sitzungs-Token ist undurchsichtig und nur gehasht in der DB.
- Web: httpOnly-Cookie. Handy: `Authorization: Bearer`.
- Aktiver Charakter per Header `x-character-id`.
- Admin vorläufig über `ADMIN_USERNAMES`. Admin-Rollen offen (CONCEPT.md, Abschnitt 11).

## 3. Betrieb

### API (`/api/v1`)

- Auth: `auth/register`, `auth/login`, `auth/logout`, `me`
- Charaktere: `characters` (GET, POST; Disponent liefert 501)
- Fahrzeuge: `vehicles`, `seat` (GET), `vehicles/:id/seats/:seat/join`, `seat/leave`, `status`
- Wachen: `stations` (GET)
- Einsätze: `incident/current`, `assignments/:id/accept|decline|finish`, `protocol`, `notes`, `care-mode` (`self` | `npc`)
- Sonstiges: `reports`, `tickets` (POST)
- Admin: `admin/characters/:id/level`, `admin/characters/:id/trainings`, `admin/audit`, `admin/tickets` (GET), `admin/tickets/:id/status` (POST), `admin/users/:id/delete` (POST)
- Live: `ws` (WebSocket)
- Prüfung: `health`
- Fehler 4xx von Fastify werden als `bad_request` weitergegeben.

### Docker

- `Dockerfile` mit den Zielen `api` und `web` (nginx).
- `docker-compose.yml`: Dienste `db` (`postgis/postgis:17-3.5-alpine`), `api`, `web`.
- Profil `llm`: llama.cpp. Die Modelldatei kommt per `LLM_MODEL_FILE` vom Host und wird nicht geladen.
- Profil `routing`: OSRM. Die Kartendaten sind noch nicht aufbereitet.
- Ports: API 9210, Web 9211, Test-DB 55433.
- Alle Werte stehen in `.env.example`. Die `.env` bleibt lokal.

### Getestet und ungetestet

- Tests: siehe README (shared 29, web 2, api 6 DB-Tests). Ablehnen und Annahme-Timeout sind getestet.
- Echter API-Durchlauf über Compose und den nginx-Proxy (Port 9211) erfolgreich.
- Einsatzort: Stadtteil wird gewürfelt, PLZ und Koordinaten (rund 200 m um den Mittelpunkt) folgen daraus (`sim/generator.ts`, Daten aus OSM).
- Die Karte zeigt bei neuem Einsatz Fahrzeug und Einsatzort und führt nach, wenn das Fahrzeug aus dem Bild läuft.
- Weboberfläche am 2026-12-24 im Browser getestet (Chromium, automatisiert). Nicht getestet: LLM und OSRM gegen echte Dienste. Karte nur mit Internet.
