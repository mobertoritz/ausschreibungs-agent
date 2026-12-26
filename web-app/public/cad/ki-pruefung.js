// =====================================================================
//  TGA-CAD – Eine KI schaut am Ende auf das fertige Ergebnis (ohne Oberfläche)
//  Bögen, Kreuzungen, Abstände und Zusammenstöße misst und behebt fester Code (verlege-guete.js, pruefen-3d.js). Die KI sucht nur, was
//  Regeln nicht sehen: Fehlt etwas, ist etwas falsch verbunden, würde ein Monteur es anders bauen? Sie ändert nichts an der Zeichnung.
//  Sparsam: eine Anfrage fürs ganze Haus, gleiche Geschosse stehen nur einmal im Text, die Antwort ist auf wenige Sätze begrenzt.
//  Es gehen nur Geometrie, Raum- und Gegenstandsnamen hinaus: kein Projektname, kein Bauherr, keine Adresse.
// =====================================================================
import { MEDIEN, PFEILE, geschosseSortiert } from "./modell.js";
import { KATALOG } from "./katalog.js";
import { nameVon } from "./routing.js";
import { pruefen3d } from "./pruefen-3d.js";
import { verlegeGuete } from "./verlege-guete.js";

export const HOECHSTENS = 6; // Hinweise je Prüfung
const cm = (x) => Math.round(x * 100), mitte = (l) => [0, 1].map((i) => l.reduce((s, q) => s + q[i], 0) / l.length);

// Kurztext für die KI. Liefert { text, ids: Map(Kürzel → [Element-Ids]) } oder null, wenn es keine Leitungen gibt
export function pruefText(p, opt = {}) {
  const G = geschosseSortiert(p).filter((g) => !opt.geschosse || opt.geschosse.includes(g.id)), ids = new Map(), z = [], gleich = new Map(); let nG = 0, nL = 0, leitungen = 0;
  for (const g of G) {
    const hier = p.elemente.filter((e) => e.geschoss === g.id), t = [], hierIds = [], q = verlegeGuete(p, g.id);
    const merke = (id) => hierIds.push(id);
    for (const e of hier) if (e.typ === "raum") t.push(`Raum ${e.name || "ohne Namen"}, Mitte ${mitte(e.umriss).map(cm).join()}`);
    for (const e of hier) if (e.typ === "gegenstand" && KATALOG[e.art] && !KATALOG[e.art].papier) { t.push(`G# ${nameVon(p, e)} ${e.p.slice(0, 2).map(cm).join()}`); merke(e.id); }
    for (const e of hier) if (e.typ === "strang") { t.push(`G# Strang ${MEDIEN[e.medium].name}, ${PFEILE[e.pfeil].name} ${e.p.slice(0, 2).map(cm).join()}`); merke(e.id); }
    for (const e of hier) if (e.typ === "leitung") {
      leitungen++; const dn = (e.abschnitte || []).length ? Math.max(...e.abschnitte.map((a) => a.dn)) : e.dn;
      t.push(`L# ${e.medium} DN${dn} ${e.punkte.map((x) => x.map(cm).join()).join(" ")}`); merke(e.id);
    }
    if (!hierIds.length) continue;
    t.push(`Gemessen: ${q.boegen} Bögen, ${q.kreuzungen.length} Kreuzungen, Vor- und Rücklauf ${q.paar.laenge ? Math.round((q.paar.davon / q.paar.laenge) * 100) : 100} % nebeneinander`);
    const wie = t.join("\n"), da = gleich.get(wie);
    if (da) { z.push(`GESCHOSS ${g.name}: genau wie ${da.name}`); da.kuerzel.forEach((k, i) => ids.get(k).push(hierIds[i])); continue; }
    const kuerzel = []; let i = 0;
    z.push(`GESCHOSS ${g.name}`, wie.replace(/^([GL])#/gm, (_, a) => { const k = a + (a === "G" ? ++nG : ++nL); kuerzel.push(k); ids.set(k, [hierIds[i++]]); return k; }));
    gleich.set(wie, { name: g.name, kuerzel });
  }
  if (!leitungen) return null;
  const bekannt = [...new Set(pruefen3d(p, { geschosse: G.map((g) => g.id), praxis: true }).meldungen.map((m) => m.text))].slice(0, 20);
  if (bekannt.length) z.push("SCHON GEMELDET", ...bekannt);
  return { text: z.join("\n"), ids };
}

// Antwort prüfen: nur kurze Sätze mit bekannten Kürzeln, nichts wird geraten. Liefert [{ text, els:[Element-Id] }]
export function befundePruefen(roh, ids) {
  if (!roh || !Array.isArray(roh.befunde)) return null;
  return roh.befunde.filter((b) => b && typeof b.text === "string" && b.text.trim()).slice(0, HOECHSTENS)
    .map((b) => ({ text: b.text.trim().slice(0, 300).replace(/\s*\((?:[GL]\d+(?:,\s*)?)+\)/g, ""), els: [...new Set((Array.isArray(b.teile) ? b.teile : []).flatMap((k) => ids.get(String(k)) || []))] }));
}

// frage(text, art) ruft den Server und liefert { antwort, kosten? } oder wirft. Ergebnis: { befunde, kosten, fehler? }. Ein Fehler hält nie etwas auf.
export async function kiPruefung(p, opt, frage) {
  const a = pruefText(p, opt); if (!a) return { befunde: [], kosten: null, fehler: "Es gibt noch keine Leitungen." };
  let r; try { r = await frage(a.text, "pruefung"); } catch (e) { return { befunde: [], kosten: null, fehler: String((e && e.message) || e) }; }
  const befunde = befundePruefen(r && r.antwort, a.ids), kosten = (r && r.kosten) ?? null;
  return befunde ? { befunde, kosten } : { befunde: [], kosten, fehler: "Die Antwort der KI war nicht brauchbar." };
}
