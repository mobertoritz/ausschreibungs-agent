// =====================================================================
//  TGA-CAD – Leitungen automatisch führen (Rechenkern, ohne Oberfläche)
//  Läuft im Browser, im Worker und in den Tests.
//
//  Verfahren: Aus Wänden, Anschlüssen, Bereichen und schon verlegten Leitungen entsteht ein Netz
//  möglicher Wege. Jeder Meter, jeder Bogen und jeder Wanddurchbruch hat einen „Preis“ aus den
//  Routing-Einstellungen. Gesucht wird der günstigste Weg (Dijkstra), Gegenstand für Gegenstand an das
//  schon vorhandene Netz (Steinerbaum-Näherung nach Takahashi/Matsuyama, mehrere Reihenfolgen).
//  Danach werden Abwasser-Abzweige in Fließrichtung mit 45° gezeichnet und das Ergebnis mit netz() geprüft.
//
//  Eine KI kann mitreden (routing-ki.js): Sie liefert nur Wunschwege und Verlegeart je Medium
//  (opt.plan). Gezeichnet und geprüft wird immer hier.
//
//  Neue Regel ergänzen: ein Eintrag in REGELN, dann in kostenAn() oder kante() auswerten.
//  Das Einstellungsfenster baut sich aus REGELN selbst auf. Zahlen sind Erfahrungswerte, kein Normtext.
// =====================================================================
import { begradigen, preisVon } from "./begradigen.js";
import { zirkulationNoetig, zirkulationsEnden } from "./zirkulation.js";
import { MEDIEN, PFEILE, dnBei, punktZ, neuesElement, netz, passt, anschluesse, insWelt, abstand, lot, imUmriss, rund, hindernis, durchGeraete, freieSeite, geschoss as geschossVon } from "./modell.js";
import { KATALOG } from "./katalog.js";
import { eintrag } from "./bauteile.js";
import { fremderKreis, getrennt, imRuecklauf, istErzeuger, kreisVon, pufferFehlt } from "./heizkette.js";
import { pufferSetzen } from "./ganzes-haus-platz.js";
import { daemmungEng, daemmungVon } from "./daemmung.js";
import { bauAus, lagenVon, radius } from "./hoehen.js";
import { einbauen, istKeller, setzeEinbau } from "./einbau.js";
import { WERTE, vorwandZonen } from "./praxisregeln.js";
import { praxisPruefen, praxisZahl } from "./praxis-pruefen.js";

export const REIHENFOLGE = ["sw", "mw", "rw", "lu", "tww", "twk", "twz", "hvl", "hrl"]; // große, unflexible Leitungen zuerst
const PARTNER = { hvl: "hrl", hrl: "hvl", twk: "tww", tww: "twz", twz: "tww" };
const WARM = new Set(["tww", "twz", "hvl", "hrl"]), KALT_NAH = 0.6; // Aufpreis je Meter, den Kaltwasser zu dicht neben einer warmen Leitung läuft
const GEIST = 1; // so viel Umweg in m (an der Wand die Hälfte), den das Abwasser macht, um später eine Kreuzung mit Wasser oder Heizung zu sparen
const KREUZUNG_3D = 1.2; // in 3D braucht jede Kreuzung Platz in der Höhe, im Fußboden ist davon wenig
// So lang darf eine Anschlussleitung ohne Belüftung sein: große Rohre laufen seltener voll, dort ist mehr erlaubt
export const laengeOhneLuft = (R, dn) => (dn >= 80 ? Math.max(R.laengeMax, WERTE.anschlussGross) : R.laengeMax);
const TUERRAND = WERTE.tuerLaibung + 0.03;
const PARALLEL = 0.8; // Aufpreis je Meter dicht neben der eigenen Leitung
const NAH = { abwasser: 0.3, trinkwasser: 0.15, heizung: 0.05, tww: 0.3 }; // so viel Rohr ist ein Meter kürzerer Weg zu einem Gegenstand wert, bei Warmwasser mehr (Wartezeit)
const PAAR = { hrl: "hvl", twz: "tww" };
const ZUM_VERBRAUCHER = new Set(["twk", "tww", "hvl"]); // Zeichenrichtung = Fließrichtung

// --- Routing-Einstellungen ---------------------------------------------------------------------
const je = (abwasser, trinkwasser, heizung) => ({ abwasser, trinkwasser, heizung });
export const REGELN = [
  { id: "wandnah", name: "An Wänden entlang", art: "wahl", wahl: [[0, "egal, kurzer Weg zählt"], [1, "lieber an der Wand"], [3, "möglichst immer an der Wand"]], standard: je(3, 3, 1), hilfe: "Je stärker, desto eher nimmt die Leitung einen Umweg an der Wand statt quer durch den Raum." },
  { id: "wandabstand", name: "Abstand zur Wand", art: "zahl", einheit: "cm", min: 0, max: 50, schritt: 1, faktor: 100, standard: je(0.1, 0.06, 0.1), hilfe: "Von Wandoberfläche bis Mitte der ersten Leitung." },
  { id: "bodenabstand", name: "Abstand zur Wand im Fußboden", art: "zahl", einheit: "cm", min: 0, max: 50, schritt: 1, faktor: 100, standard: je(WERTE.trasseWand, WERTE.trasseWand, WERTE.trasseWand), hilfe: "Von der Wand bis zum Rohr samt Dämmung, damit der Estrich am Rand voll aufliegt. Vor einer Vorwand und am Anschluss gilt das nicht. 0 = nicht beachten." },
  { id: "abstand", name: "Abstand zwischen Leitungen", art: "zahl", einheit: "cm", min: 2, max: 50, schritt: 1, faktor: 100, standard: je(0.15, 0.08, 0.08), hilfe: "Von Mitte zu Mitte, auch zu anderen Gewerken." },
  { id: "kaltabstand", name: "Kaltwasser neben warmen Leitungen", art: "zahl", einheit: "cm", min: 0, max: 100, schritt: 1, faktor: 100, gewerke: ["trinkwasser"], standard: je(0, 0.15, 0), hilfe: "Von Mitte zu Mitte, wo Kaltwasser neben Warmwasser, Zirkulation oder Heizung herläuft, damit es kühl bleibt. An Anschlüssen und im Schacht geht es enger. Der Wert ist eine Annahme, eine feste Vorgabe dafür ist uns nicht bekannt." },
  { id: "bogen", name: "Bögen vermeiden", art: "zahl", einheit: "m Umweg", min: 0, max: 5, schritt: 0.1, standard: je(1, 0.9, 0.9), hilfe: "So viel Umweg ist ein eingesparter Bogen wert." },
  { id: "durchbruch", name: "Wanddurchbrüche vermeiden", art: "zahl", einheit: "m Umweg", min: 0, max: 20, schritt: 0.5, standard: je(2, 1.5, 2), hilfe: "So viel Umweg ist ein eingesparter Durchbruch wert." },
  { id: "aussenwand", name: "Durch Außenwände führen", art: "janein", standard: je(false, false, false), hilfe: "Aus: Außenwände sind tabu. Nur zum Kanalanschluss und zur Wärmepumpe draußen geht es trotzdem einmal gerade hindurch." },
  { id: "tueren", name: "Durch Türöffnungen", art: "wahl", wahl: [["gern", "gern, spart den Durchbruch"], ["wand", "wie eine Wand behandeln"], ["nie", "nie"]], standard: je("wand", "gern", "gern"), hilfe: "Leitungen im Fußbodenaufbau dürfen meist durch die Tür, Leitungen in der Vorwand nicht." },
  { id: "kreuzung", name: "Kreuzungen vermeiden", art: "zahl", einheit: "m Umweg", min: 0, max: 10, schritt: 0.1, standard: je(0.5, 0.4, 0.4), hilfe: "So viel Umweg ist eine eingesparte Kreuzung mit einer anderen Leitung wert." },
  { id: "verlegeart", name: "Anschlussart", art: "wahl", wahl: [["baum", "mit Abzweigen (T-Stücke)"], ["reihe", "Reihe, von Gegenstand zu Gegenstand"], ["einzel", "jeder Gegenstand einzeln zum Strang"]], standard: je("baum", "baum", "baum"), hilfe: "Reihe durchströmt alle Anschlüsse, Einzelleitungen sparen verdeckte Verbinder." },
  { id: "winkel", name: "Richtungswechsel", art: "wahl", wahl: [[45, "45° in Fließrichtung"], [90, "90°"]], standard: je(45, 90, 90), hilfe: "45° zeichnet Abzweige und Bögen schräg in Fließrichtung." },
  { id: "schraege", name: "Länge der 45°-Schräge", art: "zahl", einheit: "cm", min: 5, max: 100, schritt: 1, faktor: 100, standard: je(0.15, 0.1, 0.1), hilfe: "Maß in x- und y-Richtung, nur bei 45°." },
  { id: "stich", name: "Anschluss außerhalb des Bereichs", art: "zahl", einheit: "m", min: 0, max: 10, schritt: 0.1, standard: je(1, 1, 1), hilfe: "Nur bei „in meinen Bereichen“: So weit darf die Leitung zwischen Gegenstand und Bereich frei laufen." },
  { id: "meiden", name: "Räume meiden", art: "text", platzhalter: "z. B. Schlafen, Wohnen", standard: je("Schlaf, Kind, Treppe", "Schlaf, Kind, Treppe", "Treppe"), hilfe: "Raumnamen oder Wortteile, mit Komma getrennt. Die Leitung geht dort nur durch, wenn der Umweg sehr lang wäre." },
  { id: "bevorzugen", name: "Räume bevorzugen", art: "text", platzhalter: "z. B. Flur, Diele", standard: je("", "", ""), hilfe: "Raumnamen oder Wortteile, mit Komma getrennt. Dort läuft die Leitung lieber, zum Beispiel gebündelt durch den Flur." },
  { id: "hoehe", name: "Höhe über Fußboden", art: "zahl", einheit: "cm", min: -300, max: 400, schritt: 1, faktor: 100, standard: je(-0.1, -0.05, -0.05), hilfe: "Minus = im Fußbodenaufbau. Wird an der Leitung gespeichert." },
  { id: "gefaelle", name: "Gefälle", art: "zahl", einheit: "%", min: 0, max: 10, schritt: 0.1, gewerke: ["abwasser"], standard: je(1, 0, 0), hilfe: "Steht an der Leitung und geht in den Hinweis zur nötigen Höhe ein." },
  { id: "laengeMax", name: "Hinweis ab Anschlusslänge", art: "zahl", einheit: "m", min: 1, max: 50, schritt: 0.5, gewerke: ["abwasser"], standard: je(4, 0, 0), hilfe: "Längere Wege bis zum Fallstrang werden gemeldet, weil sie oft eine Belüftung brauchen. Vorgabe aus frei zugänglichen Quellen, noch nicht mit der Norm abgeglichen." },
  { id: "zirkulation", name: "Zirkulation", art: "wahl", wahl: [["auto", "anlegen, wenn sinnvoll"], ["immer", "immer anlegen"], ["nie", "nicht anlegen"]], gewerke: ["trinkwasser"], standard: je("nie", "auto", "nie"), hilfe: "Sinnvoll heißt: mehrere Wohnungen an einem Speicher oder mehr als 3 Liter Wasser in der Leitung bis zur letzten Zapfstelle. Die Zirkulation läuft neben dem Warmwasser zum Speicher zurück." },
  // Nur beim Verlegen in 3D (hoehen.js, routing-3d.js)
  { id: "lage", drei: true, name: "Höhenlage", art: "wahl", wahl: [["auto", "von selbst wählen"], ["boden", "im Fußbodenaufbau"], ["vorwand", "in der Vorwand"], ["decke", "unter der Decke", ["trinkwasser", "heizung"]], ["darunter", "unter der Decke darunter bzw. Bodenplatte"]], standard: je("auto", "auto", "auto"), hilfe: "Von selbst: im Fußboden und an der Wand in der Vorwand. Im Keller Wasser und Heizung unter der Decke. Abwasser im untersten Geschoss unter der Bodenplatte. Passt Abwasser nicht in den Fußboden, geht es unter die Decke darunter." },
  { id: "deckendurchbruch", drei: true, name: "Decke außerhalb des Schachts durchbohren", art: "janein", standard: je(true, false, false), hilfe: "Aus: Leitungen gehen nur im Schacht oder direkt am Strang durch die Decke." },
  { id: "daemmart", drei: true, gewerke: ["trinkwasser", "heizung"], name: "Dämmung der Rohre", art: "wahl", wahl: [["auto", "nach Rohr und Lage"], ["fest", "überall gleich dick"]], standard: je("fest", "auto", "auto"), hilfe: "Von selbst: in Schacht und Keller, unter der Decke und im Fußboden über dem Keller die volle Dicke (warme Rohre 20 mm, ab DN 25 dann 30 mm, ab DN 40 so dick wie das Rohr), im beheizten Bereich 9 mm. Kaltes Wasser 9 bis 13 mm. Werte aus dem Internet, nicht mit der Norm abgeglichen." },
  { id: "daemmung", drei: true, name: "Dicke, wenn überall gleich", art: "zahl", einheit: "cm", min: 0, max: 10, schritt: 0.1, faktor: 100, standard: je(0, 0.009, 0.009), hilfe: "Gilt nur bei „überall gleich dick“. Zählt beim Platzbedarf und bei den Zusammenstößen mit." },
];
export const standardRegeln = () => Object.fromEntries(["abwasser", "trinkwasser", "heizung"].map((g) => [g, Object.fromEntries(REGELN.map((r) => [r.id, r.standard[g]]))]));
// Wert einer Regel prüfen: gibt ihn in erlaubten Grenzen zurück, undefined = Unsinn
export function regelWert(gewerk, id, v) {
  const r = REGELN.find((x) => x.id === id); if (!r || v == null) return undefined;
  if (r.art === "zahl") { const f = r.faktor || 1; return Number.isFinite(v) ? Math.min(r.max / f, Math.max(r.min / f, v)) : undefined; }
  if (r.art === "janein") return v === true;
  if (r.art === "wahl") return r.wahl.some((w) => w[0] === v && (!w[2] || w[2].includes(gewerk))) ? v : undefined;
  return String(v).slice(0, 300);
}
// Gemerkte Vorlieben des Anwenders (gedaechtnis.js): gelten in jedem Projekt, bis im Projekt selbst etwas anderes eingestellt ist.
// Vorlieben für einen Raum („im Flur an der Wand“) stehen in regeln[gewerk].raeume = [{ raum, wandnah?, wandabstand? }].
let vorlieben = [];
export const vorliebenSetzen = (liste) => { vorlieben = (Array.isArray(liste) ? liste : []).filter((v) => v && v.aktiv !== false); };
export const vorliebenVon = (art) => vorlieben.filter((v) => v.art === art);
// Gespeicherte Werte über die Vorgaben legen; Unsinn fällt auf die Vorgabe zurück
export function regelnAus(gespeichert) {
  const s = standardRegeln();
  for (const v of vorliebenVon("routing")) for (const g of v.gewerk ? [v.gewerk] : Object.keys(s)) {
    if (!s[g] || v.regel === "raeume") continue;
    const w = regelWert(g, v.regel, v.wert); if (w === undefined) continue;
    if (!v.raum) s[g][v.regel] = v.dazu && s[g][v.regel] ? s[g][v.regel] + ", " + w : w;
    else if (v.regel === "wandnah" || v.regel === "wandabstand") {
      const l = (s[g].raeume = s[g].raeume || []), x = l.find((y) => y.raum === v.raum);
      if (x) x[v.regel] = w; else l.push({ raum: v.raum, [v.regel]: w });
    }
  }
  for (const g of Object.keys(s)) for (const r of REGELN) {
    const w = regelWert(g, r.id, gespeichert && gespeichert[g] && gespeichert[g][r.id]);
    if (w !== undefined) s[g][r.id] = w;
  }
  // Eine eigene Dicke gilt überall, auch in Projekten von früher ohne die Wahl „nach Rohr und Lage“
  for (const g of Object.keys(s)) { const e = gespeichert && gespeichert[g]; if (e && Number.isFinite(e.daemmung) && !e.daemmart) s[g].daemmart = "fest"; }
  return s;
}

// --- Was muss wohin? -------------------------------------------------------------------------
export const spur = (punkte) => punkte.map((q) => rund(q[0], 3) + "," + rund(q[1], 3) + (q[2] != null ? "," + rund(q[2], 3) : "")).join(";");
// Festgehaltene Leitungen (fest: true) fasst kein automatischer Schritt an, auch nicht mit „alles ersetzen“
export const istAuto = (e) => e.typ === "leitung" && !!e.auto;
export const vonHandGeaendert = (e) => istAuto(e) && e.auto.spur !== spur(e.punkte);
export function nameVon(p, e) {
  if (!e) return "Leitung";
  if (e.typ === "strang") return "Strang " + (e.strang || MEDIEN[e.medium].kurz);
  if (e.typ === "leitung") return "Leitung " + MEDIEN[e.medium].kurz;
  const r = p.elemente.find((x) => x.typ === "raum" && x.geschoss === e.geschoss && imUmriss(x.umriss, insWelt(e, [0, 0.1])));
  return ((KATALOG[e.art] || {}).name || "Gegenstand").replace(/ \d+ ×.*$/, "") + (r && r.name ? ` (${r.name})` : "");
}
// Ziele (Strang, Quelle, Kanal) und anzuschließende Punkte eines Mediums auf einem Geschoss.
// Mit Pufferspeicher gibt es bei der Heizung zwei Kreise: x.kreis "e" (Wärmepumpe bis Puffer) und "v" (Puffer bis Heizflächen), sie dürfen sich nicht berühren
export function anschlussListe(p, gid, medium) {
  const M = MEDIEN[medium], abw = M.gewerk === "abwasser", ziele = [], enden = [], straenge = [], trennt = getrennt(p, gid, medium);
  for (const e of p.elemente) {
    if (e.geschoss !== gid) continue;
    if (e.typ === "strang") {
      const pf = PFEILE[e.pfeil];
      if (medium === "lu") { if (e.medium === "lu" || (pf.oben === "lueftung" && passt(e.medium, "lu"))) straenge.push(e); }
      else if (e.medium === medium || (abw && e.medium === "mw" && medium !== "mw")) { if (!(e.pfeil === "durch_lueftung" || (abw && e.pfeil === "start_auf"))) straenge.push(e); }
      continue;
    }
    if (e.typ !== "gegenstand") continue;
    const k = eintrag(e);
    for (const a of anschluesse(e, p.massstab)) {
      if (a.richtung === 0 && a.id === "druck") continue; // Druckleitung der Hebeanlage: von Hand, eigenes Ziel
      const x = { el: e, a, p: [a.p[0], a.p[1]], dn: a.dn, kreis: trennt ? kreisVon(p, e, a) : "" };
      if (abw && medium !== "lu") {
        if (k.ende) { if (passt(a.medium, medium)) ziele.push(x); continue; }
        if (k.schacht) { if (medium === "sw") x.schacht = true, enden.push(x); continue; }
      }
      if (a.medium !== medium) continue;
      const quelle = !abw && ((k.quelle === medium) || (medium === "hrl" && k.quelle === "hvl") || (medium === "twz" && k.quelle === "tww") || /_v$/.test(a.id));
      if (quelle) ziele.push(x); else enden.push(x);
    }
  }
  const xs = straenge.map((e) => ({ el: e, a: { id: "strang" }, p: [e.p[0], e.p[1]], dn: e.dn, kreis: trennt ? "v" : "" }));
  if (!ziele.length) {
    const s = enden.filter((x) => x.schacht);
    if (!xs.length && s.length) return { ziele: s, enden: enden.filter((x) => !x.schacht) };
    return { ziele: xs, enden: enden.filter((x) => !x.schacht || xs.length) };
  }
  // Quelle auf diesem Geschoss: Stränge müssen versorgt werden. Abwasser: nur Stränge, die hier enden; die anderen gehen weiter nach unten.
  for (const x of xs) if (abw && medium !== "lu" && PFEILE[x.el.pfeil].unten === "leitung") ziele.push(x); else enden.push(x);
  return { ziele, enden };
}
// Welcher Anschluss eines Mediums hängt schon an einem Ziel? Liefert { ziele, enden: [{ …, verbunden }] }
export function anschlussStand(p, gid, medium) {
  const l = anschlussListe(p, gid, medium), nz = netz(p, { medien: MEDIEN[medium].gewerk === "abwasser" ? ["sw", "mw", "rw", "lu"] : [medium] }), nr = new Map(), teil = new Map();
  nz.netze.forEach((t, i) => t.knoten.forEach((k) => teil.set(k, i))); for (const k of nz.knoten) for (const a of k.an) nr.set(a.el + "|" + a.anschluss, teil.get(k.id));
  const von = (x) => nr.get(x.el.id + "|" + x.a.id), w = new Set(l.ziele.map(von).filter((t) => t != null));
  return { ziele: l.ziele, enden: l.enden.map((x) => ({ ...x, verbunden: von(x) != null && w.has(von(x)) })) };
}
export function medienMitBedarf(p, gid) {
  const liste = REIHENFOLGE.filter((m) => m !== "mw" && anschlussListe(p, gid, m).enden.length);
  // Zirkulation: auch dort, wo nur ihr Strang endet oder sie ohne Strang vom Speicher zur Leitung führt
  if (!liste.includes("twz") && liste.includes("tww")) {
    const sp = anschlussListe(p, gid, "twz").ziele, strang = sp.some((x) => x.el.typ === "strang" && (PFEILE[x.el.pfeil].oben === "leitung") !== (PFEILE[x.el.pfeil].unten === "leitung"));
    if (strang || (sp.some((x) => x.el.typ === "gegenstand") && zirkulationNoetig(p).noetig)) liste.splice(liste.indexOf(liste.includes("twk") ? "twk" : "tww") + 1, 0, "twz");
  }
  return liste;
}

// --- Drehung des Gebäudes: gerechnet wird in einem System, das an den Wänden ausgerichtet ist ------
export function hauptwinkel(p, gid) {
  const korb = new Map();
  for (const w of p.elemente) {
    if (w.typ !== "wand" || w.geschoss !== gid) continue;
    let g = (Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]) * 180) / Math.PI;
    g = ((g % 90) + 90) % 90; const l = abstand(w.a, w.b), k = Math.round(g) % 90;
    const x = korb.get(k) || { l: 0, s: 0 }; x.l += l; x.s += l * (g > 89.5 ? g - 90 : g); korb.set(k, x);
  }
  const best = [...korb.values()].sort((a, b) => b.l - a.l)[0];
  return best ? (best.s / best.l) * (Math.PI / 180) : 0;
}

// --- Wohnungen -------------------------------------------------------------------------------------
// Räume, die über Türen zusammenhängen, ohne durchs Treppenhaus zu gehen. Ab drei Räumen gilt das als Wohnung.
// Liefert eine Funktion Punkt → Nummer der Wohnung, 0 = Treppenhaus, null = weder noch. Ohne Treppenhaus auf dem Geschoss: null statt Funktion.
export function wohnungen(p, gid) {
  const raeume = p.elemente.filter((e) => e.typ === "raum" && e.geschoss === gid), treppe = (r) => /treppe/i.test(r.name || "");
  if (!raeume.some(treppe)) return null;
  const waende = new Map(p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid).map((w) => [w.id, w])), gruppe = raeume.map((_, i) => i);
  const bei = (q) => raeume.findIndex((r) => imUmriss(r.umriss, q));
  for (const o of p.elemente) {
    const w = o.typ === "oeffnung" && o.art !== "fenster" && waende.get(o.wand); if (!w) continue;
    const l = abstand(w.a, w.b) || 1, u = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l], m = [w.a[0] + u[0] * o.abstand, w.a[1] + u[1] * o.abstand], d = w.dicke / 2 + 0.08;
    const [a, b] = [1, -1].map((s) => bei([m[0] - u[1] * d * s, m[1] + u[0] * d * s]));
    if (a < 0 || b < 0 || treppe(raeume[a]) || treppe(raeume[b]) || gruppe[a] === gruppe[b]) continue;
    const alt = gruppe[b]; gruppe.forEach((g, i) => { if (g === alt) gruppe[i] = gruppe[a]; });
  }
  return (q) => { const i = bei(q); return i < 0 ? null : treppe(raeume[i]) ? 0 : gruppe.filter((g) => g === gruppe[i]).length >= 3 ? gruppe[i] + 1 : null; };
}

// --- Umgebung eines Geschosses im gedrehten System --------------------------------------------------
// waendeVon: Wände, Türen und Räume aus einem anderen Geschoss (Leitungen, die unter der Decke darunter laufen)
function umgebung(p, eigenes, waendeVon) {
  const gid = waendeVon || eigenes;
  const w = hauptwinkel(p, gid), c = Math.cos(w), s = Math.sin(w);
  const hin = (q) => [q[0] * c + q[1] * s, -q[0] * s + q[1] * c], her = (q) => [rund(q[0] * c - q[1] * s), rund(q[0] * s + q[1] * c)];
  const tueren = new Map();
  for (const o of p.elemente) if (o.typ === "oeffnung" && o.geschoss === gid && o.art === "tuer") tueren.set(o.wand, [...(tueren.get(o.wand) || []), [o.abstand - o.breite / 2, o.abstand + o.breite / 2]]);
  const waende = [], raeume = [], bereiche = [];
  for (const e of p.elemente) {
    if (e.geschoss !== (e.typ === "bereich" ? eigenes : gid)) continue;
    if (e.typ === "wand") {
      const a = hin(e.a), b = hin(e.b), l = abstand(a, b);
      if (l < 0.01) continue;
      const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], h = e.dicke / 2, v = e.art === "aussen" ? h : 0;
      waende.push({ a, u, l, h, v, dicke: e.dicke, aussen: e.art === "aussen", tueren: tueren.get(e.id) || [],
        box: [Math.min(a[0], b[0]) - h - v, Math.min(a[1], b[1]) - h - v, Math.max(a[0], b[0]) + h + v, Math.max(a[1], b[1]) + h + v] });
    } else if (e.typ === "raum") raeume.push({ name: `${e.name || ""} ${e.nutzung || ""}`.toLowerCase(), umriss: e.umriss.map(hin) });
    else if (e.typ === "bereich") bereiche.push({ art: e.art, medien: e.medien || [], umriss: e.umriss.map(hin) });
  }
  // Draußen = in mindestens einer der vier Richtungen steht keine Außenwand mehr
  const aussen = waende.filter((x) => x.aussen).map((x) => [x.a, plus(x.a, x.u, x.l)]);
  const draussen = (q) => aussen.length > 0 && [0, 1].some((i) => [-1, 1].some((v) => !aussen.some(([a, b]) => {
    const j = 1 - i, d = b[j] - a[j], t = (q[j] - a[j]) / d;
    return Math.abs(d) > 1e-6 && t >= -1e-6 && t <= 1 + 1e-6 && (a[i] + (b[i] - a[i]) * t - q[i]) * v > 0;
  })));
  // Trennt die Wand an dieser Stelle zwei Wohnungen oder eine Wohnung vom Treppenhaus?
  const wohnung = wohnungen(p, gid), merke = new Map();
  const trennt = (x, t) => {
    if (!wohnung) return false;
    const s = waende.indexOf(x) + "|" + Math.round(t * 5);
    if (!merke.has(s)) { const m = plus(x.a, x.u, t), d = x.h + 0.08, [a, b] = [1, -1].map((v) => wohnung(her([m[0] - x.u[1] * d * v, m[1] + x.u[0] * d * v]))); merke.set(s, a != null && b != null && a !== b); }
    return merke.get(s);
  };
  return { hin, her, waende, raeume, bereiche, draussen, trennt, zonen: vorwandZonen(p, eigenes).map((z) => z.map(hin)) };
}

// --- Halde für die Wegsuche ---------------------------------------------------------------------
class Halde {
  constructor() { this.k = []; this.v = []; }
  rein(k, v) { const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v); while (i) { const j = (i - 1) >> 1; if (K[j] <= k) break; K[i] = K[j]; V[i] = V[j]; i = j; } K[i] = k; V[i] = v; }
  raus() { const r = [this.k[0], this.v[0]]; this.weg(); return r; }
  weg() { // das kleinste Stück entfernen
    const K = this.k, V = this.v, k = K.pop(), v = V.pop(), n = K.length;
    if (n) { let i = 0; for (;;) { let j = 2 * i + 1; if (j >= n) break; if (j + 1 < n && K[j + 1] < K[j]) j++; if (K[j] >= k) break; K[i] = K[j]; V[i] = V[j]; i = j; } K[i] = k; V[i] = v; }
  }
  get leer() { return !this.k.length; }
}

// --- Suchraster eines Mediums --------------------------------------------------------------------
// Rasterlinien liegen dort, wo Leitungen sinnvoll laufen: Anschlüsse, parallel zu Wänden, Mitte der Bereiche,
// neben vorhandenen Leitungen; dazwischen aufgefüllt.
class Raster {
  constructor(u, R, o) {
    Object.assign(this, { u, R, o });
    const fest = [[], []], weich = [[], []];
    for (const q of o.punkte) for (const i of [0, 1]) fest[i].push(q[i]);
    for (const w of u.waende) {
      const i = Math.abs(w.u[0]) > 0.9999 ? 1 : Math.abs(w.u[1]) > 0.9999 ? 0 : -1;
      if (i >= 0) for (const s of [-1, 1]) for (const n of [0, 1, 2, 3]) for (const d of new Set([R.wandabstand, ...(o.boden ? [o.boden] : []), ...(R.raeume || []).map((x) => x.wandabstand ?? R.wandabstand)])) weich[i].push(w.a[i] + s * (w.h + d + n * R.abstand));
    }
    for (const w of u.waende) for (const x of w.tueren) for (const t of [(x[0] + x[1]) / 2, x[0] + TUERRAND, x[1] - TUERRAND]) { const q = plus(w.a, w.u, t); weich[Math.abs(w.u[0]) > 0.7 ? 0 : 1].push(q[Math.abs(w.u[0]) > 0.7 ? 0 : 1]); }
    for (const b of u.bereiche) if (b.art !== "sperre") for (const i of [0, 1]) {
      const v = b.umriss.map((q) => q[i]), lo = Math.min(...v), hi = Math.max(...v);
      weich[i].push((lo + hi) / 2, (lo + hi) / 2 - R.abstand, (lo + hi) / 2 + R.abstand, ...v.flatMap((x) => [x - 0.03, x + 0.03]));
    } else for (const q of b.umriss) for (const i of [0, 1]) weich[i].push(q[i] - 0.05, q[i] + 0.05);
    for (const f of o.fremd) if (!f.geist) for (const i of [0, 1]) if (Math.abs(f.a[i] - f.b[i]) < 1e-3) for (const n of [-2, -1, 1, 2]) weich[i].push(f.a[i] + n * (f.soll || R.abstand));
    for (const x of o.saeulen || []) for (const i of [0, 1]) weich[i].push(x.p[i] - x.r - 0.005, x.p[i] + x.r + 0.005);
    for (const g of o.geraete || []) if (!g.schmal) for (const i of [0, 1]) for (const n of [0, 1, 2]) weich[i].push(g.box[i] - 0.03 - n * R.abstand, g.box[i + 2] + 0.03 + n * R.abstand);
    for (const l of o.wege) for (const q of l) for (const i of [0, 1]) weich[i].push(q[i]);
    this.linien = [0, 1].map((i) => {
      const alle = [...fest[i], ...weich[i]], lo = Math.min(...alle, ...u.waende.map((w) => w.box[i])) - 0.5, hi = Math.max(...alle, ...u.waende.map((w) => w.box[i + 2])) + 0.5;
      const f = [...new Set(fest[i].map((x) => rund(x, 5)))].sort((a, b) => a - b), l = [...f];
      const frei = (x, d) => !l.some((y) => Math.abs(x - y) < d);
      for (const x of weich[i]) if (frei(x, 0.03)) l.push(x);
      const raster = Math.max(0.25, (hi - lo) / 90);
      l.push(lo, hi); l.sort((a, b) => a - b);
      const r = [];
      for (let k = 0; k < l.length; k++) { r.push(l[k]); if (k + 1 < l.length) { const n = Math.floor((l[k + 1] - l[k]) / raster); for (let j = 1; j <= n; j++) r.push(l[k] + ((l[k + 1] - l[k]) * j) / (n + 1)); } }
      return r;
    });
    [this.X, this.Y] = this.linien; this.nx = this.X.length; this.ny = this.Y.length;
    const n = this.nx * this.ny;
    this.kx = new Float64Array(n).fill(-1); this.ky = new Float64Array(n).fill(-1); this.kn = new Float64Array(n).fill(-1);
    this.nb = new Map(); this.DD = new Float64Array(n * 2); this.VV = new Int32Array(n * 2); this.FF = new Uint8Array(n * 2); this.ZZ = new Uint8Array(n);
    this.eigen = new Set(); // Knoten der eigenen Anschlüsse: hier kein Aufschlag für „fremder Anschluss“
    this.mit = u.bereiche.filter((b) => b.art === "sperre" ? (!b.medien.length || b.medien.includes(o.medium)) : true);
  }
  punkt(k) { return [this.X[k % this.nx], this.Y[(k / this.nx) | 0]]; }
  knoten(q) {
    const f = (L, v) => { let a = 0, b = L.length - 1; while (a < b) { const m = (a + b) >> 1; if (L[m] < v - 1e-4) a = m + 1; else b = m; } return a > 0 && Math.abs(L[a - 1] - v) < Math.abs(L[a] - v) ? a - 1 : a; };
    return f(this.Y, q[1]) * this.nx + f(this.X, q[0]);
  }
  // Rasterknoten auf einer Strecke (für vorhandene Leitungen)
  aufStrecke(a, b) {
    const r = [], l = [Math.min(a[0], b[0]) - 1e-3, Math.min(a[1], b[1]) - 1e-3, Math.max(a[0], b[0]) + 1e-3, Math.max(a[1], b[1]) + 1e-3];
    for (let j = 0; j < this.ny; j++) if (this.Y[j] >= l[1] && this.Y[j] <= l[3]) for (let i = 0; i < this.nx; i++) if (this.X[i] >= l[0] && this.X[i] <= l[2] && lot(a, b, [this.X[i], this.Y[j]]).d < 0.004) r.push(j * this.nx + i);
    return r;
  }
  // Preis je Meter an einer Stelle, Infinity = verboten
  kostenAn(q) {
    const { u, R, o } = this;
    const rand = o.boden ? TUERRAND - 0.005 : 0; // im Fußboden durch die Tür: Abstand zur Laibung
    let nahWunsch = Infinity; for (const l of o.wege) for (let i = 1; i < l.length; i++) nahWunsch = Math.min(nahWunsch, lot(l[i - 1], l[i], q).d);
    let f = 1, wand = Infinity, drin = null, tuer = false, laibung = false, stelle = 0;
    if (!o.ohneSperren) for (const b of this.mit) if (b.art === "sperre" && (imUmriss(b.umriss, q) || b.umriss.some((a, i) => lot(a, b.umriss[(i + 1) % b.umriss.length], q).d < 0.012))) return Infinity; // Rand zählt mit
    for (const w of u.waende) {
      const B = w.box;
      if (q[0] < B[0] - 1.2 || q[0] > B[2] + 1.2 || q[1] < B[1] - 1.2 || q[1] > B[3] + 1.2) continue;
      const dx = q[0] - w.a[0], dy = q[1] - w.a[1], t = dx * w.u[0] + dy * w.u[1], s = Math.abs(dy * w.u[0] - dx * w.u[1]);
      const ds = s - w.h, dt = Math.max(-w.v - t, t - w.l - w.v);
      if (ds < -1e-3 && dt < -1e-3) {
        if (!drin || (w.aussen && !drin.aussen)) { drin = w; stelle = t; tuer = w.tueren.some((x) => t > x[0] + rand && t < x[1] - rand); laibung = !tuer && w.tueren.some((x) => t > x[0] - 0.02 && t < x[1] + 0.02); }
      } else wand = Math.min(wand, Math.hypot(Math.max(0, ds), Math.max(0, dt)));
    }
    if (drin) {
      const nah = o.punkte.some((x) => abstand(x, q) < Math.min(0.12, drin.dicke * 0.6)); // Gegenstand sitzt etwas in der Wand
      if (tuer && R.tueren === "nie") return Infinity;
      if (drin.aussen && o.zielDraussen) return 1 + 20 / drin.dicke; // teuer, damit alles drinnen zusammenläuft und nur einmal hinausgeht
      if (drin.aussen && !R.aussenwand && !o.mitAussen) { if (!nah) return Infinity; f = 6; }
      else if (tuer && R.tueren === "gern" && !drin.aussen) f = 1;
      else f = nah ? 2 : 1 + ((drin.aussen ? 2 : 1) * R.durchbruch) / drin.dicke;
      if (laibung && !nah) f += 6 / drin.dicke; // dicht an der Zarge: lieber mitten durch die Tür oder durch die Wand
      if (!nah && !drin.aussen && u.trennt(drin, stelle)) f += 80 / drin.dicke; // jede Wohnung bleibt für sich, auch wenn es am eigenen Strang eng ist
    } else if (o.zielDraussen && u.draussen(q)) return o.medium === "hvl" || o.medium === "hrl" ? 5 : 2.5; // drinnen zusammenführen, draußen kurz (Heizung: nur gerade hinaus zur Wärmepumpe, sonst muss mehr gegraben und gedämmt werden); Bereiche gelten im Haus
    else {
      const eigen = R.raeume && u.raeume.find((r) => R.raeume.some((x) => r.name.includes(x.raum)) && imUmriss(r.umriss, q)), W = eigen ? { ...R, ...R.raeume.find((x) => eigen.name.includes(x.raum)) } : R; // Vorliebe für diesen Raum
      const V = o.boden && o.boden > W.wandabstand && !(eigen && W.wandabstand !== R.wandabstand) && wand < 1.2 && !u.zonen.some((z) => imUmriss(z, q)) ? { ...W, wandabstand: o.boden } : W; // im Fußboden mehr Abstand, außer wo eine Vorwand steht
      f = 1 + V.wandnah * Math.min(1, nahWunsch / 0.5) * Math.min(1, Math.max(0, wand - V.wandabstand - (o.medium === "hvl" || o.medium === "hrl" ? R.abstand : 0)) / 0.5) /* Vor- und Rücklauf liegen nebeneinander: beide Spuren gelten als „an der Wand“ */;
      if (wand < V.wandabstand - 0.005) f += V !== W && (!o.abwasser || o.wege.length) ? o.wandpreis : 3; // im Fußboden deutlich, auch ein Wunschweg der KI rückt dort von der Wand ab
      if (o.nurWand && !o.ohneWand && wand > o.nurWand && !u.bereiche.some((b) => b.art === "schacht" && imUmriss(b.umriss, q)) && !o.stichPunkte.some((x) => abstand(x, q) < 0.3)) return Infinity;
    }
    if (o.meiden.length) for (const r of u.raeume) if (o.meiden.some((m) => r.name.includes(m)) && imUmriss(r.umriss, q)) { f += 4; break; }
    if (o.bevorzugen.length && !drin) for (const r of u.raeume) if (o.bevorzugen.some((m) => r.name.includes(m)) && imUmriss(r.umriss, q)) { f *= 0.4; break; }
    if (o.anders.length && f < Infinity && o.anders.some((l) => lot(l.a, l.b, q).d < 0.3)) f *= 2.5; // für einen anderen Vorschlag: schon gezeigte Wege meiden
    if (o.modus === "bereiche" && !o.ohneBereiche && !this.mit.some((b) => b.art !== "sperre" && (b.art === "schacht" || !b.medien.length || b.medien.includes(o.medium)) && imUmriss(b.umriss, q))) {
      if (!o.stichPunkte.some((x) => abstand(x, q) <= R.stich)) return Infinity;
      f *= 3;
    }
    if (o.saeulen) for (const x of o.saeulen) if (abstand(x.p, q) < x.r) { f += x.preis || 60; break; }
    // Nicht durch Heizkörper und andere Geräte. Nur der eigene Anschluss am Rand bleibt frei.
    if (o.geraete) for (const g of o.geraete) if (q[0] > g.box[0] && q[0] < g.box[2] && q[1] > g.box[1] && q[1] < g.box[3] && imUmriss(g.umriss, q) && !(o.punkte.some((x) => abstand(x, q) < 0.05) && !imUmriss(g.innen, q))) { f += 60; break; }
    if (nahWunsch < 0.5) f *= 0.3 + 1.4 * nahWunsch; else if (o.paar) f *= 1.7; // Vor- und Rücklauf bleiben zusammen, auch wenn es allein etwas kürzer ginge
    return f;
  }
  // Läuft eine Strecke in einer Wand entlang? Wände werden nur gekreuzt. Ausnahme: kurz am eigenen Anschluss, der in der Wand sitzt.
  laengsInWand(q, achse) {
    return this.u.waende.some((w) => {
      if (Math.abs(w.u[achse]) < 0.8) return false;
      const dx = q[0] - w.a[0], dy = q[1] - w.a[1], t = dx * w.u[0] + dy * w.u[1];
      return t > -w.v && t < w.l + w.v && Math.abs(dy * w.u[0] - dx * w.u[1]) < w.h - 1e-3 && !w.tueren.some((x) => t > x[0] && t < x[1]);
    }) && !this.o.punkte.some((x) => abstand(x, q) < 0.3);
  }
  kante(k, achse) {
    const F = achse ? this.ky : this.kx;
    if (F[k] >= 0) return F[k];
    return (F[k] = this.strecke(this.punkt(k), this.punkt(achse ? k + this.nx : k + 1), achse, (achse ? k % this.nx : (k / this.nx) | 0)));
  }
  // Preis einer Strecke parallel zu einer Achse (a vor b). nr: Nummer der Rasterlinie, ohne sie liegt die Strecke frei zwischen den Linien
  strecke(a, b, achse, nr = null) {
    const l = achse ? b[1] - a[1] : b[0] - a[0], n = Math.max(1, Math.ceil(l / 0.06));
    let s = 0; for (let i = 0, m = Math.max(1, Math.ceil(l / 0.3)); i < m && s < Infinity; i++) { const t = (i + 0.5) / m; if (this.laengsInWand([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], achse)) s = Infinity; }
    for (let i = 0; i < n && s < Infinity; i++) { const t = (i + 0.5) / n; s += (this.kostenAn([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) * l) / n; }
    if (s < Infinity) {
      const { entlang, quer, schief } = nr == null ? this.nachbarnBei(a[1 - achse], achse) : this.nachbarn(nr, achse);
      const vorwand = this.o.drei && entlang.length && [0.1, 0.5, 0.9].every((t) => this.o.steigt([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]));
      for (const f of entlang) {
        const lang = Math.min(b[achse], f.hi) - Math.max(a[achse], f.lo);
        if (lang < 1e-4) continue;
        if (f.d < f.D - 0.005) s += lang * (vorwand && f.d > 0.03 ? 0.4 : 8); // in der Vorwand liegen die Rohre übereinander
        if (f.d < f.D - 0.005 && !f.kalt) continue;
        if (f.kalt) s += lang * KALT_NAH;
        else s *= 1 - (0.35 * lang) / l; // Partner
      }
      for (const [x, f] of quer) if (x > a[achse] + 1e-6 && x <= b[achse] + 1e-6) s += this.kreuzt(f, achse ? [a[0], x] : [x, a[1]]);
      for (const f of schief) if (schneidet(a, b, f.a, f.b)) s += this.kreuzt(f, a);
    }
    return s;
  }
  // Preis einer Kreuzung. War der Platz in der Höhe schon einmal zu knapp, wird das Kreuzen von Abwasser teuer: es füllt den Fußboden fast aus
  // Dicht an der Wand kann die Leitung in der Vorwand über das dicke Rohr steigen, das kostet nur ein paar Bögen.
  kreuzt(f, q) {
    if (f.geist) return this.o.steigt(q) ? GEIST / 2 : GEIST; // an der Wand steigt die andere Leitung darüber hinweg, im Fußboden ist dafür kaum Platz
    if (this.o.drei && f.eng && this.o.steigt(q)) return this.R.kreuzung + KREUZUNG_3D * 2;
    return this.R.kreuzung + (this.o.drei ? KREUZUNG_3D * (f.eng ?? (f.medium && MEDIEN[f.medium].gewerk === "abwasser" && this.o.engpass.some((x) => abstand(x, q) < 1.5)) ? 12 : 1) : 0);
  }
  // Fremde Leitungen, die eine Rasterlinie angehen: dicht daneben, quer darüber oder schräg
  nachbarn(nr, achse) {
    const s = achse * 1e6 + nr; let x = this.nb.get(s);
    if (x) return x;
    x = this.nachbarnBei(this.linien[1 - achse][nr], achse); this.nb.set(s, x); return x;
  }
  nachbarnBei(v, achse) {
    const q = 1 - achse, x = { entlang: [], quer: [], schief: [] };
    for (const f of this.o.fremd) {
      if (Math.abs(f.a[q] - f.b[q]) < 1e-3) { if (f.geist) continue; const d = Math.abs(f.a[q] - v); const D = f.soll || this.R.abstand, kalt = d < this.o.kaltabstand - 0.005 && (this.o.medium === "twk" ? WARM.has(f.medium) : f.medium === "twk" && WARM.has(this.o.medium)), soll = f.medium === this.o.partner ? (this.o.medium === "twk" ? this.o.kaltabstand : D) : -1;
        if (d < D - 0.005 || kalt || (soll >= 0 && Math.abs(d - Math.max(D, soll)) < D * 0.5)) x.entlang.push({ d, D, kalt, lo: Math.min(f.a[achse], f.b[achse]), hi: Math.max(f.a[achse], f.b[achse]) }); }
      else if (v < Math.min(f.a[q], f.b[q]) - 1e-6 || v > Math.max(f.a[q], f.b[q]) + 1e-6) continue;
      else if (Math.abs(f.a[achse] - f.b[achse]) < 1e-3) x.quer.push([f.a[achse], f]);
      else x.schief.push(f);
    }
    return x;
  }
  // Aufschlag, wenn ein Weg genau über fremde Anschlüsse oder Stränge läuft
  aufschlag(k) {
    if (this.kn[k] >= 0) return this.kn[k];
    let s = 0;
    if (!this.eigen.has(k)) { const q = this.punkt(k); for (const x of this.o.fremdPunkte) { const dx = x.p[0] - q[0], dy = x.p[1] - q[1]; if (dx * dx + dy * dy < x.r * x.r) s += x.kosten; } }
    return (this.kn[k] = s);
  }
  // Aufpreis für Wege dicht neben der eigenen Leitung: eine gemeinsame Leitung mit Abzweigen ist besser als zwei nebeneinander.
  // nb: Baum als Map Knoten → Nachbarknoten
  nebenSetzen(nb) {
    const { nx, X, Y } = this, m = (this.neben = new Float64Array(nx * this.ny * 2)), spur = (L, i, n, k, schritt, achse, l) => {
      for (const v of [-1, 1]) for (let j = i + v; j >= 0 && j < n && Math.abs(L[j] - L[i]) < WERTE.parallel; j += v) m[(k + (j - i) * schritt) * 2 + achse] = PARALLEL * l;
    };
    for (const [a, n] of nb) for (const b of n) if (b > a) {
      const x = a % nx, y = (a / nx) | 0;
      if (b === a + 1) spur(Y, y, this.ny, a, nx, 0, X[x + 1] - X[x]); else if (b === a + nx) spur(X, x, nx, a, 1, 1, Y[y + 1] - Y[y]);
    }
  }
  // Günstigster Weg von einem der Startknoten zu einem der Zielknoten: { kosten, ziel, weg:[Knoten Start→Ziel] }
  // grenze: teurere Wege interessieren nicht, dann null. vor/nach: Aufpreis je Start- und Zielknoten (Map)
  suche(start, ziel, grenze = Infinity, vor = null, nach = null) {
    const { nx, ny, kx, ky, kn, neben } = this, D = this.DD.fill(Infinity), V = this.VV.fill(-1), fertig = this.FF.fill(0), Z = this.ZZ.fill(0), H = new Halde(), bogen = this.R.bogen;
    for (const k of ziel.keys()) Z[k] = 1;
    let best = null;
    for (const k of start) for (const r of [0, 1]) { const v = vor ? vor.get(k) : 0; D[k * 2 + r] = v; H.rein(v, k * 2 + r); }
    while (H.k.length) {
      const d = H.k[0], z = H.v[0]; H.weg();
      if (d > grenze) return best;
      if (fertig[z]) continue;
      fertig[z] = 1;
      const k = z >> 1, r = z & 1;
      if (Z[k]) {
        const weg = [k]; let y = z;
        while (V[y] >= 0) { y = V[y]; if ((y >> 1) !== weg[weg.length - 1]) weg.push(y >> 1); }
        const fund = { kosten: d + (nach ? nach.get(k) : 0), ziel: k, weg: weg.reverse() };
        if (!nach) return fund;
        if (fund.kosten <= grenze) { best = fund; grenze = fund.kosten; }
        continue;
      }
      const x = k % nx, y = (k / nx) | 0;
      for (let i = 0; i < 4; i++) { // rechts, links, oben, unten
        if (i === 0 ? x + 1 >= nx : i === 1 ? !x : i === 2 ? y + 1 >= ny : !y) continue;
        const achse = i >> 1, k2 = i === 0 ? k + 1 : i === 1 ? k - 1 : i === 2 ? k + nx : k - nx, z2 = k2 * 2 + achse;
        if (fertig[z2]) continue;
        const k0 = i & 1 ? k2 : k; let ek = (achse ? ky : kx)[k0]; if (ek < 0) ek = this.kante(k0, achse); // -1 = noch nicht gerechnet
        if (ek === Infinity) continue;
        if (neben) ek += neben[k0 * 2 + achse];
        const auf = Z[k2] ? 0 : kn[k2] >= 0 ? kn[k2] : this.aufschlag(k2), d2 = d + ek + (achse !== r ? bogen : 0) + auf + 1e-6;
        if (d2 < D[z2] && d2 <= grenze) { D[z2] = d2; V[z2] = z; H.rein(d2, z2); }
      }
    }
    return best;
  }
}
function schneidet(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

// --- Linienzüge aufräumen --------------------------------------------------------------------------
export function glatt(pts) {
  const r = [];
  for (const q of pts) {
    if (r.length && abstand(r[r.length - 1], q) < 1e-4) continue;
    if (r.length > 1) { const a = r[r.length - 2], b = r[r.length - 1], l = abstand(a, q); if (l > 1e-9 && lot(a, q, b).d < 1e-4) r.pop(); }
    r.push(q);
  }
  return r;
}
const plus = (q, r, l) => [q[0] + r[0] * l, q[1] + r[1] * l];
const richtung = (a, b) => { const l = abstand(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };

// Bögen und Abzweige mit 45° in Fließrichtung. pfade: Linienzüge vom Gegenstand zum Strang, spätere enden auf früheren.
// fest: Punkte, die auf der Leitung bleiben müssen (Anschlüsse unterwegs). frei(a, b): Darf die Schräge hier liegen?
export function schraegen(pfade, c, fest, frei) {
  const MIN = 0.02, enden = pfade.map((z) => z[z.length - 1]);
  // 1) wo endet ein Zug auf einem anderen?
  const auf = pfade.map((z, i) => {
    for (let j = 0; j < i; j++) {
      const t = pfade[j];
      if (abstand(t[t.length - 1], enden[i]) < 1e-4) continue;
      for (let k = t.length - 2; k >= 0; k--) if (lot(t[k], t[k + 1], enden[i]).d < 1e-4) return { j, k, ecke: abstand(t[k], enden[i]) < 1e-4 && k > 0 };
    }
    return null;
  });
  // 2) größtmögliche Schräge je Ecke
  const schnitt = pfade.map((z, i) => z.map((q, k) => {
    if (!k || k === z.length - 1) return 0;
    const vor = abstand(z[k - 1], q), nach = abstand(q, z[k + 1]);
    let m = Math.min(c, k === 1 ? vor : vor / 2, k === z.length - 2 ? nach : nach / 2);
    for (const f of [...fest, ...enden.filter((_, j) => j !== i)]) {
      const d = abstand(f, q);
      if (d > 1e-4 && d < m && (lot(z[k - 1], q, f).d < 1e-4 || lot(q, z[k + 1], f).d < 1e-4)) m = d;
      if (d <= 1e-4 && fest.includes(f)) m = 0;
    }
    if (m < MIN || !frei(plus(q, richtung(q, z[k - 1]), m), plus(q, richtung(q, z[k + 1]), m))) return 0;
    return m;
  }));
  // 3) zeichnen; endSchnitt = was am Ende eines Zugs für seinen eigenen Abzweig schon weggeschnitten ist
  const endSchnitt = pfade.map(() => 0);
  return pfade.map((z, i) => {
    const r = [z[0]];
    for (let k = 1; k < z.length - 1; k++) {
      const m = schnitt[i][k];
      if (m) r.push(plus(z[k], richtung(z[k], z[k - 1]), m), plus(z[k], richtung(z[k], z[k + 1]), m)); else r.push(z[k]);
    }
    const E = enden[i], a = auf[i];
    if (a) {
      const t = pfade[a.j], ab = richtung(E, t[a.k + 1]), ein = richtung(z[z.length - 2], E), l = abstand(z[z.length - 2], E) - (schnitt[i][z.length - 2] || 0);
      const platz = abstand(E, t[a.k + 1]) - (schnitt[a.j][a.k + 1] || 0) - (a.k === t.length - 2 ? endSchnitt[a.j] : 0), gerade = ein[0] * ab[0] + ein[1] * ab[1] > 0.99;
      const eck = a.ecke ? schnitt[a.j][a.k] : 0;
      let m = Math.min(eck || c, l, platz);
      for (const f of [...fest, ...enden.filter((_, j) => j !== i)]) { const d = abstand(f, E); if (d > 1e-4 && d < m && lot(z[z.length - 2], E, f).d < 1e-4) m = d; }
      if (gerade) r.push(E, ...(eck ? [plus(E, ab, eck)] : []));
      else if (m >= MIN && frei(plus(E, ein, -m), plus(E, ab, m))) endSchnitt[i] = m, r.push(plus(E, ein, -m), plus(E, ab, m), ...(eck > m ? [plus(E, ab, eck)] : []));
      else r.push(E, ...(eck ? [plus(E, ab, eck)] : []));
    } else r.push(E);
    return glatt(r);
  });
}

// Läuft ein Zug erst am Ziel vorbei, um dahinter auf eine Leitung zu treffen, die zurückkommt, biegt er gleich zum Ziel ab.
function direkt(pfade, ziele, fest, frei) {
  const aus = pfade.map((z) => [...z]);
  aus.forEach((z, i) => {
    const n = z.length, E = z[n - 1]; if (n < 2 || ziele.some((q) => abstand(q, E) < 1e-3)) return;
    for (const q of ziele) {
      const l = lot(z[n - 2], E, q), F = l.p; if (l.d > 0.4 || l.d < 0.02 || abstand(F, E) < 0.02 || abstand(F, z[n - 2]) < 0.02) continue;
      if ([...fest, ...aus.flatMap((t, j) => (j === i ? [] : [t[t.length - 1]]))].some((x) => abstand(x, E) > 1e-3 && lot(F, E, x).d < 1e-3) || !frei(F, q)) continue; // unterwegs hängt noch etwas
      aus[i] = [...z.slice(0, -1), F, [...q]]; return;
    }
  });
  return aus;
}
// Doppelabzweige auflösen: Kommen an einem Punkt von beiden Seiten Leitungen an, mündet eine davon etwas später ein.
// Der Abzweig wandert in Fließrichtung, seine Schräge bleibt bei 45°. Reicht der Platz nicht, bleibt alles, wie es war.
export function entzerren(pfade, fest, frei) {
  const aus = pfade.map((z) => [...z]), seite = (u, ab) => { const k = u[0] * ab[1] - u[1] * ab[0]; return Math.abs(k) < 0.34 ? 0 : Math.sign(k); };
  aus.forEach((z, i) => {
    const E = z[z.length - 1], n = z.length; if (n < 2) return;
    let ab = null, platz = 0, zu = [];
    aus.forEach((t, j) => { if (j === i) return; for (let k = 0; k < t.length - 1; k++) { const l = lot(t[k], t[k + 1], E); if (l.d > 1e-3 || abstand(E, t[k + 1]) < 1e-3) continue; ab = richtung(t[k], t[k + 1]); platz = abstand(E, t[k + 1]); if (abstand(E, t[k]) > 1e-3) zu.push(ab); else if (k) zu.push(richtung(t[k - 1], t[k])); } });
    if (!ab) return;
    aus.forEach((t, j) => { if (j !== i && abstand(t[t.length - 1], E) < 1e-3) zu.push(richtung(t[t.length - 2], t[t.length - 1])); });
    const ein = richtung(z[n - 2], E), s = seite(ein, ab); if (!s || !zu.some((u) => seite(u, ab) === -s)) return;
    // Bis zum nächsten Abzweig oder Anschluss auf der Leitung
    for (const q of [...fest, ...aus.flatMap((t, j) => (j === i ? [] : [t[t.length - 1]]))]) { const v = [q[0] - E[0], q[1] - E[1]], w = v[0] * ab[0] + v[1] * ab[1]; if (w > 1e-3 && Math.abs(v[0] * ab[1] - v[1] * ab[0]) < 1e-3) platz = Math.min(platz, w - 0.08); }
    for (const d of [0.25, 0.2, 0.15, 0.1]) {
      if (d > platz) continue;
      const neu = z.slice(0, -1), Z = plus(E, ab, d);
      if (n > 2) {
        const B = z[n - 2], v = richtung(z[n - 3], B), par = v[0] * ab[0] + v[1] * ab[1];
        if (par > 0.99) neu[n - 2] = plus(B, ab, d);
        else if (Math.abs(par) < 0.02 && abstand(z[n - 3], B) > d + 0.02) neu[n - 2] = plus(B, v, -d);
        else continue;
        if (fest.some((q) => abstand(q, B) < 1e-3) || aus.some((t, j) => j !== i && abstand(t[t.length - 1], E) > 1e-3 && (lot(B, E, t[t.length - 1]).d < 1e-3 || (par < 0.99 && lot(neu[n - 2], B, t[t.length - 1]).d < 1e-3)))) continue; // hier hängt selbst etwas
      } else continue;
      if (!frei(neu[n - 2], Z) || !frei(neu[n - 3], neu[n - 2])) continue;
      aus[i] = glatt([...neu, Z]); return;
    }
  });
  return aus;
}

// Baum nachbessern: Jedes Teilstück zwischen zwei Abzweigen wird probeweise herausgenommen und neu gesucht. Bleibt, was günstiger ist.
// nah: Preis je Meter Weg vom Ziel bis zu jedem Gegenstand. Ohne ihn liefe die Leitung für einen Gegenstand neben dem Strang
// auch einmal um das ganze Zimmer, nur weil das ein paar Zentimeter Rohr spart.
// Liefert wieder Linienzüge vom Gegenstand zum Ziel, spätere enden auf früheren.
function nachbessern(r, wege, wurzel, enden, nah) {
  const nb = new Map(), an = (a, b) => { if (!nb.has(a)) nb.set(a, new Set()); nb.get(a).add(b); };
  const verbinde = (w) => { for (let i = 1; i < w.length; i++) { an(w[i - 1], w[i]); an(w[i], w[i - 1]); } };
  const kante = (a, b) => (Math.abs(a - b) === 1 ? r.kante(Math.min(a, b), 0) : r.kante(Math.min(a, b), 1));
  const preis = (w) => { let s = 0; for (let i = 1; i < w.length; i++) { s += kante(w[i - 1], w[i]) + (r.neben[Math.min(w[i - 1], w[i]) * 2 + (Math.abs(w[i] - w[i - 1]) === 1 ? 0 : 1)]) + (i < w.length - 1 ? r.aufschlag(w[i]) : 0); if (i > 1 && (Math.abs(w[i] - w[i - 1]) === 1) !== (Math.abs(w[i - 1] - w[i - 2]) === 1)) s += r.R.bogen; } return s; };
  wege.forEach(verbinde);
  const fest = new Set(enden), wichtig = (k) => fest.has(k) || wurzel.has(k) || nb.get(k).size !== 2;
  const teil = (k) => { const da = new Set([k]), l = [k]; const dazu = (x) => { if (!da.has(x)) { da.add(x); l.push(x); } }; while (l.length) { const x = l.pop(); (nb.get(x) || []).forEach(dazu); if (wurzel.has(x)) wurzel.forEach(dazu); } return da; };
  // Entfernung (m) jedes Knotens eines Teilbaums von den Knoten in `von`
  const fern = (von) => { const m = new Map(von.map((k) => [k, 0])), l = [...von]; for (let i = 0; i < l.length; i++) for (const x of nb.get(l[i]) || []) if (!m.has(x)) { m.set(x, m.get(l[i]) + abstand(r.punkt(x), r.punkt(l[i]))); l.push(x); } return m; };
  const wurzelIn = (T) => [...wurzel].some((k) => T.has(k));
  let besser = true;
  for (let runde = 0; besser && runde < 4; runde++) {
    besser = false;
    const stuecke = [];
    for (const [k, n] of nb) if (n.size && wichtig(k)) for (const x of n) { const w = [k, x]; while (!wichtig(w[w.length - 1])) w.push([...nb.get(w[w.length - 1])].find((y) => y !== w[w.length - 2])); if (w[0] < w[w.length - 1]) stuecke.push(w); }
    for (const w of stuecke.sort((a, b) => b.length - a.length)) {
      if (w.some((k, i) => i && !(nb.get(w[i - 1]) || new Set()).has(k)) || w.slice(1, -1).some(wichtig)) continue; // hat sich inzwischen geändert
      for (let i = 1; i < w.length; i++) { nb.get(w[i - 1]).delete(w[i]); nb.get(w[i]).delete(w[i - 1]); }
      if (!wurzelIn(teil(w[0]))) w.reverse(); // w beginnt auf der Seite des Ziels
      const A = teil(w[0]), B = teil(w[w.length - 1]); let neu = null;
      if (!A.has(w[w.length - 1])) {
        r.nebenSetzen(nb);
        const hier = [...fest].filter((k) => B.has(k)), vor = fern([...A].filter((k) => wurzel.has(k))), nach = new Map([...B].map((k) => [k, 0]));
        for (const t of hier) for (const [k, d] of fern([t])) nach.set(k, nach.get(k) + d * nah);
        for (const k of A) vor.set(k, (vor.get(k) || 0) * nah * hier.length);
        neu = r.suche(A, B, preis(w) + vor.get(w[0]) + nach.get(w[w.length - 1]) - 0.01, vor, nach);
      }
      if (neu) { verbinde(neu.weg); besser = true; } else verbinde(w);
    }
  }
  r.neben = null;
  // vom Ziel aus durch den Baum, die längsten Wege zuerst
  const eltern = new Map(), weit = new Map(), l = [...wurzel].filter((k) => nb.has(k)); l.forEach((k) => { eltern.set(k, null); weit.set(k, 0); });
  for (let i = 0; i < l.length; i++) for (const x of nb.get(l[i])) if (!eltern.has(x)) { eltern.set(x, l[i]); weit.set(x, weit.get(l[i]) + abstand(r.punkt(x), r.punkt(l[i]))); l.push(x); }
  const da = new Set(), aus = [];
  for (const k of [...fest].sort((a, b) => weit.get(b) - weit.get(a))) {
    const w = [k]; while (!da.has(w[w.length - 1]) && eltern.get(w[w.length - 1]) != null) w.push(eltern.get(w[w.length - 1]));
    if (da.has(k)) continue;
    w.forEach((x) => da.add(x));
    const pts = glatt(w.map((x) => r.punkt(x))); if (pts.length > 1) aus.push(pts);
  }
  return aus;
}

// --- Verlegen ------------------------------------------------------------------------------------
// opt: { geschoss, medien?:[…], modus:"frei"|"bereiche", regeln?, nur?:Set/Array Element-Ids, alles?:auch von Hand geänderte ersetzen,
//        ziele?:{ [medium]: Id } dorthin führen (Leitung oder Strang) statt zum günstigsten Ziel,
//        schnell?:weniger Reihenfolgen probieren, anders?:[Leitungen, deren Wege gemieden werden sollen],
//        plan?:{ [medium]: { wege:[[[x,y]…]…], verlegeart?, reihenfolge?:[Ids] } } }
// Ändert p nicht. Liefert { neu:[Leitungen], entfernt:[Ids], fehler:[{ medium, el, els?, text }], hinweise:[{ medium, el?, text }], bilanz:{ [medium]: {…} } }
export function verlegen(p, opt) {
  const gid = opt.geschoss, regeln = opt.regeln || regelnAus(p.einstellungen && p.einstellungen.routing), modus = opt.modus || "frei";
  const erg = { neu: [], entfernt: [], fehler: [], hinweise: [], bilanz: {} };
  if (!geschossVon(p, gid)) throw new Error("Geschoss nicht gefunden.");
  const auch = (m) => m === "twz" && !opt.abstandStrang && opt.medien && opt.medien.includes("tww") && p.elemente.some((e) => istAuto(e) && e.geschoss === gid && e.medium === "twz"); // hängt an der Warmwasserleitung, wandert also mit
  let medien = REIHENFOLGE.filter((m) => (opt.medien || medienMitBedarf(p, gid)).includes(m) || auch(m)), nur = opt.nur && new Set(opt.nur).size ? new Set(opt.nur) : null;
  const u = umgebung(p, gid, opt.waendeVon), lauf = opt.lauf || "r" + Date.now().toString(36);
  if (modus === "bereiche" && !u.bereiche.some((b) => b.art === "trasse")) {
    erg.fehler.push({ text: "Auf diesem Geschoss ist noch kein Bereich eingezeichnet, in dem Leitungen laufen sollen. Zeichne einen Bereich oder wähle „frei“." });
    return erg;
  }
  // Alte automatische Leitungen dieser Medien ersetzen; was von Hand geändert wurde, bleibt
  let behalten = 0, fest = 0;
  const arbeit = { ...p, elemente: p.elemente.filter((e) => {
    if (nur || e.geschoss !== gid || !istAuto(e) || !medien.includes(e.medium)) return true;
    if (e.fest) { fest++; return true; }
    if (!opt.alles && vonHandGeaendert(e)) { behalten++; return true; }
    erg.entfernt.push(e.id); return false;
  }) };
  if (medien.some((m) => MEDIEN[m].gewerk === "heizung")) { const r = pufferDazu(arbeit, gid, opt, erg); if (!r) medien = medien.filter((m) => MEDIEN[m].gewerk !== "heizung"); else if (r.id && nur) nur.add(r.id); }
  for (const x of seitenRichten(arbeit, gid)) (erg.geaendert = erg.geaendert || []).push(x);
  for (const x of einbauen(arbeit, gid)) (erg.geaendert = erg.geaendert || []).push(x);
  u.zonen = vorwandZonen(arbeit, gid).map((z) => z.map(u.hin)); // erst jetzt steht fest, wo Vorwände stehen
  if (behalten) erg.hinweise.push({ text: behalten === 1 ? "Eine von Hand geänderte Leitung bleibt so stehen." : `${behalten} von Hand geänderte Leitungen bleiben so stehen.` });
  if (fest) erg.hinweise.push({ text: festText(fest) });
  const plaene = opt.plan || {}, planFuer = (m) => plaene[m] || (MEDIEN[m].gewerk === "heizung" && plaene[PARTNER[m]]) || ((PAAR[m] || (opt.vergleich && m === "hvl")) && { paar: !!opt.abstandStrang, wege: (m === "twz" || opt.abstandStrang ? [...arbeit.elemente, ...erg.neu] : erg.neu).filter((e) => e.typ === "leitung" && e.geschoss === gid && e.medium === (PAAR[m] || PARTNER[m])).map((e) => e.punkte) }) || {}; // Vor- und Rücklauf gehen denselben Weg, Warmwasser und Zirkulation auch
  for (const m of medien) {
    const l = getrennt(arbeit, gid, m) && !(opt.ziele && opt.ziele[m]) ? anschlussListe(arbeit, gid, m) : null, kreise = l ? ["e", "v"].filter((k) => l.enden.some((x) => x.kreis === k)) : [null];
    // Reihenspeicher: Im Vorlauf erst zum Warmwasserspeicher, dann gehen alle Heizkreise an einer einzigen Stelle ab. Dort sitzt das Umschaltventil
    const stufen = m === "hvl" && !(opt.ziele && opt.ziele[m]) && eineStelle(arbeit, gid) ? ["laden", "heizen"] : [null];
    if (kreise.length * stufen.length > 1) erg.geteilt = true; // zwei Kreise oder Stufen: Der Preis eines einzelnen Durchgangs sagt nichts über das Ganze
    for (const kreis of kreise) for (const stufe of stufen) mediumVerlegen(arbeit, gid, m, { u, modus, R: regeln[MEDIEN[m].gewerk], plan: planFuer(m), nur, lauf, erg, opt, nurWand: opt.nurWand, abstandStrang: opt.abstandStrang, kreis, stufe });
  }
  return erg;
}
const eineStelle = (p, gid) => { const hier = p.elemente.filter((e) => e.geschoss === gid && e.typ === "gegenstand"); return hier.some(imRuecklauf) && hier.some((e) => e.art === "speicher") && hier.some(istErzeuger); };
// Eine Wärmepumpe wird nie direkt mit den Heizflächen verbunden: Fehlt der Pufferspeicher, kommt er dazu (erg.gesetzt). Liefert false, wenn dafür kein Platz ist
export function pufferDazu(p, gid, opt, erg) {
  if (!pufferFehlt(p, gid) || Object.keys(opt.ziele || {}).some((m) => MEDIEN[m].gewerk === "heizung")) return true;
  const r = pufferSetzen(p, gid, opt.lauf);
  if (!r.neu) { erg.fehler.push({ medium: "hvl", el: p.elemente.find((e) => e.art === "waermepumpe").id, puffer: true, text: "Zwischen Wärmepumpe und Heizkreise gehört ein Pufferspeicher. Dafür ist im Technikraum kein Platz frei. Setze ihn von Hand und verlege noch einmal." }); return false; }
  p.elemente = [...p.elemente, r.neu]; (erg.gesetzt = erg.gesetzt || []).push(r.neu);
  erg.hinweise.push({ el: r.neu.id, text: `Zwischen Wärmepumpe und Heizkreise ist ein Pufferspeicher gesetzt (${r.raum}). Größe und Anschlussart lassen sich unter „Berechnen“ ändern.` });
  return r.neu;
}
export const festText = (n) => (n === 1 ? "Eine festgehaltene Leitung bleibt liegen." : `${n} festgehaltene Leitungen bleiben liegen.`);
// Wie oft verstoßen die neuen Leitungen eines Mediums gegen die Praxisregeln?
function verstoesse(p, gid, erg) {
  const q = structuredClone(p); anwenden(q, erg);
  const l = praxisPruefen(q, { geschosse: [gid] }), art = new Map(q.elemente.map((e) => [e.id, e.medium]));
  return (m) => praxisZahl(l.filter((x) => (x.medium ? x.medium === m : x.els.some((i) => art.get(i) === m))));
}
// Mit KI-Plan verlegen und gegen den Weg nur nach Regeln halten: Ein Plan, der schlechter anschließt, öfter gegen
// die Praxisregeln verstößt oder die Leitungen eines Mediums mehr als verdoppelt, wird für dieses Medium verworfen.
export function verlegenMitPlan(p, opt) {
  const { plan, ...ohne } = opt, basis = verlegen(p, ohne), verworfen = [];
  let gut = { ...plan }, erg = null;
  for (let runde = 0; runde < 3 && Object.keys(gut).length; runde++) {
    erg = verlegen(p, { ...ohne, plan: gut });
    const zahl = (e) => e.fehler.reduce((s, f) => s + (f.els ? f.els.length : 1), 0), n = (e, m) => zahl({ fehler: e.fehler.filter((f) => f.medium === m) }), l = (e, m) => (e.bilanz[m] || {}).laenge || 0;
    const alle = Object.keys(gut), bau = verstoesse(p, opt.geschoss, erg), bau0 = verstoesse(p, opt.geschoss, basis), schlecht = alle.filter((m) => n(erg, m) > n(basis, m) || bau(m) > bau0(m) || (gut[m].verlegeart !== "einzel" && l(erg, m) > 2 * l(basis, m) + 0.5));
    if (!schlecht.length) {
      if (zahl(erg) <= zahl(basis)) break;
      schlecht.push(...alle); // Plan stört ein anderes Medium
    }
    for (const m of schlecht) { delete gut[m]; verworfen.push(m); }
    erg = null;
  }
  return { ...(erg || basis), geplant: erg ? Object.keys(gut) : [], plan: erg ? gut : {}, verworfen };
}
// Sitzen die Anschlüsse eines Heizkörpers in der Wand oder in einem anderen Gegenstand, kommen sie auf die andere Seite.
// Hängt schon eine Leitung daran, bleibt er, wie er ist. Ändert die Elemente in p, liefert [{ id, spiegel }]
export function seitenRichten(p, gid) {
  const r = [];
  p.elemente = p.elemente.map((e) => {
    if (e.geschoss !== gid || e.typ !== "gegenstand" || !eintrag(e).hindernis) return e;
    const spiegel = freieSeite(p, e); if (spiegel === !!e.spiegel) return e;
    if (anschluesse(e, p.massstab).some((a) => p.elemente.some((l) => l.typ === "leitung" && l.geschoss === gid && l.punkte.some((q) => abstand(q, a.p) < 0.02)))) return e;
    r.push({ id: e.id, spiegel }); return { ...e, spiegel };
  });
  return r;
}
// Ergebnis ins Projekt übernehmen
export function anwenden(p, erg) {
  const weg = new Set(erg.entfernt);
  p.elemente = p.elemente.filter((e) => !weg.has(e.id));
  for (const a of (erg.geaendert || []).filter((x) => "einbau" in x)) setzeEinbau(p, a.id, a); // im Schlitz, in der Vorwand oder davor
  for (const a of (erg.geaendert || []).filter((x) => !("einbau" in x))) { const e = p.elemente.find((x) => x.id === a.id); if (e) "spiegel" in a ? (e.spiegel = a.spiegel) : (e.z = a.z); } // Anschlussseite, Tiefe des Kanalanschlusses (3D)
  for (const e of erg.gesetzt || []) if (!p.elemente.some((x) => x.id === e.id)) p.elemente.push(JSON.parse(JSON.stringify(e)));
  p.elemente.push(...JSON.parse(JSON.stringify(erg.neu)));
  return p;
}

// Im Grundriss ohne Höhen prüft danach niemand, wie breit die Leitungen nebeneinander liegen. Dort bekommt Kaltwasser deshalb einen eigenen
// Streifen (Praxisregel boden-trasse). In 3D reicht der eingestellte Abstand, zu breite Streifen verwirft reihum() in routing-3d.js.
const kaltWeit = (d, drei) => (d && !drei ? Math.max(d, 0.25) : d);
const worte = (t) => String(t || "").toLowerCase().split(",").map((s) => s.trim()).filter((s) => s.length > 1);

function mediumVerlegen(p, gid, medium, { u, modus, R, plan, nur, lauf, erg, opt, nurWand, abstandStrang, kreis = null, stufe = null }) {
  const M = MEDIEN[medium], abw = M.gewerk === "abwasser", alleAn = anschlussListe(p, gid, medium), mein = (l) => (kreis ? l.filter((x) => x.kreis === kreis) : l), ziele = mein(alleAn.ziele), enden = mein(alleAn.enden).filter((x) => !stufe || (x.el.art === "speicher") === (stufe === "laden")), andere = kreis ? [...alleAn.ziele, ...alleAn.enden].filter((x) => x.kreis !== kreis) : [], wunsch = opt.ziele && p.elemente.find((e) => e.id === opt.ziele[medium]);
  if (medium === "twz") enden.push(...zirkulationsEnden(p, gid, [...p.elemente, ...erg.neu], zirkulationNoetig(p, opt.regeln).noetig));
  if (medium === "twz" && !enden.length && ziele.some((x) => x.el.typ === "gegenstand") && zirkulationNoetig(p, opt.regeln).noetig) erg.hinweise.push({ medium, text: "Für die Zirkulation fehlt noch der Steigstrang. Setze ihn unter „Gegenstände setzen“ mit „Fehlende Steigstränge setzen“ und verlege danach noch einmal." });
  const nachId = new Map(p.elemente.map((e) => [e.id, e])), wer = (x) => nameVon(p, x.el);
  if (!enden.length) return;
  const melde = (x, text) => erg.fehler.push({ medium, el: x && x.el ? x.el.id : undefined, text });
  if (!ziele.length && !wunsch) {
    const was = abw ? (medium === "lu" ? "eine Entlüftung" : "ein Fallstrang oder Kanalanschluss") : kreis === "e" ? "ein Wärmeerzeuger für den Pufferspeicher" : M.gewerk === "heizung" ? "ein Heizungsstrang oder Wärmeerzeuger" : medium === "tww" ? "ein Strang, Speicher oder Durchlauferhitzer" : medium === "twk" ? "ein Strang oder Hausanschluss" : "ein Zirkulationsstrang";
    if (medium === "twz" || medium === "lu") return void erg.hinweise.push({ medium, text: `${M.name}: Auf diesem Geschoss fehlt ${was}, deshalb bleibt der Anschluss offen.` });
    return melde(null, `${M.name}: Auf diesem Geschoss fehlt ${was}. Setze zuerst ein Ziel, dann noch einmal verlegen.`);
  }
  // Was hängt schon zusammen? (von Hand gezeichnet oder behalten)
  const nz = netz(p, { medien: abw ? ["sw", "mw", "rw", "lu"] : [medium] }), teilVon = new Map(), kn = new Map(nz.knoten.map((k) => [k.id, k]));
  nz.netze.forEach((t, i) => t.knoten.forEach((k) => { for (const a of kn.get(k).an) teilVon.set(a.el + "|" + a.anschluss, i); }));
  const elVonKante = new Map(nz.kanten.map((k) => [k.id, k.el]));
  const leitungenVon = (i) => [...new Set(nz.netze[i].kanten.map((k) => elVonKante.get(k)))].map((id) => nachId.get(id)).filter((e) => e && e.typ === "leitung" && e.geschoss === gid && passt(e.medium, medium) && (e.medium !== "lu" || medium === "lu"));
  const teil = (x) => teilVon.get(x.el.id + "|" + x.a.id);
  const wurzelTeile = new Set(ziele.map(teil).filter((t) => t != null));
  const fremdTeile = new Set(andere.map(teil).filter((t) => t != null)); // was schon am anderen Kreis hängt, bleibt so (die Prüfung meldet es)
  let lose = false; // das gewünschte Ziel hängt selbst noch nirgends
  if (wunsch && !ziele.some((x) => x.el.id === wunsch.id)) {
    const t = wunsch.typ === "leitung" ? nz.netze.findIndex((n) => n.kanten.some((k) => elVonKante.get(k) === wunsch.id)) : teilVon.get(wunsch.id + "|strang") ?? -1;
    if (!wurzelTeile.has(t)) { lose = true; if (t >= 0) wurzelTeile.add(t); }
  }
  // Gruppen: jede muss einmal angeschlossen werden. Schon verbundene Gegenstände bilden zusammen eine Gruppe.
  const gruppen = new Map(); let schon = 0;
  if (stufe) for (const x of alleAn.enden) if (!enden.includes(x) && teil(x) != null && !wurzelTeile.has(teil(x))) fremdTeile.add(teil(x)); // gehört zur anderen Stufe
  for (const x of enden) {
    if (nur && !nur.has(x.el.id)) continue;
    const t = teil(x);
    if (t != null && (wurzelTeile.has(t) || fremdTeile.has(t))) { schon++; continue; }
    const s = t == null ? x.el.id + "|" + (x.a.id || spur([x.p])) : "t" + t;
    if (!gruppen.has(s)) gruppen.set(s, { x: [], leitungen: t == null ? [] : leitungenVon(t) });
    gruppen.get(s).x.push(x);
  }
  if (!nur) nz.netze.forEach((t, i) => { // behaltene Reste ohne Anschluss wieder anbinden
    if (wurzelTeile.has(i) || fremdTeile.has(i) || gruppen.has("t" + i)) return;
    const l = leitungenVon(i).filter((e) => istAuto(e) && !fremderKreis(kreis, e.auto.kreis));
    if (l.length && !enden.some((x) => teil(x) === i)) gruppen.set("t" + i, { x: [{ el: l[0], a: { id: "" }, p: l[0].punkte[0], dn: l[0].dn }], leitungen: leitungenVon(i) });
  });
  const alle = [...gruppen.values()];
  const bilanz = (b) => { const a = erg.bilanz[medium]; erg.bilanz[medium] = (kreis || stufe) && a ? Object.fromEntries(Object.keys(b).map((k) => [k, rund(a[k] + b[k], 2)])) : b; };
  if (!alle.length) { if (schon) bilanz({ angeschlossen: 0, schon, laenge: 0, boegen: 0, neu: 0 }); return; }

  const { hin, her } = u, bau = bauAus((p.einstellungen || {}).routing), dnHier = opt.dnKreuz || M.dn, lageB = lagenVon(p, gid, bau).kalt ? "bodenkalt" : "boden", R0 = opt.regeln || regelnAus((p.einstellungen || {}).routing), engR = (m, dn) => radius(m, dn, daemmungEng(daemmungVon(R0, m, dn, lageB))), eigenR = engR(medium, dnHier);
  // Sind die Leitungen schon berechnet, steht fest, wo eine Kreuzung im Fußboden passt (eng: false) und wo nie (eng: true)
  const engAn = (e, i, s) => { const z = (punktZ(e, e.punkte[i]) + punktZ(e, e.punkte[i + 1])) / 2;
    // Abwasser liegt mit seinem Gefälle schon fest: Passt die Leitung darüber oder darunter durch?
    if (!abw && opt.abstandStrang && MEDIEN[e.medium].gewerk === "abwasser" && z < 0 && z > -bau.aufbau) { const d = engR(e.medium, dnBei(e, s)) + bau.luft + 2 * eigenR - 0.001; return z + d > -bau.estrich && z - d < -bau.aufbau; }
    return z < 0 && z > -bau.aufbau ? 2 * (engR(e.medium, dnBei(e, s)) + eigenR) + bau.luft > bau.aufbau - bau.estrich + 0.001 : false; };
  // So viel Abstand brauchen zwei gedämmte Rohre nebeneinander, von Mitte zu Mitte. Neben dem Partner (Vorlauf und Rücklauf) ist die eigene
  // Leitung an dieser Stelle gleich dick: am Hauptstrang so weit wie nötig, am Heizkörper so eng wie seine beiden Anschlüsse.
  const weiten = opt.weiten || {}, lageS = istKeller(p, gid) ? "keller" : lageB, volleR = (m, dn) => radius(m, dn, daemmungVon(R0, m, dn, lageS)), echt = (m, dn) => (dn > MEDIEN[m].dn ? Math.max(dn, weiten[m] || 0) : dn);
  const sollAbstand = (e, s) => { if (abw || !opt.abstandStrang || MEDIEN[e.medium].gewerk === "abwasser") return 0; const dn = (e.abschnitte || []).length ? dnBei(e, s) : echt(e.medium, e.dn); return Math.max(R.abstand, volleR(e.medium, dn) + volleR(medium, PARTNER[medium] === e.medium && medium !== "twk" ? dn : Math.max(M.dn, weiten[medium] || 0)) + bau.luft); };
  const strecken = (e) => { let s = 0; const kennt = (e.abschnitte || []).length; return e.punkte.slice(1).map((q, i) => { const l = Math.hypot(abstand(e.punkte[i], q), punktZ(e, q) - punktZ(e, e.punkte[i])), eng = engAn(e, i, s + l / 2) || (kennt ? false : null); s += l; return { a: hin(e.punkte[i]), b: hin(q), medium: e.medium, el: e.id, eng, soll: sollAbstand(e, s - l / 2) }; }); };
  const wurzelLeitungen = wunsch ? (wunsch.typ === "leitung" ? [wunsch] : []) : [...wurzelTeile].flatMap(leitungenVon), eigen = new Set([...wurzelLeitungen, ...alle.flatMap((g) => g.leitungen)].map((e) => e.id));
  const fremd0 = [...p.elemente, ...erg.neu].filter((e) => e.typ === "leitung" && e.geschoss === gid && !eigen.has(e.id)).flatMap(strecken); if (abw && opt.geist) fremd0.push(...opt.geist.filter((e) => e.geschoss === gid).flatMap((e) => e.punkte.slice(1).map((q, i) => ({ a: hin(e.punkte[i]), b: hin(q), medium: e.medium, geist: true }))));
  const stamm = stufe === "heizen" && !schon && !wurzelLeitungen.length ? erg.neu.filter((e) => e.typ === "leitung" && e.geschoss === gid && e.medium === medium) : [];
  const fremdPunkte = [];
  for (const e of p.elemente) if (e.geschoss === gid && (e.typ === "strang" || e.typ === "gegenstand")) for (const a of anschluesse(e, p.massstab))
    fremdPunkte.push({ p: hin(a.p), r: e.typ === "strang" ? R.abstand * 0.7 : 0.03, kosten: e.typ === "strang" ? 3 : a.medium === medium ? (R.verlegeart === "einzel" ? 5 : 0) : 1 });
  // 3D: fremde Steigstränge stehen im Weg, daran führt keine Leitung vorbei, ohne den Abstand zu halten
  const saeulen = abstandStrang ? p.elemente.filter((e) => e.typ === "strang" && e.geschoss === gid && !passt(e.medium, medium)).map((e) => ({ p: hin(e.p), r: abstandStrang(e, medium) })) : [];
  // Senkrechte Rohre im Schlitz oder in der Vorwand: daneben vorbei, nicht hindurch. Der Platz bis zum eigenen Anschluss (7,5 cm) bleibt frei.
  for (const e of p.elemente) if (e.geschoss === gid && e.typ === "gegenstand" && e.einbau) for (const a of anschluesse(e, p.massstab)) if (a.wandseitig && !passt(a.medium, medium)) saeulen.push({ p: hin(a.p), r: Math.min(0.07, (a.dn + M.dn) / 2000 + 0.03), preis: !abw && abstandStrang ? 5 : 60 }); // in 3D geht es meist darüber oder darunter vorbei
  for (const x of andere) saeulen.push({ p: hin(x.p), r: 0.05 }); // ein Weg über den Anschluss des anderen Kreises wäre eine Verbindung
  for (const x of (opt && opt.enge) || []) saeulen.push({ p: hin(x.p), r: x.r }); // 3D: hier war schon einmal zu wenig Platz
  const kasten = (u2) => [Math.min(...u2.map((q) => q[0])), Math.min(...u2.map((q) => q[1])), Math.max(...u2.map((q) => q[0])), Math.max(...u2.map((q) => q[1]))];
  const geraete = p.elemente.filter((e) => e.geschoss === gid && hindernis(e)).flatMap((e) => {
    const aussen = hindernis(e, 0.03).map(hin), innen = hindernis(e, -0.01).map(hin);
    // auch das kurze Stück zwischen Gerät und Anschluss kreuzt keine andere Leitung
    const stutzen = anschluesse(e, p.massstab).filter((a) => a.stutzen).flatMap((a) => [...a.stutzen, a.p].map(hin).slice(1).map((z, i, l) => [i ? l[i - 1] : hin(a.stutzen[0]), z])).map(([s, z]) => { const v = richtung(s, z), n = [-v[1] * 0.02, v[0] * 0.02], m = plus(z, v, -0.03), um = [[s[0] + n[0], s[1] + n[1]], [m[0] + n[0], m[1] + n[1]], [m[0] - n[0], m[1] - n[1]], [s[0] - n[0], s[1] - n[1]]]; return { umriss: um, innen: um, box: kasten(um), schmal: true }; });
    return [{ umriss: aussen, innen, box: kasten(aussen) }, ...stutzen];
  });
  const verlegeart = ["baum", "reihe", "einzel"].includes(plan.verlegeart) ? plan.verlegeart : R.verlegeart;
  const zp = wunsch ? (wunsch.typ === "strang" ? [hin(wunsch.p)] : []) : ziele.map((x) => hin(x.p)), gp = alle.flatMap((g) => g.x.map((x) => hin(x.p)));
  const ecken = [...wurzelLeitungen, ...stamm, ...alle.flatMap((g) => g.leitungen)].flatMap((e) => e.punkte.map(hin));
  // Leitungen im Fußboden halten mehr Abstand zur Wand (Praxisregel boden-wand)
  const boden = (opt.boden ?? (R.hoehe < 0 && !nurWand && !opt.waendeVon)) && R.bodenabstand ? R.bodenabstand + (abw ? 0.045 : radius(medium, M.dn, daemmungVon(opt.regeln || regelnAus((p.einstellungen || {}).routing), medium, M.dn, "boden"))) : 0;
  // Reicht hier die Vorwand? In Türen und vor Fenstern bis zum Boden nicht, aber dort läuft ohnehin nichts über dem Fußboden.
  const steigt = (q) => u.waende.some((w) => { const dx = q[0] - w.a[0], dy = q[1] - w.a[1], t = dx * w.u[0] + dy * w.u[1], s = Math.abs(dy * w.u[0] - dx * w.u[1]); return t > -w.v && t < w.l + w.v && s < w.h + bau.vorwandtiefe - 0.03 && !w.tueren.some((x) => t > x[0] - 0.05 && t < x[1] + 0.05); });
  const o0 = { boden, wandpreis: opt.wandpreis || 8, abwasser: abw, steigt, engpass: ((opt && opt.enge) || []).map((x) => hin(x.p)), drei: !!abstandStrang, medium, modus, nurWand, saeulen, geraete, paar: !!plan.paar, partner: PARTNER[medium], kaltabstand: kaltWeit((opt.regeln || R0).trinkwasser.kaltabstand || 0, !!abstandStrang), punkte: [...zp, ...gp, ...ecken], stichPunkte: [...zp, ...gp, ...ecken], fremdPunkte, fremd: fremd0,
    meiden: worte(R.meiden), bevorzugen: worte(R.bevorzugen), anders: (opt.anders || []).filter((e) => e.medium === medium).flatMap(strecken), wege: (plan.wege || []).map((l) => l.map(hin)).filter((l) => l.length > 1) };
  o0.zielDraussen = ziele.some((x) => x.el.typ === "gegenstand" && u.draussen(hin(x.p)));
  const vorbereiten = (o) => {
    const r = new Raster(u, o.wege.length && !o.paar ? { ...R, bogen: R.bogen * 0.6 } : R, o) /* ein Wunschweg darf auch ein paar Bögen mehr haben */, nehme = (q) => { const k = r.knoten(q); r.eigen.add(k); return k; };
    const auf = (l) => l.flatMap(strecken).flatMap((s) => r.aufStrecke(s.a, s.b));
    return { r, start: [...zp.map(nehme), ...auf(wurzelLeitungen)], wurzel: zp.map(nehme), g: alle.map((x) => ({ x, k: [...new Set([...x.x.map((y) => nehme(hin(y.p))), ...auf(x.leitungen)])] })) };
  };
  const reihe = (plan.reihenfolge || []).filter((id) => alle.some((g) => g.x.some((x) => x.el.id === id)));
  const V0 = vorbereiten(o0); // gleiches Raster für alle Reihenfolgen, die Preise werden nur einmal gerechnet
  // Ein Durchlauf: Gruppen nacheinander anschließen, `erste` zuerst. Wird er teurer als hoechstens, bricht er ab und liefert null
  const durchlauf = (erste, hoechstens = Infinity) => {
    let o = o0, V = V0, offen = V.g.map((_, i) => i), kosten = 0, zuerst = null;
    const pfade = [], knoten = [], fehlt = [];
    let start = new Set(stamm.length ? stamm.flatMap(strecken).flatMap((s) => V.r.aufStrecke(s.a, s.b)) : V.start);
    while (offen.length) {
      let will = offen;
      if (erste != null && !pfade.length && offen.includes(erste)) will = [erste];
      if (verlegeart === "reihe" && reihe.length) { const n = offen.find((i) => alle[i].x.some((x) => x.el.id === reihe.find((id) => offen.some((j) => alle[j].x.some((y) => y.el.id === id))))); if (n != null) will = [n]; }
      const ziel = new Map(); for (const i of will) for (const k of V.g[i].k) ziel.set(k, i);
      const treffer = V.r.suche(start, ziel, hoechstens - kosten);
      if (!treffer && hoechstens < Infinity) return null;
      if (!treffer) {
        if (will.length < offen.length) { fehlt.push(will[0]); offen = offen.filter((i) => i !== will[0]); continue; }
        fehlt.push(...offen); break;
      }
      const i = ziel.get(treffer.ziel), pts = glatt(treffer.weg.map((k) => V.r.punkt(k)).reverse());
      kosten += treffer.kosten; zuerst ??= i; offen = offen.filter((j) => j !== i);
      if (pts.length > 1) pfade.push(pts), knoten.push(treffer.weg);
      if (stamm.length && pfade.length === 1) start = new Set(treffer.weg.slice(1)); // ab hier nur noch an die eigene Leitung
      if (verlegeart === "baum") { for (const k of [...treffer.weg, ...V.g[i].k]) start.add(k); }
      else {
        // eigene Leitungen gelten jetzt als fremd, damit nichts übereinander liegt
        o = { ...o, fremd: [...o.fremd, ...pts.slice(1).map((q, j) => ({ a: pts[j], b: q, medium }))] }; V = vorbereiten(o);
        start = new Set(verlegeart === "reihe" ? V.g[i].k : V.start);
      }
    }
    return { pfade, knoten, fehlt, kosten, zuerst, r: V.r };
  };
  let best = durchlauf(null); const vonSelbst = best.fehlt.length ? null : best.zuerst;
  if (verlegeart === "baum" && alle.length > 1) for (let i = 0; i < Math.min(alle.length, opt.schnell ? 2 : 6); i++) {
    if (i === vonSelbst) continue; // diese Reihenfolge war schon dran
    const d = durchlauf(i, best.fehlt.length ? Infinity : best.kosten); if (!d) continue;
    if (d.fehlt.length < best.fehlt.length || (d.fehlt.length === best.fehlt.length && d.kosten < best.kosten - 1e-6)) best = d;
  }
  if (verlegeart === "baum" && best.pfade.length > 1 && !wurzelLeitungen.length && !stamm.length && V0.g.every((g) => new Set(g.k).size === 1)) {
    const erreicht = V0.g.filter((_, i) => !best.fehlt.includes(i)).map((g) => g.k[0]);
    const nah = o0.wege.length ? 0 : o0.zielDraussen ? 0.1 : NAH[medium] || NAH[M.gewerk];
    best.pfade = nachbessern(V0.r, best.knoten, new Set(V0.start), erreicht, nah);
    const zk = zp.map((q) => V0.r.punkt(V0.r.knoten(q))), ek = erreicht.map((k) => V0.r.punkt(k));
    if (!abw) best.pfade = begradigen(V0.r, best.pfade, zk, ek, nah);
    if (opt.vergleich) erg.preis = { neu: preisVon(V0.r, best.pfade, zk, ek, nah), alt: preisVon(V0.r, opt.vergleich.filter((e) => e.medium === medium).map((e) => e.punkte.map(hin)), zk, ek, nah) }; // lohnt sich der neue Weg?
  }
  // Nicht erreicht: Grund suchen, indem Einschränkungen einzeln gelockert werden. Gleicher Grund = eine Meldung.
  const gruende = new Map();
  for (const i of best.fehlt) {
    const geht = (mehr) => { const V = vorbereiten({ ...o0, ...mehr }); return !!V.r.suche(new Set(V.start), new Set(V.g[i].k)); };
    const grund = modus === "bereiche" && geht({ ohneBereiche: true }) ? "Die eingezeichneten Bereiche reichen nicht vom Gegenstand bis zum Ziel. Verlängere den Bereich, erlaube mehr Abstand zum Bereich oder wähle „frei“."
      : nurWand && geht({ ohneWand: true }) ? "An den Wänden entlang ist der Weg unterbrochen, zum Beispiel durch eine Tür. Wähle in den Einstellungen eine andere Höhenlage."
      : geht({ ohneSperren: true }) ? "Eine Sperrfläche („Keine Leitungen“) versperrt den Weg. Verkleinere oder lösche sie."
      : geht({ mitAussen: true }) ? "Der Weg führt durch eine Außenwand. Erlaube das in den Einstellungen unter „Durch Außenwände führen“ oder setze ein Ziel im Gebäude."
      : R.tueren === "nie" ? "Er wäre nur durch eine Türöffnung möglich, das ist in den Einstellungen ausgeschaltet."
      : "Mehrere Einschränkungen versperren ihn zusammen: Prüfe Sperrflächen, Bereiche und die Einstellung für Außenwände.";
    gruende.set(grund, [...(gruende.get(grund) || []), alle[i].x[0]]);
  }
  for (const [grund, xs] of gruende) {
    const n = [...new Set(xs.map(wer))];
    erg.fehler.push({ medium, el: xs[0].el.id, els: xs.map((x) => x.el.id), text: `${M.name}: Für ${n.length > 1 ? n.slice(0, -1).join(", ") + " und " + n[n.length - 1] : n[0]} wurde kein Weg gefunden. ${grund}` });
  }
  if (!best.pfade.length) return;
  // Schrägen, Dimension je Abschnitt, zurück in den Grundriss
  let pfade = best.pfade;
  if (R.winkel === 45 && verlegeart === "baum") {
    const inDerWand = (q) => u.waende.some((w) => { const dx = q[0] - w.a[0], dy = q[1] - w.a[1], t = dx * w.u[0] + dy * w.u[1]; return (w.aussen || !opt.unterPlatte) && t > -w.v && t < w.l + w.v && Math.abs(dy * w.u[0] - dx * w.u[1]) < w.h - 1e-3; });
    const r = best.r, frei = (a, b) => { const n = Math.max(2, Math.ceil(abstand(a, b) / 0.03)); for (let i = 1; i < n; i++) { const q = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]; if (r.kostenAn(q) === Infinity || inDerWand(q)) return false; } return true; };
    if (abw) pfade = direkt(pfade, [...zp], [...gp, ...zp], frei);
    pfade = entzerren(schraegen(pfade, R.schraege, [...gp, ...zp], frei), [...gp, ...zp], frei);
  }
  const quellen = alle.flatMap((g) => [...g.x.map((x) => ({ p: hin(x.p), dn: x.dn || M.dn })), ...g.leitungen.flatMap((e) => e.punkte.map((q) => ({ p: hin(q), dn: e.dn || M.dn })))]);
  const abgang = []; let boegen = 0, laenge = 0;
  const stuecke = [];
  for (let i = pfade.length - 1; i >= 0; i--) {
    const z = pfade[i], st = [0]; for (let k = 1; k < z.length; k++) st.push(st[k - 1] + abstand(z[k - 1], z[k]));
    const ges = st[st.length - 1], ereignis = [];
    const an = (q, dn) => { for (let k = 1; k < z.length; k++) { const l = lot(z[k - 1], z[k], q); if (l.d < 0.005) { ereignis.push([st[k - 1] + l.t * (st[k] - st[k - 1]), dn]); return; } } };
    for (const s of quellen) an(s.p, s.dn);
    if (verlegeart !== "einzel") for (let j = i + 1; j < pfade.length; j++) an(pfade[j][pfade[j].length - 1], abgang[j]);
    ereignis.sort((a, b) => a[0] - b[0]);
    let dn = 0, ab = 0; const teile = [];
    for (const [s, d] of ereignis) { if (d <= dn || s > ges - 0.005) continue; if (dn && s > ab + 0.005) { teile.push([ab, s, dn]); ab = s; } dn = d; }
    dn = dn || M.dn; teile.push([ab, ges, dn]); abgang[i] = dn;
    laenge += ges; boegen += Math.max(0, best.pfade[i].length - 2);
    for (const [s0, s1, d] of teile) {
      const bei = (s) => { let k = 1; while (k < z.length - 1 && st[k] < s) k++; return plus(z[k - 1], richtung(z[k - 1], z[k]), s - st[k - 1]); };
      const pts = glatt([bei(s0), ...z.filter((_, k) => st[k] > s0 + 1e-6 && st[k] < s1 - 1e-6), bei(s1)]);
      if (pts.length > 1) stuecke.push({ pts, dn: d });
    }
  }
  // Rasterpunkte treffen Anschlüsse auf 0,1 mm; exakte Koordinaten übernehmen
  const genau = [...ziele, ...(wunsch && wunsch.typ === "strang" ? [{ p: [wunsch.p[0], wunsch.p[1]] }] : []), ...alle.flatMap((g) => g.x)].map((x) => x.p);
  for (const { pts, dn } of stuecke.reverse()) {
    let punkte = pts.map(her).map((q) => genau.find((g) => abstand(g, q) < 0.003) || q).map((q) => [q[0], q[1]]);
    if (ZUM_VERBRAUCHER.has(medium)) punkte = punkte.reverse();
    erg.neu.push(neuesElement("leitung", { geschoss: gid, medium, punkte, z: R.hoehe, dn, ...(abw && medium !== "lu" ? { gefaelle: R.gefaelle } : {}), auto: { lauf, spur: spur(punkte), ...(verlegeart === "reihe" ? { reihe: true } : {}), ...(kreis ? { kreis } : {}) } }));
  }
  // Gegenprobe mit dem Netz des Datenmodells: Ist jeder Gegenstand wirklich angeschlossen?
  const probe = { ...p, elemente: [...p.elemente, ...erg.neu] }, pn = netz(probe, { medien: abw ? ["sw", "mw", "rw", "lu"] : [medium] });
  // Länge bis zum Fallstrang oder Kanal, je nachdem, was zuerst kommt
  const weite = entfernungen(pn, abw ? [...ziele, ...enden.filter((x) => x.el.typ === "strang")] : ziele), amZiel = abw ? entfernungen(pn, ziele) : weite, fehltIds = new Set(best.fehlt);
  let angeschlossen = 0;
  const weit = [];
  alle.forEach((g, i) => { if (fehltIds.has(i)) return; for (const x of g.x) {
    const d = x.a.id ? weite(x) : 0;
    if (lose) { angeschlossen++; continue; }
    if (d == null || (x.a.id && amZiel(x) == null)) { melde(x, `${M.name}: ${wer(x)} ist trotz gezeichneter Leitung nicht verbunden. Bitte von Hand prüfen.`); continue; }
    angeschlossen++;
    if (abw && medium !== "lu" && R.laengeMax && d > laengeOhneLuft(R, x.dn) + 0.005) weit.push({ x, d });
  } });
  if (lose && angeschlossen) erg.hinweise.push({ medium, el: wunsch.id, text: `${M.name}: ${wunsch.typ === "leitung" ? "Die angeklickte Leitung" : "Der angeklickte Strang"} ist selbst noch nicht angeschlossen. Verbinde ${wunsch.typ === "leitung" ? "sie" : "ihn"} als Nächstes weiter.` });
  const quer = durchGeraete(p, gid, erg.neu.filter((e) => e.medium === medium)), namen = [...new Set(quer.map((x) => nameVon(p, x.geraet)))];
  if (quer.length) erg.hinweise.push({ medium, el: quer[0].geraet.id, els: quer.map((x) => x.geraet.id), text: `${M.name}: Neben ${namen.join(", ")} ist kein Platz, die Leitung läuft hindurch. Gegenstand versetzen oder den Weg von Hand ändern.` });
  if (weit.length) {
    weit.sort((a, b) => b.d - a.d);
    erg.hinweise.push({ medium, regel: "abwasser-anschluss", el: weit[0].x.el.id, els: weit.map((w) => w.x.el.id), text: `${weit.map((w) => `${wer(w.x)} ${komma(w.d)} m`).join(", ")} bis zum Ziel, mehr als ${komma(R.laengeMax)} m. Belüftung oder größere Leitung prüfen. Bei ${komma(R.gefaelle)} % Gefälle braucht die längste Leitung ${komma(weit[0].d * R.gefaelle)} cm Höhe.` });
  }
  bilanz({ angeschlossen, schon, laenge: rund(laenge, 2), boegen, neu: stuecke.length });
}
const komma = (x) => String(rund(x, 1)).replace(".", ",");

// Weglänge im Netz von den Zielen aus
function entfernungen(n, ziele) {
  const von = new Map(), kt = new Map(), schl = (x) => x.el.id + "|" + x.a.id;
  for (const k of n.knoten) for (const a of k.an) kt.set(a.el + "|" + a.anschluss, k.id);
  const nb = new Map();
  for (const k of n.kanten) { if (k.strang) continue; for (const [a, b] of [[k.von, k.nach], [k.nach, k.von]]) nb.set(a, [...(nb.get(a) || []), [b, k.laenge]]); }
  const H = new Halde();
  for (const z of ziele) { const k = kt.get(schl(z)); if (k) H.rein(0, k); }
  while (!H.leer) { const [d, k] = H.raus(); if (von.has(k)) continue; von.set(k, d); for (const [b, l] of nb.get(k) || []) if (!von.has(b)) H.rein(d + l, b); }
  return (x) => { const k = kt.get(schl(x)); return k != null && von.has(k) ? von.get(k) : null; };
}
