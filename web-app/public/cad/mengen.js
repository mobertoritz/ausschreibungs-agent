// =====================================================================
//  TGA-CAD – Mengen für Ausschreibungen (Rechenkern, ohne Oberfläche)
//  Macht aus der Zeichnung ein einfaches Leistungsverzeichnis: Titel je Gewerk, Positionen mit Menge, Kurz- und Langtext.
//  Grundlage sind materialliste() und die Durchbruchsliste. Die Texte sind eigene, schlichte Vorschläge, keine Standardleistungstexte.
//
//  einstellungen.mengen = { zuschlag (%), daemmung (bool), schellen (bool), schellen_abstand: { rohrart: m }, auftraggeber, aus: { key: true }, texte: { key: { kurz, lang } },
//                           eigene: [{ id, titel, kurz, lang, menge, einheit }] }
//  key bleibt gleich, solange es die Position gibt. Ordnungszahlen werden jedes Mal neu vergeben.
// =====================================================================
import { MEDIEN, geschosseSortiert, istSchlitz, rund } from "./modell.js";
import { ARTEN, geplante } from "./durchbrueche.js";
import { KATALOG } from "./katalog.js";
import { bauteilText, bauteilZusatz, masseText } from "./bauteile.js";
import { gefaessText, materialliste } from "./material.js";
import { rohrName } from "./rohre.js";
import { dbMasse } from "./szene.js";

export const TITEL = { abwasser: "Entwässerung", trinkwasser: "Trinkwasser", heizung: "Heizung", sanitaer: "Sanitärgegenstände", bau: "Durchbrüche und Schlitze", sonst: "Sonstiges" };
export const EINHEITEN = ["m", "m²", "St", "h", "kg", "psch"];
export const KURZ_MAX = 70;
export function einstellung(p) {
  const s = (p.einstellungen || {}).mengen || {}, z = Number(s.zuschlag);
  return { zuschlag: Number.isFinite(z) ? Math.min(50, Math.max(0, z)) : 0, daemmung: s.daemmung !== false, schellen: s.schellen !== false, schellen_abstand: s.schellen_abstand || {}, auftraggeber: s.auftraggeber ?? ((p.plankopf || {}).bauherr || ""), aus: s.aus || {}, texte: s.texte || {}, eigene: s.eigene || [] };
}
const zahl = (x, n = 2) => (+x).toLocaleString("de-DE", { maximumFractionDigits: n }), cm = (x) => zahl(x * 100, 1);
const plus = (a, b) => a.map((x, i) => x + b[i]), und = (l) => (l.length > 1 ? l.slice(0, -1).join(", ") + " und " + l[l.length - 1] : l[0] || "");

// Liefert { geschosse, titel: [{ id, nr, name, positionen: [{ key, oz, kurz, lang, einheit, menge, je, aus, eigen, geaendert }] }], hinweise }
// Weggelassene Positionen (aus) stehen mit drin, aber ohne Ordnungszahl.
export function leistungen(p) {
  const E = einstellung(p), m = materialliste(p), gs = geschosseSortiert(p), topf = new Map(), hinweise = [], faktor = 1 + E.zuschlag / 100;
  const dazu = (titel, key, felder, je, medium) => { if (!topf.has(key)) topf.set(key, { titel, key, je: gs.map(() => 0), medien: new Set(), ...felder }); const x = topf.get(key); x.je = plus(x.je, je); if (medium) x.medien.add(MEDIEN[medium].name); };
  const gewerk = (z) => MEDIEN[z.medium].gewerk;
  for (const z of m.rohre) dazu(gewerk(z), ["rohr", gewerk(z), z.dn, z.rohr, z.material].join("|"), { art: "rohr", reihe: 1, einheit: "m", dn: z.dn, rohr: z.rohr, material: z.material }, z.je, z.medium);
  if (E.daemmung) for (const z of m.rohre) if (gewerk(z) !== "abwasser") dazu(gewerk(z), ["daemmung", gewerk(z), z.dn].join("|"), { art: "daemmung", reihe: 3, einheit: "m", dn: z.dn }, z.je, z.medium);
  if (E.schellen) for (const z of m.schellen) dazu(gewerk(z), ["schelle", gewerk(z), z.da, z.material].join("|"), { art: "schelle", reihe: 2.5, einheit: "St", dn: z.dn, da: z.da, material: z.material }, z.je, z.medium);
  for (const z of m.formstuecke) dazu(gewerk(z), ["form", gewerk(z), z.art, z.dn, z.material].join("|"), { art: "form", reihe: 2, einheit: "St", dn: z.dn, name: z.art, material: z.material }, z.je, z.medium);
  const FBH = { m: "im Estrich verlegen und befestigen, mit Druckprobe. Verlegeabstand und Heizkreise nach Plan", St: "Liefern, montieren und einregulieren. Temperatur und Wassermenge nach Berechnung" };
  for (const z of m.fussboden) dazu("heizung", ["fbh", z.name].join("|"), { art: "fbh", reihe: 5, einheit: z.einheit, dn: 0, name: z.name, lang: `${z.name}${z.einheit === "m" ? " liefern, " : ". "}${FBH[z.einheit]}.` }, z.je);
  const GRUPPE = { sanitaer: "sanitaer", entwaesserung: "abwasser", regen: "abwasser", trinkwasser: "trinkwasser", heizung: "heizung", eigene: "sonst" };
  for (const e of p.elemente) if (e.typ === "gegenstand") {
    const i = gs.findIndex((g) => g.id === e.geschoss), k = KATALOG[e.art] || {}, zusatz = bauteilZusatz(e), b = k.streckbar && !masseText(e) && (e.breite || k.breite), eigen = e.art === "eigenes", name = (eigen ? bauteilText(e) : (k.name || e.name || e.art) + (b ? `, ${cm(b)} cm breit` : "") + zusatz) + gefaessText(e); if (i < 0) continue;
    dazu(GRUPPE[k.gruppe] || "sonst", ["ding", e.art, k.name && !eigen ? "" : e.name || "", b ? cm(b) : "", ...(zusatz ? [zusatz] : []), ...(gefaessText(e) ? [gefaessText(e)] : [])].join("|"), { art: "ding", reihe: 4, einheit: "St", dn: 0, name }, gs.map((_, n) => (n === i ? 1 : 0)));
  }
  for (const e of geplante(p)) if (!e.entfallen && e.status !== "abgelehnt") {
    const i = gs.findIndex((g) => g.id === e.geschoss); if (i < 0) continue;
    const s = istSchlitz(e), mass = s ? `${cm(e.art === "senkrecht" ? e.breite : e.hoehe)} × ${cm(e.tiefe)} cm` : dbMasse(e);
    dazu("bau", ["bau", e.art, mass, s ? "" : cm(e.tiefe)].join("|"), { art: "bau", reihe: s ? 2 : 1, einheit: s ? "m" : "St", dn: Math.max(e.breite, e.hoehe), name: ARTEN[e.art].name, bau: e.art, mass, tiefe: e.tiefe }, gs.map((_, k) => (k === i ? (s ? (e.art === "senkrecht" ? e.hoehe : e.breite) : 1) : 0)));
  }
  const alle = [...topf.values()].map((x) => {
    const lang = x.einheit === "m" && ["rohr", "daemmung", "fbh"].includes(x.art), je = x.je.map((v) => rund(v * (lang ? faktor : 1), 2)), menge = rund(x.je.reduce((a, b) => a + b, 0) * (lang ? faktor : 1), 2), t = vorschlag(x, E), eigen = E.texte[x.key] || {};
    return { titel: x.titel, reihe: x.reihe, art: x.art, name: x.name || "", dn: x.dn, key: x.key, einheit: x.einheit, je, menge, kurz: eigen.kurz || t.kurz, lang: eigen.lang ?? t.lang, vorschlag: t, geaendert: !!E.texte[x.key], aus: !!E.aus[x.key], eigen: false };
  }).filter((x) => x.menge > 0);
  for (const x of E.eigene) alle.push({ titel: TITEL[x.titel] ? x.titel : "sonst", reihe: 9, art: "eigen", name: "", dn: 0, key: x.id, einheit: x.einheit, je: null, menge: rund(x.menge, 3), kurz: x.kurz, lang: x.lang || "", geaendert: false, aus: !!E.aus[x.id], eigen: true });
  const titel = []; let nr = 0;
  for (const [id, name] of Object.entries(TITEL)) {
    const l = alle.filter((x) => x.titel === id).sort((a, b) => a.reihe - b.reihe || (a.eigen ? 0 : a.name.localeCompare(b.name, "de", { numeric: true }) || a.dn - b.dn || a.kurz.localeCompare(b.kurz, "de"))); if (!l.length) continue;
    const da = l.some((x) => !x.aus), t = { id, name, nr: da ? String(++nr).padStart(2, "0") : "", positionen: l }; let k = 0;
    for (const x of l) x.oz = x.aus ? "" : `${t.nr}.${String(++k * 10).padStart(4, "0")}`;
    titel.push(t);
  }
  const rohre = p.elemente.filter((e) => (e.typ === "leitung" || e.typ === "strang") && MEDIEN[e.medium]), vorgabe = [...new Set(rohre.filter((e) => !e.material && !e.rohrart).map((e) => rohrName(p, e)))], unber = rohre.filter((e) => !e.dnFest && !e.dnBerechnet && !(e.abschnitte || []).length && !e.berechnet).length;
  if (unber) hinweise.push(`${unber} ${unber === 1 ? "Leitung ist" : "Leitungen sind"} noch nicht berechnet. Dort zählt die Nennweite aus der Zeichnung.`);
  if (E.schellen && m.schellen.length) hinweise.push("Rohrschellen: Die Abstände kommen aus freien Quellen und sind noch nicht mit Norm oder Hersteller abgeglichen.");
  if (vorgabe.length) hinweise.push(`Wo keine Rohrart gewählt ist, gilt die Vorgabe: ${und(vorgabe)}.`);
  return { geschosse: gs.map((g) => g.name), titel, hinweise };
}
function vorschlag(x, E) {
  const fuer = x.medien.size ? ` für ${und([...x.medien])}` : "", mass = x.rohr ? String(x.rohr).replace(/x/g, " × ") : "";
  if (x.art === "rohr") return { kurz: kuerzen(["Rohr DN " + x.dn, mass, x.material].filter(Boolean).join(", ")), lang: `Rohrleitung DN ${x.dn}${fuer}. Werkstoff: ${x.material}${mass ? `, Abmessung ${mass} mm` : ""}. Liefern und montieren, ${E.schellen ? "mit Verbindungsmaterial. Formstücke und Rohrschellen" : "mit Verbindungs- und Befestigungsmaterial. Formstücke"} in eigenen Positionen.` };
  if (x.art === "schelle") return { kurz: kuerzen(`Rohrschelle für Rohr ${zahl(x.da, 1)} mm, ${x.material}`), lang: `Rohrschelle mit Schalldämmeinlage für Rohr mit ${zahl(x.da, 1)} mm Außendurchmesser (${x.material})${fuer}. Mit Gewindestange, Dübel und Zubehör liefern und montieren. Abstände nach Angabe des Rohrherstellers.` };
  if (x.art === "daemmung") return { kurz: `Rohrdämmung für Rohr DN ${x.dn}`, lang: `Dämmung der Rohrleitung DN ${x.dn}${fuer}. Dicke nach den gesetzlichen Vorgaben und Angabe des Planers. Liefern und montieren, Stöße dicht verklebt.` };
  if (x.art === "form") return { kurz: kuerzen([`${x.name} DN ${x.dn}`, x.material].filter(Boolean).join(", ")), lang: `${x.name} DN ${x.dn}${fuer}, passend zum Rohr${x.material ? ` (${x.material})` : ""}. Liefern und montieren.` };
  if (x.art === "fbh") return { kurz: kuerzen(x.name), lang: x.lang };
  if (x.art === "bau") { const s = x.reihe === 2, wo = { wand: "Wand", decke: "Decke", boden: "Bodenplatte" }[x.bau]; return s ? { kurz: `${x.name} ${x.mass}`, lang: `${x.name} in der Wand, ${x.mass} (${x.bau === "senkrecht" ? "Breite" : "Höhe"} × Tiefe), herstellen. Schutt entsorgen. Ausführung erst nach Freigabe durch den Statiker.` } : { kurz: kuerzen(`${x.name} ${x.mass}, ${wo} ${cm(x.tiefe)} cm`), lang: `${x.name}, ${x.mass}, Dicke ${wo === "Wand" ? "der Wand" : wo === "Decke" ? "der Decke" : "der Bodenplatte"} ${cm(x.tiefe)} cm, herstellen. Schutt entsorgen. Ausführung erst nach Freigabe durch den Statiker.` }; }
  return { kurz: kuerzen(x.name), lang: `${x.name}. Liefern, montieren und anschließen. Fabrikat und Ausführung nach Angabe des Auftraggebers.` };
}
const kuerzen = (t, n = KURZ_MAX) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t; };
const drin = (p) => leistungen(p).titel.map((t) => ({ ...t, positionen: t.positionen.filter((x) => !x.aus) })).filter((t) => t.positionen.length);

// --- Bearbeiten (ändern p.einstellungen.mengen)
export function setze(p, felder) { p.einstellungen = { ...p.einstellungen, mengen: { ...((p.einstellungen || {}).mengen || {}), ...felder } }; }
export function weglassen(p, keys, aus) { const a = { ...einstellung(p).aus }; for (const k of keys) if (aus) a[k] = true; else delete a[k]; setze(p, { aus: a }); }
// text = null: Vorschlag wiederherstellen
export function textSetzen(p, key, text) { const t = { ...einstellung(p).texte }; if (text) t[key] = { kurz: kuerzen(text.kurz), lang: String(text.lang || "").trim() }; else delete t[key]; setze(p, { texte: t }); }
export function eigeneSetzen(p, x) {
  const l = [...einstellung(p).eigene], i = l.findIndex((y) => y.id === x.id), n = 1 + Math.max(0, ...l.map((y) => +String(y.id).replace("eigen", "") || 0));
  const neu = { titel: TITEL[x.titel] ? x.titel : "sonst", kurz: kuerzen(x.kurz), lang: String(x.lang || "").trim(), menge: rund(x.menge, 3), einheit: x.einheit, id: i < 0 ? "eigen" + n : x.id };
  if (i < 0) l.push(neu); else l[i] = neu; setze(p, { eigene: l }); return neu.id;
}
export function eigeneLoeschen(p, id) { weglassen(p, [id], false); setze(p, { eigene: einstellung(p).eigene.filter((x) => x.id !== id) }); }

// --- Ausgabe
// Excel: [Blattname, Zeilen]
export function tabelle(p) {
  const g = leistungen(p).geschosse, z = [["Pos.", "Kurztext", "Menge", "Einheit", ...g, "Langtext"]];
  for (const t of drin(p)) { z.push([t.nr, t.name, null, "", ...g.map(() => null), ""]); for (const x of t.positionen) z.push([x.oz, x.kurz, x.menge, x.einheit, ...(x.je || g.map(() => null)), x.lang]); }
  return ["Mengen", z];
}
const xml = (t) => String(t ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const absatz = (t) => String(t || "").split(/\r?\n/).map((z) => `<p><span>${xml(z)}</span></p>`).join("");
export const PHASEN = { 81: "Leistungsbeschreibung", 83: "Angebotsaufforderung" };
// GAEB DA XML 3.2, Austauschphase 81 (Leistungsbeschreibung) oder 83 (Angebotsaufforderung), ohne Preise
export function gaeb(p, { phase = 83, jetzt = new Date() } = {}) {
  if (!PHASEN[phase]) throw new Error("Diese GAEB-Phase gibt es hier nicht.");
  const titel = drin(p); if (!titel.length) throw new Error("Es ist keine Position ausgewählt.");
  const E = einstellung(p), zwei = (n) => String(n).padStart(2, "0"), tag = `${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())}`, uhr = [jetzt.getHours(), jetzt.getMinutes(), jetzt.getSeconds()].map(zwei).join(":");
  const stufe = (typ, l) => `<BoQBkdn><Type>${typ}</Type><Length>${l}</Length><Num>Yes</Num></BoQBkdn>`;
  const pos = (x, i, k) => `<Item ID="P${i}_${k}" RNoPart="${x.oz.split(".")[1]}"><Qty>${x.menge.toFixed(3)}</Qty><QU>${xml(x.einheit)}</QU><Description><CompleteText><DetailTxt><Text>${absatz(x.lang || x.kurz)}</Text></DetailTxt><OutlineText><OutlTxt><TextOutlTxt>${absatz(x.kurz)}</TextOutlTxt></OutlTxt></OutlineText></CompleteText></Description></Item>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<GAEB xmlns="http://www.gaeb.de/GAEB_DA_XML/DA${phase}/3.2"><GAEBInfo><Version>3.2</Version><VersDate>2013-10</VersDate><Date>${tag}</Date><Time>${uhr}</Time><ProgSystem>TGA-CAD</ProgSystem><ProgName>TGA-CAD von BIM und CAD</ProgName></GAEBInfo>
<PrjInfo><NamePrj>${xml(kuerzen(p.name || "Projekt", 20))}</NamePrj><LblPrj>${xml(kuerzen(p.name || "Projekt", 60))}</LblPrj><Cur>EUR</Cur><CurLbl>Euro</CurLbl></PrjInfo>
<Award><DP>${phase}</DP><AwardInfo><Cur>EUR</Cur><CurLbl>Euro</CurLbl></AwardInfo><OWN><Address><Name1>${xml(kuerzen(E.auftraggeber || "Auftraggeber", 40))}</Name1></Address></OWN>
<BoQ ID="LV1"><BoQInfo><Name>TGA</Name><LblBoQ>${xml(kuerzen("Haustechnik " + (p.name || ""), 60))}</LblBoQ><Date>${tag}</Date><OutlCompl>AllTxt</OutlCompl>${stufe("BoQLevel", 2)}${stufe("Item", 4)}</BoQInfo><BoQBody>
${titel.map((t, i) => `<BoQCtgy ID="T${i + 1}" RNoPart="${t.nr}"><LblTx>${absatz(t.name)}</LblTx><BoQBody><Itemlist>\n${t.positionen.map((x, k) => pos(x, i + 1, k + 1)).join("\n")}\n</Itemlist></BoQBody></BoQCtgy>`).join("\n")}
</BoQBody></BoQ></Award></GAEB>
`;
}
