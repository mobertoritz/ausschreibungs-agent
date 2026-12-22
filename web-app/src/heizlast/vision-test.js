// Vergleicht eine KI-Erfassung (Claude-Form) mit wahrheit.json
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-zäöüß]/g, "");
const nah = (a, b, tol) => a != null && b != null && Math.abs(a - b) <= tol;

export function bewerten(erf, wahrheit) {
  const ki = (erf.geschosse || []).flatMap((g) => (g.raeume || []).map((r) => ({ ...r, hoehe: r.hoehe ?? g.raumhoehe })));
  const z = { raeume_soll: wahrheit.raeume.length, raeume_gefunden: 0, raeume_ki: ki.length,
    flaeche_ok: 0, masse_ok: 0, hoehe_ok: 0, aussen_soll: 0, aussen_ok: 0,
    fenster_soll: 0, fenster_ok: 0, fenster_ki: 0, details: [] };
  for (const w of wahrheit.raeume) {
    const r = ki.find((k) => norm(k.name) === norm(w.name)) || ki.find((k) => norm(k.name).includes(norm(w.name).slice(0, 4)));
    z.aussen_soll += w.aussen.length;
    z.fenster_soll += w.fenster.length + w.tueren.length;
    if (!r) { z.details.push(`${w.name}: fehlt`); continue; }
    z.raeume_gefunden++;
    if (nah(r.flaeche_plan, w.flaeche, 0.05)) z.flaeche_ok++; else z.details.push(`${w.name}: Fläche ${r.flaeche_plan} statt ${w.flaeche}`);
    const lb = [r.laenge, r.breite].sort((a, b) => a - b), sl = [w.laenge, w.breite].sort((a, b) => a - b);
    if (nah(lb[0], sl[0], 0.02) && nah(lb[1], sl[1], 0.02)) z.masse_ok++; else z.details.push(`${w.name}: Maße ${r.laenge}×${r.breite} statt ${w.laenge}×${w.breite}`);
    if (nah(r.hoehe, wahrheit.raumhoehe, 0.01)) z.hoehe_ok++;
    const richt = (r.aussenwaende || []).map((a) => a.richtung);
    for (const a of w.aussen) if (richt.includes(a)) z.aussen_ok++;
    const extra = richt.filter((a) => !w.aussen.includes(a));
    if (extra.length || w.aussen.some((a) => !richt.includes(a))) z.details.push(`${w.name}: Außenwände ${richt.join(",") || "-"} statt ${w.aussen.join(",")}`);
    const kiOeff = (r.aussenwaende || []).flatMap((a) => [...(a.fenster || []), ...(a.tueren || [])].map((f) => ({ ...f, richtung: a.richtung })));
    z.fenster_ki += kiOeff.length;
    for (const f of [...w.fenster, ...w.tueren]) {
      const t = kiOeff.find((k) => nah(k.breite, f.breite, 0.006) && nah(k.hoehe, f.hoehe, 0.006));
      if (t) z.fenster_ok++; else z.details.push(`${w.name}: Öffnung ${f.breite}/${f.hoehe} (${f.richtung}) nicht richtig`);
    }
  }
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  z.kurz = `Räume ${z.raeume_gefunden}/${z.raeume_soll} (KI: ${z.raeume_ki}) · Flächen ${z.flaeche_ok}/${z.raeume_soll} · Maße ${z.masse_ok}/${z.raeume_soll} · Höhe ${z.hoehe_ok}/${z.raeume_soll} · Außenwände ${z.aussen_ok}/${z.aussen_soll} · Fenster/Türen ${z.fenster_ok}/${z.fenster_soll} (KI: ${z.fenster_ki})`;
  z.gesamt = pct(z.raeume_gefunden + z.flaeche_ok + z.masse_ok + z.aussen_ok + z.fenster_ok, z.raeume_soll * 3 + z.aussen_soll + z.fenster_soll);
  return z;
}
