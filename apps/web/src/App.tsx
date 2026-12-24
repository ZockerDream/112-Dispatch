import { useCallback, useEffect, useState } from "react";
import { ApiFail, api, openLive, session } from "./api";
import { Cockpit } from "./Cockpit";
import { Admin } from "./Admin";
import type { Char, Me, VehicleRow } from "./types";

type View = "cockpit" | "vehicles" | "chars" | "reports" | "support" | "admin";

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>("chars");
  const [chars, setChars] = useState<Char[]>([]);

  const load = useCallback(async () => {
    try {
      const m = await api<{ user: Me }>("GET", "/me");
      setMe(m.user);
      const c = await api<{ characters: Char[] }>("GET", "/characters");
      setChars(c.characters);
      if (session.char && !c.characters.some((x) => x.id === session.char)) session.char = null;
    } catch {
      setMe(null);
    } finally {
      setReady(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (!ready) return <div className="wrap mute">Lade …</div>;
  if (!me) return <Login onDone={load} />;
  const active = chars.find((c) => c.id === session.char) ?? null;

  const logout = async () => { await api("POST", "/auth/logout").catch(() => {}); session.token = null; session.char = null; setMe(null); };
  const nav: [View, string][] = [["chars", "Charaktere"], ["vehicles", "Fahrzeuge"], ["cockpit", "Cockpit"], ["reports", "Berichte"], ["support", "Support"], ...(me.admin ? [["admin", "Admin"] as [View, string]] : [])];

  return (
    <>
      <div className="top">
        <strong>112-Dispatch</strong>
        <nav>{nav.map(([v, l]) => <button key={v} className={view === v ? "" : "ghost"} onClick={() => setView(v)}>{l}</button>)}</nav>
        <span className="row"><span className="mute">{me.username}{active ? ` · ${active.name}` : ""}</span><button className="ghost" onClick={logout}>Abmelden</button></span>
      </div>
      <div className="wrap">
        {view === "chars" && <Chars chars={chars} reload={load} onPick={(id) => { session.char = id; setView("vehicles"); void load(); }} />}
        {view === "vehicles" && (active ? <Vehicles char={active} onJoined={() => setView("cockpit")} /> : <p className="mute">Wähle zuerst einen Charakter.</p>)}
        {view === "cockpit" && (active ? <Cockpit char={active} /> : <p className="mute">Wähle zuerst einen Charakter.</p>)}
        {view === "reports" && <Reports />}
        {view === "support" && <Support />}
        {view === "admin" && me.admin && <Admin />}
      </div>
    </>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setU] = useState("");
  const [password, setP] = useState("");
  const [email, setE] = useState("");
  const [err, setErr] = useState("");
  const go = async () => {
    setErr("");
    try {
      const r = await api<{ token: string }>("POST", mode === "login" ? "/auth/login" : "/auth/register", { username, password, ...(mode === "register" && email ? { email } : {}) });
      session.token = r.token;
      onDone();
    } catch (e) { setErr(e instanceof ApiFail ? e.message : "Nicht erreichbar."); }
  };
  return (
    <div className="wrap" style={{ maxWidth: 420, paddingTop: "12vh" }}>
      <div className="card">
        <h1>112-Dispatch</h1>
        <p className="mute">Simulierte Notrufe für Osnabrück.</p>
        <div className="grid">
          <input placeholder="Benutzername" value={username} onChange={(e) => setU(e.target.value)} />
          <input placeholder="Passwort" type="password" value={password} onChange={(e) => setP(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} />
          {mode === "register" && <input placeholder="E-Mail (optional)" value={email} onChange={(e) => setE(e.target.value)} />}
          <button onClick={go}>{mode === "login" ? "Anmelden" : "Konto anlegen"}</button>
          <button className="ghost" onClick={() => setMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "Neues Konto" : "Ich habe schon ein Konto"}</button>
        </div>
        {err && <div className="err">{err}</div>}
      </div>
    </div>
  );
}

function Chars({ chars, reload, onPick }: { chars: Char[]; reload: () => void; onPick: (id: string) => void }) {
  const [name, setName] = useState("");
  const [faction, setFaction] = useState("rd");
  const [mode, setMode] = useState("solo");
  const [err, setErr] = useState("");
  const create = async () => {
    setErr("");
    try { await api("POST", "/characters", { name, role: "einsatzkraft", faction, mode }); setName(""); reload(); }
    catch (e) { setErr(e instanceof ApiFail ? e.message : "Fehler"); }
  };
  return (
    <div className="grid g2">
      <div className="card">
        <h2>Deine Charaktere ({chars.length}/3)</h2>
        {chars.length === 0 && <p className="mute">Noch keiner angelegt.</p>}
        {chars.map((c) => (
          <div key={c.id} className="row" style={{ justifyContent: "space-between", marginBottom: ".5rem" }}>
            <span><strong>{c.name}</strong> <span className={`tag ${c.faction ?? ""}`}>{c.faction ?? "Disponent"}</span> <span className="mute">{c.rank ?? ""} · {c.trainings.join(", ") || "keine Schulungen"}</span></span>
            <button onClick={() => onPick(c.id)}>Wählen</button>
          </div>
        ))}
      </div>
      <div className="card">
        <h2>Neue Einsatzkraft</h2>
        <div className="grid">
          <input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <select value={faction} onChange={(e) => setFaction(e.target.value)}><option value="rd">Rettungsdienst</option><option value="fw">Feuerwehr</option><option value="pol">Polizei</option></select>
          <select value={mode} onChange={(e) => setMode(e.target.value)}><option value="solo">Einzelspieler</option><option value="echtzeit">Echtzeit</option></select>
          <button onClick={create} disabled={name.length < 2}>Anlegen</button>
        </div>
        <p className="mute">Den Disponenten gibt es erst später. Rang und Schulungen vergibt vorläufig ein Admin.</p>
        {err && <div className="err">{err}</div>}
      </div>
    </div>
  );
}

function Vehicles({ char, onJoined }: { char: Char; onJoined: () => void }) {
  const [list, setList] = useState<VehicleRow[]>([]);
  const [err, setErr] = useState("");
  const load = useCallback(async () => setList((await api<{ vehicles: VehicleRow[] }>("GET", "/vehicles")).vehicles), []);
  useEffect(() => { void load(); }, [load]);
  const join = async (v: string, seat: number) => {
    setErr("");
    try { await api("POST", `/vehicles/${v}/seats/${seat}/join`); onJoined(); }
    catch (e) { setErr(e instanceof ApiFail ? e.message : "Fehler"); void load(); }
  };
  return (
    <div>
      <h2>Fahrzeug wählen</h2>
      {err && <div className="err">{err}</div>}
      <div className="grid g2">
        {list.filter((v) => v.type.faction === char.faction).map((v) => (
          <div key={v.id} className="card">
            <strong>{v.callsign}</strong> <span className="tag">{v.type.name}</span> <span className="tag">Status {v.status}</span>
            {v.seats.map((s) => (
              <div key={s.index} className="row" style={{ justifyContent: "space-between", marginTop: ".4rem" }}>
                <span>{s.lead ? "★ " : ""}{s.role} · <span className="mute">{s.occupant.type === "player" ? `Spieler ${s.occupant.name}` : `NPC ${s.occupant.name}`}</span></span>
                <button disabled={s.occupant.type === "player"} onClick={() => join(v.id, s.index)}>Einsteigen</button>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Reports() {
  const [rows, setRows] = useState<{ id: string; createdAt: string; result: string; fields: { keyword?: string; address?: string; lage?: string } }[]>([]);
  useEffect(() => { api<{ reports: typeof rows }>("GET", "/reports").then((r) => setRows(r.reports)).catch(() => {}); }, []);
  return (
    <div className="card">
      <h2>Einsatzberichte</h2>
      {rows.length === 0 ? <p className="mute">Noch keine Berichte.</p> : (
        <table><tbody>{rows.map((r) => <tr key={r.id}><td>{new Date(r.createdAt).toLocaleString("de-DE")}</td><td>{r.fields.keyword}</td><td>{r.fields.address}</td><td>{r.fields.lage}</td><td>{r.result === "success" ? "Erfolg" : "Misserfolg"}</td></tr>)}</tbody></table>
      )}
    </div>
  );
}

function Support() {
  const [category, setCategory] = useState("support");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [msg, setMsg] = useState("");
  const send = async () => {
    try { await api("POST", "/tickets", { category, subject, message }); setMsg("Ticket gesendet."); setSubject(""); setMessage(""); }
    catch (e) { setMsg(e instanceof ApiFail ? e.message : "Fehler"); }
  };
  return (
    <div className="card" style={{ maxWidth: 560 }}>
      <h2>Support und Löschwunsch</h2>
      <div className="grid">
        <select value={category} onChange={(e) => setCategory(e.target.value)}><option value="support">Frage</option><option value="fehler">Fehler melden</option><option value="datenschutz">Konto löschen</option></select>
        <input placeholder="Betreff" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <textarea rows={5} placeholder="Nachricht" value={message} onChange={(e) => setMessage(e.target.value)} />
        <button onClick={send} disabled={subject.length < 3 || !message}>Senden</button>
        {msg && <div className="mute">{msg}</div>}
      </div>
    </div>
  );
}

export { openLive };
