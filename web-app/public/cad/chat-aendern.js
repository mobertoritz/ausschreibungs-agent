// =====================================================================
//  TGA-CAD – Größe, Typ und andere Eigenschaften auf Zuruf ändern, Gegenstände tauschen und kopieren (reines JS, ohne Oberfläche)
//  Geändert wird über eigenschaften.js, also genau wie im Fenster „Eigenschaften“: geprüfte Werte, angeschlossene Rohre kommen mit.
//  Heizkörper bekommen nur Größen, die es zu kaufen gibt. Passt die neue Größe nicht hin, wird erst zur Seite gerückt, dann ein stärkerer Typ versucht.
//
//  b: { feld, wert? | um? | prozent? | stufe? }   Längen in Metern. stufe: +1 / -1 = eine Größe größer oder kleiner
//     feld: groesse | breite | hoehe | tiefe | typ | anschluss | seite | leistung (W, "bedarf" = was der Raum braucht) | inhalt | lage (Höhe über dem Boden)
//           | dn | jeder Schlüssel aus eigenschaften()
// =====================================================================
import { wertAus } from "./chat-felder.js";
import { KATALOG } from "./katalog.js";
import { BAD_BREITEN, BAD_HOEHEN, GLIED, PLATTEN, bauhoehe, baulaenge, groesserVorschlag, leistungBei, istHeizkoerper, lieferbar, masseText, normleistung, typVon } from "./bauteile.js";
import { eigenschaften, heizkoerperStand, platzHinweise, setzen } from "./eigenschaften.js";
import { abstand, geschoss, insWelt, lot, neueId, raumVon, rund } from "./modell.js";
import { geschossUebertragen, kopieren as kopierenIn, loeschen, verschieben } from "./bearbeiten.js";
import { oeffnungenAn, raumAusstatten } from "./platzieren.js";
import { einbauFuer, setzeEinbau } from "./einbau.js";
import { hinstellen, inRaum, wieWeit } from "./chat-platz.js";

const EPS = 1e-6, klon = (x) => JSON.parse(JSON.stringify(x));
const komma = (x, n = 2) => String(rund(x, n)).replace(".", ","), meter = (m) => (Math.abs(m) >= 1 ? `${komma(m)} m` : `${komma(m * 100, 1)} cm`), tausend = (x) => String(Math.round(x)).replace(/\B(?=(\d{3})+$)/g, ".");
const name = (e) => (e.typ === "gegenstand" ? e.name || (KATALOG[e.art] || {}).name || "Gegenstand" : e.typ === "raum" ? `„${e.name || "Raum"}“` : e.typ === "oeffnung" ? (e.art === "tuer" ? "Tür" : "Fenster") : e.typ === "strang" ? "Steigstrang" : { wand: e.art === "innen" ? "Innenwand" : "Außenwand", text: "Text", heizkreis: "Heizkreis", mass: "Maßkette" }[e.typ] || "Leitung").replace(/ \d.*$|,.*$/, "");
const wo = (p, e) => { const r = e.typ !== "raum" && raumVon(p, e); return r ? ` in „${r.name}“` : ""; };
const breiteVon = (e) => e.breite || (KATALOG[e.art] || {}).breite || 0.3;

// Zielwert aus Wunsch und altem Wert
const zielwert = (alt, b) => (b.wert != null ? Number(b.wert) : b.um != null ? alt + b.um : b.prozent != null ? alt * (1 + b.prozent / 100) : null);
const richtung = (alt, b) => (b.stufe ? Math.sign(b.stufe) : b.wert != null ? 0 : Math.sign((b.um ?? b.prozent) || 0));
/** Aus einer Reihe lieferbarer Größen wählen: größer rundet auf, kleiner rundet ab, ein fester Wert nimmt die nächste */
export function ausReihe(reihe, alt, b) {
  const l = [...reihe].sort((x, y) => x - y), d = richtung(alt, b), ziel = zielwert(alt, b);
  if (b.stufe) { const m = d > 0 ? l.filter((x) => x > alt + EPS) : l.filter((x) => x < alt - EPS).reverse(); return m[Math.min(Math.abs(b.stufe), m.length) - 1] ?? alt; }
  if (d > 0) return l.find((x) => x >= ziel - 0.0051) ?? l[l.length - 1]; if (d < 0) return [...l].reverse().find((x) => x <= ziel + 0.0051) ?? l[0];
  return l.reduce((x, y) => (Math.abs(y - ziel) < Math.abs(x - ziel) ? y : x));
}

// --- Passt der Gegenstand dort hin? ------------------------------------------------------------
const mit = (e, x) => { const n = { ...e, werte: { ...(e.werte || {}), ...(x.werte || {}) } }; for (const k of ["breite", "tiefe", "hoehe", "p"]) if (x[k] != null) n[k] = x[k]; if (x.werte && (x.werte.typ || x.werte.saeulen)) delete n.tiefe; return n; };
function maengel(p, n) {
  const q = { ...p, elemente: p.elemente.map((x) => (x.id === n.id ? n : x)) }, r = raumVon(q, n), l = platzHinweise(q, n).map((h) => h.text), b = baulaengeVon(n) / 2;
  if (r) for (const o of oeffnungenAn(q, r)) if (o.art === "tuer" && lot(insWelt(n, [-b, 0]), insWelt(n, [b, 0]), o.m).d < 0.35) { const s = Math.abs((o.m[0] - n.p[0]) * o.u[0] + (o.m[1] - n.p[1]) * o.u[1]); if (s < o.breite / 2 + b - 0.02) l.push("Dort ist die Tür im Weg."); }
  return l;
}
const baulaengeVon = (e) => (istHeizkoerper(e.art) ? baulaenge(e) : breiteVon(e));
// Erste Größe nehmen, die ohne neue Mängel passt, notfalls ein Stück zur Seite gerückt → { x, dx, dy } oder { grund }
function passend(p, e, l) {
  const vor = maengel(p, e).length; let grund = "";
  for (const x of l) {
    const n = mit(e, x), d = Math.abs(baulaengeVon(n) - baulaengeVon(e)) / 2 + 0.01;
    for (const s of baulaengeVon(n) > baulaengeVon(e) + EPS ? [0, d, -d] : [0]) { const q = insWelt(e, [s, 0]), m = maengel(p, { ...n, p: [rund(q[0]), rund(q[1])] }); if (m.length <= vor) return { x, dx: rund(q[0] - e.p[0]), dy: rund(q[1] - e.p[1]) }; if (!s && !grund) grund = m[m.length - 1]; }
  }
  return { grund };
}
function anwenden(p, id, x) {
  let rohre = 0; const s = (k, v) => { rohre += setzen(p, [id], k, v).rohre; }; if (x.dx || x.dy) verschieben(p, [id], x.dx, x.dy);
  for (const [k, v] of Object.entries(x.x.werte || {})) s("werte." + k, v); const e = p.elemente.find((y) => y.id === id);
  if (x.x.breite != null) e.art === "roehrenheizkoerper" ? s("glieder", Math.round(x.x.breite / GLIED)) : s("breite", x.x.breite); return rohre;
}

// --- Heizkörper ------------------------------------------------------------------------------
const watt = (e) => (normleistung(e) || { watt: 0 }).watt;
function heizkoerperGroessen(p, e, b) { // → Größen, die beste zuerst
  const L = lieferbar(e.art), l = baulaenge(e), h = bauhoehe(e), d = richtung(l, b);
  if (b.feld === "breite") { const x = ausReihe(L.breiten, l, b); return [{ breite: x }]; }
  if (b.feld === "hoehe") return [{ werte: { hoehe: ausReihe(L.hoehen, h, b) } }];
  if (b.wert != null) return [{ breite: ausReihe(L.breiten, l, b) }];
  // „größer“ meint die Leistung: bei Platten- und Röhrenheizkörpern über die Länge, sonst der nächste Typ
  const q = watt(e), soll = b.prozent != null ? q * (1 + b.prozent / 100) : b.um != null ? (q * (l + b.um)) / l : null, reicht = (x) => (soll == null ? (watt(mit(e, x)) - q) * d > 1 : d > 0 ? watt(mit(e, x)) >= soll * 0.985 : watt(mit(e, x)) <= soll * 1.015), nah = (x, y) => (watt(mit(e, x)) - watt(mit(e, y))) * d;
  if (e.art === "badheizkoerper") return BAD_HOEHEN.flatMap((hoehe) => BAD_BREITEN.map((breite) => ({ breite, werte: { hoehe } }))).filter((x) => (d > 0 ? x.breite >= l - EPS && x.werte.hoehe >= h - 0.06 : x.breite <= l + EPS && x.werte.hoehe <= h + 0.06) && reicht(x)).sort(nah);
  const aus = [], neu = ausReihe(L.breiten, l, b); if (Math.abs(neu - l) > EPS) aus.push({ breite: neu });
  if (d > 0 && e.art === "heizkoerper") for (const breite of [...L.breiten.filter((x) => x > l && x < neu).reverse(), l]) aus.push(...Object.keys(PLATTEN).filter((t) => t !== "20" && Number(t) > Number(typVon(e))).map((typ) => ({ ...(breite === l ? {} : { breite }), werte: { typ } })).filter(reicht).sort(nah).slice(0, 1));
  if (d > 0) aus.push(...L.hoehen.filter((x) => x > h).map((hoehe) => ({ werte: { hoehe } })).filter(reicht).slice(0, 1)); return aus;
}
function heizkoerperAendern(p, e, b) {
  const alt = masseText(e), w0 = watt(e); let l, zusatz = () => "";
  if (b.feld === "leistung") {
    const s = heizkoerperStand(p, e), W = b.wert === "bedarf" ? s.bedarf : Number(b.wert);
    if (W == null) return { fehler: `${name(e)}${wo(p, e)}: Die Heizlast des Raums fehlt, ohne sie weiß ich nicht, was er schaffen muss.` };
    if (b.wert === "bedarf" && s.ok) return { gleich: true };
    const kann = (x) => leistungBei(normleistung(mit(e, x)), s.vl, s.rl, s.ti), laenge = lieferbar(e.art).breiten.find((breite) => kann({ breite }) >= W * 0.99); zusatz = (n) => `, bringt bei ${komma(s.vl)}/${komma(s.rl)} °C rund ${tausend(leistungBei(normleistung(n), s.vl, s.rl, s.ti))} W`;
    const von = e.art === "badheizkoerper" ? { breite: BAD_BREITEN[0], werte: { hoehe: BAD_HOEHEN[0] } } : { breite: e.art === "heizkoerper" ? 0.4 : 2 * GLIED }, v = groesserVorschlag(b.wert === "bedarf" ? e : mit(e, von), W, s.vl, s.rl, s.ti); if (!v) return { fehler: `${name(e)}${wo(p, e)}: So viel schafft kein einzelner Heizkörper. Setz bitte einen zweiten dazu.` };
    l = [...(laenge ? [{ breite: laenge }] : []), { breite: v.breite, werte: v.werte }];
  } else l = heizkoerperGroessen(p, e, b);
  if (!l.length) return { ende: true };
  if (masseText(mit(e, l[0])) === alt) return { gleich: true, ende: !!richtung(1, b) };
  const x = passend(p, e, l); if (!x.x) return { fehler: `${name(e)}${wo(p, e)} bleibt, wie er ist: Für die neue Größe ist kein Platz. ${x.grund || ""}`.trim() };
  const rohre = anwenden(p, e.id, x), n = p.elemente.find((y) => y.id === e.id), w1 = watt(n);
  return { text: `${alt} → ${masseText(n)}${Math.abs(w1 - w0) > 1 ? ` (${tausend(w0)} → ${tausend(w1)} W Normleistung, ${w1 > w0 ? "+" : "−"}${Math.round(Math.abs(w1 / w0 - 1) * 100)} %)` : ""}${zusatz(n)}${x.dx || x.dy ? ", dafür etwas zur Seite gerückt" : ""}`, rohre, statt: l.indexOf(x.x) > 0 && b.feld === "groesse" };
}

// --- Alles andere: über die Felder aus eigenschaften() ----------------------------------------------
const SCHLUESSEL = { typ: "werte.typ", anschluss: "werte.anschlussart", seite: "spiegel", leistung: "werte.leistung", lage: "z" };
const feldVon = (p, e, key) => { const s = eigenschaften(p, [e.id]); return s && s.gruppen.flatMap((g) => g.felder).find((f) => f.key === key && f.art !== "info"); };
export const zeigen = (f, v) => { if (f.optionen) { const o = f.optionen.find(([x]) => x === v || String(x) === String(v)); if (o) return typeof o[0] === "number" && f.faktor ? meter(v) : String(o[1]); } return v == null || v === "" ? "leer" : f.faktor === 1000 ? meter(v) : typeof v === "number" ? `${komma(v)}${f.einheit ? " " + f.einheit : ""}` : `„${v}“`; };
function einFeld(p, e, key, b, opt = {}) {
  const f = feldVon(p, e, key); if (!f) return { fremd: true };
  const alt = f.wert; let v = b.wert ?? null; if (b.wert == null) { if (!Number.isFinite(Number(alt))) return { fehler: `${name(e)}${wo(p, e)}: „${f.name}“ hat noch keinen Wert. Sag mir bitte einen festen Wert.` }; v = b.stufe ? alt + b.stufe * (opt.stufe || f.schritt || 1) : zielwert(Number(alt), b); if (opt.runden) v = rund(Math.round(v / opt.runden) * opt.runden); }
  if (JSON.stringify(v) === JSON.stringify(alt)) return { gleich: true };
  const r = setzen(p, [e.id], key, v); if (!r.geaendert) return { gleich: true }; const g = feldVon(p, p.elemente.find((x) => x.id === e.id), key) || f;
  return { text: `${f.name} ${alt == null || alt === "" ? "" : zeigen(f, alt) + " → "}${zeigen(g, g.wert)}`, rohre: r.rohre, hinweise: r.hinweise };
}
function eins(p, e, b) {
  if (b.satz != null) { const f = feldVon(p, e, b.feld); if (!f) return { fremd: true }; const v = wertAus(f, b.satz); return v === undefined ? { fehler: `${f.name}: Welcher Wert?${f.optionen ? ` Zur Wahl stehen: ${f.optionen.map(([, x]) => x).slice(0, 8).join(", ")}.` : ` Nenne bitte eine Zahl${f.einheit ? ` in ${f.einheit}` : ""}.`}` } : einFeld(p, e, b.feld, { wert: v }); }
  if (e.typ === "gegenstand" && istHeizkoerper(e.art)) {
    if (["groesse", "breite", "hoehe", "leistung"].includes(b.feld)) return heizkoerperAendern(p, e, b);
    if (b.feld === "lage") return einFeld(p, e, "werte.bodenabstand", b);
    if (b.feld === "typ" && b.wert != null && e.art === "heizkoerper") { const w = String(b.wert); if (!PLATTEN[w]) return { fehler: `Typ ${w} gibt es nicht. Zur Wahl stehen: ${Object.keys(PLATTEN).join(", ")}.` }; if (typVon(e) === w) return { gleich: true }; const x = passend(p, e, [{ werte: { typ: w } }]); if (!x.x) return { fehler: `${name(e)}${wo(p, e)}: Typ ${w} passt dort nicht. ${x.grund}` }; const alt = masseText(e), a = watt(e), rohre = anwenden(p, e.id, x), n = p.elemente.find((y) => y.id === e.id); return { text: `${alt} → ${masseText(n)} (${tausend(a)} → ${tausend(watt(n))} W Normleistung)`, rohre }; }
    if (b.feld === "typ" && b.stufe) { const t = Object.keys(PLATTEN).filter((x) => x !== "20"), i = t.indexOf(typVon(e)) + b.stufe; return e.art === "heizkoerper" && t[i] ? eins(p, e, { feld: "typ", wert: t[i] }) : { ende: true }; }
  }
  if (e.typ === "leitung" || e.typ === "strang") {
    if (b.feld === "groesse" || b.feld === "dn") { const f = feldVon(p, e, "dn"), reihe = f.optionen.map(([v]) => v).filter(Boolean), alt = e.dnFest ? e.dn : Math.max(e.dn, ...(e.abschnitte || []).map((a) => a.dn || 0)), v = ausReihe(reihe, alt, b); if (v === alt) return { gleich: true, ende: !!richtung(1, b) }; setzen(p, [e.id], "dn", v); return { text: `DN ${alt} → DN ${v}` }; }
  }
  if (e.typ === "gegenstand" && b.feld === "groesse") { // Speicher haben eine Literzahl, alles andere wird breiter und tiefer
    const k = ["werte.inhalt", "werte.liter"].find((x) => feldVon(p, e, x)); if (k && feldVon(p, e, k).wert > 0) return einFeld(p, e, k, b, { runden: 10, stufe: 50 });
    const dusche = /^dusche/.test(e.art), alt = [breiteVon(e), feldVon(p, e, "tiefe") ? feldVon(p, e, "tiefe").wert : 0], neu = alt.map((a) => rund(Math.round((b.stufe ? a + b.stufe * 0.1 : zielwert(a, b)) / 0.05) * 0.05)); if (!feldVon(p, e, "breite")) return { fremd: true };
    const x = { breite: neu[0], ...(alt[1] && (dusche || (b.wert == null && b.um == null)) ? { tiefe: neu[1] } : {}) }, ok = passend(p, e, [x]); if (!ok.x) return { fehler: `${name(e)}${wo(p, e)} bleibt, wie sie ist: Für die neue Größe ist kein Platz. ${ok.grund}` };
    let rohre = 0; if (ok.dx || ok.dy) verschieben(p, [e.id], ok.dx, ok.dy); for (const [key, v] of Object.entries(x)) rohre += setzen(p, [e.id], key, v).rohre;
    return { text: `${meter(alt[0])} × ${meter(alt[1])} → ${meter(x.breite)} × ${meter(x.tiefe || alt[1])}`, rohre };
  }
  if (e.typ === "gegenstand" && ["breite", "tiefe", "hoehe"].includes(b.feld)) {
    const f = feldVon(p, e, b.feld); if (!f) return { fremd: true }; const v = b.stufe ? f.wert + b.stufe * 0.05 : zielwert(f.wert, b), vor = maengel(p, e).length;
    if (b.feld === "breite" && v > f.wert) { const ok = passend(p, e, [{ breite: v }]); if (ok.x && (ok.dx || ok.dy)) verschieben(p, [e.id], ok.dx, ok.dy); }
    const r = einFeld(p, e, b.feld, { wert: rund(v) }), m = maengel(p, p.elemente.find((x) => x.id === e.id)); if (r.text && m.length > vor) r.hinweise = [...(r.hinweise || []), `${name(e)}${wo(p, e)}: ${m[m.length - 1]}`]; return r;
  }
  if (b.feld === "inhalt") return einFeld(p, e, feldVon(p, e, "werte.inhalt") ? "werte.inhalt" : "werte.liter", b);
  return einFeld(p, e, SCHLUESSEL[b.feld] || b.feld, b);
}

/** Eigenschaft an allen Teilen ändern → { geaendert: [Ids], zeilen: [Text], fehler: [Text], hinweise: [Text], gleich, ende, fremd } */
export function aendern(p, ids, b) {
  const aus = { geaendert: [], zeilen: [], fehler: [], hinweise: [], gleich: 0, ende: 0, fremd: 0, rohre: 0, statt: 0 }, gruppen = new Map();
  for (const id of ids) {
    const e = p.elemente.find((x) => x.id === id); if (!e) continue; const ort = wo(p, e).trim(), n = name(e); let r; try { r = eins(p, e, b); } catch (x) { r = { fehler: x.message }; }
    if (r.fremd) { aus.fremd++; continue; } if (r.gleich || r.ende) { r.ende ? aus.ende++ : aus.gleich++; continue; } if (r.fehler) { aus.fehler.push(r.fehler); continue; }
    aus.geaendert.push(id); aus.rohre += r.rohre || 0; if (r.statt) aus.statt++; aus.hinweise.push(...(r.hinweise || [])); const k = n + "|" + r.text; if (!gruppen.has(k)) gruppen.set(k, { n, text: r.text, orte: [] }); gruppen.get(k).orte.push(ort);
  }
  for (const g of gruppen.values()) { const orte = [...new Set(g.orte.filter(Boolean))]; aus.zeilen.push(`${g.orte.length > 1 ? `${g.orte.length} × ` : ""}${g.n}${orte.length ? ` ${orte.slice(0, 4).join(", ").replace(/, in /g, ", ")}${orte.length > 4 ? " und anderen" : ""}` : ""}: ${g.text}.`); }
  aus.fehler = [...new Set(aus.fehler)]; aus.hinweise = [...new Set(aus.hinweise)]; return aus;
}

// --- Tauschen und kopieren -----------------------------------------------------------------------
/** Gegenstand durch einen anderen ersetzen, möglichst an derselben Stelle → { neu: Id, ort: "gleich" | "anders" } oder { fehler } */
export function ersetzenDurch(p, id, art) {
  const e = p.elemente.find((x) => x.id === id); if (istHeizkoerper(e.art) && istHeizkoerper(art)) { setzen(p, [id], "art", art); return { neu: id, ort: "gleich" }; }
  const raum = raumVon(p, e); if (!raum) return { fehler: `${name(e)} steht in keinem Raum. Dort kann ich nichts tauschen.` };
  const ohne = { ...p, elemente: p.elemente.filter((x) => x.id !== id) }, x = raumAusstatten(ohne, raum, [art], { nochEins: true }).neu[0]; let n = x || null;
  if (!n) { const irgend = p.elemente.filter((r) => r.typ === "raum" && r !== raum).map((r) => raumAusstatten(ohne, r, [art], { nochEins: true }).neu[0]).find(Boolean); if (!irgend) return { fehler: `${KATALOG[art].name} passt dort nicht hin.` }; n = { ...irgend, geschoss: e.geschoss }; }
  // Stand das alte Teil in der Ecke, bleibt das neue in der Ecke
  const u = insWelt({ ...e, p: [0, 0] }, [1, 0]), d = (breiteVon(e) - breiteVon({ ...n, breite: undefined })) / 2, eng = (s) => wieWeit(p, e, [u[0] * s, u[1] * s], 0.1).weg < 0.08, s = d > 0 ? (eng(1) ? d : eng(-1) ? -d : 0) : 0;
  const hier = { ...n, id: neueId("g"), p: insWelt(e, [s, 0]).map((v) => rund(v)), drehung: e.drehung || 0, spiegel: !!e.spiegel }; delete hier.einbau; delete hier.vorwand;
  const probe = { ...p, elemente: [...ohne.elemente, hier] }, passt = !platzHinweise(probe, hier).length; if (!passt && !x) return { fehler: `${KATALOG[art].name} passt dort nicht hin.` };
  loeschen(p, [id]); const neu = passt ? hier : { ...x }; p.elemente.push(neu); if (passt) setzeEinbau(p, neu.id, einbauFuer(p, neu)); return { neu: neu.id, ort: passt ? "gleich" : "anders" };
}
/** Zwei Gegenstände tauschen den Platz */
export function platzTauschen(p, a, b) {
  const A = p.elemente.find((x) => x.id === a), B = p.elemente.find((x) => x.id === b), pa = { p: [...A.p], drehung: A.drehung || 0 }, pb = { p: [...B.p], drehung: B.drehung || 0 };
  const vor = [A, B].reduce((s, e) => s + platzHinweise(p, e).length, 0); hinstellen(p, a, pb); hinstellen(p, b, pa);
  return [a, b].reduce((s, i) => s + platzHinweise(p, p.elemente.find((x) => x.id === i)).length, 0) <= vor;
}
/** Kopieren: ziel = { raum } | { dx, dy } | { geschoss } → { neu: [Ids], fehler? } */
export function kopieren(p, ids, ziel, anzahl = 1) {
  const el = p.elemente.filter((e) => ids.includes(e.id)), neu = [];
  for (let i = 1; i <= anzahl; i++) {
    const l = kopierenIn(p, klon(el), (ziel.dx || 0) * i, (ziel.dy || 0) * i, ziel.raum ? ziel.raum.geschoss : ziel.geschoss || null), k = (l || []).map((x) => (typeof x === "string" ? x : x.id));
    if (ziel.raum) { const voll = k.filter((id) => !inRaum(p, id, ziel.raum)); if (voll.length) { loeschen(p, k); return { neu, fehler: `In „${ziel.raum.name}“ ist kein freier Platz mehr.` }; } }
    neu.push(...k);
  }
  return { neu };
}
export const geschossKopieren = (p, von, nach) => ({ ...geschossUebertragen(p, von, nach), namen: nach.map((g) => (geschoss(p, g) || {}).name) });
/** Fenster oder Türen eines Raums */
export const oeffnungenVon = (p, raeume, art) => [...new Set(raeume.flatMap((r) => oeffnungenAn(p, r).filter((o) => (o.art === "tuer") === (art === "tuer")).map((o) => o.id)).filter(Boolean))];
export const naechste = (p, e, l) => [...l].sort((a, b) => abstand(a.p, e.p) - abstand(b.p, e.p))[0];
