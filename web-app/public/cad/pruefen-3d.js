// =====================================================================
//  TGA-CAD – Prüfung in 3D: Zusammenstöße, Gefälle, Lage und Durchbrüche (Rechenkern, ohne Oberfläche)
//  Prüft die fertigen Leitungen unabhängig davon, wie sie entstanden sind: automatisch, von Hand oder nach dem Berechnen.
//    pruefen3d(projekt, { geschosse?, nur?: Set von Leitungs-Ids, praxis?: true = auch die Praxisregeln, zählen als Hinweis })
//      → { meldungen: [{ art, stufe: "fehler"|"hinweis", geschoss, text, els, p }], durchbrueche: [{ art: "wand"|"decke", … }], leitungen }
// =====================================================================
import { fremderKreis, kettePruefen } from "./heizkette.js";
import { einbauHinweise } from "./einbau.js";
import { MEDIEN, abstand, anschluesse, geschoss as geschossVon, geschosseSortiert, imUmriss, lot, netz, passt, punktZ, raumBei, rund } from "./modell.js";
import { anschlussListe, nameVon, regelnAus } from "./routing.js";
import { amWaermegeraet, bauAus, koerper, kreuzend, lagenVon, radius, richtung } from "./hoehen.js";
import { praxisPruefen } from "./praxis-pruefen.js";
import { schutzText, zuNah } from "./schutzabstand.js";

const cm = (x) => String(rund(x * 100, 1)).replace(".", ","), zahl = (x) => String(rund(x, 1)).replace(".", ",");
const hatHoehen = (e) => e.punkte.some((q) => q.length > 2 && q[2] != null);

// Kürzester Abstand zweier Strecken im Raum: { d, p } mit p = Stelle auf der ersten
export function abstand3(a, b, c, d) {
  const m = (x, y) => [x[0] - y[0], x[1] - y[1], x[2] - y[2]], s = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2], k = (x) => Math.max(0, Math.min(1, x));
  const u = m(b, a), v = m(d, c), w = m(a, c), uu = s(u, u), vv = s(v, v), uv = s(u, v), uw = s(u, w), vw = s(v, w), n = uu * vv - uv * uv;
  let t = n > 1e-12 ? k((uv * vw - vv * uw) / n) : 0, r = vv > 1e-12 ? k((uv * t + vw) / vv) : 0;
  t = uu > 1e-12 ? k((uv * r - uw) / uu) : 0; r = vv > 1e-12 ? k((uv * t + vw) / vv) : r;
  const p = [a[0] + u[0] * t, a[1] + u[1] * t, a[2] + u[2] * t], q = [c[0] + v[0] * r, c[1] + v[1] * r, c[2] + v[2] * r];
  return { d: Math.hypot(...m(p, q)), p };
}

export function pruefen3d(p, opt = {}) {
  const regeln = regelnAus((p.einstellungen || {}).routing), bau = bauAus((p.einstellungen || {}).routing), nur = opt.nur ? new Set(opt.nur) : null;
  const gids = opt.geschosse || geschosseSortiert(p).map((g) => g.id), will = new Set(gids), nachId = new Map(p.elemente.map((e) => [e.id, e]));
  const meldungen = [], durchbrueche = [], dabei = (e) => will.has(e.geschoss) && (!nur || nur.has(e.id));
  const leitungen = p.elemente.filter((e) => e.typ === "leitung" && e.punkte.length > 1 && dabei(e));
  const raum = (gid, q) => { const r = raumBei(p, gid, q); return r && r.name ? ` (${r.name})` : ""; };
  const name = (k) => (nachId.get(k.el).typ === "strang" ? nameVon(p, nachId.get(k.el)) : MEDIEN[k.medium].name + (k.dn ? " DN " + k.dn : ""));
  const melde = (art, stufe, e, text, els, q, stellen) => meldungen.push({ art, stufe, geschoss: e.geschoss, text, els, p: q && [rund(q[0]), rund(q[1])], ...(stellen ? { stellen } : {}) }); // stellen: alle Orte, wenn eine Meldung mehrere zusammenfasst

  // 1) Zusammenstöße. Was zum selben Netz gehört und sich berührt, ist verbunden und kein Stoß.
  const K = koerper(p, regeln), box = K.map((k) => [0, 1, 2].flatMap((i) => [Math.min(k.a[i], k.b[i]) - k.r, Math.max(k.a[i], k.b[i]) + k.r])), paare = new Map();
  const kurz = p.elemente.filter((e) => e.typ === "leitung" && e.punkte.length === 2 && abstand(e.punkte[0], e.punkte[1]) < 0.1 && Math.abs(punktZ(e, e.punkte[0]) - punktZ(e, e.punkte[1])) < 0.05);
  const verbunden = (x, y) => {
    const a = nachId.get(x.el), b = nachId.get(y.el);
    const zirk = [a.medium, b.medium].sort().join() === "tww,twz"; // Zirkulation mündet in die Warmwasserleitung
    if ((!passt(a.medium, b.medium) && !zirk) || fremderKreis(x.kreis, y.kreis)) return false;
    if (a.typ === "strang" && b.typ === "strang") return a.strang === b.strang;
    const enden = (e) => (e.typ === "strang" ? [e.p] : [e.punkte[0], e.punkte[e.punkte.length - 1]]), nah = (q, e) => (e.typ === "strang" ? abstand(q, e.p) <= 0.02 : e.punkte.some((_, i) => i && lot(e.punkte[i - 1], e.punkte[i], q).d <= 0.02));
    if (zirk) { const [z, w] = a.medium === "twz" ? [a, b] : [b, a]; return z.typ === "leitung" && enden(z).some((q) => nah(q, w)); }
    const beruehrt = (e, f) => enden(e).some((q) => nah(q, f)) || enden(f).some((q) => nah(q, e));
    // Zwei Leitungen münden dicht nebeneinander in dieselbe dritte: ein Formstück, kein Stoß
    const amSelben = () => leitungen.some((c) => c !== a && c !== b && [a, b].every((e) => e.typ === "strang" || e.geschoss === c.geschoss) && passt(c.medium, a.medium) && enden(a).some((q) => nah(q, c) && enden(b).some((r) => abstand(q, r) < Math.max(0.12, 1.5 * (x.r + y.r)) && nah(r, c))));
    return beruehrt(a, b) || amSelben() || kurz.some((c) => passt(c.medium, a.medium) && c.geschoss === a.geschoss && c.geschoss === b.geschoss && beruehrt(a, c) && beruehrt(c, b)); // zwei Abzweige dicht hintereinander
  };
  const nahe = new Map(), geraetNah = (gid) => { if (!nahe.has(gid)) nahe.set(gid, amWaermegeraet(p, gid, 0.03)); return nahe.get(gid); };
  for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) {
    const x = K[i], y = K[j]; if (x.el === y.el) continue;
    if (!dabei(nachId.get(x.el)) && !dabei(nachId.get(y.el))) continue;
    const a = box[i], b = box[j]; if (a[1] < b[0] || b[1] < a[0] || a[3] < b[2] || b[3] < a[2] || a[5] < b[4] || b[5] < a[4]) continue;
    const r = abstand3(x.a, x.b, y.a, y.b); if (r.d > x.r + y.r) continue;
    const quer = kreuzend(richtung(x), richtung(y)) || (x.geschoss === y.geschoss && geraetNah(x.geschoss)(r.p)), rx = quer ? x.eng : x.r, ry = quer ? y.eng : y.r, fehlt = rx + ry - r.d; if (fehlt < 0.002) continue; // an Kreuzungen und dicht an Heizgerät und Speicher reicht die halbe Dämmung
    const s = [x.el, y.el].sort().join("|"), da = paare.get(s);
    if (!da || fehlt > da.fehlt) paare.set(s, { x, y, rx, ry, fehlt, p: r.p });
  }
  for (const { x, y, rx, ry, fehlt, p: q } of [...paare.values()].sort((a, b) => b.fehlt - a.fehlt)) {
    if (verbunden(x, y)) continue;
    const e = nachId.get(will.has(nachId.get(x.el).geschoss) ? x.el : y.el), dx = radius(x.medium, x.dn), dy = radius(y.medium, y.dn), rohr = dx + dy - (rx + ry - fehlt);
    const h = q[2] - geschossVon(p, e.geschoss).z, platz = bau.aufbau - bau.estrich, brauch = 2 * (rx + ry) + bau.luft; // übereinander im Fußboden
    const zuEng = !kreuzend(richtung(x), richtung(y)) ? ` Nebeneinander brauchen sie ${cm(rx + ry + bau.luft)} cm von Rohrmitte zu Rohrmitte.` : h < 0 && h > -bau.aufbau - 0.01 && brauch > platz + 0.001 ? ` Zum Kreuzen brauchen sie ${cm(brauch)} cm, im Fußboden sind nur ${cm(platz)} cm Platz. Andere Höhenlage wählen oder den Fußbodenaufbau anpassen.` : "";
    melde("stoss", "fehler", e, `${name(x)} und ${name(y)}${raum(e.geschoss, q)}: ${rohr > 0.002 ? `Die Rohre stoßen zusammen, sie liegen ${cm(rohr)} cm ineinander.` : `Die Dämmungen berühren sich, es fehlen ${cm(fehlt)} cm.`}${zuEng}`, [x.el, y.el], q);
  }

  // Grundsätzlich falsch verbunden: Wärmepumpe ohne Pufferspeicher, Speicher verdreht oder umgangen
  for (const m of kettePruefen(p)) if (m.els.some((i) => dabei(nachId.get(i)))) melde("kette", "fehler", { geschoss: m.geschoss }, m.text, m.els, nachId.get(m.el).p);

  // Außen-Wärmepumpe zu dicht an Fenster, Tür oder Lichtschacht
  for (const e of p.elemente) if (e.typ === "gegenstand" && e.art === "waermepumpe" && dabei(e)) { const l = zuNah(p, e); if (l.length) melde("schutzabstand", "hinweis", e, schutzText(e, l), [e.id, ...l.map((x) => x.el)], e.p); }

  // 2) Gefälle beim Abwasser
  for (const gid of gids) for (const medium of ["sw", "mw", "rw"]) {
    const hier = leitungen.filter((e) => e.geschoss === gid && e.medium === medium); if (!hier.length) continue;
    const n = netz(p, { medien: ["sw", "mw", "rw"] }), { ziele } = anschlussListe(p, gid, medium), kn = new Map(n.knoten.map((k) => [k.id, k])), ids = new Set(hier.map((e) => e.id));
    const da = new Set(ziele.map((x) => n.knoten.find((k) => k.an.some((a) => a.el === x.el.id && a.anschluss === x.a.id))).filter((k) => k && k.grad).map((k) => k.id)), weite = new Map([...da].map((k) => [k, 0])), nb = new Map();
    for (const k of n.kanten) if (!k.strang) for (const [a, b] of [[k.von, k.nach], [k.nach, k.von]]) nb.set(a, [...(nb.get(a) || []), [b, k.laenge]]);
    const offen = [...da]; while (offen.length) { offen.sort((a, b) => weite.get(b) - weite.get(a)); const k = offen.pop(); for (const [b, l] of nb.get(k) || []) if (!weite.has(b) || weite.get(k) + l < weite.get(b) - 1e-9) { weite.set(b, weite.get(k) + l); offen.push(b); } }
    const geraete = anschlussListe(p, gid, medium).enden.filter((x) => x.el.typ === "gegenstand").map((x) => [x.p[0], x.p[1], (x.a.p && x.a.p[2]) || 0]);
    const flach = [], wenig = [], hoch = [], ohne = [];
    for (const e of hier) {
      if (!hatHoehen(e)) { flach.push(e.id); continue; }
      const soll = e.gefaelle > 0 ? e.gefaelle : regeln.abwasser.gefaelle; let s = 0, fertig = new Set();
      for (let i = 1; i < e.punkte.length; i++) {
        const a = e.punkte[i - 1], b = e.punkte[i], l = abstand(a, b), dz = punktZ(e, b) - punktZ(e, a), m = s + Math.hypot(l, dz) / 2; s += Math.hypot(l, dz);
        const k = n.kanten.find((x) => x.el === e.id && m >= x.s0 - 1e-6 && m <= x.s1 + 1e-6); if (!k) continue;
        if (!weite.has(k.von) || !weite.has(k.nach)) { ohne.push(e.id); continue; }
        // Senkrechtes Endstück hinauf zu einem Gegenstand: Das Wasser kommt von dort, egal wohin die Leitung sonst führt
        const ende = l < 0.002 && (i === 1 ? a : i === e.punkte.length - 1 ? b : null), vomGeraet = ende && geraete.some((x) => abstand(x, ende) < 0.015 && Math.abs(x[2] - punktZ(e, ende)) < 0.01);
        const fall = vomGeraet ? punktZ(e, ende) - punktZ(e, ende === a ? b : a) : weite.get(k.von) > weite.get(k.nach) ? -dz : dz; // positiv = fällt in Fließrichtung
        if (l < 0.002) { if (fall < -0.01 && !fertig.has("h")) { fertig.add("h"); hoch.push([e, -fall, a]); } continue; }
        if (l > 0.05 && (fall / l) * 100 < soll - 0.1 - 0.02 / l && !fertig.has("w")) { fertig.add("w"); wenig.push([e, (fall / l) * 100, soll, a]); }
      }
    }
    // Liegt ein Anschluss tiefer als die Leitung, müsste das Wasser bergauf
    for (const k of n.knoten) if (k.geschoss === gid && k.an.length && !da.has(k.id)) for (const x of n.kanten) if (!x.strang && ids.has(x.el) && (x.von === k.id || x.nach === k.id)) {
      const e = nachId.get(x.el), q = nachId.get(k.an[0].el); if (!hatHoehen(e) || q.typ === "strang") continue;
      const z = Math.max(...[e.punkte[0], e.punkte[e.punkte.length - 1]].filter((u) => abstand(u, k.p) < 0.015).map((u) => punktZ(e, u)), -99), d = z - (k.p[2] - geschossVon(p, gid).z);
      if (d > 0.005 && !hoch.some((h) => h[0] === e)) hoch.push([e, d, k.p, q]);
    }
    const M = MEDIEN[medium].name, g = hier[0];
    if (flach.length) melde("gefaelle", "fehler", g, `${M}: ${flach.length === 1 ? "Eine Leitung liegt" : flach.length + " Leitungen liegen"} waagerecht, ohne Gefälle in der Höhe. In 3D verlegen gibt ihnen echte Höhen.`, flach);
    for (const [e, ist, soll, q] of wenig) melde("gefaelle", "fehler", e, `${M} DN ${e.dn}${raum(gid, q)}: ${ist < -0.05 ? `Die Leitung steigt in Fließrichtung um ${zahl(-ist)} %` : ist < 0.05 ? "Die Leitung hat kein Gefälle" : `Nur ${zahl(ist)} % Gefälle`}, nötig sind ${zahl(soll)} %.`, [e.id], q);
    for (const [e, d, q, x] of hoch) melde("gefaelle", "fehler", e, x ? `${nameVon(p, x)}: Der Anschluss liegt ${cm(d)} cm tiefer als die Leitung. So läuft das Wasser nicht ab.` : `${M} DN ${e.dn}${raum(gid, q)}: Die Leitung springt in Fließrichtung ${cm(d)} cm nach oben.`, x ? [e.id, x.id] : [e.id], q);
    if (ohne.length) melde("gefaelle", "hinweis", g, `${M}: ${new Set(ohne).size === 1 ? "Eine Leitung hängt" : new Set(ohne).size + " Leitungen hängen"} an keinem Strang oder Kanal, ihr Gefälle ist nicht prüfbar.`, [...new Set(ohne)]);
  }

  // 3) Lage im Geschoss, Öffnungen, Durchbrüche
  for (const gid of gids) {
    const L = lagenVon(p, gid, bau), g = geschossVon(p, gid), sort = geschosseSortiert(p), drunter = sort[sort.findIndex((x) => x.id === gid) - 1];
    const bauteile = (id) => { const w = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === id); return { waende: w.map((e) => { const l = abstand(e.a, e.b) || 1; return { e, l, u: [(e.b[0] - e.a[0]) / l, (e.b[1] - e.a[1]) / l], oeff: p.elemente.filter((o) => o.typ === "oeffnung" && o.wand === e.id) }; }), schaechte: p.elemente.filter((e) => e.geschoss === id && e.typ === "bereich" && e.art === "schacht") }; };
    const wpAn = p.elemente.filter((e) => e.art === "waermepumpe" && e.geschoss === gid).flatMap((e) => anschluesse(e, p.massstab)), draussen = (q) => wpAn.some((x) => abstand(x.p, q) < 0.02) && !raumBei(p, gid, q); // Rohre, die zur Außen-Wärmepumpe hinauf oder hinunter gehen
    const amGeraet = amWaermegeraet(p, gid), eigen = bauteile(gid), unter = drunter ? bauteile(drunter.id) : null, straenge = p.elemente.filter((e) => e.typ === "strang" && e.geschoss === gid);
    const sammel = { frei: new Map(), decke: new Map(), estrich: new Map() }, merke = (m, e, q) => { if (!sammel[m].has(e.medium)) sammel[m].set(e.medium, { e, els: new Set(), q, stellen: [] }); const x = sammel[m].get(e.medium); x.els.add(e.id); if (!x.stellen.some((s) => abstand(s, q) < 0.4)) x.stellen.push(q); };
    for (const e of leitungen) {
      if (e.geschoss !== gid || !hatHoehen(e)) continue;
      const r = radius(e.medium, e.dn), gewerk = MEDIEN[e.medium].gewerk, gemeldet = new Set();
      for (let i = 1; i < e.punkte.length; i++) {
        const a = e.punkte[i - 1], b = e.punkte[i], za = punktZ(e, a), zb = punktZ(e, b), l = abstand(a, b), lo = Math.min(za, zb), hi = Math.max(za, zb);
        if (l < 0.002) {
          if (draussen(a)) continue; // dort gibt es weder Decke noch Bodenplatte
          for (const [von, bis, wo] of [[L.unterkante, L.roh, L.unten ? "platte" : "decke"], [L.raumOben, L.raumOben + bau.decke, "decke"]]) if (lo < von + 0.005 && hi > bis - 0.005) {
            const imSchacht = eigen.schaechte.some((s) => imUmriss(s.umriss, a)) || straenge.some((s) => abstand(s.p, a) < 0.05);
            durchbrueche.push({ art: "decke", platte: wo === "platte", oben: von === L.raumOben, geschoss: gid, el: e.id, medium: e.medium, dn: e.dn, p: [a[0], a[1]] });
            if (!imSchacht && wo === "decke" && !regeln[gewerk].deckendurchbruch) melde("durchbruch", "fehler", e, `${MEDIEN[e.medium].name} DN ${e.dn}${raum(gid, a)} geht außerhalb des Schachts durch die Decke. Das ist in den Einstellungen nicht erlaubt.`, [e.id], a);
          }
          continue;
        }
        const n = Math.max(1, Math.ceil(l / 0.05)), tiefer = hi < L.unterkante && unter, B = tiefer ? unter : eigen;
        for (let k = 0; k <= n; k++) {
          const t = k / n, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], z = za + (zb - za) * t;
          const imSchacht = eigen.schaechte.some((s) => imUmriss(s.umriss, q));
          if (z + r > L.unterkante + 0.005 && z - r < L.roh - 0.005 || z + r > L.raumOben + 0.005 && z - r < L.raumOben + bau.decke) merke("decke", e, q);
          else if (z - r >= L.roh - 0.005 && z + r > -bau.estrich + 0.005 && z - r < 0 && !imSchacht) merke("estrich", e, q);
          else if (z - r >= 0 && z + r < L.raumOben - bau.abhang - 0.005 && !imSchacht && !(gewerk !== "abwasser" && amGeraet(q)) && !B.waende.some((w) => lot(w.e.a, w.e.b, q).d - w.e.dicke / 2 <= bau.vorwandtiefe + 0.01)) merke("frei", e, q);
        }
        // Wände kreuzen
        const hoehe = (t) => za + (zb - za) * t + (tiefer ? g.z - drunter.z : 0);
        if (hi < L.unterkante && !unter) continue; // unter der Bodenplatte
        for (const w of B.waende) {
          const d1 = (a[0] - w.e.a[0]) * -w.u[1] + (a[1] - w.e.a[1]) * w.u[0], d2 = (b[0] - w.e.a[0]) * -w.u[1] + (b[1] - w.e.a[1]) * w.u[0]; if (d1 * d2 >= 0 || Math.abs(d1 - d2) < 1e-6) continue;
          const t = d1 / (d1 - d2), q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], s = (q[0] - w.e.a[0]) * w.u[0] + (q[1] - w.e.a[1]) * w.u[1]; if (s < 0 || s > w.l) continue;
          const z = hoehe(t);
          if (z < 0) { // im Fußbodenaufbau: Aussparung am Wandfuß, in einer Türöffnung steht dort keine Wand
            if (!w.oeff.some((x) => x.art === "tuer" && Math.abs(s - x.abstand) < x.breite / 2)) durchbrueche.push({ art: "wand", fuss: true, geschoss: gid, el: e.id, medium: e.medium, dn: e.dn, p: q, z: rund(z), wand: w.e.id });
            continue;
          }
          durchbrueche.push({ art: "wand", geschoss: tiefer ? drunter.id : gid, el: e.id, medium: e.medium, dn: e.dn, p: q, z: rund(z), wand: w.e.id });
          const o = w.oeff.find((x) => { const z0 = x.art === "tuer" ? 0 : x.bruestung || 0; return s > x.abstand - x.breite / 2 - r && s < x.abstand + x.breite / 2 + r && z + r > z0 && z - r < z0 + x.hoehe; });
          if (o) { if (!gemeldet.has(o.id)) { gemeldet.add(o.id); melde("oeffnung", "fehler", e, `${MEDIEN[e.medium].name} DN ${e.dn}${raum(gid, q)} läuft durch ${o.art === "tuer" ? "eine Türöffnung" : "ein Fenster"}, ${cm(z)} cm über dem Fußboden.`, [e.id, o.id], q); } continue; }
          const rand = Math.min(s, w.l - s, ...w.oeff.filter((x) => z < (x.art === "tuer" ? 0 : x.bruestung || 0) + x.hoehe).map((x) => Math.abs(s - x.abstand) - x.breite / 2)) - r;
          if (rand < bau.ecke - 0.005) melde("durchbruch", "hinweis", e, `${MEDIEN[e.medium].name} DN ${e.dn}${raum(gid, q)}: Der Wanddurchbruch liegt nur ${cm(Math.max(0, rand))} cm neben einer Ecke oder Öffnung.`, [e.id], q);
        }
      }
    }
    const was = { frei: ["lage", "fehler", "läuft über dem Fußboden frei durch den Raum, nicht an einer Wand"], decke: ["lage", "fehler", "liegt waagerecht in der Rohdecke"], estrich: ["lage", "fehler", "passt nicht unter den Estrich"] };
    for (const [k, m] of Object.entries(sammel)) for (const [medium, x] of m) melde(was[k][0], was[k][1], x.e, `${MEDIEN[medium].name}${raum(gid, x.q)} ${was[k][2]}.${k === "estrich" ? ` Im Fußboden sind ${cm(bau.aufbau - bau.estrich)} cm Platz. Andere Lage wählen oder den Fußbodenaufbau anpassen.` : ""}`, [...x.els], x.q, x.stellen);
  }
  // 4) Schlitze und Vorwände hinter den Gegenständen
  if (!nur) for (const gid of gids) for (const h of einbauHinweise(p, gid)) melde("schlitz", "hinweis", { geschoss: gid }, h.text, h.els, h.p);
  // 5) Praxisregeln: Lässt sich das so bauen? Schlitztiefen hat Schritt 4 schon gemeldet
  if (opt.praxis) meldungen.push(...praxisPruefen(p, { geschosse: gids, nur }).filter((m) => m.regel !== "schlitz-rest"));
  const rang = { fehler: 0, hinweis: 1 };
  meldungen.sort((a, b) => rang[a.stufe] - rang[b.stufe]);
  return { meldungen, durchbrueche, leitungen: leitungen.length };
}
