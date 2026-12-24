import maplibregl from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFail, api, openLive } from "./api";
import type { Char, Current, SeatInfo, StationRow } from "./types";

const STATUS: [number, string][] = [[1, "1 Frei Funk"], [2, "2 Wache"], [3, "3 Anfahrt"], [4, "4 Ankunft"], [5, "5 Sprechwunsch"], [6, "6 Nicht bereit"], [7, "7 Patient"], [8, "8 Ziel"], [0, "0 Notruf"]];
const KINDS = ["massnahme", "vitalwerte", "diagnose", "medikation", "transport", "lage", "personen", "bewusstsein"];

function MapView({ seat, current, stations }: { seat: SeatInfo; current: Current | null; stations: StationRow[] }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);

  useEffect(() => {
    if (!el.current) return;
    map.current = new maplibregl.Map({
      container: el.current,
      center: [seat.vehicle.lng, seat.vehicle.lat],
      zoom: 12,
      style: { version: 8, sources: { osm: { type: "raster", tileSize: 256, tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], attribution: "© OpenStreetMap-Mitwirkende" } }, layers: [{ id: "osm", type: "raster", source: "osm" }] }
    });
    return () => { map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    markers.current.forEach((x) => x.remove());
    markers.current = [];
    const dot = (color: string, size = 14, title = "") => { const d = document.createElement("div"); d.title = title; d.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 0 10px ${color}`; return d; };
    for (const s of stations) markers.current.push(new maplibregl.Marker({ element: dot("#64748b", 9, s.name) }).setLngLat([s.lng, s.lat]).addTo(m));
    markers.current.push(new maplibregl.Marker({ element: dot("#38bdf8", 18, seat.vehicle.callsign) }).setLngLat([seat.vehicle.lng, seat.vehicle.lat]).addTo(m));
    if (current) markers.current.push(new maplibregl.Marker({ element: dot("#f87171", 18, current.incident.address) }).setLngLat([current.incident.lng, current.incident.lat]).addTo(m));
  }, [seat.vehicle.lat, seat.vehicle.lng, seat.vehicle.callsign, current?.incident.id, stations]);

  // Karte nachführen: bei neuem Einsatz beide Punkte zeigen, danach nur, wenn ein Punkt aus dem Bild läuft.
  const shown = useRef<string | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const vehicle: [number, number] = [seat.vehicle.lng, seat.vehicle.lat];
    const target: [number, number] | null = current ? [current.incident.lng, current.incident.lat] : null;
    const id = current?.incident.id ?? null;
    const visible = m.getBounds().contains(vehicle);
    if (id === shown.current && visible) return;
    shown.current = id;
    if (target) m.fitBounds(new maplibregl.LngLatBounds(vehicle, vehicle).extend(target), { padding: 60, maxZoom: 14 });
    else m.easeTo({ center: vehicle });
  }, [seat.vehicle.lat, seat.vehicle.lng, current?.incident.id]);

  return <div className="map" ref={el} />;
}

export function Cockpit({ char }: { char: Char }) {
  const [seat, setSeat] = useState<SeatInfo | null | undefined>(undefined);
  const [current, setCurrent] = useState<Current | null>(null);
  const [stations, setStations] = useState<StationRow[]>([]);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"lage" | "behandlung" | "notizen">("lage");
  const [kind, setKind] = useState(KINDS[0]!);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [noteCat, setNoteCat] = useState("info");
  const [lage, setLage] = useState("");
  const [result, setResult] = useState<"success" | "failure">("success");

  const refresh = useCallback(async () => {
    try {
      const s = await api<{ seat: SeatInfo | null }>("GET", "/seat");
      setSeat(s.seat);
      if (s.seat) setCurrent((await api<{ current: Current | null }>("GET", "/incident/current")).current);
      else setCurrent(null);
    } catch { /* nächster Versuch */ }
  }, []);

  useEffect(() => {
    void refresh();
    api<{ stations: StationRow[] }>("GET", "/stations").then((r) => setStations(r.stations)).catch(() => {});
    const t = setInterval(refresh, 2000);
    const off = openLive(() => void refresh());
    return () => { clearInterval(t); off(); };
  }, [refresh]);

  const act = async (fn: () => Promise<unknown>) => {
    setErr("");
    try { await fn(); await refresh(); } catch (e) { setErr(e instanceof ApiFail ? e.message : "Fehler"); }
  };

  if (seat === undefined) return <p className="mute">Lade …</p>;
  if (!seat) return <p className="mute">Du sitzt in keinem Fahrzeug. Wähle eins unter „Fahrzeuge“.</p>;

  const a = current?.assignment;
  const offered = a?.state === "offered";
  const accepted = a?.state === "accepted";
  const v = seat.vehicle;

  return (
    <div className="grid" style={{ gridTemplateColumns: "minmax(0,1.3fr) minmax(0,1fr)" }}>
      <div>
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span><strong>{v.callsign}</strong> <span className="tag">{seat.type.name}</span> {seat.lead ? <span className="tag">Fahrzeugführer</span> : <span className="tag">Besatzung</span>}</span>
            <span className="tag">Status {v.status}</span>
          </div>
          <div className="status" style={{ marginTop: ".6rem" }}>
            {STATUS.map(([code, label]) => <button key={code} className={v.status === code ? "on" : ""} onClick={() => act(() => api("POST", "/status", { status: code }))}>{label}</button>)}
          </div>
          {!seat.lead && <p className="mute">Nur der Fahrzeugführer setzt den Status und entscheidet über Einsätze.</p>}
          <button className="ghost" style={{ marginTop: ".6rem" }} onClick={() => act(() => api("POST", "/seat/leave"))}>Aussteigen</button>
        </div>
        <MapView seat={seat} current={current} stations={stations} />
      </div>

      <div>
        {err && <div className="err">{err}</div>}
        {!current && <div className="card"><h3>Kein Einsatz</h3><p className="mute">Der Disponent meldet sich, sobald etwas anliegt. Halte Status 1 oder 2.</p></div>}
        {current && (
          <div className={`card ${offered ? "offer" : ""}`}>
            <div className="row" style={{ justifyContent: "space-between" }}><h3>{current.incident.keyword}</h3><span className="tag">{current.incident.urgency}</span></div>
            <div className="mute">{current.incident.number} · {current.incident.address}, {current.incident.district}</div>
            {offered && seat.lead && <div className="row" style={{ marginTop: ".6rem" }}><button className="good" onClick={() => act(() => api("POST", `/assignments/${a!.id}/accept`))}>Annehmen</button><button className="danger" onClick={() => act(() => api("POST", `/assignments/${a!.id}/decline`))}>Ablehnen</button></div>}
            {offered && !seat.lead && <p className="mute">Der Fahrzeugführer entscheidet.</p>}
            {accepted && (
              <>
                <div className="tabs" style={{ marginTop: ".6rem" }}>
                  {(["lage", "behandlung", "notizen"] as const).map((t) => <button key={t} className={tab === t ? "on" : "ghost"} onClick={() => setTab(t)}>{t}</button>)}
                </div>
                {tab === "lage" && (
                  <div>
                    <p>{current.incident.reportText}</p>
                    {current.incident.hazard && <p className="err">Gefahr: {current.incident.hazard}</p>}
                    <ul>{current.incident.hints.map((h, i) => <li key={i}>{h}</li>)}</ul>
                    {current.incident.patient?.summary && <p className="mute">Patient: {current.incident.patient.summary}</p>}
                  </div>
                )}
                {tab === "behandlung" && (
                  <div>
                    <div className="row">
                      <span className="tag">{a!.careMode === "npc" ? "NPC behandelt" : "Du behandelst"}</span>
                      <button className="ghost" onClick={() => act(() => api("POST", "/care-mode", { mode: a!.careMode === "npc" ? "self" : "npc" }))}>{a!.careMode === "npc" ? "Selbst übernehmen" : "NPC machen lassen"}</button>
                    </div>
                    <div className="row" style={{ margin: ".6rem 0" }}>
                      <select value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select>
                      <input placeholder="z. B. Sauerstoff 6 l/min" value={text} onChange={(e) => setText(e.target.value)} />
                      <button disabled={!text || a!.careMode === "npc"} onClick={() => act(async () => { await api("POST", "/protocol", { kind, data: { text } }); setText(""); })}>Eintragen</button>
                    </div>
                    <div className="log">{current.protocol.map((p) => <div key={p.id}><span className="tag">{p.by === "npc" ? "NPC" : "Du"}</span> {p.kind}: {String(p.data.text ?? p.data.name ?? JSON.stringify(p.data))}</div>)}</div>
                  </div>
                )}
                {tab === "notizen" && (
                  <div>
                    <div className="row"><select value={noteCat} onChange={(e) => setNoteCat(e.target.value)}>{["info", "gefahr", "nachforderung", "uebergabe"].map((k) => <option key={k}>{k}</option>)}</select><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Notiz" /><button disabled={!note} onClick={() => act(async () => { await api("POST", "/notes", { category: noteCat, text: note }); setNote(""); })}>Speichern</button></div>
                    <div className="log">{current.notes.map((n) => <div key={n.id}><span className="tag">{n.category}</span> {n.text}</div>)}</div>
                  </div>
                )}
                {seat.lead && (
                  <div style={{ marginTop: ".8rem", borderTop: "1px solid var(--line)", paddingTop: ".6rem" }}>
                    <h3>Einsatzbericht</h3>
                    <div className="grid">
                      <input placeholder="Lage / Ergebnis in einem Satz" value={lage} onChange={(e) => setLage(e.target.value)} />
                      <select value={result} onChange={(e) => setResult(e.target.value as "success" | "failure")}><option value="success">Erfolgreich</option><option value="failure">Nicht erfolgreich</option></select>
                      <button className="good" disabled={!lage} onClick={() => act(async () => { await api("POST", `/assignments/${a!.id}/finish`, { lage, result, remark: "" }); setLage(""); })}>Abschließen</button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
