# 112-Dispatch – Technik

Status: Stack vom Auftraggeber bestätigt (2026-12-20). Architektur und Betrieb noch offen.

## 1. Stack (bestätigt)

- Backend: TypeScript, Fastify.
- Web-App: React mit Vite.
- Datenbank: PostgreSQL mit PostGIS (Karte, Wachen, Fahrzeugpositionen). Immer als Container im Compose-Stack.
- Routenberechnung: OSRM oder Valhalla mit den OpenStreetMap-Daten für Osnabrück, selbst betrieben.
- Karte im Browser: MapLibre mit OpenStreetMap-Daten.
- Live-Daten: WebSocket (Fahrzeugstatus, Einsätze, Positionen).
- KI: eigener llama.cpp-Container mit Gemma (`gemma-4-26b-a4b`), Konfiguration über `LLM_MODEL` und `MODEL_NAME`.
- Handy-App später: nativ. Die API wird von Anfang an für Web und Handy gebaut, gemeinsame Typen in einem eigenen Paket.
- Docker Compose, pnpm-Monorepo (wie bei zd-c bot).

## 2. Architektur

Offen. Grobe Bausteine: Web-App, API, Simulation (Einsatzgenerator, NPC-Disponent, NPC-Besatzungen, Fahrzeugbewegung), Routing, LLM, Datenbank.

## 3. Betrieb

Offen.
