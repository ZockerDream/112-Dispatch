# 112-Dispatch

Dispatch-System für simulierte Notrufe. Die Notrufe erzeugt eine KI zufällig. Nutzer spielen einen Charakter als Einsatzkraft (zuerst) oder Disponent (später): Fahrzeug einwählen, Einsätze annehmen oder ablehnen, Fahrzeugstatus mit deutschen Codes setzen. Web-App, Standort Osnabrück, Feuerwehr, Rettungsdienst und Polizei.

## Status

Die Weboberfläche (React + Vite) ist umgesetzt: Anmeldung, Charaktere, Fahrzeug- und Sitzwahl, Cockpit mit Karte, Berichte, Support-Tickets und Admin-Bereich. Live per WebSocket, zusätzlich Abfrage alle 2 s. Am 2026-12-24 im Browser (Chromium, automatisiert) durchgespielt: Einsatzablauf läuft. Offen: einige Fehlercodes ohne deutschen Text, Charakter-ID für den Admin nicht sichtbar, Handy-Ansicht gedrängt.

- Karte: OSM-Rasterkacheln von tile.openstreetmap.org, daher nur mit Internet.
- Disponent-Rolle fehlt (API liefert 501).
- Die Positionen liegen als lat/lng vor, die PostGIS-Geometrie ist noch nicht genutzt.
- LLM und Routing (OSRM) laufen ohne echte Dienste und mit Rückfall.

Details: [TECHNICAL.md](TECHNICAL.md), Konzept: [CONCEPT.md](CONCEPT.md), Regeln für KI-Assistenten: [AGENTS.md](AGENTS.md).

## Start

```
cp .env.example .env
docker compose up -d --build
```

Ports (Host):

- API: `http://localhost:9210` (Health: `/api/v1/health`)
- Web: `http://localhost:9211`
- Test-DB: `55433` (nur für Tests)

Entwicklung der Oberfläche mit Hot Reload:

```
npx -y pnpm@12.30.1 --filter @dispatch/web dev
```

Vite läuft auf Port 5173 und leitet die API per Proxy auf Port 9210 weiter.

Werte stehen in `.env.example`. Die `.env` bleibt lokal.

## Tests

```
npx -y pnpm@12.30.1 install
npx -y pnpm@12.30.1 -r build
npx -y pnpm@12.30.1 -r typecheck
npx -y pnpm@12.30.1 --filter @dispatch/shared test
npx -y pnpm@12.30.1 --filter @dispatch/web test
```

- `packages/shared`: 29 Tests.
- `apps/web`: 2 Tests.
- `apps/api/tests/flow.test.ts`: 8 DB-Tests (inkl. Ablehnen, Annahme-Timeout, Abmelden, Einsatzort). Sie laufen nur mit `TEST_DATABASE_URL`:

```
docker run -d --name dispatch-test-pg -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=test -p 55433:5432 postgis/postgis:17-3.5-alpine
TEST_DATABASE_URL=postgres://test:test@localhost:55433/test npx -y pnpm@12.30.1 --filter @dispatch/api test
docker rm -f dispatch-test-pg
```

Ein echter API-Durchlauf gegen den Compose-Stack (über den nginx-Proxy auf Port 9211) ist erfolgreich gelaufen: Einsatz erzeugt, angeboten, angenommen, Anfahrt, Status 4, NPC-Behandlung, Bericht.

## Datenquellen

Die Wachen und Kliniken im Seed stammen aus OpenStreetMap: © OpenStreetMap-Mitwirkende, Lizenz ODbL (Overpass-Abfrage 2026-12-20). Ebenso die Stadtteil-Mittelpunkte und PLZ für die Einsatzorte in `apps/api/src/sim/generator.ts` (Abfrage 2026-12-24). Fahrzeuge und NPC-Namen sind erfunden.
