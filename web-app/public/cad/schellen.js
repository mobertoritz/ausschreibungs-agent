// =====================================================================
//  TGA-CAD – Rohrschellen: größter Abstand je Rohrart und Stückzahl
//  Reine Rechnung. Abstände in m, Außendurchmesser in mm. NOCH NICHT MIT NORM ODER HERSTELLER ABGEGLICHEN.
//  Quellen: Kupfer, Edelstahl: Viega; Verbundrohr: TECE TECEflex (Technische Information 7/2024); PP: bosy-online.de;
//  Abwasser aus Kunststoff: HT-Datenblatt Bauhaus; Guss und zwei Schellen je Geschoss: SBZ Monteur 5/2011.
//  Stahl und C-Stahl: Annahme, wie Kupfer (sichere Seite).
//  Eigene Abstände je Rohrart: einstellungen.mengen.schellen_abstand = { kupfer: 1.5, … }
// =====================================================================
import { MEDIEN } from "./modell.js";

const METALL = [[15, 1.25], [18, 1.5], [22, 2], [28, 2.25], [35, 2.75], [42, 3], [Infinity, 3.5]];
const TABELLE = { kupfer: METALL, edelstahl: METALL, cstahl: METALL, stahl: METALL, verbund: [[16, 1], [20, 1.15], [26, 1.3], [32, 1.5], [40, 1.8], [Infinity, 2]] };
const KUNSTSTOFF = { mal: 10, senkrecht: 2 }, KURZ = 0.5; // liegend 10 × Außendurchmesser; gerade Stücke unter 0,5 m halten die Nachbarn
/** Größter Abstand in m. null = keine Schellen (KG liegt im Erdreich) */
export function schellenAbstand(art, da, { senkrecht = false, warm = false, eigen = {} } = {}) {
  if (art === "kg") return null;
  if (eigen[art] > 0) return eigen[art];
  if (TABELLE[art]) return TABELLE[art].find(([d]) => da <= d)[1];
  if (art === "ppr") return warm ? 0.85 : 1;
  if (art === "sml") return 2;
  return senkrecht ? KUNSTSTOFF.senkrecht : da * KUNSTSTOFF.mal / 1000;
}
const auf = (x) => Math.ceil(x - 1e-6);
/** Schellen an einem geraden Stück; strang = Stück von Geschoss zu Geschoss */
export function schellenZahl(laenge, art, da, medium, opt = {}) {
  const abw = MEDIEN[medium].gewerk === "abwasser", a = schellenAbstand(art, da, { ...opt, senkrecht: opt.strang || opt.senkrecht, warm: medium === "tww" || medium === "twz" }); if (!a) return 0;
  if (opt.strang) return Math.max(abw ? 2 : 1, auf(laenge / a));
  return laenge < KURZ - 1e-6 ? 0 : auf(laenge / a);
}
/** Vorgabe als Text fürs Eingabefeld */
export function vorgabeText(art) {
  if (art === "kg") return "keine, liegt im Erdreich";
  if (TABELLE[art]) return `${TABELLE[art][0][1]} bis ${TABELLE[art].at(-1)[1]}`.replace(/\./g, ",");
  return art === "ppr" ? "0,85 bis 1" : art === "sml" ? "2" : "liegend 10 × Durchmesser, senkrecht 2";
}
