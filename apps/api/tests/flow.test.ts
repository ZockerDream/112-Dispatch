import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createDb, runMigrations, stations } from "@dispatch/db";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { Ctx } from "../src/context.js";
import { Hub } from "../src/hub.js";
import { seedIfEmpty } from "../src/seed.js";
import { tick, type EngineState } from "../src/sim/engine.js";
import { DISTRICTS, TemplateGenerator } from "../src/sim/generator.js";
import { HaversineRouter } from "../src/sim/router.js";
import { createIncident } from "../src/services/incidents.js";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("Einsatz-Ablauf (Datenbank)", () => {
  let app: FastifyInstance;
  let ctx: Ctx;
  let pool: ReturnType<typeof createDb>["pool"];
  let clock = Date.UTC(2026, 11, 20, 12, 0, 0);
  const state: EngineState = { lastGeneratedAt: 0 };

  beforeAll(async () => {
    await runMigrations(url!);
    const c = createDb(url!);
    pool = c.pool;
    await c.db.execute(sql`truncate users, stations, incidents, audit_log, tickets restart identity cascade`);
    await seedIfEmpty(c.db);
    const config = { ...loadConfig({ DATABASE_URL: url!, ADMIN_USERNAMES: "boss", TIME_COMPRESSION: "5" } as NodeJS.ProcessEnv), simulationEnabled: false };
    ctx = { db: c.db, config, hub: new Hub(), now: () => new Date(clock), router: new HaversineRouter(), generator: new TemplateGenerator() };
    app = await buildApp(ctx);
  });
  afterAll(async () => { await app?.close(); await pool?.end(); });

  const call = async (method: "GET" | "POST", path: string, token?: string, body?: unknown, charId?: string) => {
    const res = await app.inject({ method, url: path, payload: body as object | undefined, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(charId ? { "x-character-id": charId } : {}) } });
    return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
  };
  const register = async (name: string) => (await call("POST", "/api/v1/auth/register", undefined, { username: name, password: "Passwort123!" })).body.token as string;

  it("Anmeldung: doppelter Name und falsches Passwort werden abgelehnt", async () => {
    await register("boss");
    expect((await call("POST", "/api/v1/auth/register", undefined, { username: "BOSS", password: "Passwort123!" })).status).toBe(409);
    expect((await call("POST", "/api/v1/auth/login", undefined, { username: "boss", password: "falsch" })).status).toBe(401);
    expect((await call("GET", "/api/v1/me")).status).toBe(401);
  });

  it("voller Ablauf: einwählen, annehmen, Anfahrt, NPC-Behandlung, Bericht, Bewertung", async () => {
    const boss = (await call("POST", "/api/v1/auth/login", undefined, { username: "boss", password: "Passwort123!" })).body.token as string;
    const player = await register("spieler1");
    const ch = (await call("POST", "/api/v1/characters", player, { name: "Mia Test", role: "einsatzkraft", faction: "rd", mode: "solo" })).body.character;
    expect((await call("POST", "/api/v1/characters", player, { name: "Mia Zwei", role: "einsatzkraft", faction: "rd", mode: "solo" })).status).toBe(400);

    const vehicles = (await call("GET", "/api/v1/vehicles", player)).body.vehicles as { id: string; typeCode: string; callsign: string }[];
    const rtw = vehicles.find((v) => v.typeCode === "RTW")!;
    // Ohne Schulung kein Platz des Fahrzeugführers.
    expect((await call("POST", `/api/v1/vehicles/${rtw.id}/seats/0/join`, player, undefined, ch.id)).status).toBe(400);
    // Nicht-Admin darf keine Schulung vergeben.
    expect((await call("POST", `/api/v1/admin/characters/${ch.id}/level`, player, { level: 3 })).status).toBe(403);
    expect((await call("POST", `/api/v1/admin/characters/${ch.id}/level`, boss, { level: 3 })).status).toBe(200);
    expect((await call("POST", `/api/v1/admin/characters/${ch.id}/trainings`, boss, { training: "fahrzeugfuehrer" })).status).toBe(200);
    expect((await call("POST", `/api/v1/vehicles/${rtw.id}/seats/0/join`, player, undefined, ch.id)).status).toBe(200);

    // Einsatz erzeugen und vom NPC-Disponenten anbieten lassen.
    const incident = await createIncident(ctx, "rd");
    await tick(ctx, { lastGeneratedAt: clock });
    let cur = (await call("GET", "/api/v1/incident/current", player, undefined, ch.id)).body.current;
    expect(cur.incident.id).toBe(incident.id);
    expect(cur.assignment.state).toBe("offered");

    // Ablehnen schickt den Einsatz zurück (hier gibt es keinen weiteren Kandidaten mit Spieler) und er bleibt in der Warteschlange.
    // Vor dem Annehmen darf der Status nicht gesetzt werden.
    expect((await call("POST", "/api/v1/status", player, { status: 4 }, ch.id)).status).toBe(400);
    expect((await call("POST", `/api/v1/assignments/${cur.assignment.id}/accept`, player, undefined, ch.id)).status).toBe(200);
    // Status 4 erst nach Ankunft.
    expect((await call("POST", "/api/v1/status", player, { status: 4 }, ch.id)).status).toBe(400);
    clock += 3 * 3600_000;
    await tick(ctx, { lastGeneratedAt: clock });
    expect((await call("POST", "/api/v1/status", player, { status: 4 }, ch.id)).status).toBe(200);

    // Protokoll selbst, dann NPC übernimmt.
    expect((await call("POST", "/api/v1/protocol", player, { kind: "massnahme", data: { name: "Monitoring" } }, ch.id)).status).toBe(201);
    expect((await call("POST", "/api/v1/care-mode", player, { mode: "npc" }, ch.id)).status).toBe(200);
    expect((await call("POST", "/api/v1/protocol", player, { kind: "massnahme", data: { name: "x" } }, ch.id)).status).toBe(409);
    clock += 10_000;
    await tick(ctx, { lastGeneratedAt: clock });
    cur = (await call("GET", "/api/v1/incident/current", player, undefined, ch.id)).body.current;
    expect(cur.protocol.some((p: { by: string }) => p.by === "npc")).toBe(true);
    expect((await call("POST", "/api/v1/notes", player, { category: "gefahr", text: "Hund im Haus" }, ch.id)).status).toBe(201);

    const before = (await ctx.db.select().from(stations).then((r) => r.find((s) => s.id === (vehicles.find((v) => v.id === rtw.id) as unknown as { stationId: string }).stationId)))?.rating;
    const fin = await call("POST", `/api/v1/assignments/${cur.assignment.id}/finish`, player, { lage: "Patient versorgt", result: "success", remark: "" }, ch.id);
    expect(fin.status).toBe(200);
    expect((await call("GET", "/api/v1/reports", player, undefined, ch.id)).body.reports).toHaveLength(1);
    expect((await call("GET", "/api/v1/incident/current", player, undefined, ch.id)).body.current).toBeNull();
    const after = (await ctx.db.select().from(stations)).map((s) => s.rating);
    expect(after.some((r) => r > (before ?? 0))).toBe(true);
    // Fahrzeug ist wieder auf der Wache.
    const v2 = (await call("GET", "/api/v1/vehicles", player)).body.vehicles.find((v: { id: string }) => v.id === rtw.id);
    expect(v2.status).toBe(2);
  });

  it("Warteschlange: nach einer Stunde läuft ein Einsatz ab und senkt die Bewertung", async () => {
    const inc = await createIncident(ctx, "pol"); // kein Spieler im Polizeifahrzeug
    await tick(ctx, { lastGeneratedAt: clock });
    clock += 61 * 60_000;
    await tick(ctx, { lastGeneratedAt: clock });
    const row = (await ctx.db.execute(sql`select state from incidents where id = ${inc.id}`)).rows[0] as { state: string };
    expect(row.state).toBe("expired");
    const ev = (await ctx.db.execute(sql`select count(*)::int as n from rating_events where event = 'expired'`)).rows[0] as { n: number };
    expect(ev.n).toBe(1);
  });

  it("Löschwunsch-Ticket und Audit-Log", async () => {
    const t = await register("spieler2");
    expect((await call("POST", "/api/v1/tickets", t, { category: "datenschutz", subject: "Konto löschen", message: "Bitte löschen" })).status).toBe(201);
    const boss = (await call("POST", "/api/v1/auth/login", undefined, { username: "boss", password: "Passwort123!" })).body.token as string;
    const audit = (await call("GET", "/api/v1/admin/audit", boss)).body.entries as { action: string }[];
    expect(audit.some((e) => e.action === "training.granted")).toBe(true);
  });
});

d("Ablehnen, Timeout, Löschwunsch (Datenbank)", () => {
  let app: FastifyInstance;
  let ctx: Ctx;
  let pool: ReturnType<typeof createDb>["pool"];
  let clock = Date.UTC(2026, 11, 21, 12, 0, 0);

  beforeAll(async () => {
    await runMigrations(url!);
    const c = createDb(url!);
    pool = c.pool;
    await c.db.execute(sql`truncate users, stations, incidents, audit_log, tickets restart identity cascade`);
    await seedIfEmpty(c.db);
    const config = { ...loadConfig({ DATABASE_URL: url!, ADMIN_USERNAMES: "boss", OFFER_TIMEOUT_SECONDS: "120" } as NodeJS.ProcessEnv), simulationEnabled: false };
    ctx = { db: c.db, config, hub: new Hub(), now: () => new Date(clock), router: new HaversineRouter(), generator: new TemplateGenerator() };
    app = await buildApp(ctx);
  });
  afterAll(async () => { await app?.close(); await pool?.end(); });

  const call = async (method: "GET" | "POST", path: string, token?: string, body?: unknown, charId?: string) => {
    const res = await app.inject({ method, url: path, payload: body as object | undefined, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(charId ? { "x-character-id": charId } : {}) } });
    return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
  };
  const reg = async (name: string) => (await call("POST", "/api/v1/auth/register", undefined, { username: name, password: "Passwort123!" })).body;
  async function lead(name: string, vehicleIndex: number) {
    const boss = (await call("POST", "/api/v1/auth/login", undefined, { username: "boss", password: "Passwort123!" })).body.token as string;
    const r = await reg(name);
    const ch = (await call("POST", "/api/v1/characters", r.token, { name: `Char ${name}`, role: "einsatzkraft", faction: "rd", mode: "solo" })).body.character;
    await call("POST", `/api/v1/admin/characters/${ch.id}/level`, boss, { level: 3 });
    await call("POST", `/api/v1/admin/characters/${ch.id}/trainings`, boss, { training: "fahrzeugfuehrer" });
    const rtws = ((await call("GET", "/api/v1/vehicles", r.token)).body.vehicles as { id: string; typeCode: string }[]).filter((v) => v.typeCode === "RTW");
    expect((await call("POST", `/api/v1/vehicles/${rtws[vehicleIndex]!.id}/seats/0/join`, r.token, undefined, ch.id)).status).toBe(200);
    return { token: r.token as string, userId: r.user.id as string, ch, vehicleId: rtws[vehicleIndex]!.id };
  }

  it("Ablehnen vergibt an das nächste Fahrzeug, Timeout ebenso", async () => {
    await reg("boss");
    const a = await lead("alpha", 0);
    const b = await lead("bravo", 1);
    const incident = await createIncident(ctx, "rd");
    await tick(ctx, { lastGeneratedAt: clock });
    const holder = async () => {
      for (const p of [a, b]) {
        const cur = (await call("GET", "/api/v1/incident/current", p.token, undefined, p.ch.id)).body.current;
        if (cur) return { p, cur };
      }
      return null;
    };
    const first = (await holder())!;
    expect(first.cur.incident.id).toBe(incident.id);
    expect((await call("POST", `/api/v1/assignments/${first.cur.assignment.id}/decline`, first.p.token, undefined, first.p.ch.id)).status).toBe(200);
    const second = (await holder())!;
    expect(second.p.ch.id).not.toBe(first.p.ch.id);
    // Wer nicht antwortet, verliert den Einsatz. Beide haben abgelehnt: er bleibt in der Warteschlange.
    clock += 130_000;
    await tick(ctx, { lastGeneratedAt: clock });
    expect(await holder()).toBeNull();
    const st = (await ctx.db.execute(sql`select state from incidents where id = ${incident.id}`)).rows[0] as { state: string };
    expect(st.state).toBe("queued");
  });

  it("Abmelden gibt den Platz frei, der Einsatz geht zurück in die Warteschlange", async () => {
    const c = await lead("charlie", 2);
    const incident = await createIncident(ctx, "rd");
    await tick(ctx, { lastGeneratedAt: clock });
    const cur = (await call("GET", "/api/v1/incident/current", c.token, undefined, c.ch.id)).body.current;
    expect(cur).not.toBeNull();
    expect((await call("POST", `/api/v1/assignments/${cur.assignment.id}/accept`, c.token, undefined, c.ch.id)).status).toBe(200);
    expect((await call("POST", "/api/v1/auth/logout", c.token)).status).toBe(200);
    const seats = (await ctx.db.execute(sql`select count(*)::int as n from crew_seats where character_id = ${c.ch.id}`)).rows[0] as { n: number };
    expect(seats.n).toBe(0);
    const veh = (await ctx.db.execute(sql`select status from vehicles where id = ${c.vehicleId}`)).rows[0] as { status: number };
    expect(veh.status).toBe(2);
    const inc = (await ctx.db.execute(sql`select state from incidents where id = ${cur.incident.id}`)).rows[0] as { state: string };
    expect(inc.state).toBe("queued");
    expect(incident.id).toBeDefined();
  });

  it("Einsatzort: PLZ und Koordinaten passen zum Stadtteil", async () => {
    for (let i = 0; i < 50; i++) {
      const g = await new TemplateGenerator().generate("rd");
      const d = DISTRICTS.find((x) => x.name === g.district)!;
      expect(g.address).toContain(`${d.plz} Osnabrück`);
      expect(Math.abs(g.lat - d.lat)).toBeLessThanOrEqual(0.002);
      expect(Math.abs(g.lng - d.lng)).toBeLessThanOrEqual(0.003);
    }
  });

  it("Löschwunsch: Bericht bleibt anonymisiert, Konto ist weg, Ticket lässt sich schließen", async () => {
    const boss = (await call("POST", "/api/v1/auth/login", undefined, { username: "boss", password: "Passwort123!" })).body.token as string;
    const login = await call("POST", "/api/v1/auth/login", undefined, { username: "alpha", password: "Passwort123!" });
    const userId = login.body.user.id as string;
    const chRow = (await ctx.db.execute(sql`select id from characters where user_id = ${userId}`)).rows[0] as { id: string };
    const asg = (await ctx.db.execute(sql`select id, incident_id from assignments limit 1`)).rows[0] as { id: string; incident_id: string };
    await ctx.db.execute(sql`insert into incident_reports (incident_id, assignment_id, author_character_id, author_label, fields, result) values (${asg.incident_id}, ${asg.id}, ${chRow.id}, 'Char alpha', '{}'::jsonb, 'success')`);
    const t = await call("POST", "/api/v1/tickets", login.body.token, { category: "datenschutz", subject: "Konto löschen", message: "Bitte alles löschen" });
    expect((await call("POST", `/api/v1/admin/tickets/${t.body.ticket.id}/status`, login.body.token, { status: "erledigt" })).status).toBe(403);
    expect((await call("GET", "/api/v1/admin/tickets", boss)).body.tickets).toHaveLength(1);
    expect((await call("POST", `/api/v1/admin/users/${userId}/delete`, boss)).status).toBe(200);
    const rep = (await ctx.db.execute(sql`select author_label, author_character_id from incident_reports`)).rows[0] as { author_label: string; author_character_id: string | null };
    expect(rep.author_label).toBe("Gelöschter Nutzer");
    expect(rep.author_character_id).toBeNull();
    expect((await call("POST", "/api/v1/auth/login", undefined, { username: "alpha", password: "Passwort123!" })).status).toBe(401);
    const seat = (await ctx.db.execute(sql`select count(*)::int as n from crew_seats where character_id = ${chRow.id}`)).rows[0] as { n: number };
    expect(seat.n).toBe(0);
  });
});
