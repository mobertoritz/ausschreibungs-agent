// =====================================================================
//  TGA-CAD – Leitungen in 3D verlegen (Rechenkern, ohne Oberfläche)
//
//  Den Weg im Grundriss sucht routing.js, die Höhen vergibt hoehen.js, geprüft wird mit pruefen-3d.js.
//  Hier steht nur der Ablauf: welche Höhenlage, welche Reihenfolge, was tun, wenn es nicht passt.
//    verlegen3d(p, opt)      wie verlegen(): { neu, entfernt, geaendert, fehler, hinweise, bilanz } + { lagen, pruefung }
//    vorschlaege3d(p, opt)   mehrere Lösungen je Gewerk zum Durchschalten
//    hoehenNeu(p, opt)       vorhandene automatische Leitungen behalten ihren Weg, nur die Höhen werden neu geordnet
// =====================================================================
import { GEWERKE, MEDIEN, durchGeraete, geschoss as geschossVon, geschosseSortiert, rund } from "./modell.js";
import { REIHENFOLGE, anwenden, festText, istAuto, medienMitBedarf, pufferDazu, regelnAus, seitenRichten, verlegen, vonHandGeaendert, wohnungen } from "./routing.js";
import { LAGEN, bauAus, hoehenVergeben, lagenVon, radius } from "./hoehen.js";
import { autoBeschriften } from "./bearbeiten.js";
import { pruefen3d } from "./pruefen-3d.js";
import { daemmungVon } from "./daemmung.js";
import { einbauen, istKeller } from "./einbau.js";
import { aufwand, umstand, verlegeGuete } from "./verlege-guete.js";
import { praxisPruefen, praxisZahl } from "./praxis-pruefen.js";

const TG = ["abwasser", "trinkwasser", "heizung"], klon = (x) => JSON.parse(JSON.stringify(x));
const menge = (l) => l.reduce((s, m) => s + (m.stellen ? m.stellen.length : 1), 0); // Mängel zählen, zusammengefasste Meldungen mit allen Stellen
const umZeit = (bis) => Date.now() > (bis ?? Infinity);
const weitenFuer = (opt, gid) => (opt.weiten && (opt.weiten[gid] || opt.weiten)) || {};
const komma = (x) => String(rund(x, 1)).replace(".", ",");
// Kanalanschluss ohne eingetragene Höhe liegt auf Straßenniveau: Tiefe aus den Einstellungen
const kanalOhneHoehe = (e) => e.typ === "gegenstand" && (e.art === "kanal" || e.art === "kanal_rw") && e.z == null;

// Mögliche Lagen, beste zuerst
function lagenFuer(medium, R, L, keller) {
  if (medium === "lu") return ["decke"];
  if (R.lage !== "auto") return [R.lage];
  if (MEDIEN[medium].gewerk !== "abwasser") return keller ? ["decke", "auto"] : ["auto"]; // im Keller laufen Wasser und Heizung üblicherweise sichtbar unter der Decke
  return L.unten ? ["darunter"] : R.deckendurchbruch ? ["auto", "darunter"] : ["auto"];
}

// opt wie bei verlegen(), dazu geschosse: [Ids] statt geschoss (mehrere oder ganzes Haus),
//   plaene: { Geschoss-Id: plan } Wunschwege je Geschoss (plan wie bei verlegen(), dazu lage),
//   weiten: { Medium: Nennweite } oder { Geschoss-Id: { Medium: Nennweite } } schon bekannte Nennweiten, damit gleiche Leitungen weit genug auseinander liegen,
//   dick: Kreuzungen meiden, an denen zwei Rohre in voller Weite nicht in den Fußboden passen,
//   bis: Zeitpunkt (Date.now()), ab dem nichts Neues mehr probiert wird; das Beste bis dahin gilt,
//   ersetzen: true entfernt auch von Hand gezeichnete Leitungen der gewählten Medien. Ändert p nicht.
const BODENREGELN = ["boden-wand", "boden-trasse", "tuer-laibung", "gleiche-parallel"]; // Praxisregeln, die ein neuer Weg nicht öfter verletzen soll
// Das Abwasser wird zuerst verlegt und lässt sich später kaum noch kreuzen. Deshalb vorher grob schauen, wo Wasser und Heizung von sich aus laufen
// würden: Das Abwasser macht einen kleinen Umweg, wenn es ihnen damit den Weg frei hält. Liefert Leitungen, die nie gezeichnet werden.
export function vorahnung(p, opt) {
  if (opt.nur && new Set(opt.nur).size) return [];
  const druck = (m) => MEDIEN[m].gewerk !== "abwasser", regeln = opt.regeln || regelnAus(p.einstellungen && p.einstellungen.routing), aus = [];
  for (const gid of opt.geschosse) {
    const da = new Set(p.elemente.filter((e) => e.typ === "leitung" && e.geschoss === gid).map((e) => e.medium)), alle = medienMitBedarf(p, gid);
    if (!(opt.medien || alle).some((m) => alle.includes(m) && !druck(m))) continue;
    const q = { ...p, elemente: p.elemente.filter((e) => !(e.typ === "leitung" && e.geschoss === gid && !druck(e.medium))) }, medien = alle.filter((m) => druck(m) && !da.has(m)); if (!medien.length) continue;
    aus.push(...verlegen(klon(q), { geschoss: gid, medien, regeln, lauf: "vor", schnell: true }).neu);
  }
  return aus;
}
export function verlegen3d(p, opt) {
  if (opt.medien && opt.medien.includes("tww") && !opt.medien.includes("twz") && p.elemente.some((e) => e.medium === "twz" && istAuto(e) && (opt.geschosse || [opt.geschoss]).includes(e.geschoss))) opt = { ...opt, medien: [...opt.medien, "twz"] };
  const e3 = p.einstellungen && p.einstellungen.routing, regeln = opt.regeln || regelnAus(e3), bau = opt.bau || bauAus(e3);
  const gids = geschosseSortiert(p).map((g) => g.id).filter((id) => (opt.geschosse || [opt.geschoss]).includes(id)).reverse(); // von oben nach unten: was unter der Decke hängt, liegt vor den Leitungen darunter
  if (!gids.length) throw new Error("Geschoss nicht gefunden.");
  const erg = { neu: [], entfernt: [], geaendert: [], fehler: [], hinweise: [], bilanz: {}, lagen: {}, pruefung: null }, lauf = opt.lauf || "r" + Date.now().toString(36), mitNur = opt.nur && new Set(opt.nur).size; let nur = mitNur ? [...opt.nur] : null;
  const ohneHeizung = new Set(); // Geschosse, auf denen für den Pufferspeicher kein Platz ist: lieber nicht verbinden als falsch
  const viele = p.geschosse.length > 1, vor = (gid) => (viele ? geschossVon(p, gid).name + ": " : ""), medien = (gid) => REIHENFOLGE.filter((m) => (opt.medien || medienMitBedarf(p, gid)).includes(m) && !(ohneHeizung.has(gid) && MEDIEN[m].gewerk === "heizung"));
  const abstandStrang = (e, m) => radius(e.medium, e.dn, daemmungVon(regeln, e.medium, e.dn, "schacht")) + radius(m, MEDIEN[m].gewerk === "abwasser" ? 50 : MEDIEN[m].dn, daemmungVon(regeln, m, MEDIEN[m].dn, "boden")) + bau.luft;
  // Weg im Grundriss für ein Medium; enge = Stellen, an denen vorher der Platz nicht reichte
  const weg2d = (q, gid, m, lage, L, drunter, plan, enge, dn = weitenFuer(opt, gid)[m], vergleich = null, dick = opt.dick, vor3 = geist) => {
    const gw = MEDIEN[m].gewerk, R = regeln[gw], hoch = lage === "vorwand" || lage === "decke" || (lage === "darunter" && !L.unten);
    const r = { ...regeln, [gw]: { ...R, ...(hoch && R.tueren === "gern" ? { tueren: lage === "vorwand" ? "nie" : "wand" } : {}) } };
    const e = verlegen(q, { geschoss: gid, medien: [m], modus: opt.modus, regeln: r, nur, plan: plan && Object.keys(plan).length ? { [m]: plan } : {}, lauf, alles: false, ziele: opt.ziele, boden: lage === "boden" || lage === "auto", abstandStrang, enge, geist: vor3, wandpreis: opt.wandpreis, weiten: { ...weitenFuer(opt, gid), ...(dn ? { [m]: dn } : {}) }, dnKreuz: dick ? dn : undefined, vergleich,
      ...(lage === "vorwand" ? { nurWand: bau.vorwandtiefe } : {}), ...(lage === "darunter" ? (drunter ? { waendeVon: drunter.id } : { unterPlatte: true }) : {}) });
    return { ...e, neu: e.neu.map((x) => ({ ...x, auto: { ...x.auto, lage } })) };
  };
  let arbeit = klon(p);
  for (const e of arbeit.elemente) if (kanalOhneHoehe(e) && gids.includes(e.geschoss)) { e.z = -bau.kanal; erg.geaendert.push({ id: e.id, z: e.z }); }
  for (const gid of gids) erg.geaendert.push(...seitenRichten(arbeit, gid));
  for (const gid of gids) if (medien(gid).some((m) => MEDIEN[m].gewerk === "heizung")) { const r = pufferDazu(arbeit, gid, opt, erg); if (!r) ohneHeizung.add(gid); else if (r.id && nur) nur = [...nur, r.id]; }
  // Alte Leitungen zuerst überall heraus, sonst weichen die oberen Geschosse Leitungen aus, die es gleich nicht mehr gibt
  if (!nur) {
    const weg = (e) => !e.fest && e.typ === "leitung" && gids.includes(e.geschoss) && ((opt.medien || REIHENFOLGE).includes(e.medium) || (opt.ersetzen && e.medium === "mw" && (opt.medien || ["sw"]).includes("sw"))) && (opt.ersetzen || (istAuto(e) && (opt.alles || !vonHandGeaendert(e))));
    let hand = 0; const fest = arbeit.elemente.filter((e) => e.fest && e.typ === "leitung" && gids.includes(e.geschoss) && (opt.medien || REIHENFOLGE).includes(e.medium)).length;
    if (fest) erg.hinweise.push({ text: festText(fest) });
    for (const e of arbeit.elemente) if (weg(e)) erg.entfernt.push(e.id); else if (!e.fest && vonHandGeaendert(e) && gids.includes(e.geschoss) && (opt.medien || REIHENFOLGE).includes(e.medium)) hand++;
    if (hand) erg.hinweise.push({ text: hand === 1 ? "Eine von Hand geänderte Leitung bleibt so stehen." : `${hand} von Hand geänderte Leitungen bleiben so stehen.` });
    const w = new Set(erg.entfernt);
    // In der Leitung sitzende Armaturen bleiben stehen, darauf wird hingewiesen
    arbeit.elemente = arbeit.elemente.filter((e) => !w.has(e.id));
  }
  for (const gid of gids) erg.geaendert.push(...einbauen(arbeit, gid));
  const geist = opt.geist || vorahnung(arbeit, { ...opt, geschosse: gids, regeln }), bilanzen = {};
  for (const gid of gids) {
    const L = lagenVon(arbeit, gid, bau), sort = geschosseSortiert(p), drunter = sort[sort.findIndex((g) => g.id === gid) - 1];
    for (const m of medien(gid)) {
      const gw = MEDIEN[m].gewerk, R = regeln[gw], plan = ((opt.plaene || {})[gid] || opt.plan || {})[m] || {};
      const R2 = plan.lage && LAGEN[plan.lage] ? { ...R, lage: plan.lage } : R;
      let best = null;
      for (const lage of lagenFuer(m, R2, L, istKeller(p, gid))) {
        if (lage === "darunter" && !L.unten && !R.deckendurchbruch) { best = { fehler: [{ medium: m, text: `${MEDIEN[m].name}: Unter der Decke darunter geht nur, wenn die Decke außerhalb des Schachts durchbohrt werden darf. Erlaube das in den Einstellungen oder wähle eine andere Höhenlage.` }], hinweise: [], neu: [], bilanz: null, punkte: Infinity }; break; }
        const versuch = (vor3) => { const e = weg2d(arbeit, gid, m, lage, L, drunter, plan, undefined, undefined, null, opt.dick, vor3); return [e, hoehenVergeben({ ...arbeit, elemente: [...arbeit.elemente, ...e.neu] }, { geschoss: gid, medium: m, ids: e.neu.map((x) => x.id), lage, regeln, bau })]; };
        let [e, neu] = versuch(geist);
        if (gw === "abwasser" && !opt.geist && geist.some((x) => x.geschoss === gid)) { // den anderen den Weg frei halten lohnt nicht, wenn es falsche Abzweige oder Bögen kostet („Ganzes Haus“ gibt die Vorahnung selbst mit und wägt das beim Vergleichen ab)
          const wert = (l) => { const a = praxisZahl(praxisPruefen({ ...arbeit, elemente: [...arbeit.elemente, ...l], einstellungen: { ...p.einstellungen, routing: { ...regeln, bau } } }, { geschosse: [gid], regeln: ["abwasser-abzweig", "abwasser-bogen"] })); return { a, k: a * 2 + verlegeGuete({ elemente: [...l, ...geist] }, gid).abwasser * 0.8 }; }, n = wert(neu);
          if (n.a) { const [e0, neu0] = versuch([]), n0 = wert(neu0); if (e0.fehler.length <= e.fehler.length && n0.k < n.k) [e, neu] = [e0, neu0]; }
        }
        const pr = neu.length ? pruefen3d({ ...arbeit, elemente: [...arbeit.elemente, ...neu], einstellungen: { ...p.einstellungen, routing: { ...regeln, bau } } }, { geschosse: [gid], nur: neu.map((x) => x.id) }) : { meldungen: [] };
        const mangel = pr.meldungen.filter((x) => x.stufe === "fehler").length, punkte = e.fehler.reduce((s, f) => s + (f.els ? f.els.length : 1), 0) * 100 + mangel;
        if (!best || punkte < best.punkte) best = { ...e, neu, lage, punkte };
        if (!punkte) break;
      }
      if (!best) continue;
      arbeit = { ...arbeit, elemente: [...arbeit.elemente, ...best.neu] };
      erg.neu.push(...best.neu);
      for (const f of best.fehler) erg.fehler.push({ ...f, geschoss: gid, text: vor(gid) + f.text });
      for (const h of best.hinweise) erg.hinweise.push({ ...h, geschoss: gid, text: vor(gid) + h.text });
      if (best.lage && best.neu.length) (erg.lagen[gid] || (erg.lagen[gid] = {}))[m] = best.lage;
      const b = best.bilanz && best.bilanz[m];
      if (b) (bilanzen[gid] || (bilanzen[gid] = {}))[m] = b;
    }
    if (!nur) reihum(gid, L, drunter);
  }
  // Wer zuerst verlegt wird, weiß nichts von den anderen und liegt ihnen später im Weg. Deshalb sucht jede Druckleitung ihren Weg
  // noch einmal, jetzt mit allen anderen vor Augen, bis sich nichts mehr verbessert. Das spart Kreuzungen und Bögen.
  function reihum(gid, L, drunter) {
    const lagen = erg.lagen[gid] || {}, alle = medien(gid).filter((m) => MEDIEN[m].gewerk !== "abwasser" && lagen[m] && arbeit.elemente.some((e) => e.typ === "leitung" && e.geschoss === gid && e.medium !== m)), eigene = (q, m) => q.elemente.filter((e) => e.typ === "leitung" && e.geschoss === gid && e.medium === m && !da.has(e.id));
    const da = new Set(p.elemente.map((e) => e.id)), plan = (m) => ((opt.plaene || {})[gid] || opt.plan || {})[m] || {}; if (alle.length < 1 || arbeit.elemente.some((e) => e.typ === "leitung" && e.geschoss === gid && alle.includes(e.medium) && da.has(e.id))) return; // von Hand Gezeichnetes bleibt, dann auch der Rest
    // Ein kürzerer Weg, der gegen eine Praxisregel verstößt (zu nah an Wand oder Laibung, Streifen zu breit), ist keiner
    const bau2 = (x) => praxisZahl(praxisPruefen({ ...x, elemente: x.elemente.filter((e) => e.typ !== "leitung" || !e.auto || !["decke", "darunter"].includes(e.auto.lage)) /* neue Wege haben hier noch keine Höhe */, einstellungen: { ...p.einstellungen, routing: { ...regeln, bau } } }, { geschosse: [gid], regeln: BODENREGELN }));
    if (alle.length === 1 && alle[0] !== "hvl") return; // hat eben schon mit allen anderen vor Augen gesucht, der Vorlauf richtet sich jetzt erst nach dem Rücklauf
    const geprueft = new Map(); let stand = 0; // seit dem letzten Versuch einer Leitung unverändert: dasselbe käme wieder heraus
    let q = arbeit, neuBilanz = {}, geaendert = false, verstoss = bau2(q);
    for (let runde = 0; runde < 3 && !umZeit(opt.bis); runde++) {
      let besser = false;
      for (const m of alle) {
        const mit = m === "tww" && alle.includes("twz") ? [m, "twz"] : [m], alt = mit.flatMap((n) => eigene(q, n)); if (!eigene(q, m).length || geprueft.get(m) === stand) continue; geprueft.set(m, stand); // die Zirkulation mündet ins Warmwasser und zieht mit um
        const ohne = { ...q, elemente: q.elemente.filter((e) => !alt.includes(e)) }; let x = ohne, E = [];
        for (const n of mit) { const e = weg2d(x, gid, n, lagen[n], L, drunter, plan(n), undefined, undefined, alt); E.push(e); x = { ...x, elemente: [...x.elemente, ...e.neu] }; }
        if (mit.length > 1 && !umZeit(opt.bis)) { // Liegt die Zirkulation woanders, darf auch das Warmwasser zu ihr kommen
          const g = verlegeGuete(x, gid).zirkulation, wege = x.elemente.filter((e) => e.typ === "leitung" && e.geschoss === gid && e.medium === "twz").map((e) => e.punkte);
          if (g.laenge - g.davon > 1) { const e = weg2d(ohne, gid, m, lagen[m], L, drunter, { paar: true, wege }), y = { ...ohne, elemente: [...ohne.elemente, ...e.neu] }, z = weg2d(y, gid, "twz", lagen.twz, L, drunter, plan("twz")); y.elemente = [...y.elemente, ...z.neu]; if (!e.fehler.length && !z.fehler.length && aufwand(y, gid) < aufwand(x, gid)) { x = y; E = [e, z]; } }
        }
        const preis = mit.length > 1 || E[0].geteilt ? { neu: aufwand(x, gid), alt: aufwand(q, gid) } : E[0].preis;
        if (E.some((e) => e.fehler.length) || !preis || !(preis.neu < preis.alt - 0.05)) continue;
        const v = bau2(x); if (v > verstoss) continue;
        q = x; verstoss = v; mit.forEach((n, i) => { if (E[i].bilanz[n]) neuBilanz[n] = E[i].bilanz[n]; }); besser = geaendert = true; stand++;
      }
      if (!besser) break;
    }
    if (!geaendert) return;
    // Höhen für die neuen Wege, der Reihe nach wie beim ersten Mal
    const warten = Object.fromEntries(alle.map((m) => [m, eigene(q, m)])), weg = new Set(Object.values(warten).flat().map((e) => e.id)); q = { ...q, elemente: q.elemente.filter((e) => !weg.has(e.id)) };
    for (const m of alle) q = { ...q, elemente: [...q.elemente, ...hoehenVergeben({ ...q, elemente: [...q.elemente, ...warten[m]] }, { geschoss: gid, medium: m, ids: warten[m].map((e) => e.id), lage: lagen[m], regeln, bau })] };
    arbeit = q; Object.assign(bilanzen[gid], neuBilanz);
    erg.neu = q.elemente.filter((e) => e.typ === "leitung" && !da.has(e.id));
  }
  // Reicht der Platz trotz aller Reihenfolgen nicht, sucht eine der beteiligten Druckleitungen einen anderen Weg um die enge Stelle
  function ausweichen(q) {
    for (const gid of gids) {
      const L = lagenVon(q, gid, bau), sort = geschosseSortiert(p), drunter = sort[sort.findIndex((g) => g.id === gid) - 1], enge = [];
      const maengel = (x) => pruefen3d({ ...x, einstellungen: einst }, { geschosse: [gid] }).meldungen.filter((m) => m.stufe === "fehler" && m.els.some((i) => neue.has(i)));
      let f = maengel(q);
      for (let runde = 0; f.length && runde < 3 && !umZeit(opt.bis); runde++) {
        enge.push(...f.flatMap((m) => m.stellen || (m.p ? [m.p] : [])).map((s) => ({ p: s, r: 0.12 + 0.08 * runde })));
        const nachId = new Map(q.elemente.map((e) => [e.id, e])), wer = [...new Set(f.flatMap((m) => m.els).filter((i) => neue.has(i)).map((i) => nachId.get(i).medium))].filter((m) => MEDIEN[m].gewerk !== "abwasser" && medien(gid).includes(m));
        let besser = null;
        // Vor- und Rücklauf suchen zusammen, damit sie nebeneinander bleiben, sonst erst jede Beteiligte allein. Ab der zweiten Runde gilt die
        // größte Nennweite auch an Kreuzungen: Wo sich zwei dicke Rohre im Fußboden nicht kreuzen können, geht der neue Weg außen herum.
        const alle = medien(gid), weit = (m) => Math.max(weitenFuer(opt, gid)[m] || 0, ...q.elemente.filter((e) => neue.has(e.id) && e.geschoss === gid && e.medium === m).map((e) => e.dn)) || undefined;
        const paare = [["hvl", "hrl"], ["hrl", "hvl"], ["tww", "twk"], ["twk", "tww"]].filter((l) => l.every((m) => alle.includes(m)) && l.some((m) => wer.includes(m)));
        for (const satz of [...paare.filter((l) => l.includes("hvl")), ...wer.map((m) => [m]), ...paare.filter((l) => !l.includes("hvl"))]) {
          if (umZeit(opt.bis)) return besser ? besser.x : q;
          const lageVon = (m) => ((erg.lagen[gid] || {})[m]) || "auto", dazu = satz.flatMap((m) => (m === "tww" && alle.includes("twz") ? ["tww", "twz"] : [m])); // die Zirkulation hängt am Warmwasser
          const alte = q.elemente.filter((e) => neue.has(e.id) && e.geschoss === gid && dazu.includes(e.medium)).map((e) => e.id); let x = { ...q, elemente: q.elemente.filter((e) => !alte.includes(e.id)) }, bil = {}, fehlt = 0;
          for (const n of dazu) {
            const lage = lageVon(n), e = weg2d(x, gid, n, lage, L, drunter, ((opt.plaene || {})[gid] || opt.plan || {})[n] || {}, enge, weit(n), null, runde > 0 || opt.dick); fehlt += e.fehler.length; if (e.bilanz[n]) bil[n] = e.bilanz[n];
            x = { ...x, elemente: [...x.elemente, ...hoehenVergeben({ ...x, elemente: [...x.elemente, ...e.neu] }, { geschoss: gid, medium: n, ids: e.neu.map((y) => y.id), lage, regeln, bau })] };
          }
          if (fehlt > erg.fehler.filter((y) => y.geschoss === gid && dazu.includes(y.medium)).length) continue;
          const da = new Set(q.elemente.map((e) => e.id)), eigene = new Set([...neue, ...x.elemente.filter((e) => !da.has(e.id)).map((e) => e.id)]);
          x = ordnen(x, [gid], eigene, regeln, bau, false, opt.bis); for (const e of x.elemente) if (!da.has(e.id)) neue.add(e.id);
          const g = maengel(x); const u = umstand(x, gid, dazu); if (menge(g) < menge(besser ? besser.g : f) || (besser && menge(g) === menge(besser.g) && u < besser.u)) besser = { x, g, bil, u }; if (!g.length) break;
        }
        if (besser) { q = besser.x; f = besser.g; Object.assign(bilanzen[gid] || (bilanzen[gid] = {}), besser.bil); }
      }
    }
    return q;
  }
  // Zweite Runde: Jede Druckleitung kennt jetzt alle anderen und sucht ihre Höhe noch einmal
  const neue = new Set(erg.neu.map((e) => e.id));
  const alt = new Map(p.elemente.map((e) => [e.id, e])), einst = { ...p.einstellungen, routing: { ...regeln, bau } }, vorher = new Set(arbeit.elemente.filter((e) => !neue.has(e.id)).map((e) => e.id));
  const fehlt = (q) => pruefen3d({ ...q, einstellungen: einst }, { geschosse: gids }).meldungen.filter((m) => m.stufe === "fehler" && m.els.some((i) => !vorher.has(i))).length;
  arbeit = ordnen(arbeit, gids, neue, regeln, bau, false, opt.bis);
  // Klappt es so nicht, dürfen auch die schon früher in 3D verlegten Leitungen ihre Höhe ändern (nicht ihren Weg)
  const mit = arbeit.elemente.filter((e) => istAuto(e) && !e.fest && e.auto.dreid && !vonHandGeaendert(e) && gids.includes(e.geschoss)).map((e) => e.id);
  if (mit.length > neue.size && neue.size && fehlt(arbeit)) {
    const zwei = ordnen(arbeit, gids, new Set(mit), regeln, bau, true, opt.bis);
    if (fehlt(zwei) < fehlt(arbeit)) arbeit = zwei;
  }
  if (!nur) arbeit = ausweichen(arbeit);
  erg.neu = arbeit.elemente.filter((e) => e.typ === "leitung" && (!alt.has(e.id) || (vorher.has(e.id) && JSON.stringify(alt.get(e.id).punkte) !== JSON.stringify(e.punkte))));
  for (const e of erg.neu) if (alt.has(e.id)) erg.entfernt.push(e.id); // gleiche Id, neue Höhe
  { const da = new Set(arbeit.elemente.map((e) => e.id)); for (const id of vorher) if (!da.has(id)) erg.entfernt.push(id); } // beim Höhenordnen durch ein neues Stück ersetzt, sonst läge es doppelt da
  for (const b of Object.values(bilanzen)) for (const [m, x] of Object.entries(b)) { const s = erg.bilanz[m] || (erg.bilanz[m] = { angeschlossen: 0, schon: 0, laenge: 0, boegen: 0, neu: 0 }); for (const k of Object.keys(s)) s[k] = rund(s[k] + (x[k] || 0), 2); }
  for (const m of Object.keys(erg.bilanz)) erg.bilanz[m].laenge = rund(erg.neu.filter((e) => e.medium === m && !alt.has(e.id)).reduce((s, e) => s + laenge3(e), 0), 2);
  erg.pruefung = pruefen3d({ ...arbeit, einstellungen: { ...p.einstellungen, routing: { ...regeln, bau } } }, { geschosse: gids, praxis: true });
  return erg;
}
// Größte Nennweite je Medium in einem Geschoss
const weitenIn = (q, gid) => { const w = {}; for (const e of q.elemente) if (e.typ === "leitung" && e.geschoss === gid) for (const dn of [e.dn, ...(e.abschnitte || []).map((a) => a.dn)]) w[e.medium] = Math.max(w[e.medium] || 0, dn); return w; };
// Welche Nennweiten werden die Leitungen brauchen? Einmal schnell verlegen, rechnen lassen, die größten je Geschoss merken. Damit liegen sie
// gleich weit genug auseinander und müssen nach dem Berechnen nicht noch einmal umziehen. rechnen(q) trägt die Nennweiten in q ein.
export async function weitenSchaetzen(p, opt, rechnen, verlege = async (x, o) => verlegen3d(x, o)) {
  const q = klon(p), aus = {}; anwenden3d(q, await verlege(q, { ...opt, bis: 0 })); rechnen(q);
  for (const e of q.elemente) if (e.typ === "leitung" && MEDIEN[e.medium].gewerk !== "abwasser") { const w = aus[e.geschoss] || (aus[e.geschoss] = {}); for (const dn of [e.dn, ...(e.abschnitte || []).map((a) => a.dn)]) w[e.medium] = Math.max(w[e.medium] || 0, dn); }
  return aus;
}
// Unterschied zweier Stände als ein Ergebnis zum Übernehmen, nach mehreren Schritten hintereinander
export function unterschied3d(vorher, nachher) {
  const l = (p) => new Map(p.elemente.filter((e) => e.typ === "leitung").map((e) => [e.id, e])), a = l(vorher), b = l(nachher), z = new Map(vorher.elemente.map((e) => [e.id, e.z])), seite = new Map(vorher.elemente.map((e) => [e.id, !!e.spiegel]));
  const wie = (e) => (e.einbau || "") + (e.vorwand || ""), bau = new Map(vorher.elemente.map((e) => [e.id, wie(e)]));
  const gleich = (i) => a.has(i) && b.has(i) && JSON.stringify(a.get(i)) === JSON.stringify(b.get(i));
  return { neu: [...b.values()].filter((e) => !gleich(e.id)), entfernt: [...a.keys()].filter((i) => !gleich(i)),
    geaendert: nachher.elemente.filter((e) => kanalOhneHoehe({ ...e, z: null }) && e.z !== z.get(e.id)).map((e) => ({ id: e.id, z: e.z }))
      .concat(nachher.elemente.filter((e) => e.typ === "gegenstand" && seite.has(e.id) && seite.get(e.id) !== !!e.spiegel).map((e) => ({ id: e.id, spiegel: !!e.spiegel })))
      .concat(nachher.elemente.filter((e) => e.typ === "gegenstand" && bau.has(e.id) && bau.get(e.id) !== wie(e)).map((e) => ({ id: e.id, einbau: e.einbau || null, vorwand: e.vorwand || null }))) };
}
// Ergebnis ins Projekt übernehmen. Beschriftungen ersetzter Leitungen verschwinden mit ihnen, dafür werden die neuen beschriftet.
export function anwenden3d(p, erg) {
  const bleibt = new Set(erg.neu.map((e) => e.id)), weg = new Set(erg.entfernt.filter((i) => !bleibt.has(i))), texte = p.elemente.filter((e) => e.typ === "text" && weg.has(e.bezug));
  anwenden(p, erg);
  if (texte.length) {
    p.elemente = p.elemente.filter((e) => !texte.includes(e));
    for (const gid of new Set(texte.map((e) => e.geschoss))) autoBeschriften(p, gid, { ids: erg.neu.filter((e) => e.geschoss === gid).map((e) => e.id), hoehe: texte[0].hoehe });
  }
  return p;
}
const laenge3 = (e) => e.punkte.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - e.punkte[i][0], q[1] - e.punkte[i][1], q[2] - e.punkte[i][2]), 0);

// Höhen aufeinander abstimmen. Bleiben Mängel, kommen die Druckleitungen in anderer Reihenfolge noch einmal dran:
// Wer zuerst liegt, bekommt den besten Platz, der Rest muss ausweichen. Die beste Lösung gewinnt.
const FOLGEN = [null, ["twk", "tww", "twz", "hvl", "hrl"], ["hvl", "hrl", "tww", "twk", "twz"], ["hrl", "hvl", "twk", "tww", "twz"], ["tww", "hvl", "hrl", "twk", "twz"], ["tww", "twz", "hrl", "hvl", "twk"], ["twk", "hrl", "hvl", "tww", "twz"]];
function ordnen(p, gids, ids, regeln, bau, alle = false, bis = Infinity) {
  if (gids.length > 1) { // Geschoss für Geschoss, von oben nach unten: nur wo es klemmt, wird weiter probiert
    const eigene = new Set(ids), da = new Set(p.elemente.map((e) => e.id)); let q = p;
    for (const gid of gids) { q = ordnen(q, [gid], eigene, regeln, bau, alle, bis); for (const e of q.elemente) if (!da.has(e.id)) eigene.add(e.id); }
    return q;
  }
  const akt = new Set(ids), einst = { ...p.einstellungen, routing: { ...regeln, bau } };
  const fehler = (q) => pruefen3d({ ...q, einstellungen: einst }, { geschosse: gids }).meldungen.filter((m) => m.stufe === "fehler" && m.els.some((i) => akt.has(i)));
  const legen = (q, gid, m) => {
    const l = q.elemente.filter((e) => akt.has(e.id) && e.geschoss === gid && e.medium === m); if (!l.length) return q;
    const neu = hoehenVergeben(q, { geschoss: gid, medium: m, ids: l.map((e) => e.id), lage: l[0].auto.lage || "auto", regeln, bau }), weg = new Set(l.map((e) => e.id));
    for (const e of neu) akt.add(e.id);
    const r = { ...q, elemente: [...q.elemente.filter((e) => !weg.has(e.id)), ...neu] };
    return m === "tww" ? legen(r, gid, "twz") : r; // die Zirkulation hängt an der Warmwasserleitung und zieht mit
  };
  const druck = (m) => MEDIEN[m].gewerk !== "abwasser" || m === "lu", stoert = (e, x) => !(akt.has(x.id) && druck(x.medium) && e.has(x.medium) && x.geschoss === e.gid);
  let q = p, best = null;
  if (alle) for (const gid of gids) for (const m of REIHENFOLGE.filter((x) => !druck(x))) q = legen(q, gid, m);
  for (const folge of alle ? FOLGEN.slice(1) : FOLGEN) {
    let x = q;
    if (folge) for (const gid of gids) {
      const spaeter = new Set(folge); spaeter.gid = gid; const wartet = x.elemente.filter((e) => e.typ === "leitung" && !stoert(spaeter, e)); // die noch nicht gelegten zählen nicht als Hindernis
      x = { ...x, elemente: x.elemente.filter((e) => !wartet.includes(e)) };
      for (const m of folge) x = legen({ ...x, elemente: [...x.elemente, ...wartet.filter((e) => e.medium === m)] }, gid, m);
    }
    let f = fehler(x);
    for (let runde = 0; f.length && runde < 2; runde++) {
      const b = new Set(f.flatMap((m) => m.els)), y0 = x; let y = x;
      for (const gid of gids) for (const m of [...REIHENFOLGE].reverse()) if (druck(m) && y0.elemente.some((e) => b.has(e.id) && e.medium === m && e.geschoss === gid)) y = legen(y, gid, m);
      const g = fehler(y); if (g.length >= f.length) break;
      x = y; f = g;
    }
    if (!best || f.length < best.f) best = { x, f: f.length };
    if (!best.f || umZeit(bis)) break;
  }
  // Rest: jede beteiligte Druckleitung einzeln noch einmal, alle anderen bleiben liegen. Oft reicht es, wenn genau eine ausweicht
  for (let weiter = best.f > 0; weiter;) {
    const f = fehler(best.x), b = new Set(f.flatMap((m) => m.els)); weiter = false;
    for (const gid of gids) for (const m of REIHENFOLGE) if (!weiter && druck(m) && best.x.elemente.some((e) => b.has(e.id) && akt.has(e.id) && e.medium === m && e.geschoss === gid)) { const y = legen(best.x, gid, m), n = menge(fehler(y)); if (n < menge(f)) { best = { x: y, f: n }; weiter = n > 0; if (!n) return y; } }
  }
  return best.x;
}

// Höhen wie beim ersten Verlegen aufbauen: Geschoss für Geschoss von oben nach unten, je Geschoss erst das Abwasser, dann die
// Druckleitungen. Was noch nicht an der Reihe war, zählt nicht als Hindernis. Sonst weicht das Abwasser Leitungen im Geschoss
// darunter aus, die gleich selbst eine neue Höhe bekommen, und der neue Absturz trifft sie dann doch.
function vonVorn(p, gids, ids, regeln, bau, bis) {
  const eigene = new Set(ids), da = new Set(p.elemente.map((e) => e.id)), warten = p.elemente.filter((e) => eigene.has(e.id));
  let q = { ...p, elemente: p.elemente.filter((e) => !eigene.has(e.id)) };
  const merken = () => { for (const e of q.elemente) if (!da.has(e.id)) eigene.add(e.id); };
  for (const gid of gids) {
    const hier = warten.filter((e) => e.geschoss === gid), ab = hier.filter((e) => MEDIEN[e.medium].gewerk === "abwasser" && e.medium !== "lu");
    for (const m of REIHENFOLGE) {
      const l = ab.filter((e) => e.medium === m); if (!l.length) continue;
      const neu = hoehenVergeben({ ...q, elemente: [...q.elemente, ...l] }, { geschoss: gid, medium: m, ids: l.map((e) => e.id), lage: l[0].auto.lage || "auto", regeln, bau });
      q = { ...q, elemente: [...q.elemente, ...neu] };
    }
    merken();
    q = ordnen({ ...q, elemente: [...q.elemente, ...hier.filter((e) => !ab.includes(e))] }, [gid], eigene, regeln, bau, false, bis); merken();
  }
  return q;
}

// Wege behalten, nur Höhen neu vergeben, zum Beispiel nach dem Berechnen (andere Durchmesser) oder nach geänderten Maßen.
// Liefert erg wie verlegen3d; Leitungen behalten ihre Id.
export function hoehenNeu(p, opt = {}) {
  const e3 = p.einstellungen && p.einstellungen.routing, regeln = regelnAus(e3), bau = bauAus(e3), gids = geschosseSortiert(p).map((g) => g.id).filter((id) => !opt.geschosse || opt.geschosse.includes(id)).reverse();
  const q = klon(p), geaendert = []; for (const e of q.elemente) if (kanalOhneHoehe(e) && gids.includes(e.geschoss)) { e.z = -bau.kanal; geaendert.push({ id: e.id, z: e.z }); }
  const l = q.elemente.filter((e) => istAuto(e) && !e.fest && !vonHandGeaendert(e) && gids.includes(e.geschoss));
  for (const e of l) if (!e.auto.lage) { const L = lagenVon(q, e.geschoss, bau); e.auto = { ...e.auto, lage: lagenFuer(e.medium, regeln[MEDIEN[e.medium].gewerk], L, istKeller(q, e.geschoss))[0] }; }
  const ids = new Set(l.map((e) => e.id)), alt = new Set(p.elemente.map((e) => e.id)), schwer = (x) => menge(pruefen3d(x, { geschosse: gids }).meldungen.filter((m) => m.stufe === "fehler"));
  let r = ordnen(q, gids, ids, regeln, bau, true, opt.bis), offen = schwer(r);
  if (offen && !umZeit(opt.bis)) { const x = vonVorn(q, gids, ids, regeln, bau, opt.bis), n = schwer(x); if (n < offen) { r = x; offen = n; } }
  const neu = r.elemente.filter((e) => ids.has(e.id) || !alt.has(e.id));
  return { neu, entfernt: [...ids], geaendert, fehler: [], hinweise: [], bilanz: {}, lagen: {}, pruefung: pruefen3d(r, { geschosse: gids, praxis: true }) };
}

// Nach dem Berechnen sind Rohre oft dicker als beim Verlegen gedacht. Erst nur die Höhen neu ordnen; reicht das nicht, suchen
// die betroffenen Druckleitungen mit den berechneten Nennweiten einen neuen Weg. Übernommen wird das nur, wenn es weniger Mängel gibt.
// Nach `frist` Sekunden (45, damit es auch auf einem langsamen Laptop unter einer Minute bleibt) wird nichts Neues mehr begonnen, das Beste bis dahin gilt.
// `feinschliff` begrenzt nur das Glätten danach, in Sekunden.
// opt: { geschosse, frist, feinschliff, rechnen(q) = Nennweiten in q neu berechnen, melde(text), verlegen = wie verlegen3d, aber als Promise }. Liefert erg wie verlegen3d, dazu umwege: [{ geschoss, medien }] und zeitUm.
export async function platzSchaffen(p, opt = {}) {
  const bis = Date.now() + (opt.frist ?? 45) * 1000; let zeitUm = false;
  const verlege = opt.verlegen || (async (x, o) => verlegen3d(x, o)), melde = async (t) => { if (opt.melde) await opt.melde(t); };
  const gids = geschosseSortiert(p).map((g) => g.id).filter((id) => !opt.geschosse || opt.geschosse.includes(id)).reverse(), umwege = [];
  const maengel = (x, l = gids) => pruefen3d(x, { geschosse: l }).meldungen.filter((m) => m.stufe === "fehler");
  // Leitungen, die von einer Wohnung in die andere oder durchs Treppenhaus laufen: Davon darf es durch einen neuen Weg nicht mehr geben
  const fremd = (x, gid) => { const w = wohnungen(x, gid); return w ? x.elemente.filter((e) => e.typ === "leitung" && e.geschoss === gid && new Set(e.punkte.map((q) => w(q)).filter((n) => n != null)).size > 1).length : 0; };
  // Leitungen, die durch ein Gerät laufen: Auch davon darf es nicht mehr geben
  const quer = (x, gid) => durchGeraete(x, gid).length;
  // Was ein Geschoss an Aufwand macht, ein Verstoß gegen die Praxisregeln wiegt dabei fast wie ein Bogen
  const last = (x, gid, medien) => aufwand(x, gid, medien) + 0.7 * praxisZahl(praxisPruefen(x, { geschosse: [gid], regeln: BODENREGELN }));
  const teurer = (x, f) => Object.fromEntries(Object.entries(regelnAus(x.einstellungen && x.einstellungen.routing)).map(([g, r]) => [g, { ...r, bogen: r.bogen * f }]));
  const versuch = (q, tu) => { const x = klon(q); anwenden3d(x, tu(x)); return x; };
  // Feinschliff: Jede Druckleitung sucht allein noch einmal, jetzt mit den echten Nennweiten aller anderen. Übernommen wird nur, was ohne neue
  // Mängel kürzer ist oder weniger Bögen und Kreuzungen hat. Für Geschosse, in denen umgelegt wurde, mit opt.glaetten für alle
  async function glaetten(q) {
    const ende = Math.min(bis, Date.now() + (opt.feinschliff ?? Infinity) * 1000);
    // Erst jede Leitung in allen Geschossen, dann die hartnäckigen Stellen. Sonst verbraucht das oberste Geschoss die ganze Zeit
    for (const teil of ["einzeln", "rest"]) for (const gid of gids) if (opt.glaetten || umwege.some((u) => u.geschoss === gid)) {
      const frei = (m) => { const l = q.elemente.filter((e) => e.typ === "leitung" && e.geschoss === gid && e.medium === m); return l.length > 0 && l.every((e) => istAuto(e) && !e.fest && !vonHandGeaendert(e)); };
      // Ein Satz Leitungen sucht zusammen neu, wandpreis: wie teuer es ist, im Fußboden dicht an der Wand zu laufen. Liefert false, wenn die Zeit um ist
      const erfolglos = new Set(); // solange sich nichts geändert hat, käme bei demselben Versuch wieder dasselbe heraus
      const probiere = async (medien, wandpreis, bogen = 1, paarig = false) => {
        const was = [medien, wandpreis, bogen].join("|"); if (erfolglos.has(was)) return false;
        if (!umZeit(ende)) erfolglos.add(was);
        const x = klon(q), e = await verlege(x, { geschosse: [gid], medien, weiten: weitenIn(q, gid), wandpreis, bis: ende, ...(bogen === 1 ? {} : { regeln: teurer(q, bogen) }) }); if (e.fehler.length) return false;
        anwenden3d(x, e); if (opt.rechnen) opt.rechnen(x);
        if (menge(maengel(x)) > menge(maengel(q)) || fremd(x, gid) > fremd(q, gid) || quer(x, gid) > quer(q, gid) || last(x, gid) > last(q, gid) - 0.3 || (paarig && nebeneinander(x) < Math.min(0.9, nebeneinander(q)))) return false;
        q = x; erfolglos.clear(); return true;
      };
      const nebeneinander = (x) => { const g = verlegeGuete(x, gid).paar; return g.laenge ? g.davon / g.laenge : 1; };
      const mit = (m) => (m === "tww" && frei("twz") ? ["tww", "twz"] : [m]);
      for (let runde = 0, besser = teil === "einzeln"; besser && runde < 2; runde++) {
        besser = false;
        for (const m of REIHENFOLGE) {
          if (umZeit(ende)) return q;
          if (MEDIEN[m].gewerk === "abwasser" || !frei(m)) continue;
          await melde(`${geschossVon(p, gid).name}: Wege glätten …`);
          if (await probiere(mit(m))) besser = true;
        }
      }
      // Bleibt ein Treppenweg, liegt es oft daran, dass eine Leitung für ein paar Zentimeter Wandabstand ausweicht. Dann mit weniger Strenge versuchen
      // Dasselbe, wenn sich zwei Leitungen doppelt kreuzen oder eine Regel für den Fußboden verletzt ist
      for (let runde = 0; teil === "rest" && runde < 6; runde++) {
        const g = verlegeGuete(q, gid), von = new Map(q.elemente.map((e) => [e.id, e.medium])), t = new Set([...g.treppen.map((x) => x.medium), ...g.doppelte, ...praxisPruefen(q, { geschosse: [gid], regeln: BODENREGELN }).flatMap((x) => x.els.map((i) => von.get(i)))]), nurKalt = !t.size; if (g.kaltEng > 1) t.add("twk").add("tww"); if (!t.size) break;
        const saetze = [...["tww", "twk", "twz"].filter((m) => t.has(m)).map(mit), ["tww", "twz", "twk"], ...(t.has("hvl") || t.has("hrl") ? [["hrl"], ["hvl"], ["hvl", "hrl"]] : []), ...(nurKalt ? [] : [["hvl", "hrl", "tww", "twz", "twk"]])] /* was schnell gerechnet ist, zuerst */.map((l) => l.filter(frei)).filter((l) => l.length);
        let besser = false;
        for (const l of saetze) for (const [preis, bogen] of [[3], [undefined, 2], [5], []]) { if (umZeit(ende)) return q; if (!besser && (preis || bogen || l.length > 1)) { await melde(`${geschossVon(p, gid).name}: Treppenwege auflösen …`); besser = await probiere(l, preis, bogen); } }
        if (!besser) break;
      }
      // Zum Schluss die Kreuzungen: Jede Leitung und jedes Gewerk sucht mit anderen Vorlieben noch einmal, solange der Aufwand sinkt
      for (let runde = 0, besser = teil === "rest"; besser && runde < 3; runde++) {
        const g = verlegeGuete(q, gid); besser = false; if (g.kreuzungen.length + g.abwasser < 6 && g.kaltEng < 0.4) break;
        for (const l of [["twk"], mit("tww"), ["hrl"], ["hvl"], ["hvl", "hrl"], ["tww", "twz", "twk"], ["hvl", "hrl", "tww", "twz", "twk"]].map((x) => x.filter(frei)).filter((x) => x.length)) for (const [preis, bogen] of [[3], [undefined, 2], [1], [undefined, 0.6]]) {
          if (umZeit(ende)) return q; await melde(`${geschossVon(p, gid).name}: Kreuzungen verringern …`); if (await probiere(l, preis, bogen, true)) besser = true;
        }
      }
    }
    return q;
  }
  // Erst nur die Höhen: Geschoss für Geschoss, wo es klemmt, damit ein sauberes Geschoss bleibt, wie es ist. Bleibt etwas übrig, alle zusammen.
  // Jeder dieser Schritte bekommt nur einen kleinen Teil der Zeit, den Rest brauchen die neuen Wege
  const nurHoehen = (x, l) => { const y = versuch(x, (z) => hoehenNeu(z, { geschosse: l, bis: Math.min(bis, Date.now() + (opt.frist ?? 45) * 150) })); return menge(maengel(y)) < menge(maengel(x)) ? y : x; };
  let q = klon(p); for (const gid of gids) if (maengel(q, [gid]).length) q = nurHoehen(q, [gid]);
  if (maengel(q).length && gids.length > 1 && !umZeit(bis)) q = nurHoehen(q, gids);
  const offen = (x) => maengel(q, [x]).length > 0;
  // Versuche von einem Stand z aus, beste zuerst: [{ y, n: Mängel, u: Aufwand, medien }]. art „klein“: Vor- und Rücklauf
  // zusammen und einzelne Leitungen, „groß“: ganze Gewerke und alles, „alles“: beides, „weiter“: einzelne Leitungen nach einem Zwischenstand, zuerst der Partner der eben verlegten (zuletzt)
  const versuche = async (z, gid, dick, art, zuletzt = []) => {
    const f = maengel(z, [gid]), nachId = new Map(z.elemente.map((e) => [e.id, e])), hier = z.elemente.filter((e) => e.typ === "leitung" && e.geschoss === gid), selbst = (m) => hier.some((e) => e.medium === m && istAuto(e) && !e.fest && !vonHandGeaendert(e)), aus = [];
    const wer = new Set(f.flatMap((m) => m.els).map((i) => (nachId.get(i) || {}).medium).filter((m) => m && MEDIEN[m].gewerk !== "abwasser")); if (!wer.size) return aus;
    const partner = (m) => MEDIEN[m].gewerk === "heizung" ? ["hvl", "hrl"] : [m], dabei = (x, m) => x.els.some((i) => partner(m).includes((nachId.get(i) || {}).medium));
    const allein = [...new Set([...wer].flatMap(partner))].filter((m) => f.every((x) => dabei(x, m))).map((m) => [m]); // eine einzelne kann nur helfen, wenn sie oder ihr Partner an jeder Stelle beteiligt ist
    const gewerke = new Set([...wer].map((m) => MEDIEN[m].gewerk)), druck = REIHENFOLGE.filter((m) => MEDIEN[m].gewerk !== "abwasser"), paar = gewerke.has("heizung") ? [["hvl", "hrl"]] : [];
    const auswahl = (art === "weiter" ? [...allein.filter(([m]) => !zuletzt.includes(m) && zuletzt.some((x) => partner(x).includes(m))), ...allein, ...paar] : art === "klein" ? [...paar, ...allein] : [...(art === "groß" ? [] : paar.length ? paar : allein), [...wer], REIHENFOLGE.filter((m) => gewerke.has(MEDIEN[m].gewerk)), druck, ...(art === "groß" ? [] : allein)]).map((l) => l.filter(selbst)).filter((l, i, a) => l.length && a.findIndex((x) => [...x].sort().join() === [...l].sort().join()) === i);
    const weiten = weitenIn(z, gid);
    for (const medien of auswahl) { // ein kleiner Versuch bekommt höchstens ein Drittel der Zeit
      const best = aus[0];
      if (best && !best.n && (art !== "alles" || best.medien.length < 3 || gids.some((x) => x !== gid && offen(x)) /* erst soll es überall passen */ || bis - Date.now() < (opt.frist ?? 45) * 330)) break; // alles neu verlegt: Bei genug Zeit noch sehen, ob eine einzelne Leitung mit weniger Umwegen reicht
      if (umZeit(bis)) { zeitUm = true; break; }
      const x = klon(z), e = await verlege(x, { geschosse: [gid], medien, weiten, bis: medien.length > 2 ? bis : Math.min(bis, Date.now() + (opt.frist ?? 45) * 330), dick }); if (e.fehler.length) continue;
      anwenden3d(x, e); if (opt.rechnen) opt.rechnen(x); let y = x;
      if (maengel(y).length) { y = versuch(x, (z) => hoehenNeu(z, { geschosse: [gid], bis })); if (menge(maengel(y)) > menge(maengel(x))) y = x; }
      if (fremd(y, gid) > fremd(q, gid) || quer(y, gid) > quer(q, gid)) continue;
      aus.push({ y, n: menge(maengel(y)), u: last(y, gid, druck), medien }); aus.sort((a, b) => a.n - b.n || a.u - b.u);
    }
    return aus;
  };
  for (const gid of gids) for (let runde = 0; runde < 3; runde++) {
    const vorher = menge(maengel(q)); if (!maengel(q, [gid]).length) break;
    if (umZeit(bis)) { zeitUm = true; break; }
    await melde(`${geschossVon(p, gid).name}: Suche neue Wege um enge Stellen …`);
    // Bei einer einzigen engen Stelle reicht oft eine Leitung. Bei mehreren gelingt es eher, alle Druckleitungen neu zu legen, als viele kleine Versuche
    const eine = menge(maengel(q, [gid])) === 1; let l = await versuche(q, gid, runde > 0, eine ? "klein" : "alles"), best = l[0];
    // Oft ist die alte enge Stelle weg und dafür woanders eine neue. Von dort aus weitersuchen, übernommen wird erst, was wirklich besser ist
    const dazu = (neu) => { l = [...l, ...neu].sort((a, b) => a.n - b.n || a.u - b.u); best = l[0]; }, bild = (x) => maengel(x).map((m) => m.text).sort().join("|"), gesehen = new Set([bild(q)]);
    for (let i = 0; i < 4 && best && best.n >= vorher && bis - Date.now() > (opt.frist ?? 45) * 200; i++) {
      const z = l.find((x) => !gesehen.has(bild(x.y))); if (!z) break; gesehen.add(bild(z.y));
      dazu((await versuche(z.y, gid, true, "weiter", z.medien)).map((x) => ({ ...x, medien: [...new Set([...z.medien, ...x.medien])] })));
    }
    if (eine && (!best || best.n)) dazu(await versuche(q, gid, runde > 0, "groß")); // alle Druckleitungen neu
    if (!best || best.n >= vorher) break;
    q = best.y; umwege.push({ geschoss: gid, medien: best.medien });
  }
  if (!zeitUm) q = await glaetten(q);
  return { ...unterschied3d(p, q), fehler: [], hinweise: [], bilanz: {}, lagen: {}, umwege, zeitUm, pruefung: pruefen3d(q, { geschosse: gids, praxis: true }) };
}

// --- Mehrere Lösungen zum Durchschalten ----------------------------------------------------------
const VARIANTEN = {
  abwasser: [["auto", "Von selbst"], ["darunter", "Unter der Decke darunter"], ["vorwand", "In der Vorwand"], ["boden", "Im Fußboden"]],
  trinkwasser: [["auto", "Fußboden und Vorwand"], ["decke", "Unter der Decke"], ["vorwand", "Nur in der Vorwand"], ["boden", "Nur im Fußboden"]],
  heizung: [["auto", "Fußboden und Vorwand"], ["decke", "Unter der Decke"], ["boden", "Nur im Fußboden"]],
};
// Liste je Gewerk: { abwasser: [{ id, name, text, kennwerte: { laenge, boegen, durchbrueche, kreuzungen, maengel }, erg }], … }, beste zuerst.
// Die Gewerke bauen aufeinander auf: Trinkwasser rechnet mit der besten Lösung fürs Abwasser, Heizung mit beiden. Wählt der Nutzer
// eine andere, die Funktion für das nächste Gewerk auf dem neuen Stand aufrufen (fuer: Gewerk). Gleiche Lösungen erscheinen nur einmal.
export function vorschlaege3d(p, opt) {
  const regeln = opt.regeln || regelnAus(p.einstellungen && p.einstellungen.routing), aus = {}, gids = opt.geschosse || [opt.geschoss], gewerkVon = (m) => MEDIEN[m].gewerk;
  const alleMedien = opt.medien || [...new Set(gids.flatMap((x) => medienMitBedarf(p, x)))];
  // Was gleich neu verlegt wird, darf den früheren Gewerken nicht im Weg liegen
  const ersetzbar = (e) => !(opt.nur && new Set(opt.nur).size) && e.typ === "leitung" && gids.includes(e.geschoss) && alleMedien.includes(e.medium) && (opt.ersetzen || (istAuto(e) && (opt.alles || !vonHandGeaendert(e))));
  let stand = p;
  for (const g of opt.fuer ? [opt.fuer] : TG) {
    const medien = alleMedien.filter((m) => gewerkVon(m) === g); if (!medien.length) continue;
    const spaeter = TG.slice(TG.indexOf(g) + 1), q = { ...stand, elemente: stand.elemente.filter((e) => !(ersetzbar(e) && spaeter.includes(gewerkVon(e.medium)))) };
    const liste = [], gesehen = new Set();
    for (const [lage, name] of VARIANTEN[g]) {
      const erg = verlegen3d(q, { ...opt, medien, regeln: { ...regeln, [g]: { ...regeln[g], lage } } });
      if (!erg.neu.length) continue;
      const bild = erg.neu.map((e) => e.medium + JSON.stringify(e.punkte)).sort().join(); if (gesehen.has(bild)) continue; gesehen.add(bild);
      const eigene = new Set(erg.neu.map((e) => e.id)), pr = erg.pruefung, maengel = pr.meldungen.filter((m) => m.stufe === "fehler" && m.els.some((i) => eigene.has(i))).length, d = pr.durchbrueche.filter((x) => eigene.has(x.el));
      const summe = (k) => rund(Object.values(erg.bilanz).reduce((s, b) => s + b[k], 0), 1), fehlt = erg.fehler.reduce((s, f) => s + (f.els ? f.els.length : 1), 0);
      const kennwerte = { laenge: summe("laenge"), boegen: summe("boegen"), durchbrueche: d.length, kreuzungen: pr.meldungen.filter((m) => m.art === "stoss" && m.els.some((i) => eigene.has(i))).length, maengel };
      liste.push({ id: `${g}-${lage}`, lage, name, erg, kennwerte, punkte: fehlt * 1000 + maengel * 50 + (kennwerte.laenge + d.length * 1.5 + kennwerte.boegen * 0.3) * (lage === "auto" ? 0.95 : 1), // bei fast gleichem Ergebnis die Lösung, die später noch ausweichen kann
       
        text: `${GEWERKE[g]}: ${komma(kennwerte.laenge)} m, ${d.length} ${d.length === 1 ? "Durchbruch" : "Durchbrüche"}${fehlt ? `, ${fehlt} nicht angeschlossen` : ""}${maengel ? `, ${maengel} ${maengel === 1 ? "Mangel" : "Mängel"} in 3D` : ", ohne Mängel"}` });
    }
    liste.sort((a, b) => a.punkte - b.punkte); for (const x of liste) delete x.punkte;
    if (liste.length) { aus[g] = liste; stand = anwenden(klon(stand), liste[0].erg); }
  }
  return aus;
}
