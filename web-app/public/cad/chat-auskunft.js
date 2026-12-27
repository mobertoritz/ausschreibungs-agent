// =====================================================================
//  TGA-CAD – Fragen im Chat beantworten (reines JS, ohne Oberfläche). Hier wird nie etwas geändert.
//    „Was für ein Heizkörper hängt im Kinderzimmer?“ · „Reicht der Heizkörper im Schlafzimmer?“ · „Welche Räume haben keinen Heizkörper?“
//    „Wo liegen Leitungen zu dicht beieinander?“
//  auskunftAus() versteht den Satz, antwort…() rechnet. Aufgerufen aus chat-verstehen.js und chat-befehle.js (Befehl „auskunft“).
//  → { zeilen: [{ text, art }], ids: [zum Zeigen], naechstes?: [Knöpfe] }
// =====================================================================
import { KATALOG } from "./katalog.js";
import { istHeizkoerper, masseText } from "./bauteile.js";
import { eigenschaften, heizkoerperStand } from "./eigenschaften.js";
import { zeigen } from "./chat-aendern.js";
import { MEDIEN, abstand, anschluesse, dnBei, geschoss, passt, punktZ, raumBei, raumVon, rund } from "./modell.js";
import { rohrName } from "./rohre.js";
import { regelnAus } from "./routing.js";

const kz = (x, n = 0) => String(rund(x, n)).replace(".", ","), liste = (l) => (l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " und " + l[l.length - 1]);
const Z = (text, art = "") => ({ text, art }), gname = (p, id) => (geschoss(p, id) || {}).name || "", kurz = (e) => e.name || (KATALOG[e.art] || {}).name || "Gegenstand", tausend = (x) => String(Math.round(x)).replace(/\B(?=(\d{3})+$)/g, ".");

/** Fragt der Satz nach Fachwissen oder Bedienung statt nach etwas in der Zeichnung? „Welches Rohr nimmt man beim WC?“, „Wie lösche ich eine Leitung?“ */
export function wissensfrage(t, w, bewegen) {
  const f = t.replace(/^(?:(?:und|aber|sag mir|weißt du|eigentlich) )+/, "");
  if (w.auswahl || /räume/.test(f) || (w.raum && (!w.art || /heizkoerper$/.test(w.art)))) return false; // da geht es um dieses Haus
  if (/^(?:warum|wieso|weshalb|wofür|wozu)(?= |$)|^was (?:ist|sind|bedeutet|heißt) (?:eine?|der unterschied|typ)(?= |$)|^wie (?:kann |muss )?(?:\S+ )?ich(?= |$)/.test(f)) return true;
  if (/^kann man /.test(f)) return / eine?[nmr]? /.test(f) && !bewegen && !w.raum;
  if (!/^(?:was|welche[rsnm]?|wie|wo|wann|darf|dürfen|muss|müssen|sollte|sollten|braucht|brauche?|gibt es)(?= |$)/.test(f)) return false;
  return /(?:^| )(?:man|normalerweise|üblich\S*|gewöhnlich|in der regel|empf\S+|kostet|kosten|bedeutet|unterschied\S*|besser|am besten|sinnvoll|vorgeschrieben|erlaubt|braucht?|brauche|brauchen|muss|müssen|sollte|sollten|darf|dürfen|nehme)(?= |$)/.test(f);
}

/** Satz (geglättet) → { was, wahl } oder null. w = was der Satz meint, auswahl = es ist etwas angeklickt */
export function auskunftAus(t, w, auswahl) {
  if (/\bzu (?:dicht|nah|nahe|eng)\b|\bdicht (?:an|bei|neben)\S*/.test(t) && /leitung|rohr|wasser|heizung|vorlauf|rücklauf/.test(t) && /\b(?:wo|welche|was|gibt|gibts|liegen|liegt|sind|zeig\S*|prüf\S*|ist)\b/.test(t)) return { was: "dicht", wahl: { ...(w.raum ? { raum: w.raum } : {}), ...(w.geschoss ? { geschoss: w.geschoss } : {}), ...(w.medien ? { medien: w.medien } : {}) } };
  const oe = !w.art && /\bfenster\b/.test(t) ? "fenster" : !w.art && /(?:^| )tür(?= |$)/.test(t) ? "tuer" : ""; if (oe && /^(?:und |sag mir )*(?:wie (?:groß|breit|hoch)|welche größe|was für)(?= |$)/.test(t)) return { was: "teil", wahl: { ...(w.raum ? { raum: w.raum } : auswahl ? { auswahl: true } : {}), ...(w.welcher ? { welcher: w.welcher } : {}), ...(w.geschoss ? { geschoss: w.geschoss } : {}) }, von: oe };
  const teil = () => (w.art ? { ...w } : w.medien || w.was === "leitung" || w.was === "strang" ? { ...w } : { ...w, auswahl: true }), da = w.art || w.medien || auswahl;
  if (w.art && /\b(?:ohne|fehlt|fehlen|kein|keine|keinen|brauch\S* noch)\b/.test(t) && (/\b(?:welche[mnrs]?|wo|in welche[mnr])\b/.test(t) || /räume|zimmer ohne/.test(t))) return { was: "ohne", wahl: { art: w.art, ...(w.geschoss ? { geschoss: w.geschoss } : {}) } };
  if (w.art === "heizkoerper" && /\bwelche\b|\bsind alle\b|\breichen (?:die|alle)\b|\breichen .*\baus\b/.test(t) && /zu (?:klein|schwach)|reich|groß genug|schaff|ausreichend/.test(t)) return { was: "teil", zuKlein: true, wahl: { ...w, geschoss: w.geschoss || (w.raum ? undefined : "alle") } };
  if (/^(?:und |sag mir |weißt du |ob )*(?:reicht|reichen|genügt|langt|schafft|schaffen|ist|sind)\b/.test(t) && (w.art === "heizkoerper" || w.art === "badheizkoerper" || (auswahl && !w.art)) && /reich|genüg|langt|schaff|groß genug|stark genug|ausreichend|zu (?:klein|groß|schwach)/.test(t)) return { was: "teil", wahl: teil() };
  if (w.art && /leitung|rohr|nennweite/.test(t) && /^(?:und |sag mir |zeig mir )*(?:was für|welche[rsnm]?|wie (?:groß|dick|breit))(?= |$)/.test(t)) return { was: "anschluss", wahl: { ...w, was: "gegenstand", medien: undefined }, ...(w.medien ? { medien: w.medien } : {}) }; // das Rohr am Gegenstand, nicht der Gegenstand
  if (da && !/\bwie viele\b|\bwie viel m\b|\bwie lang/.test(t) && (/^(?:und |sag mir |zeig mir )*(?:was für|welche[rsnm]?|welchen typ|welche größe)\b/.test(t) || /^(?:und |sag mir )*(?:wie (?:groß|breit|hoch|dick|tief|stark|schwer|viel (?:watt|liter|leistung|inhalt|gefälle))|was (?:ist das|bringt|leistet|schafft|hat))(?= |$)/.test(t) || /\b(?:eigenschaften|daten|angaben)\b/.test(t) && /\b(?:zeig\S*|sag|nenn\S*|welche)\b/.test(t)) && !/räume|zimmer haben/.test(t)) return { was: "teil", wahl: teil() };
  return null;
}

/** Welche Rohre gehören an einen Gegenstand (allgemein) oder hängen wirklich daran? */
export function antwortVorgesehen(art) {
  const k = KATALOG[art] || {}, l = (k.anschluesse || []).map((a) => `${MEDIEN[a.medium].name} DN ${a.dn}`);
  return [Z(l.length ? `Für „${k.name}“ sieht das Programm vor: ${liste([...new Set(l)])}.` : `„${k.name || art}“ hat im Programm keinen Rohranschluss.`), ...(l.length ? [Z("Das sind übliche Anschlussgrößen, keine Prüfung nach Norm. „Berechnen“ legt die Leitungen für dein Haus genau aus.", "hinweis")] : [])];
}
export function antwortAnschluss(p, el, medien) {
  const ids = [], zeilen = el.filter((e) => e.typ === "gegenstand").slice(0, 12).map((e) => {
    const r = raumVon(p, e), an = anschluesse(e, p.massstab).filter((a) => !medien || medien.includes(a.medium) || MEDIEN[a.medium].gewerk === "abwasser" && medien.some((m) => MEDIEN[m].gewerk === "abwasser"));
    const teile = an.map((a) => {
      const l = p.elemente.find((x) => x.typ === "leitung" && x.geschoss === e.geschoss && passt(a.medium, x.medium) && x.punkte.some((q) => abstand(q, a.p) < 0.06)); if (!l) return `${MEDIEN[a.medium].name} noch nicht angeschlossen, vorgesehen ist DN ${a.dn}`;
      ids.push(l.id); const i = l.punkte.findIndex((q) => abstand(q, a.p) < 0.06), s = l.punkte.slice(1, i + 1).reduce((x, q, j) => x + abstand(q, l.punkte[j]), 0), art = rohrName(p, l); return `${MEDIEN[l.medium].name} DN ${dnBei(l, s)}${art ? ` (${art})` : ""}`;
    });
    return Z(`${kurz(e)}${r ? ` in „${r.name || "Raum ohne Namen"}“` : ""}: ${teile.length ? liste([...new Set(teile)]) : "kein passender Rohranschluss"}.`);
  });
  return { zeilen, ids: [...new Set(ids)] };
}

/** Größe, Leistung und ob es reicht */
export function antwortTeil(p, el) {
  const zeilen = [], naechstes = [], mehrere = new Set(el.map((e) => e.geschoss)).size > 1;
  for (const e of el.slice(0, 12)) {
    const r = e.typ === "leitung" || !Array.isArray(e.p) ? null : raumVon(p, e), wo = r ? ` in „${r.name || "Raum ohne Namen"}“${mehrere ? ` (${gname(p, e.geschoss)})` : ""}` : "";
    if (e.typ === "gegenstand" && istHeizkoerper(e.art)) {
      const s = heizkoerperStand(p, e), kopf = `${kurz(e)}${wo}: ${masseText(e)}, ${tausend(s.q.watt)} W Normleistung. Bei ${kz(s.vl)}/${kz(s.rl)} °C im Heizkreis und ${kz(s.ti)} °C im Raum bringt er ${tausend(s.kann)} W`;
      if (s.bedarf == null) { zeilen.push(Z(kopf + ".")); zeilen.push(Z(s.raum ? `Ob das reicht, kann ich erst sagen, wenn für „${s.raum.name}“ eine Heizlast eingetragen ist. Sag zum Beispiel: „Heizlast im ${s.raum.name} 800 Watt“.` : "Er steht in keinem Raum, deshalb weiß ich nicht, ob das reicht.", "hinweis")); continue; }
      zeilen.push(Z(`${kopf}. Gebraucht werden ${tausend(s.bedarf)} W${s.alle > 1 ? ` (sein Anteil, im Raum hängen ${s.alle})` : ""}: ${s.ok ? "Das reicht." : `Das reicht nicht, es fehlen ${tausend(s.bedarf - s.kann)} W.${s.vorschlag ? ` Passen würde ${s.vorschlag.text}.` : ""}`}`, s.ok ? "" : "hinweis"));
      if (!s.ok && s.vorschlag && s.raum && !naechstes.length) naechstes.push({ name: "Passend zur Heizlast machen", befehle: [{ tun: "eigenschaft", wahl: { art: "heizkoerper", was: "gegenstand", raum: s.raum.name, geschoss: e.geschoss }, feld: "leistung", wert: "bedarf" }] });
      continue;
    }
    const x = eigenschaften(p, [e.id]), felder = x.gruppen.filter((g) => !g.frei && g.name !== "Lage" && g.name !== "Anschlüsse").flatMap((g) => g.felder).filter((f) => f.name && f.wert != null && f.wert !== "" && !["fest", "erg"].includes(f.key)).slice(0, 7);
    zeilen.push(Z(`${x.titel}${wo}: ${felder.map((f) => `${f.name} ${f.art === "info" ? f.wert : zeigen(f, f.wert)}`).join(", ") || masseText(e) || "keine weiteren Angaben"}.`));
  }
  if (el.length > 12) zeilen.push(Z(`Dazu ${el.length - 12} weitere. Nenne einen Raum, dann wird die Liste kürzer.`, "hinweis"));
  return { zeilen, naechstes };
}

/** Nur die Heizkörper, die zu wenig bringen */
export function antwortZuKlein(p, el) {
  const l = el.filter((e) => istHeizkoerper(e.art)).map((e) => [e, heizkoerperStand(p, e)]), zu = l.filter(([, s]) => s.ok === false).map(([e]) => e), offen = l.filter(([, s]) => s.bedarf == null);
  const rest = offen.length ? [Z(`${offen.length === 1 ? "Bei einem" : `Bei ${offen.length}`} kann ich es nicht sagen, dort fehlt die Heizlast: ${liste([...new Set(offen.map(([, s]) => (s.raum ? `„${s.raum.name}“` : "außerhalb der Räume")))])}.`, "hinweis")] : [];
  if (zu.length) { const x = antwortTeil(p, zu); return { ...x, ids: zu.map((e) => e.id), zeilen: [Z(`${zu.length} von ${l.length} Heizkörpern ${zu.length === 1 ? "ist" : "sind"} zu klein:`), ...x.zeilen, ...rest] }; }
  return { zeilen: [...(l.length > offen.length ? [Z(`${offen.length ? `Von ${l.length - offen.length} Heizkörpern mit bekannter Heizlast` : `Von ${l.length} Heizkörpern`} ist keiner zu klein.`)] : []), ...rest], ids: [] };
}

/** Räume, in denen ein Gegenstand fehlt */
export function antwortOhne(p, gid, art, passt) {
  const da = new Set(p.elemente.filter((e) => e.typ === "gegenstand" && passt(e.art, art)).map((e) => raumVon(p, e)).filter(Boolean).map((r) => r.id)), name = (KATALOG[art] || {}).name || art, heizt = art === "heizkoerper", zeilen = [], ids = [];
  const raeume = p.elemente.filter((e) => e.typ === "raum" && (gid === "alle" || e.geschoss === gid)); if (!raeume.length) return { zeilen: [Z("Hier gibt es noch keine Räume.", "fehler")], ids };
  for (const g of p.geschosse.filter((x) => gid === "alle" || x.id === gid)) {
    const hier = raeume.filter((r) => r.geschoss === g.id), ohne = hier.filter((r) => !da.has(r.id)); if (!hier.length) continue;
    const fbh = (r) => heizt && ((r.heizflaeche || {}).art === "fbh" || p.elemente.some((e) => e.typ === "heizkreis" && e.raum === r.id));
    zeilen.push(Z(`${g.name}: ${ohne.length ? liste(ohne.map((r) => (r.name || "Raum ohne Namen") + (fbh(r) ? " (hat Fußbodenheizung)" : ""))) : "alle Räume haben das"}.`)); ids.push(...ohne.map((r) => r.id));
  }
  return { zeilen: [Z(ids.length ? `Räume ohne ${name}:` : `In jedem Raum gibt es: ${name}.`), ...(ids.length ? zeilen : [])], ids };
}

// Vor- und Rücklauf sowie Warmwasser und Zirkulation gehören nebeneinander
const PAAR = [["hvl", "hrl"], ["tww", "twz"]], WARM = new Set(["tww", "twz", "hvl", "hrl"]);
/** Leitungen, die nebeneinander herlaufen und näher liegen als in den Verlege-Einstellungen gewünscht. An Anschlüssen und Strängen darf es eng sein. */
export function antwortDicht(p, gid, { medien, raeume = [] } = {}) {
  const R = regelnAus((p.einstellungen || {}).routing), aus = [], frei = p.elemente.filter((e) => e.typ === "strang" || e.typ === "gegenstand"), kurzName = (m) => MEDIEN[m].name;
  for (const g of p.geschosse.filter((x) => gid === "alle" || x.id === gid)) {
    const l = p.elemente.filter((e) => e.typ === "leitung" && e.geschoss === g.id).flatMap((e) => e.punkte.slice(1).map((b, i) => ({ e, a: e.punkte[i], b, l: abstand(e.punkte[i], b) }))).filter((s) => s.l > 0.1), punkte = frei.filter((e) => e.geschoss === g.id).map((e) => e.p);
    const funde = new Map();
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const s = l[i], q = l[j], m = [s.e.medium, q.e.medium]; if (s.e === q.e || m[0] === m[1] || PAAR.some((x) => x.every((y) => m.includes(y))) || (medien && medien.length && !(new Set(medien.map((y) => MEDIEN[y].gewerk)).size > 1 || medien.includes("twk") && medien.includes("tww") && medien.length === 2 ? m.every((y) => medien.includes(y)) : m.some((y) => medien.includes(y))))) continue;
      const u = [(s.b[0] - s.a[0]) / s.l, (s.b[1] - s.a[1]) / s.l], v = [(q.b[0] - q.a[0]) / q.l, (q.b[1] - q.a[1]) / q.l]; if (Math.abs(u[0] * v[0] + u[1] * v[1]) < 0.98) continue;
      const kaltWarm = m.includes("twk") && m.some((y) => WARM.has(y)), soll = kaltWarm ? R.trinkwasser.kaltabstand : Math.min(...m.map((y) => (R[MEDIEN[y].gewerk] || {}).abstand || 0.08)), t = (x) => (x[0] - s.a[0]) * u[0] + (x[1] - s.a[1]) * u[1], quer = Math.abs((q.a[0] - s.a[0]) * u[1] - (q.a[1] - s.a[1]) * u[0]), dz = Math.abs(punktZ(s.e, s.a) - punktZ(q.e, q.a)), d = Math.hypot(quer, dz); if (d > soll - 0.004) continue;
      const von = Math.max(0, Math.min(t(q.a), t(q.b))), bis = Math.min(s.l, Math.max(t(q.a), t(q.b))); let lang = 0, mitte = null;
      for (let x = von + 0.05; x < bis; x += 0.1) { const c = [s.a[0] + u[0] * x, s.a[1] + u[1] * x]; if (punkte.some((o) => abstand(o, c) < 0.4)) continue; const r = raumBei(p, g.id, c); if (raeume.length && !raeume.some((y) => r && y.id === r.id)) continue; lang += 0.1; mitte = mitte || c; }
      if (lang < 0.3) continue; const k = m.slice().sort().join("|"), f = funde.get(k) || { m, lang: 0, d: Infinity, soll, ids: new Set(), orte: new Set() }, r = raumBei(p, g.id, mitte); f.lang += lang; f.d = Math.min(f.d, d); f.ids.add(s.e.id).add(q.e.id); if (r && r.name) f.orte.add(r.name); funde.set(k, f);
    }
    aus.push(...[...funde.values()].sort((a, b) => b.lang - a.lang).map((f) => ({ ...f, g })));
  }
  if (!aus.length) return { zeilen: [Z("Ich finde keine Leitungen, die auf längerer Strecke zu dicht nebeneinander liegen. Kreuzungen und Anschlüsse zähle ich nicht mit.")], ids: [] };
  return { zeilen: [...aus.slice(0, 8).map((f) => Z(`${kurzName(f.m[0])} und ${kurzName(f.m[1])}${f.orte.size ? ` in ${liste([...f.orte].slice(0, 4).map((o) => `„${o}“`))}` : ""} (${f.g.name}): auf ${kz(f.lang, 1)} m nur ${kz(f.d * 100)} cm von Mitte zu Mitte, eingestellt sind ${kz(f.soll * 100)} cm.`)), Z("Die Leitungen sind im Plan markiert.", "hinweis")], ids: [...new Set(aus.flatMap((f) => [...f.ids]))] };
}
