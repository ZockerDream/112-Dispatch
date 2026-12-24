import { useEffect, useState } from "react";
import { ApiFail, api } from "./api";

interface Ticket { id: string; category: string; subject: string; message: string; status: string; userId: string | null }

export function Admin() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [audit, setAudit] = useState<{ id: number; at: string; actorLabel: string; action: string }[]>([]);
  const [charId, setCharId] = useState("");
  const [level, setLevel] = useState(3);
  const [training, setTraining] = useState("fahrzeugfuehrer");
  const [msg, setMsg] = useState("");
  const load = async () => {
    setTickets((await api<{ tickets: Ticket[] }>("GET", "/admin/tickets")).tickets);
    setAudit((await api<{ entries: typeof audit }>("GET", "/admin/audit")).entries.slice(-30).reverse());
  };
  useEffect(() => { void load(); }, []);
  const run = async (fn: () => Promise<unknown>) => { setMsg(""); try { await fn(); setMsg("Erledigt."); await load(); } catch (e) { setMsg(e instanceof ApiFail ? e.message : "Fehler"); } };
  return (
    <div className="grid g2">
      <div className="card">
        <h2>Charakter bearbeiten</h2>
        <div className="grid">
          <input placeholder="Charakter-ID" value={charId} onChange={(e) => setCharId(e.target.value)} />
          <div className="row"><input type="number" min={1} max={7} value={level} onChange={(e) => setLevel(Number(e.target.value))} style={{ width: 80 }} /><button onClick={() => run(() => api("POST", `/admin/characters/${charId}/level`, { level }))}>Rang setzen</button></div>
          <div className="row">
            <select value={training} onChange={(e) => setTraining(e.target.value)}>{["fahrzeugfuehrer", "einsatzleiter", "luftrettung", "pilot", "sek", "k9", "atemschutz"].map((t) => <option key={t}>{t}</option>)}</select>
            <button onClick={() => run(() => api("POST", `/admin/characters/${charId}/trainings`, { training }))}>Schulung vergeben</button>
          </div>
          {msg && <div className="mute">{msg}</div>}
        </div>
      </div>
      <div className="card">
        <h2>Tickets</h2>
        {tickets.length === 0 && <p className="mute">Keine Tickets.</p>}
        {tickets.map((t) => (
          <div key={t.id} style={{ marginBottom: ".7rem" }}>
            <strong>{t.subject}</strong> <span className="tag">{t.category}</span> <span className="tag">{t.status}</span>
            <div className="mute">{t.message}</div>
            <div className="row">
              <button className="ghost" onClick={() => run(() => api("POST", `/admin/tickets/${t.id}/status`, { status: "erledigt" }))}>Erledigt</button>
              {t.category === "datenschutz" && t.userId && <button className="danger" onClick={() => confirm("Konto wirklich löschen? Berichte bleiben anonymisiert.") && run(() => api("POST", `/admin/users/${t.userId}/delete`))}>Konto löschen</button>}
            </div>
          </div>
        ))}
      </div>
      <div className="card" style={{ gridColumn: "1 / -1" }}>
        <h2>Audit-Log (letzte 30)</h2>
        <table><tbody>{audit.map((a) => <tr key={a.id}><td>{new Date(a.at).toLocaleString("de-DE")}</td><td>{a.actorLabel}</td><td>{a.action}</td></tr>)}</tbody></table>
      </div>
    </div>
  );
}
