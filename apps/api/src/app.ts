import cookie from "@fastify/cookie";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auditLog, stations, tickets, users } from "@dispatch/db";
import { TRAINING_IDS, createCharacterSchema, loginSchema, noteSchema, protocolEntrySchema, registerSchema, reportSchema, statusSchema, ticketSchema, rankName, leadSeatIndex, vehicleTypeOf } from "@dispatch/shared";
import { hashPassword, verifyPassword } from "./auth/password.js";
import { createSession, destroySession, extractToken, resolveSession, type AuthUser } from "./auth/session.js";
import type { Ctx } from "./context.js";
import { ApiError, badRequest, forbidden, unauthorized } from "./errors.js";
import { audit } from "./services/audit.js";
import { createCharacter, grantTraining, isUniqueViolation, listCharacters, ownChar, setLevel } from "./services/characters.js";
import { anonymiseAndDeleteUser, listTickets, setTicketStatus } from "./services/admin.js";
import * as inc from "./services/incidents.js";
import * as veh from "./services/vehicles.js";

const COOKIE = "dispatch_session";
const idParam = z.object({ id: z.string().uuid() });

function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) throw badRequest("invalid_input", r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  return r.data;
}

export async function buildApp(ctx: Ctx): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(cookie);
  await app.register(websocket);

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ApiError) return reply.code(err.status).send({ error: err.code, detail: err.detail });
    const sc = (err as { statusCode?: number }).statusCode;
    if (sc && sc >= 400 && sc < 500) return reply.code(sc).send({ error: "bad_request", detail: err instanceof Error ? err.message : String(err) });
    console.error("Fehler in", _req.method, _req.url, err instanceof Error ? err.message : err);
    return reply.code(500).send({ error: "internal_error" });
  });

  const authUser = async (req: FastifyRequest): Promise<AuthUser> => {
    const token = extractToken(req.headers, req.cookies[COOKIE]);
    const u = await resolveSession(ctx.db, token);
    if (!u) throw unauthorized();
    return u;
  };
  const admin = async (req: FastifyRequest) => {
    const u = await authUser(req);
    if (!ctx.config.adminUsernames.includes(u.username.toLowerCase())) throw forbidden("admin_only");
    return u;
  };
  /** Aktiver Charakter: Header x-character-id, sonst Query ?characterId. */
  const charOf = async (req: FastifyRequest, u: AuthUser) => {
    const id = (req.headers["x-character-id"] as string | undefined) ?? (req.query as { characterId?: string })?.characterId;
    if (!id) throw badRequest("character_header_missing");
    return ownChar(ctx.db, u.id, id);
  };

  app.get("/api/v1/health", async () => ({ ok: true }));

  /* ----- Konto ----- */
  app.post("/api/v1/auth/register", async (req, reply) => {
    const b = parse(registerSchema, req.body);
    try {
      const [u] = await ctx.db.insert(users).values({ username: b.username, email: b.email ?? null, passwordHash: await hashPassword(b.password) }).returning();
      const token = await createSession(ctx.db, u!.id, ctx.config.sessionTtlHours);
      reply.setCookie(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: ctx.config.cookieSecure, path: "/", maxAge: ctx.config.sessionTtlHours * 3600 });
      return reply.code(201).send({ user: { id: u!.id, username: u!.username }, token });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ApiError(409, "username_taken");
      throw e;
    }
  });
  app.post("/api/v1/auth/login", async (req, reply) => {
    const b = parse(loginSchema, req.body);
    const rows = await ctx.db.select().from(users).where(eq(users.username, b.username));
    const u = rows.find((r) => r.username.toLowerCase() === b.username.toLowerCase());
    // Gleiche Antwort für unbekannten Nutzer und falsches Passwort.
    if (!u || u.banned || !(await verifyPassword(b.password, u.passwordHash))) throw unauthorized("invalid_credentials");
    const token = await createSession(ctx.db, u.id, ctx.config.sessionTtlHours);
    reply.setCookie(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: ctx.config.cookieSecure, path: "/", maxAge: ctx.config.sessionTtlHours * 3600 });
    return { user: { id: u.id, username: u.username }, token };
  });
  app.post("/api/v1/auth/logout", async (req, reply) => {
    const token = extractToken(req.headers, req.cookies[COOKIE]);
    const u = await resolveSession(ctx.db, token);
    if (u) await veh.releaseSeats(ctx, u.id);
    if (token) await destroySession(ctx.db, token);
    reply.clearCookie(COOKIE, { path: "/" });
    return { ok: true };
  });
  app.get("/api/v1/me", async (req) => {
    const u = await authUser(req);
    return { user: { id: u.id, username: u.username, admin: ctx.config.adminUsernames.includes(u.username.toLowerCase()) } };
  });

  /* ----- Charaktere ----- */
  app.get("/api/v1/characters", async (req) => {
    const u = await authUser(req);
    const list = await listCharacters(ctx.db, u.id);
    return { characters: list.map((c) => ({ ...c, rank: c.faction ? rankName(c.faction, c.level) : null })) };
  });
  app.post("/api/v1/characters", async (req, reply) => {
    const u = await authUser(req);
    const b = parse(createCharacterSchema, req.body);
    // Disponent ist noch nicht gebaut (CONCEPT.md): nur Einsatzkräfte.
    if (b.role === "disponent") throw new ApiError(501, "dispatcher_not_available_yet");
    const c = await createCharacter(ctx.db, u, b);
    return reply.code(201).send({ character: c });
  });

  /* ----- Fahrzeuge ----- */
  app.get("/api/v1/vehicles", async (req) => {
    await authUser(req);
    return { vehicles: await veh.listVehicles(ctx) };
  });
  app.post("/api/v1/vehicles/:id/seats/:seat/join", async (req) => {
    const u = await authUser(req);
    const p = parse(z.object({ id: z.string().uuid(), seat: z.coerce.number().int().min(0).max(9) }), req.params);
    await veh.joinSeat(ctx, await charOf(req, u), p.id, p.seat);
    return { ok: true };
  });
  app.get("/api/v1/seat", async (req) => {
    const u = await authUser(req);
    const s = await veh.seatOf(ctx, (await charOf(req, u)).id);
    if (!s) return { seat: null };
    const vt = vehicleTypeOf(s.vehicle.typeCode);
    return { seat: { seatIndex: s.seat.seatIndex, lead: s.seat.seatIndex === leadSeatIndex(vt), vehicle: s.vehicle, type: { code: vt.code, name: vt.name, aircraft: !!vt.aircraft } } };
  });
  app.get("/api/v1/stations", async (req) => {
    await authUser(req);
    return { stations: await ctx.db.select().from(stations).orderBy(stations.name) };
  });
  app.post("/api/v1/seat/leave", async (req) => {
    const u = await authUser(req);
    await veh.leaveSeat(ctx, await charOf(req, u));
    return { ok: true };
  });
  app.post("/api/v1/status", async (req) => {
    const u = await authUser(req);
    return veh.setStatus(ctx, await charOf(req, u), parse(statusSchema, req.body).status);
  });

  /* ----- Einsatz ----- */
  app.get("/api/v1/incident/current", async (req) => {
    const u = await authUser(req);
    return { current: await inc.incidentDetail(ctx, await charOf(req, u)) };
  });
  app.post("/api/v1/assignments/:id/accept", async (req) => {
    const u = await authUser(req);
    return inc.accept(ctx, await charOf(req, u), parse(idParam, req.params).id);
  });
  app.post("/api/v1/assignments/:id/decline", async (req) => {
    const u = await authUser(req);
    await inc.decline(ctx, await charOf(req, u), parse(idParam, req.params).id);
    return { ok: true };
  });
  app.post("/api/v1/assignments/:id/finish", async (req) => {
    const u = await authUser(req);
    return inc.finish(ctx, await charOf(req, u), parse(idParam, req.params).id, parse(reportSchema, req.body));
  });
  app.post("/api/v1/protocol", async (req, reply) => {
    const u = await authUser(req);
    return reply.code(201).send({ entry: await inc.addProtocol(ctx, await charOf(req, u), parse(protocolEntrySchema, req.body)) });
  });
  app.post("/api/v1/notes", async (req, reply) => {
    const u = await authUser(req);
    return reply.code(201).send({ note: await inc.addNote(ctx, await charOf(req, u), parse(noteSchema, req.body)) });
  });
  app.post("/api/v1/care-mode", async (req) => {
    const u = await authUser(req);
    const b = parse(z.object({ mode: z.enum(["self", "npc"]) }), req.body);
    return inc.setCareMode(ctx, await charOf(req, u), b.mode);
  });
  app.get("/api/v1/reports", async (req) => {
    const u = await authUser(req);
    return { reports: await inc.myReports(ctx, await charOf(req, u)) };
  });

  /* ----- Tickets ----- */
  app.post("/api/v1/tickets", async (req, reply) => {
    const u = await authUser(req);
    const b = parse(ticketSchema, req.body);
    const [t] = await ctx.db.insert(tickets).values({ userId: u.id, ...b }).returning();
    return reply.code(201).send({ ticket: t });
  });

  /* ----- Admin (vorläufig über ADMIN_USERNAMES) ----- */
  app.post("/api/v1/admin/characters/:id/level", async (req) => {
    const a = await admin(req);
    const b = parse(z.object({ level: z.number().int() }), req.body);
    return { character: await setLevel(ctx.db, parse(idParam, req.params).id, b.level, a.username, a.id) };
  });
  app.post("/api/v1/admin/characters/:id/trainings", async (req) => {
    const a = await admin(req);
    const b = parse(z.object({ training: z.enum(TRAINING_IDS) }), req.body);
    await grantTraining(ctx.db, parse(idParam, req.params).id, b.training, a.username, a.id);
    return { ok: true };
  });
  app.get("/api/v1/admin/tickets", async (req) => {
    await admin(req);
    return { tickets: await listTickets(ctx.db) };
  });
  app.post("/api/v1/admin/tickets/:id/status", async (req) => {
    const a = await admin(req);
    const b = parse(z.object({ status: z.enum(["offen", "beantwortet", "erledigt"]) }), req.body);
    return { ticket: await setTicketStatus(ctx.db, parse(idParam, req.params).id, b.status, a) };
  });
  app.post("/api/v1/admin/users/:id/delete", async (req) => {
    const a = await admin(req);
    await anonymiseAndDeleteUser(ctx.db, parse(idParam, req.params).id, a);
    return { ok: true };
  });
  app.get("/api/v1/admin/audit", async (req) => {
    await admin(req);
    return { entries: await ctx.db.select().from(auditLog).orderBy(auditLog.id).limit(200) };
  });

  /* ----- Live ----- */
  app.get("/api/v1/ws", { websocket: true }, async (socket, req) => {
    const u = await resolveSession(ctx.db, extractToken(req.headers, (req.cookies as Record<string, string | undefined>)[COOKIE]));
    if (!u) { socket.close(4401, "unauthorized"); return; }
    const off = ctx.hub.subscribe(u.id, (e) => socket.send(JSON.stringify(e)));
    socket.send(JSON.stringify({ type: "hello", data: { username: u.username } }));
    socket.on("close", off);
  });

  void audit;
  return app;
}
