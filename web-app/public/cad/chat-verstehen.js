// =====================================================================
//  TGA-CAD – Sätze im Chat ohne KI verstehen (reines JS)
//  Ein Satz wird zu Befehlen aus einer festen Liste (BEFEHLE in chat-befehle.js). Was hier nicht sicher passt, geht an die KI,
//  falls es einen Zugang gibt. So kosten die üblichen Sätze nichts und gehen auch ohne Internet.
//  Kleine Hör- und Tippfehler werden ausgeglichen („Laitung“, „Heitzung“, „Beschriftet“).
// =====================================================================
import { farbenAus } from "./chat-farben.js";
import { auskunftAus, wissensfrage } from "./chat-auskunft.js";
import { farbeAus, geschossSatzAus, massstabAus } from "./chat-geschosse.js";
import { feldAus } from "./chat-felder.js";
import { knopfAus } from "./chat-knoepfe.js";
import { KATALOG } from "./katalog.js";
import { rohrarten } from "./rohre.js";
import { ERWEITERUNGEN } from "./erweiterungen.js";
import { raumart } from "./gedaechtnis.js";
import { heizflaecheAus } from "./chat-heizflaeche.js";
import { eigenschaftAus, kopierenAus, tauschenAus } from "./chat-saetze.js";

const ZAHLWORT = { null: 0, ein: 1, eins: 1, einen: 1, einem: 1, einer: 1, eine: 1, zwei: 2, zwo: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, dreizehn: 13, vierzehn: 14, fünfzehn: 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19, zwanzig: 20, dreißig: 30, vierzig: 40, fünfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90, hundert: 100, hundertzehn: 110, hundertfünfundzwanzig: 125, hundertachtzig: 180 };
for (const [z, n] of Object.entries({ zwanzig: 20, dreißig: 30, vierzig: 40, fünfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90 })) ["ein", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun"].forEach((e, i) => { ZAHLWORT[`${e}und${z}`] = n + i + 1; });

// Unterschied zweier Wörter in Buchstaben, bricht über „grenze“ ab
export function unterschied(a, b, grenze = 3) {
  if (Math.abs(a.length - b.length) > grenze) return grenze + 1;
  let v = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(v[j] + 1, n[j - 1] + 1, v[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); v = n; }
  return v[b.length];
}
// Wörter, die bei Hör- und Tippfehlern ausgeglichen werden
const BEKANNT = ("leitung leitungen abwasser abwasserleitung abwasserleitungen schmutzwasser regenwasser entwässerung trinkwasser trinkwasserleitung trinkwasserleitungen kaltwasser kaltwasserleitung warmwasser warmwasserleitung warmwasserleitungen zirkulation heizung heizungsleitung heizungsleitungen vorlauf rücklauf entlüftung "
  + "verschiebe verschieben schiebe schieben verlege verlegen drehe drehen spiegeln spiegele lösche löschen entferne entfernen beschrifte beschriften markiere markieren zeige zeigen öffne öffnen rückgängig wiederholen blende ausblenden einblenden setze setzen platziere platzieren richte einrichten vermaße bemaße bemaßen maßketten "
  + "links rechts oben unten rand wand wände abstand zentimeter meter millimeter grad immer künftig erdgeschoss obergeschoss kellergeschoss dachgeschoss geschoss etage grundriss markierte markierten ausgewählte waschbecken waschtisch dusche badewanne heizkörper fußbodenheizung heizkreis spüle küche flur keller wohnzimmer schlafzimmer kinderzimmer waschmaschine edelstahl kupfer verbundrohr decke fußboden vorwand außenwand nennweite festhalten verbinde verbinden anschließen automatisch").split(" ");
const FEST = new Set([...BEKANNT, "heizungen", "unter", "unterm", "untere", "leiter", "leitet", "leistung", "leistungen", "über", "wieder", "sollen", "dritte", "dritten", "zweite", "zweiten", "ersten", "stück", "beide", "leiste", "setzt", "legen", "legt", "liegt", "leiten", "welche", "welches", "machen", "rechte", "rechten", "linke", "linken", "oberen", "unteren", "raeume", "räume", "heizkörpern", "etwas", "schacht", "decken", "wanne", "kannst", "bitte",
  // häufige Wörter, die Raumnamen ähneln („viele“ und „Diele“, „halte“ und „Halle“)
  ..."viele vieler vielen alles allen aller diese dieser diesen dieses diesem jeder jede jedes jeden meter immer nimmt nimmst nehme nehmen halte halten hallo lasse lassen suche suchen buche fluss lange langen länge länger breite höher höhe tiefer weiter weitere weiteren noch nochmal andere anderer anderen anderes gerade grade keine keinen keiner deine meine seine einen einem einer eines sofort jetzt danach dann darüber darunter durch gegen hinten vorne zeigt zieht ziehe ziehen drück rücke rücken stelle stellen stehen steht stück mache macht dabei dafür damit daran liege liegen bleibt bleiben gibts haben hätte hätten würde könnte müsste sollte wollen gerne genau ungefähr ganze ganzen ganzes unser unsere heute abends besser schöner größer kleiner kürzer kürzeste kürzesten anschließen vergiss merke nächste nächsten kellers".split(" ")]);
function ausgleichen(w, namen) {
  if (w.length < 5 || FEST.has(w) || namen.has(w) || /\d/.test(w)) return w;
  let best = null; const grenze = w.length >= 9 ? 2 : 1;
  for (const b of [...BEKANNT, ...namen]) { if (b.length < 5) continue; if (namen.has(b) && b[0] !== w[0]) continue; const d = unterschied(w, b, grenze); if (d <= grenze && (!best || d < best[0])) best = [d, b]; }
  return best ? best[1] : w;
}
/** Text vereinheitlichen: klein, Zahlen als Ziffern, Einheiten kurz, Tippfehler ausgeglichen */
export function glaetten(text, raumnamen = []) {
  const namen = new Set(raumnamen.flatMap((n) => String(n).toLowerCase().split(/[^a-zäöüß0-9-]+/)).filter((x) => x.length > 4));
  return (" " + String(text || "").toLowerCase().replace(/ä/g, "ä").replace(/ö/g, "ö").replace(/ü/g, "ü").replace(/ae(?=nder|bst|chst)/g, "ä").replace(/[„“”"!?;:()]/g, " ").replace(/(\d),(\d)/g, "$1.$2").replace(/,|\.(?!\d)/g, " , ")
    .replace(/(\d)([a-zäöü°%])/g, "$1 $2").replace(/\bdn(\d)/g, "dn $1").replace(/ge?ste[- ]?w ?c?\b|gäste[- ]?w ?c?\b|gästewc/g, "gäste-wc").replace(/\b3 ?-?d\b/g, "3d") + " ")
    .split(/\s+/).filter(Boolean).map((w) => (w in ZAHLWORT ? (/^ein/.test(w) && w.length < 6 ? w : String(ZAHLWORT[w])) : ausgleichen(w, namen))).join(" ")
    .replace(/\b(ein|einen|eins) (zentimeter|cm|meter|m|grad)\b/g, "1 $2").replace(/\bzentimetern?\b/g, "cm").replace(/\bmillimetern?\b/g, "mm").replace(/\bmetern?\b/g, "m").replace(/ °/g, " grad").replace(/(\d+) (?:komma|punkt) (\d+)/g, "$1.$2").replace(/ (?:halben|halber) m\b/g, " 0.5 m").replace(/(\d+) m (\d\d)\b/g, "$1.$2 m").trim();
}
const hat = (t, ...w) => w.some((x) => (x instanceof RegExp ? x.test(t) : (" " + t + " ").includes(" " + x + " ")));

// --- Bausteine ---------------------------------------------------------------------------------
const MEDIUM = [ // zuerst das Genaue
  [/heiz\S*vorl\S*|vorl[aä]uf\S*/, ["hvl"]], [/heiz\S*rückl\S*|rückl[aä]uf\S*/, ["hrl"]], [/zirkulation\S*/, ["twz"]], [/warmwasser\S*|(?:warm|warme|warmen|heiße) (?:leitung\S*|wasser\S*)/, ["tww"]], [/kaltwasser\S*|(?:kalt|kalte|kalten) (?:leitung\S*|wasser\S*)/, ["twk"]],
  [/trinkwasser\S*|(?:^| )wasserleitung\S*/, ["twk", "tww", "twz"]], [/regenwasser\S*|\brw\b/, ["rw"]], [/mischwasser\S*/, ["mw"]], [/entlüftung\S*|lüftungsleitung\S*/, ["lu"]], [/schmutzwasser\S*|\bsw\b/, ["sw"]], [/abwasser\S*|entwässerung\S*|abfluss\S*/, ["sw", "mw", "rw", "lu"]],
  [/heizungsleitung\S*|heizungsrohr\S*|heizleitung\S*|\bheizung(?:en|s)?\b/, ["hvl", "hrl"]], [/\btwk\b/, ["twk"]], [/\btww\b/, ["tww"]], [/\btwz\b/, ["twz"]], [/\bhvl\b/, ["hvl"]], [/\bhrl\b/, ["hrl"]]];
export function medienAus(t) {
  let r = []; for (const [w, m] of MEDIUM) if (w.test(t)) { r.push(...m); t = t.replace(new RegExp(w.source, "g"), " "); }
  return [...new Set(r)];
}
export const gewerkeAus = (medien) => [...new Set(medien.map((m) => (/^h/.test(m) ? "heizung" : /^tw/.test(m) ? "trinkwasser" : "abwasser")))];

const zahlDavor = (t, einheit) => { const m = t.match(new RegExp(`(-?\\d+(?:\\.\\d+)?) ${einheit}(?= |$)`)); return m ? Number(m[1]) : null; };
/** Länge in Metern */
export function laengeAus(t) { let v; return (v = zahlDavor(t, "cm")) != null ? v / 100 : (v = zahlDavor(t, "mm")) != null ? v / 1000 : zahlDavor(t, "m"); }
export const richtungAus = (t) => (hat(t, "links", /\b(?:nach|zur|weiter) links/) ? "links" : hat(t, "rechts") ? "rechts" : hat(t, "oben", "hoch", "rauf") ? "oben" : hat(t, "unten", "runter") ? "unten" : "");

/** Räume, die im Satz vorkommen: { raum: Suchwort, namen } oder null. Der Name aus der Zeichnung geht vor der Raumart. */
export function raumAus(t, p) {
  const namen = [...new Set(p.elemente.filter((e) => e.typ === "raum" && e.name).map((e) => e.name))].sort((a, b) => b.length - a.length);
  for (const n of namen) { const k = n.toLowerCase(); if (k.length > 1 && (" " + t + " ").replace(/ , /g, " ").includes(" " + k + " ")) return n; }
  for (const w of t.split(" ")) { if (w.length < 2 || medienAus(w).length || /^(heiz|wasch(?!k))|wanne|decke$/.test(w)) continue; const a = raumart(w); if (a && (w.startsWith(a) || w.endsWith(a) || /raum|zimmer|küche|flur/.test(w))) return a; }
  return "";
}
// „das WC“ ist der Gegenstand, „im WC“ der Raum
const ohneWcIrrtum = (t, raum) => (raum === "wc" && /\bvom (?:\S+ )?wc\b/.test(t) ? "" : /^wc$/i.test(raum) && !/\b(?:im|ins|in|vom|aus dem|zum) (?:\S+ )?wc\b/.test(t) ? "" : raum);
/** Geschoss aus dem Satz → Id oder "" ; fehlt = genanntes Geschoss, das es nicht gibt */
export function geschossAus(t, p) {
  const G = [...p.geschosse].sort((a, b) => a.z - b.z);
  for (const g of [...G].sort((a, b) => b.name.length - a.name.length)) if ((" " + t.replace(/ , /g, ". ") + " ").includes(" " + g.name.toLowerCase() + " ")) return { id: g.id };
  const kurz = t.match(/(?:^| )(kg|ug|eg|dg|(?:(\d) ?,? ?)?og)(?= |$)/), nr = t.match(/(?:^| )(\d|erste[sn]?|zweite[sn]?|dritte[sn]?) ?,? ?(?:obergeschoss|og|stock|etage)/);
  const oben = G.filter((g) => /ober|og/i.test(g.name + g.kurz)), n = nr ? ({ e: 1, z: 2, d: 3 }[nr[1][0]] || Number(nr[1])) : null;
  if (nr) return oben[n - 1] ? { id: oben[n - 1].id } : { fehlt: `${n}. Obergeschoss` };
  if (hat(t, "erdgeschoss", "unten im haus") || (kurz && kurz[1] === "eg")) { const g = G.find((x) => /erd|eg/i.test(x.name + x.kurz)); return g ? { id: g.id } : { fehlt: "Erdgeschoss" }; }
  if (/kellergeschoss|untergeschoss/.test(t) || (hat(t, "keller") && !p.elemente.some((e) => e.typ === "raum" && /^keller$/i.test(e.name))) || (kurz && /kg|ug/.test(kurz[1]))) { const g = G.find((x) => /keller|unter|kg|ug/i.test(x.name + x.kurz)); return g ? { id: g.id } : { fehlt: "Kellergeschoss" }; }
  if (/dachgeschoss/.test(t) || (kurz && kurz[1] === "dg")) { const g = G.find((x) => /dach|dg$/i.test(x.name + x.kurz)); return g ? { id: g.id } : { fehlt: "Dachgeschoss" }; }
  if (/obergeschoss/.test(t) || (kurz && /og/.test(kurz[1]))) return oben.length === 1 ? { id: oben[0].id } : oben.length ? { welche: oben.map((g) => g.name) } : { fehlt: "Obergeschoss" };
  if (/(?:ganzen? haus|allen? geschosse?n?|überall|allen? etagen?)/.test(t)) return { alle: true };
  return {};
}
const ARTEN = [["wc_stand", /stand-?wc|wc bodenstehend/], ["wc", /\bwcs?\b(?! \S*raum)|toilette\S*|\bklos?\b|kloschüssel\S*|\btopf\b/], ["dusche", /dusche\b|duschen\b|duschwanne\S*|duschtasse\S*|duschkabine\S*/], ["wanne", /badewanne\S*|\bwannen?\b/], ["doppelwaschtisch", /doppelwasch\S*/], ["handwaschbecken", /handwaschbecken\S*/], ["spuele", /spülbecken\S*|spültisch\S*|küchenbecken\S*|küchenzeile\S*|abwaschbecken\S*/], ["waschtisch", /waschbecken\S*|waschtisch\S*|\bbecken\b|\blavabos?\b/], ["badheizkoerper", /badheizkörper\S*|handtuch\S*|badheizung\S*/],
  ["heizkoerper", /heizkörper\S*|radiator\S*/], ["geschirrspueler", /geschirrspül\S*|spülmaschine\S*/], ["spuele", /\bspülen?\b|küchenspüle\S*/], ["waschmaschine", /waschmaschine\S*/], ["ausguss", /ausguss\S*/], ["bodenablauf", /bodenabl[aä]uf\S*|\bgullys?\b/], ["bidet", /bidets?\b/], ["urinal", /urinale?\b/], ["trockner", /\b(?:wäsche|kondens\S*)?trockner\b/], ["speicher", /warmwasserspeicher\S*|\bspeicher\b|\bboiler\b/], ["fbh_verteiler", /verteiler\b/], ["waermeerzeuger", /wärmeerzeuger\S*|heizkessel\S*|therme\b|\bkessel\b|gasheizung/], ["waermepumpe", /wärmepumpe\S*/], ["hausanschluss", /hausanschluss\b/]];
/** Gegenstand aus dem Satz → Katalog-Id oder "" */
export function artAus(t) {
  for (const [id, w] of ARTEN) if (w.test(t.replace(/gäste-wc/g, ""))) return id;
  for (const [id, k] of Object.entries(KATALOG)) { const n = k.name.toLowerCase().replace(/ [(,].*$|,.*$/, ""); if (n.length > 5 && (" " + t + " ").includes(" " + n + " ")) return id; }
  return "";
}
function rohrartAus(t) {
  for (const [id, w] of [["cstahl", /c-?stahl\S*/], ["edelstahl", /edelstahl\S*/], ["kupfer", /kupfer\S*|\bcu\b/], ["verbund", /verbund\S*|mehrschicht\S*|mepla\b/], ["ppr", /pp-?r\b|kunststoffrohr/], ["silent", /schallschutz\S*|silent\S*/], ["sml", /\bsml\b|guss\S*/], ["kg", /\bkg-?rohr\S*/], ["ht", /\bht\b|\bht-?rohr\S*/], ["pe", /\bpe\b|\bpe-?rohr\S*/], ["stahl", /\bstahl\S*/]]) if (w.test(t)) return id;
  return "";
}
const passendeGewerke = (art) => ["abwasser", "trinkwasser", "heizung"].filter((g) => rohrarten(g).some((r) => r.id === art));

const WELCHER = { linke: "links", rechte: "rechts", obere: "oben", untere: "unten", alle: "alle", beide: "alle" };
const BEWEGEN = /\b(?:ver)?schieb\S*|\brück(?:e|en|t)?\b|\bversetz\S*|\bverrück\S*|\bbeweg\S*|\bumstell\S*/, STELLEN = /\b(?:mach|setz|setze|soll|muss|zieh|ziehe|setzen|stellen|ziehen|bringen|stell|stelle|pack|packe|bring|bringe|häng|hänge|hängen|tu|nimm|platzier\S*|kommt|gehört)\b/, NOCHEINS = /\b(?:ein|eine|einen|noch)\b(?! (?:halbe[nr]?|m|cm|mm|\d\S*|stück\S*|bisschen|wenig|bissel|etwas))/, RAUMWOHIN = /\b(?:ins|in die|in den|in das|rüber in(?: die| den| das)?|nach nebenan in(?: die| den| das)?)(?= |$)/;
// Wohin soll es? „unter das Fenster“, „neben das WC“, „in die Ecke“, „an die linke Wand“, „in die Küche“ → { zu, rest: Satz ohne den Zielort }
function zielort(t, p) {
  let m; const ohne = (x) => t.replace(x, " ").replace(/\s+/g, " ").trim(), seite = (x) => (x ? WELCHER[x] : "");
  if ((m = t.match(/\b(?:unter|vor|an|ans|unters|vors)(?: (?:das|dem))? ander(?:e|en) fenster\b/))) return { zu: { fenster: "anderes" }, rest: ohne(m[0]) };
  if ((m = t.match(/\b(?:mittig |genau |direkt )?(?:unter|vor|an|ans|unters|vors|beim|zum)(?: (?:das|dem|ein|einem))? fenster\b/))) return { zu: { fenster: true }, rest: ohne(m[0]) };
  if ((m = t.match(/\bneben (?:die|der) tür\b/))) return { zu: { tuer: true }, rest: ohne(m[0]) };
  if ((m = t.match(/\b(?:in|an) (?:die|der|eine|einer) (?:(linke|rechte|obere|untere|andere|hintere|vordere)[rn]? )?ecke\b/))) return { zu: { ecke: seite(m[1]) || true }, rest: ohne(m[0]) };
  if ((m = t.match(/\b(?:an|auf|zu|zur) (?:die|der) (linke|rechte|obere|untere|andere|gegenüberliegende)[rn]? (?:wand|seite|raumseite)\b|\bgegenüber\b/))) return { zu: { wand: seite(m[1]) || "gegenueber" }, rest: ohne(m[0]) };
  if ((m = t.match(/\b(?:(links|rechts|oben|unten) )?(?:direkt )?neben (?:den|die|das|dem|der) (\S+(?: \S+)?)/)) && artAus(m[2])) { const w = m[2].split(" "), n = artAus(w[0]) ? w[0] : m[2]; return { zu: { neben: artAus(n), ...(m[1] ? { seite: m[1] } : {}) }, rest: ohne(m[0].slice(0, m[0].length - m[2].length) + n) }; }
  if ((m = t.match(/\bin die mitte(?: (?:der|von der) wand)?\b|\bmittig\b(?: an (?:die|der) wand)?/))) return { zu: { mitte: true }, rest: ohne(m[0]) };
  if ((m = t.match(RAUMWOHIN))) { const ab = t.slice(m.index + m[0].length).trim(), raum = raumAus(ab.split(" ").slice(0, 3).join(" "), p); if (raum) { const g = geschossAus(ab, p), kopf = raum.toLowerCase().slice(0, 4), wort = ab.split(" ").findIndex((x) => x.startsWith(kopf) || x.includes(kopf)); return { zu: { raum, ...(g.id ? { geschoss: g.id } : {}) }, rest: (t.slice(0, m.index) + " " + ab.split(" ").slice(wort + raum.split(" ").length).join(" ")).replace(/\s+/g, " ").trim() }; } }
  return null;
}
// Was ist gemeint? Leitungen eines Mediums, Raum, Geschoss, angeklickte Teile …
function wahlAus(t, p) {
  const w = {}, medien = medienAus(t), g = geschossAus(t, p); let raum = ohneWcIrrtum(t, raumAus(t, p));
  if (/^dusch/.test(raum) && !/duschbad|duschraum|\b(?:im|in der|in die|ins|aus der|vom) (?:\S+ )?dusch/.test(t)) raum = ""; // „die Dusche“ ist der Gegenstand
  if (raum === "keller" && g.id) raum = ""; // „im Keller“ = das Geschoss, wenn es kein Raum genau so heißt
  const art = artAus(raum ? (" " + t + " ").replace(" " + raum.toLowerCase() + " ", " ") : t), dn = t.match(/\bdn (\d+)/);
  if (medien.length) w.medien = medien; if (raum) w.raum = raum; const welcher = raum && t.match(new RegExp(`\\b(linke|rechte|obere|untere|alle|beide)[rsnm]* ${raum.toLowerCase().replace(/[^a-zäöüß0-9 -]/g, ".").slice(0, 4)}`)); if (welcher) w.welcher = WELCHER[welcher[1]]; if (g.id) w.geschoss = g.id; if (g.alle) w.geschoss = "alle"; if (art) w.art = art;
  if (/\bleitung|rohr(?!art)|\bstrang|stränge/.test(t) || medien.length) w.was = /strang|stränge/.test(t) ? "strang" : "leitung"; if (art && !/leitung|rohr/.test(t)) w.was = "gegenstand";
  if (hat(t, /markiert|ausgewählt|angeklickt|selektiert|\bdiese[rsn]?\b|\bhier\b|\bdie da\b|\bdas da\b/)) w.auswahl = true;
  if (dn && /von dn|mit dn|alle dn/.test(t)) w.dn = Number(dn[1]);
  return { w, fehltGeschoss: g.fehlt, welche: g.welche };
}
const FENSTER = [["heizkreise", /heizkreis\S*/], ["heizlast", /heizlast\S*/], ["routing", /leitungen verlegen|verlegen/], ["berechnen", /berechn\S*/], ["schema_tw", /schema trinkwasser|trinkwasserschema/], ["schema", /schema\S*|abwasserschema/], ["plaene", /pläne|plan drucken|blatt/], ["mengen", /mengen|leistungsverzeichnis|\blv\b|gaeb/], ["schnitt", /schnitt/], ["durchbrueche", /durchbr[uü]ch\S*/], ["wandansicht", /wandansicht\S*/], ["skizze", /handskizze\S*|skizze\S*/], ["einlesen", /einlesen|grundriss laden|plan laden/]].filter(([id]) => ERWEITERUNGEN.some((e) => e.id === id));
const LAYERWORT = [["wand", /wände?\b/], ["raum", /räume\b|raumnamen/], ["oeffnung", /fenster und türen|türen\b/], ["mass", /maße?\b|maßketten?|bemaßung/], ["text", /beschriftung(?:en)?|texte?\b/], ["plan", /hinterlegt\S*|hintergrund|pdf|vorlage/], ["sanitaer", /sanitär\S*|gegenstände/], ["hz_geraete", /heizkörper|heizflächen/], ["hz_fbh", /fußbodenheizung|rohrschlangen|heizkreise/], ["durchbruch", /durchbrüche/], ["bereich", /bereiche?|schächte/]];

// --- Vorlieben („merk dir …“, „immer …“) -----------------------------------------------------------
/** Aus einem Satz eine oder mehrere Vorlieben → [{ art, … }] oder null */
export function vorliebeAus(text, p) {
  const t = glaetten(text, (p.elemente || []).filter((e) => e.typ === "raum").map((e) => e.name)), medien = medienAus(t), gewerke = medien.length ? gewerkeAus(medien) : [""], raumName = ohneWcIrrtum(t, raumAus(t, p)), raum = raumName ? raumart(raumName) || raumName.toLowerCase() : "", l = laengeAus(t), aus = [];
  const R = (regel, wert, mehr = {}) => gewerke.forEach((gewerk) => aus.push({ art: "routing", gewerk, regel, wert, raum: "", ...mehr })), nein = hat(t, "nie", "niemals", "nicht", /\bkeine[rn]?\b/);
  if (/^(?!.*(?:leitung|rohr)).*(?:rand|wand)/.test(t) && !medien.length && artAus(t)) return null; // Lage von Gegenständen: dafür gibt es keine feste Regel
  const ra = rohrartAus(t), art = artAus(raumName ? (" " + t + " ").replace(" " + raumName.toLowerCase() + " ", " ") : t);
  if (ra) { const g = medien.length ? gewerke.filter((x) => passendeGewerke(ra).includes(x)) : passendeGewerke(ra); return g.length ? g.map((gewerk) => ({ art: "rohrart", gewerk, wert: ra })) : null; }
  if (/45/.test(t) && /bogen|bögen|grad|winkel/.test(t)) R("winkel", 45); else if (/90/.test(t) && /bogen|bögen|grad|winkel|rechtwinklig/.test(t)) R("winkel", 90);
  if (/durchschleifen|durchgeschleift|reihe(?:nleitung)?\b|von gegenstand zu gegenstand/.test(t)) R("verlegeart", "reihe"); else if (/einzeln|einzelleitung\S*/.test(t)) R("verlegeart", "einzel"); else if (/abzweig\S*|t-?stück\S*/.test(t)) R("verlegeart", "baum");
  if (/türöffnung|\btür(?:en)?\b/.test(t)) R("tueren", nein ? "nie" : "gern");
  if (/durch \S* ?außenw[aä]nde?/.test(t)) R("aussenwand", !nein);
  if (/unter (?:der|die) decke|deckenhoch|an der decke/.test(t)) gewerke.filter((g) => g !== "abwasser").forEach((gewerk) => aus.push({ art: "routing", gewerk, regel: "lage", wert: "decke", raum: "" }));
  else if (/fußboden|estrich|im boden/.test(t) && l == null) R("lage", "boden"); else if (/vorwand/.test(t)) R("lage", "vorwand");
  if (/zirkulation/.test(t) && !aus.length && !/abstand|wand|rand/.test(t)) return [{ art: "routing", gewerk: "trinkwasser", regel: "zirkulation", wert: nein ? "nie" : "immer", raum: "" }];
  if (/gefälle/.test(t)) { const v = zahlDavor(t, "(?:%|prozent)"); if (v != null) return [{ art: "routing", gewerk: "abwasser", regel: "gefaelle", wert: v, raum: "" }]; }
  if (/abstand/.test(t) && l != null && /zueinander|untereinander|zwischen|voneinander/.test(t)) R("abstand", l);
  else if (/abstand|weg von der wand|von der wand/.test(t) && l != null) R("wandabstand", l, { raum });
  if (/\b(?:an|am|entlang)\b.*\b(?:rand|wand|wände|wänden|mauer|seite)\b|wandnah|\brand\b/.test(t) && !aus.some((v) => v.regel === "aussenwand" || v.regel === "lage" || v.regel === "wandabstand" && !/entlang|rand|an (?:der|die) wand/.test(t))) { R("wandnah", nein ? 0 : 3, { raum }); if (l != null && !aus.some((v) => v.regel === "wandabstand")) R("wandabstand", l, { raum }); }
  if (/kürzest\S* weg|quer durch/.test(t)) R("wandnah", nein ? 3 : 0, { raum });
  if (!aus.length && raum && /leitung|rohr/.test(t) || (!aus.length && raum && medien.length)) { if (nein || /meide\S*/.test(t)) R("meiden", raum, { dazu: true }); else if (/durch|über|gern|bevorzug|bündel/.test(t.replace(/\bhätte? ich\b(.*?)\bgerne?\b/, "$1"))) R("bevorzugen", raum, { dazu: true }); }
  if (!aus.length && art && raum) return [{ art: "ausstattung", raum, wert: art }];
  return aus.length ? aus : null;
}

// --- Satz → Befehle --------------------------------------------------------------------------------
const MERKEN = /\b(?:merk|merke|merken|immer|künftig\S*|zukünftig|ab jetzt|ab sofort|in zukunft|grundsätzlich|standardmäßig|jedes mal|nächstes mal|nie|niemals|generell)\b/;
const HOEFLICH = /\b(?:bitte|mal|doch|jetzt|gerne?|kannst du|könntest du|würdest du|ich möchte|ich will|ich hätte gern|dass|einfach|okay|ok|so|und zwar|hey|ja|jo|also|schnell|gleich|noch mal bitte)\b/g;
// „Schieb die Heizung nach links“ meint den Heizkörper, „die Heizungsleitung“ die Rohre
const WENIG = /\b(?:(?:kleines |kleinen )?stück\S*|bisschen|bissel|etwas|wenig|minimal|tick)\b/; // ohne Zahl: 10 cm, „noch ein Stück“ schiebt weiter
const LAENGEN = ["10 cm", "20 cm", "50 cm", "ganz bis an die Wand"];
const heizteil = (z, t) => { if (z.medien && !z.art && /\bheizung\b/.test(t) && !/leitung|rohr|vorlauf|rücklauf|strang/.test(t)) { const { medien, ...x } = z; return { ...x, art: "heizkoerper", was: "gegenstand" }; } return z; };
const UNFERTIG = (frage, befehle, fehlt, optionen) => ({ frage, offen: { befehle, fehlt }, optionen: optionen || [] });

// Gebäude laden oder alles auf einmal zeichnen → Name des Fensters. Geht auch, bevor ein Projekt offen ist.
function ladeFenster(t) {
  if (/^(?:(?:zeichn|erstell|mach|bau|start|öffn|plan)\S* )?(?:mir |uns )?(?:(?:das |die )?(?:ganze|komplette|gesamte)s? (?:haus|gebäude|haustechnik|technik)|(?:das |ein )?haus (?:automatisch|komplett))(?: (?:automatisch|komplett|fertig|zeichnen))*$/.test(t)) return "ganzes_haus";
  if (/skizze|handzeichnung/.test(t) && /(?:^| )(?:\S*lad|lies|les|einles|importier|hol|öffne|übern)/.test(t)) return "skizze";
  if (!/\b(?:lad|lade|laden|hochladen|einladen|lies|lese|lesen|einlesen|importier\S*|hol|hole)\b/.test(t) && !/(?:^| )(?:öffne|öffnen) .*\b(?:ifc|revit\S*|rvt|dwg|dxf|pdf|scan)\b/.test(t)) return "";
  return /\b(?:ifc|revit|rvt)\S*/.test(t) ? "ifc_einlesen" : /\b(?:\S*grundriss\S*|bauplan|plan|gebäude|haus|dwg|dxf|pdf|scan)\b/.test(t) ? "einlesen" : "";
}
export const ladeWunsch = (text) => ladeFenster(glaetten(text, []).replace(HOEFLICH, " ").replace(/\s+/g, " ").trim());

function einzeln(t, p, ctx) {
  const laden = ladeFenster(t); if (laden) return { befehle: [{ tun: "fenster", id: laden }] };
  const { w, fehltGeschoss, welche } = wahlAus(t, p), wohin = richtungAus(t), nackt = wohin && t.match(/ (\d+(?:\.\d+)?)$/), l = laengeAus(t) ?? (nackt ? Number(nackt[1]) / 100 : null), dn = t.match(/\bdn (\d+)/), auswahl = (ctx.auswahl || []).length > 0;
  const B = (b) => { if (fehltGeschoss) return { antwort: `Ein ${fehltGeschoss} gibt es in diesem Projekt nicht.` }; if (welche) return UNFERTIG("Welches Geschoss meinst du?", [b], "geschoss", welche); return { befehle: [b] }; };
  const ziel = () => { const z = { ...w }; if (!z.raum && !z.medien && !z.art && !z.dn && !z.geschoss && auswahl) z.auswahl = true; return z; }, unklar = (z) => !z.auswahl && !z.raum && !z.medien && !z.art && !z.dn && !(z.was && (z.geschoss || /\balle\b/.test(t)));

  if (/^(?:hilfe|was kannst du\b.*|beispiele|wie geht das)$/.test(t)) return { befehle: [{ tun: "hilfe" }] };
  if (wissensfrage(t, w, BEWEGEN.test(t))) return w.art && /leitung|rohr|nennweite|durchmesser|\bdn\b|anschluss|anschließen/.test(t) && !/warum|wieso|weshalb|gefälle|lüftung|rohrart|tief|hoch|weit/.test(t) ? { befehle: [{ tun: "auskunft", was: "anschluss", allgemein: true, wahl: { art: w.art } }] } : null; // den Rest beantwortet die KI, nie die Zeichnung ändern
  if (/^rückg|\brückgängig\b|^zurück$|^undo$|mach das (?:wieder )?weg$|nimm (?:das )?zurück|letzten schritt zurück/.test(t)) return { befehle: [{ tun: "rueckgaengig" }] };
  if (/^(?:wiederholen|wiederherstellen|redo|doch wieder)$/.test(t)) return { befehle: [{ tun: "wiederholen" }] };
  if (/(?:was|welche)\b.*\b(?:gemerkt|gelernt|weißt du)|gedächtnis|vorlieben/.test(t) && !/^merk/.test(t)) return { befehle: [{ tun: "gedaechtnis" }] };
  if (/\bvergiss\b|\bvergessen\b/.test(t)) return { befehle: [{ tun: "vergessen", text: t.replace(/.*\b(?:vergiss|vergessen)\b/, "").replace(/\b(?:dass?|die|den|das)\b/g, "").trim() }] };
  if (/^noch (?:ein)?mal$|^noch$|^nochmal$|^noch ein stück|^noch \d|^weiter$|^(?:und )?noch weiter/.test(t) && ctx.letzter && ["verschieben", "drehen", "hoehe"].includes(ctx.letzter.tun)) return { befehle: [{ ...ctx.letzter, ...(l != null ? (ctx.letzter.tun === "hoehe" ? { um: Math.sign(ctx.letzter.um || 1) * l } : { weg: l }) : {}) }] };

  if (/^(?:(?:nimm|zeig|zeige|gibt es|such|suche|mach|mir|es|noch|auf|den|das|ein|einen|einem) )*(?:anders|(?:ander|nächst)e[rnm]? (?:weg|lösung|variante|vorschlag))(?: verlegen)?$/.test(t) && ctx.letzter && ctx.letzter.tun === "verlegen") return { befehle: [{ ...ctx.letzter, weg: (ctx.letzter.weg || 0) + 1 }] };

  const faerben = farbenAus(t); if (faerben) return { befehle: [faerben] };
  const farbe = farbeAus(t); if (farbe && !w.art && !w.raum && !auswahl && !/^(?:was|wo|welche|warum|wieso)/.test(t)) { const layer = [...(w.medien || []), ...LAYERWORT.filter(([, x]) => x.test(t)).map(([i]) => i)]; if (layer.length) return { befehle: [{ tun: "layer", layer, farbe }] }; }
  const mst = massstabAus(t); if (mst) return { befehle: [mst] };
  const knopf = knopfAus(t, w); if (knopf) return { befehle: [knopf] };
  const gs = geschossSatzAus(t, ctx.roh, { wo: w.geschoss === "alle" ? "" : w.geschoss, l, fremd: !!(w.art || w.medien || w.raum && !/keller/.test(t) || /leitung|rohr|fenster|tür|wand|strang|text|maßkette|bemaß/.test(t)) }); if (gs) { const { unklar, ...g } = gs; if (unklar && fehltGeschoss) return B(g); return unklar && p.geschosse.length > 1 ? UNFERTIG("Welches Geschoss meinst du?", [g], "geschoss", welche || p.geschosse.map((x) => x.name)) : { befehle: [g] }; }
  // Ansicht, Geschoss, Fenster, Layer
  const zeigen = /(?:^| )(?:zeig|zeige|zeigen|geh|gehe|wechsel|wechsle|wechseln|spring|öffne|öffnen|starte|ansicht|rüber)(?= |$)/.test(t) || (/(?:^| )auf(?= |$)/.test(t) && t.split(" ").length < 6);
  if (/(?:^| )(?:öffne|öffnen|starte|fenster)(?= |$)/.test(t) || (zeigen && /schema|mengen|wandansicht|schnitt/.test(t))) { const f = FENSTER.find(([, x]) => x.test(t)); if (f) return { befehle: [{ tun: "fenster", id: f[0] }] }; }
  if (/\bblend\S*\b|\bausblenden\b|\beinblenden\b|unsichtbar|\bnur\b.*\bzeig|zeig\S*.*\bnur\b|\balles (?:wieder )?(?:zeigen|einblenden|an)\b|^zeig\S* (?:mir )?(?:wieder )?alles\b|\b(?:aus|ein)schalten\b/.test(t) && !/schließ|verbind|verleg/.test(t)) {
    const layer = [...(w.medien || []), ...LAYERWORT.filter(([, x]) => x.test(t)).map(([i]) => i)], aus = /\baus\b|ausblend|unsichtbar|ausschalt|\bweg\b/.test(t);
    if (/alles/.test(t) && !aus) return { befehle: [{ tun: "layer", sichtbar: true, layer: [] }] };
    if (layer.length) return { befehle: [{ tun: "layer", layer, sichtbar: !aus, ...(/\bnur\b/.test(t) ? { nur: true } : {}) }] };
    return UNFERTIG("Was soll ich ein- oder ausblenden?", [{ tun: "layer", sichtbar: !aus }], "layer", ["Heizung", "Trinkwasser", "Abwasser", "Beschriftung"]);
  }
  if (/\b3d\b/.test(t) && !/verleg/.test(t) || /^(?:zeig\S* )?(?:mir )?(?:den )?grundriss\b|\bdraufsicht\b|\bin 2 ?d\b|\bvon oben\b/.test(t)) return B({ tun: "ansicht", dreid: /3d/.test(t), ...(w.geschoss && w.geschoss !== "alle" ? { geschoss: w.geschoss } : {}) });
  if (/\bbeschrift\S*/.test(t) && !/lösch|entfern|weg\b/.test(t)) return B({ tun: "beschriften", wahl: ziel() });
  if (/\b(?:be|ver)?maß(?:e|en|kette|ketten)\b|\bbemaß\S*|\bvermaß\S*/.test(t) && !/lösch|entfern/.test(t)) return B({ tun: "masse", ...(w.geschoss ? { geschoss: w.geschoss } : {}) });

  // Zählen und nachsehen
  const frage = auskunftAus(t, w, auswahl); if (frage) return B({ tun: "auskunft", ...frage });
  if (/^(?:(?:und |sag |zeig )?(?:mir )?)?was (?:steht|ist|liegt|gibt es|hängt|haben wir|alles)\b|^(?:sag |zeig |nenn )?(?:mir )?(?:welche|alle) (?:gegenstände|teile|sachen|geräte|objekte)\b.*\b(?:im|in|sind|gibt|stehen)\b/.test(t)) { const { was, art, medien, ...x } = w; return B(medien ? { tun: "zaehlen", wahl: { ...x, medien, was: "leitung" } } : { tun: "auskunft", was: "inhalt", wahl: x }); }
  if (/^(?:und |sag mir |weißt du )?(?:wo|in welchem (?:raum|zimmer|geschoss))\b/.test(t) && (w.art || w.was === "strang" || auswahl && t.split(" ").length < 6)) return B({ tun: "auskunft", was: "wo", wahl: w.art || w.was === "strang" ? w : { auswahl: true } });
  if (/(?:^| )wie (?:groß|viel(?: (?:quadratmeter|m2|m²|heizlast|watt|fläche))?|warm|hoch)(?= |$)|\bfläche\b|\bheizlast\b|\bquadratmeter\b/.test(t) && /^(?:und |sag mir |zeig(?: mir)? )?(?:wie|was|welche|die|zeig)\b/.test(t) && w.raum && !w.art && !w.medien) return B({ tun: "auskunft", was: "raum", wahl: { raum: w.raum, ...(w.welcher ? { welcher: w.welcher } : {}), ...(w.geschoss ? { geschoss: w.geschoss } : {}) } });
  if (/\bwie ?viele?\b|\bwie lang\b|\banzahl\b/.test(t)) return B({ tun: "zaehlen", wahl: ziel() });
  if (/\bmarkier\S*|\bwähl\S*\b|\bauswähl\S*|\bselektier\S*/.test(t) && !/markierte/.test(t)) return unklar(w) ? UNFERTIG("Was soll ich markieren?", [{ tun: "zeigen", wahl: w }], "wahl", ["Abwasser", "Trinkwasser", "Heizung"]) : B({ tun: "zeigen", wahl: w });

  // Eine Frage ändert nie etwas: Was hier nicht beantwortet ist, liest die KI
  if (/^(?:und |sag mir |weißt du )?(?:wo|warum|wieso|weshalb|welche[rsnm]?|was|wie|wer|wann|reicht|reichen|passt|passen|ist|sind|hat|haben|gibt es)\b/.test(t)) return null;
  if (!w.art && !BEWEGEN.test(t) && /kalt/.test(t) && /warm|heizung/.test(t) && /\babstand\b|\bweit(?:er)? (?:weg|weit|auseinander)|\bweiter weg\b|\bauseinander\b/.test(t)) return B({ tun: "verlegen", neu: true, kaltabstand: l ?? 0.3, wahl: { was: "leitung", medien: ["twk", "tww", "twz"], ...(w.geschoss ? { geschoss: w.geschoss } : {}) } });
  if (w.raum && !w.art && (w.medien || /leitung|rohr/.test(t)) && /\b(?:nicht|keine?n?|nichts)\b.*\b(?:durch|über)\b|\b(?:umgeh\S*|meid\S*|vermeid\S*|um\b.*\bherum)\b|\baußen herum\b/.test(t)) return B({ tun: "verlegen", neu: true, meiden: [w.raum], wahl: { was: "leitung", ...(w.medien ? { medien: w.medien } : {}), ...(w.geschoss ? { geschoss: w.geschoss } : {}) } });
  // Fenster für das, was eine eigene Auswahl braucht
  if (/^(?:neu )?(?:berechne|rechne|berechnen)\b/.test(t) && !w.art) return { befehle: [{ tun: "fenster", id: "berechnen" }] };
  if (/\bdurchbr[uü]ch\S*/.test(t) && !/lösch|entfern|\bweg\b/.test(t)) return { befehle: [{ tun: "fenster", id: "durchbrueche" }] };

  // Ändern
  const sonst = feldAus(t, ctx.roh, { auswahl, w }); if (sonst && (!/\b(?:lösch|entfern)\S*/.test(t) || sonst.feld === "ohneScheiben")) {
    const { wasStrang, ...f } = sonst, z = { ...ziel(), ...(/\b(?:alle|jede[nrs]?)\b/.test(t) && !w.raum && !w.geschoss && w.art ? { geschoss: "alle" } : {}) }, ort = { ...(w.raum ? { raum: w.raum } : {}), ...(w.geschoss ? { geschoss: w.geschoss } : {}) }; if (wasStrang) { z.was = "strang"; delete z.art; if (auswahl && !w.raum && !w.medien) z.auswahl = true; }
    const b = { tun: "eigenschaft", wahl: f.von ? (w.raum || w.geschoss || !auswahl ? ort : { auswahl: true }) : z, ...f }; return !f.von && unklar(z) ? UNFERTIG("Bei welchem Teil? Klick es an oder nenne es.", [b], "wahl") : B(b);
  }
  if (/\bfesthalt\S*|\bhalt\S* .*\bfest\b|\bfixier\S*|\bloslassen\b|\blass\S* .*\blos\b/.test(t)) {
    const z = ziel(), b = { tun: "festhalten", wahl: { ...z, was: "leitung" }, an: !/loslassen|\blos\b|nicht (?:mehr )?fest/.test(t) };
    return unklar(z) ? UNFERTIG("Welche Leitung? Klick sie an oder nenne sie.", [b], "wahl") : B(b);
  }
  if (/\b(?:lösch\S*|entfern\S*|raus|weg)\b/.test(t) && !/von der wand weg|weg (?:von|vom|zu)|\b(?:weit|weiter|möglichst|so|\d+(?:\.\d+)? (?:cm|m|mm)) weg\b|(?:ander|kürz|nächst|neu)\S* weg\b/.test(t)) { const z = ziel(); return unklar(z) ? UNFERTIG("Was soll ich löschen? Klick es an oder nenne es, zum Beispiel „die Heizungsleitungen im Bad“.", [{ tun: "loeschen", wahl: z }], "wahl") : B({ tun: "loeschen", wahl: z }); }
  const kopie = kopierenAus(t, p, ctx, { w, l, wohin, zielort, wahlAus, B, UNFERTIG }); if (kopie) return kopie;
  const tausch = tauschenAus(t, p, ctx, { w, B, UNFERTIG }); if (tausch) return tausch;
  const eigen = eigenschaftAus(t, p, ctx, { w, ziel, B, UNFERTIG, neues: NOCHEINS.test(t) && /\b(?:setz|setze|platzier\S*|stell|brauche?|füg)\b/.test(t) }); if (eigen) return eigen;
  if (/\bspieg\S*/.test(t)) { const z = ziel(); return unklar(z) ? UNFERTIG("Was soll ich spiegeln?", [{ tun: "spiegeln", wahl: z }], "wahl") : B({ tun: "spiegeln", wahl: z }); }
  if (/\bdreh\S*/.test(t)) {
    const g = zahlDavor(t, "grad"), z = ziel(), b = { tun: "drehen", wahl: z, grad: (/uhrzeigersinn/.test(t) && !/gegen/.test(t)) || wohin === "rechts" ? -(g ?? 90) : g ?? (/\bum\b$/.test(t) ? 180 : 90) };
    return unklar(z) ? UNFERTIG("Was soll ich drehen? Klick es an oder nenne es.", [b], "wahl") : B(b);
  }
  const ra = rohrartAus(t); if (ra && !/verleg/.test(t)) { const z = ziel(), alle = unklar(z) || (!z.raum && !z.auswahl && !z.geschoss); return B({ tun: "rohrart", rohrart: ra, ...(alle ? { gewerke: z.medien ? gewerkeAus(z.medien) : [] } : { wahl: z }) }); }
  if (dn && !w.dn && !/setz|verleg/.test(t)) { const z = ziel(); return unklar(z) ? UNFERTIG(`Welche Leitung soll DN ${dn[1]} bekommen? Klick sie an.`, [{ tun: "nennweite", dn: Number(dn[1]), wahl: z }], "wahl") : B({ tun: "nennweite", dn: Number(dn[1]), wahl: z }); }
  const bestimmt = /\b(?:das|die|den|dieses|diesen|diese|es|sie|ihn|alle|markierte[ns]?)\b/.test(t), steht = w.art && p.elemente.some((e) => e.typ === "gegenstand" && (e.art === w.art || e.art.startsWith(w.art)) || w.art === "waschtisch" && /spuele|waschbecken/.test(e.art || ""));
  if (!/\bleitung|\brohr|\bstrang/.test(t) && (BEWEGEN.test(t) || (STELLEN.test(t) && bestimmt && !NOCHEINS.test(t) && steht))) {
    const nurTeile = auswahl && p.elemente.every((e) => !ctx.auswahl.includes(e.id) || e.typ === "gegenstand"), o = zielort(t, p), nurSetzen = o && o.zu.raum && /\b(?:setz|setze|platzier\S*)\b/.test(t) && !BEWEGEN.test(t);
    const ganz = wohin && l == null && /\bganz\b|so weit|\bbis\b.*\b(?:wand|ecke|anschlag|rand)\b|bis es nicht/.test(t);
    if (o && !nurSetzen && l == null && !(o.zu.wand && !w.art && !nurTeile) || ganz) {
      const x = ganz ? { w } : wahlAus(o.rest, p); if (x.w.medien && !x.w.art && /heiz/.test(t)) { x.w.art = "heizkoerper"; delete x.w.medien; }
      const z = { ...x.w }; if (z.art) z.was = "gegenstand"; if (!z.art && auswahl) z.auswahl = true; const b = { tun: "verschieben", wahl: z, ...(ganz ? { richtung: wohin, ganz: true } : { zu: o.zu }) };
      return unklar(z) ? UNFERTIG("Was soll ich verschieben? Klick es an oder nenne es.", [b], "wahl") : B(b);
    }
  }
  const neben = BEWEGEN.test(t) && t.match(/\bneben (?:den|die|das|dem|der) (\S+)/); if (neben && !artAus(neben[1]) && !/^(?:tür|fenster|wand)/.test(neben[1])) { const n = neben[1][0].toUpperCase() + neben[1].slice(1); return { antwort: `„${n}“ finde ich in der Zeichnung nicht. Sag mir stattdessen eine Richtung, zum Beispiel „20 cm nach links“, oder nenne ein Teil, das schon da ist.` }; }
  const rand = /\b(?:an|zu|zur|am|zum|bis|entlang|längs)\b(?: \S+){0,2} \b(?:rand|wand|wände|seite|außenwand|innenwand)\b|\brand\b|wandnah|an die (?:linke|rechte|obere|untere) (?:seite|wand)/.test(t);
  if (rand && w.art && l == null && !/leitung|rohr|strang/.test(t) && !/von der wand|vom rand/.test(t)) { const z = { ...ziel(), was: "gegenstand" }; delete z.medien; return UNFERTIG("An welche Wand? Ich schiebe es, so weit es geht.", [{ tun: "verschieben", wahl: z, ganz: true }], "richtung", ["nach links", "nach rechts", "nach oben", "nach unten"]); }
  if (rand && !/von der wand|vom rand/.test(t) || (/abstand/.test(t) && /wand|rand/.test(t) && l != null)) {
    const z = ziel(), wand = t.match(/\b(linke|rechte|obere|untere)[rn]? (?:wand|seite|rand|kante|außenwand|innenwand)\b/), seite = wand ? WELCHER[wand[1]] : /\bnach (?:links|rechts|oben|unten)\b/.test(t) ? wohin : "";
    const b = { tun: "rand", wahl: { ...z, was: "leitung" }, ...(l != null ? { abstand: l } : {}), ...(seite ? { seite } : {}) }; delete b.wahl.art;
    return !z.raum && !z.auswahl ? UNFERTIG("In welchem Raum? Oder klick die Leitungen vorher an.", [b], "raum") : B(b);
  }
  if (/\bhöher\b|\btiefer\b|\banheben\b|\babsenken\b|\bhöhe\b/.test(t)) {
    const z = ziel(), um = /höher|anheben/.test(t) ? 1 : /tiefer|absenken/.test(t) ? -1 : 0, b = { tun: "hoehe", wahl: z, ...(um ? (l != null ? { um: um * l } : { um }) : { auf: l }) };
    if (l == null) return UNFERTIG(um ? "Um wie viel Zentimeter?" : "Auf welche Höhe über dem Fußboden?", [b], "laenge", um ? ["5 cm", "10 cm", "20 cm"] : ["-5 cm", "1,10 m", "2,60 m"]);
    return unklar(z) ? UNFERTIG("Welche Leitung? Klick sie an oder nenne sie.", [b], "wahl") : B(b);
  }
  if (BEWEGEN.test(t) || (wohin && steht && /\bweiter (?:nach )?(?:links|rechts|oben|unten)\b/.test(t) && !NOCHEINS.test(t)) || (wohin && !w.auswahl && bestimmt && steht && STELLEN.test(t) && !NOCHEINS.test(t)) || (wohin && l != null && (STELLEN.test(t) || (steht && !NOCHEINS.test(t))))) {
    const z = heizteil(ziel(), t), b = { tun: "verschieben", wahl: z, richtung: wohin, weg: l };
    if (unklar(z)) return UNFERTIG("Was soll ich verschieben? Klick es an oder nenne es.", [b], "wahl");
    if (l == null && wohin && WENIG.test(t)) return B({ ...b, weg: 0.1, circa: true });
    if (!wohin) return UNFERTIG("In welche Richtung?", [b], "richtung", ["nach links", "nach rechts", "nach oben", "nach unten"]);
    if (l == null) return UNFERTIG("Um wie viel Zentimeter?", [b], "laenge", LAENGEN);
    return B(b);
  }
  if (/\bverleg\S*|\b(?:liegt|leg|lege|legt) .*\bneu\b|\bneu legen\b|leitungen (?:legen|ziehen|zeichnen)|schließ\S* .*\ban\b|\banschließen\b|\bverbind\S*/.test(t)) {
    const z = ziel(), woran = /\b(?:mit|an|am|zum|zur)\b(?: \S+){0,2} (?:markierte|angeklickte|ausgewählte|diese)\S* (?:\S*leitung|\S*rohr|\S*strang)/.test(t) ? "markiert" : /\b(?:mit|an|am|zum)\b(?: \S+){0,2} (?:\S*strang|\S*schacht)\b/.test(t) ? "strang" : "";
    if (woran === "markiert" && (z.art || z.raum)) delete z.auswahl;
    const b = { tun: "verlegen", wahl: { ...z, ...(w.art ? {} : { was: "leitung" }) }, neu: /\bneu\b|noch ?mal|nochmal|anders/.test(t), ...(woran ? { ziel: woran } : {}) };
    return !z.auswahl && /^(?:verbind\S*|schließ\S*) (?:das|die|den|es|sie|beide\S*|hier)(?: beiden)?(?: an)?$/.test(t) ? UNFERTIG("Was soll ich anschließen? Klick es an oder nenne es, zum Beispiel „das Waschbecken im Bad“.", [b], "wahl") : B(b);
  }
  if (/\b(?:richte|einrichten|ausstatten|statte|möblier\S*)\b/.test(t)) return B({ tun: "ausstatten", ...(w.raum ? { raum: w.raum } : {}), ...(w.geschoss ? { geschoss: w.geschoss } : {}) });
  if (/\b(?:setz|setze|setzen|platzier\S*|stell|stelle|häng|hänge|füg|füge|brauche?|hinzu|rein|neue[rsn]?|noch (?:ein|eine|einen))\b/.test(t) && (w.art || w.raum)) {
    if (/\b(?:unter|vor|an) (?:jede[sm]?|alle|die|allen|den)(?: \S+)? fenstern?\b/.test(t) && !/\bfenster (?:und|oder)\b/.test(t) && w.art) return B({ tun: "setzen", art: w.art, fenster: true, ...(w.raum ? { raum: w.raum } : {}), ...(w.geschoss ? { geschoss: w.geschoss } : {}) });
    if (!w.raum && /\bjede[snm]?\b/.test(t)) return null; // „unter jedes Fenster“, „in jedes Zimmer“: Räume sucht die KI heraus
    const neben = t.match(/\b(?:neben|gegenüber|zwischen)\b(?: (?:de[rmn]|die|das|eine[rmn]?))? \S+/); // „neben der Wanne ein Waschbecken“: gesetzt wird nicht die Wanne
    if (neben && artAus(neben[0])) { if (ctx.ki) return null; w.art = artAus(t.replace(neben[0], " ")); }
    if (!w.art) return UNFERTIG("Was soll ich setzen?", [{ tun: "setzen", raum: w.raum }], "art", ["WC", "Waschbecken", "Dusche", "Heizkörper"]);
    const b = { tun: "setzen", art: w.art, ...(w.raum ? { raum: w.raum } : {}), ...(w.welcher ? { welcher: w.welcher } : {}), ...(w.geschoss ? { geschoss: w.geschoss } : {}), ...(/zweite|noch ein|weitere|zusätzlich/.test(t) ? { nochEins: true } : {}) };
    return w.raum ? B(b) : UNFERTIG("In welchen Raum?", [b], "raum");
  }
  if (/\bsteigstr[aä]nge?\b/.test(t) && /setz|fehl/.test(t)) return B({ tun: "straenge", ...(w.geschoss ? { geschoss: w.geschoss } : {}) });
  // Nur ein Geschoss oder Raum genannt: dorthin gehen
  if (w.geschoss && w.geschoss !== "alle" && !w.medien && !w.art && (zeigen || t.split(" ").length < 5)) return B({ tun: "ansicht", geschoss: w.geschoss });
  if (fehltGeschoss || welche) return B({ tun: "ansicht" });
  if (zeigen && !unklar(w)) return B({ tun: "zeigen", wahl: w });
  return null;
}

// Antwort auf eine Rückfrage in den offenen Befehl einsetzen
function ergaenzen(t, p, ctx) {
  const o = ctx.offen, stelle = o.stelle || 0, b = { ...o.befehle[stelle] }, { w } = wahlAus(t, p), l = laengeAus(t) ?? (/^-?\d+(?:\.\d+)?$/.test(t) ? Number(t) / 100 : null), r = richtungAus(t);
  if (o.fehlt === "laenge" && l != null) { if (b.tun === "hoehe") { if (b.um) b.um = Math.sign(b.um) * l; else b.auf = l; } else b.weg = l; if (r && b.tun === "verschieben") b.richtung = r; }
  else if (o.fehlt === "richtung" && r) { b.richtung = r; if (l != null) b.weg = l; if (b.weg == null && !b.ganz) return UNFERTIG("Um wie viel Zentimeter?", [b], "laenge", LAENGEN); }
  else if (o.fehlt === "raum" && (w.raum || (ctx.auswahl || []).length)) { const x = w.raum ? { raum: w.raum } : { auswahl: true }; if (b.wahl) b.wahl = { ...b.wahl, ...x }; else Object.assign(b, x); if (w.geschoss) (b.wahl || b).geschoss = w.geschoss; }
  else if (o.fehlt === "wahl" && (w.raum || w.medien || w.art || ((ctx.auswahl || []).length && t.split(" ").length < 5))) b.wahl = { ...b.wahl, ...(w.raum || w.medien || w.art ? w : { auswahl: true }) };
  else if (o.fehlt === "welcher" && (r || /\b(?:beide\S*|alle)\b/.test(t) || /\b(?:linke|rechte|obere|untere)/.test(t))) { const x = /beide|alle/.test(t) ? "alle" : r || WELCHER[t.match(/(linke|rechte|obere|untere)/)[1]]; if (b.wahl) b.wahl = { ...b.wahl, welcher: x }; else b.welcher = x; }
  else if (o.fehlt === "laenge" && b.tun === "verschieben" && b.richtung && /\bganz\b|\bwand\b|anschlag|so weit/.test(t)) { delete b.weg; b.ganz = true; }
  else if (o.fehlt === "art" && w.art) { if (b.wahl && b.tun !== "tauschen") b.wahl = { ...b.wahl, art: w.art, was: "gegenstand" }; else b.art = w.art; }
  else if (o.fehlt === "zielraum" && w.raum) b.zu = { raum: w.raum, ...(w.geschoss ? { geschoss: w.geschoss } : {}) };
  else if (o.fehlt === "geschoss") { const g = geschossAus(t, p); if (!g.id) return null; if (b.wahl) b.wahl = { ...b.wahl, geschoss: g.id }; else b.geschoss = g.id; }
  else if (o.fehlt === "layer") { const layer = [...(w.medien || []), ...LAYERWORT.filter(([, x]) => x.test(t)).map(([i]) => i)]; if (!layer.length) return null; b.layer = layer; }
  else return null;
  return einsNochOffen(b) || { befehle: o.befehle.map((x, i) => (i === stelle ? b : x)) };
}
const einsNochOffen = (b) => (b.tun === "verschieben" && !b.zu && !b.richtung ? UNFERTIG("In welche Richtung?", [b], "richtung", ["nach links", "nach rechts", "nach oben", "nach unten"]) : b.tun === "verschieben" && !b.zu && !b.ganz && b.weg == null ? UNFERTIG("Um wie viel Zentimeter?", [b], "laenge", LAENGEN) : null);

const TUWORT = /(?:mach|verleg|setz|dreh|lösch|schieb|beschrift|zeig|spieg|blend|öffn|richte|markier|entfern|maß|rück|stell|merk|schließ|verbind|halt|fixier|lass|ander|versetz|beweg|pack|bring|häng|platzier|tausch|änder|kopier)/;
const VERB = /^(?:und |dann |danach |anschließend )*(?:mach|verleg|setz|dreh|lösch|schieb|verschieb|beschrift|zeig|spieg|blend|öffne|richte|markier|entfern|bemaß|vermaß|rück|stell|merk|schließ|verbind|halt|fixier|lass|versetz|beweg|pack|bring|häng|platzier|tausch|änder|kopier)/;
/**
 * Satz verstehen. ctx: { auswahl: [Ids], offen?: offene Rückfrage, letzter?: letzter Befehl, geschoss, ki: Zugang vorhanden }
 * → { befehle } | { frage, offen, optionen } | { antwort } | null = nicht verstanden (dann KI)
 */
export function verstehen(text, p, ctx = {}) {
  const namen = p.elemente.filter((e) => e.typ === "raum").map((e) => e.name || ""), ganz = glaetten(text, namen);
  if (!ganz) return null;
  if (!(ctx.offen && ctx.offen.fehlt && ganz.split(" ").length < 4)) { const h = heizflaecheAus(ganz.replace(HOEFLICH, " ").replace(/\s+/g, " ").trim(), p, ctx, (rest) => verstehen(rest, p, { ...ctx, offen: null })); if (h) return h; }
  if (ctx.ki && !ctx.offen && ganz.split(" ").length > 22) return null; // langer freier Satz: Das versteht die KI besser als feste Muster
  if (ctx.offen && !(VERB.test(ganz) && ganz.split(" ").length > 2)) { const r = ergaenzen(ganz, p, ctx); if (r) return r; }
  if (MERKEN.test(ganz) && !/\bnoch nie\b/.test(ganz)) { const v = vorliebeAus(text, p); if (v) return { befehle: [{ tun: "merken", vorlieben: v }] }; if (/^(?:bitte )?merke? dir\b/.test(ganz)) return { befehle: [{ tun: "merken", vorlieben: [{ art: "notiz", text: String(text).trim().replace(/^(?:bitte )?merke? dir,?:? ?(?:dass )?/i, "") }] }] }; return null; }
  const teile = ganz.split(/ , | (?:und dann|danach|anschließend) /).flatMap((x) => { const s = x.split(" und "), r = [s[0]]; for (const y of s.slice(1)) if (VERB.test(y)) r.push(y); else r[r.length - 1] += " und " + y; return r; }).map((x) => x.replace(HOEFLICH, " ").replace(/\s+/g, " ").trim()).filter((x) => x && !/^(?:und|dann|danke|äh|ähm)$/.test(x))
    .reduce((l, x) => { if (l.length && !TUWORT.test(x)) l[l.length - 1] += " " + x; else l.push(x); return l; }, []); // Komma mitten im Satz: „an die linke Wand, 8 cm Abstand“
  const aus = []; let vorher = null;
  for (const t of teile) {
    let r = einzeln(t, p, teile.length === 1 ? { ...ctx, roh: text } : ctx);
    if (!r) return null;
    if (!r.befehle) { // „Dreh das WC im Bad und schieb es 10 cm nach links“: „es“ meint das von vorher
      if (r.offen && r.offen.fehlt === "wahl" && vorher && /\b(?:es|sie|ihn|die|das|den)\b/.test(t)) { const b = { ...r.offen.befehle[0], wahl: vorher }; if (einsNochOffen(b)) return einsNochOffen(b); aus.push(b); continue; }
      return r;
    }
    for (const b of r.befehle) if (b.wahl) vorher = b.wahl;
    aus.push(...r.befehle);
  }
  return aus.length ? { befehle: aus } : null;
}
