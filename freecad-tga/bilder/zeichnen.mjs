// Zeichnet alle Symbole des Aufsatzes: node bilder/zeichnen.mjs → bilder/*.svg (hell) und bilder/dunkel/*.svg
// Regeln: Raster 24 × 24, Striche 1,5 mit geraden Enden und Ecken. Tinte zeichnet, Marker zeigt, worum es geht. Bunt sind nur Leitungen, in der Farbe ihres Layers.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const hier = dirname(fileURLToPath(import.meta.url)), css = readFileSync(join(hier, "../seiten/werte.css"), "utf8");
const lesen = (t) => Object.fromEntries([...t.matchAll(/^\s*--([\w-]+):\s*(#[0-9a-f]{6});/gm)].map((m) => [m[1], m[2]]));
const [a, b] = css.split('[data-thema="dunkel"]'), HELL = lesen(a), DUNKEL = { ...HELL, ...lesen(b) };
const MEDIEN = { hell: { sw: "#8b4a12", rw: "#0b7fc7", kalt: "#15803d", warm: "#dc2626", vor: "#be123c", rueck: "#1d4ed8" }, dunkel: { sw: "#d08a4c", rw: "#5cb8ee", kalt: "#4fc07a", warm: "#ff7468", vor: "#ff6f8d", rueck: "#7fa2ff" } };

// t = Tintenstrich, f = Fläche in Markerfarbe mit Tintenrand, m = nur Markerfläche, v = volle Tinte, p = Papierfläche mit Rand, s = Text; k(medium, weg) = Leitung
const z = (F, M) => ({
  t: (d, mehr = "") => `<path d="${d}" ${mehr}/>`, f: (d) => `<path d="${d}" fill="${F.marker}"/>`, m: (d) => `<path d="${d}" fill="${F.marker}" stroke="none"/>`, v: (d) => `<path d="${d}" fill="${F.text}" stroke="none"/>`,
  p: (d) => `<path d="${d}" fill="${F.weiss}"/>`, k: (m, d, b = 2.5) => `<path d="${d}" stroke="${M[m]}" stroke-width="${b}"/>`, kv: (m, d) => `<path d="${d}" fill="${M[m]}" stroke="none"/>`, n: (d) => `<path d="${d}" stroke="${F.text2}" stroke-width="1"/>`,
});
const BLATT = "M5 2.75h9.5l4.75 4.75v13.75H5z", ECKE = "M14.25 3v4.75H19", PFEIL = { r: (x, y) => `M${x} ${y}l-4-2.6v5.2z`, l: (x, y) => `M${x} ${y}l4-2.6v5.2z`, o: (x, y) => `M${x} ${y}l-2.6 4h5.2z`, u: (x, y) => `M${x} ${y}l-2.6-4h5.2z` };
const S = {
  // Projekt
  neu: ({ p, t, v, m }) => m("M12 13h9v9h-9z") + p("M4 2.75h9.5l4.75 4.75V13h-6.5v8.25H4z") + t("M13.25 3v4.75H18M16.5 14.5v7M13 18h7"),
  beispiel: ({ f, t }) => f("M4.75 10.5v10.75h14.5V10.5L12 4z") + t("M2 12.5 12 3.5l10 9M10 21v-6h4v6"),
  verbinden: ({ p, m, t }) => m("M14 12h8v9h-8z") + p("M2.75 3.75h13v9h-13z") + t("M14.75 12.75h6.5v7.5h-6.5zM6 7h6.5M6 9.75h4M9 13v5.25h3.5"),
  ki: ({ f, t }) => f("M3 12a4.75 4.75 0 1 0 9.5 0A4.75 4.75 0 1 0 3 12z") + t("M12.5 12H22M18 12v4.5M21 12v3M7.75 11v2"),
  // Automatisch verbinden: Ring am Anschluss, Leitung, Zeiger
  auto_verbinden: ({ k, f, t, v }) => k("kalt", "M7 6h8.5v7") + f("M2.25 3.25h5.5v5.5h-5.5z") + t("M12.75 13a2.75 2.75 0 1 0 5.5 0 2.75 2.75 0 1 0-5.5 0z") + v("M15.5 13v9l2.2-2.1 1.5 3 1.5-.8-1.500-2.900h3z"),
  // Ansicht
  plan: ({ p, t, m }) => m("M12.75 4h7.5v8h-7.5z") + t("M3.75 3.75h16.5v16.5H3.75zM12.75 4v5M12.75 12h7.5M4 13.5h5M12.75 12v2M12.75 17.5V20"),
  dreid: ({ p, f, t }) => p("M3.75 7.5 12 3l8.25 4.5v9L12 21l-8.25-4.5z") + f("M3.75 7.5 12 3l8.25 4.5L12 12z") + t("M12 12v9"),
  hoeher: ({ m, t, v }) => m("M4 14.5h12v6H4z") + t("M3 14.25h14M3 20.75h14M4.75 14.5v6M15.25 14.5v6M10 12V5") + v(PFEIL.o(10, 2)),
  tiefer: ({ m, t, v }) => m("M4 3.5h12v6H4z") + t("M3 3.25h14M3 9.75h14M4.75 3.5v6M15.25 3.5v6M10 12v7") + v(PFEIL.u(10, 22)),
  chat: ({ f, t }) => f("M3 3.75h18v12.5h-9l-5 4.5v-4.5H3z") + t("M6.5 8h11M6.5 11.75h7"),
  mikro: ({ f, t }) => f("M9 2.75h6v11H9z") + t("M5.5 10.5v6.25h13V10.5M12 17v4.25M8 21.25h8"),
  // Bearbeiten
  tafel: ({ t, m }) => m("M14 4h6.5v16H14z") + t("M3.25 3.75h17.5v16.5H3.25zM14 4v16M16 8h3M16 11.5h3M16 15h3"),
  verschieben: ({ t, v, f }) => f("M9 9h6v6H9z") + t("M12 9V5M12 15v4M9 12H5M15 12h4") + v(PFEIL.o(12, 1.5) + PFEIL.u(12, 22.5) + PFEIL.l(1.5, 12) + PFEIL.r(22.5, 12)),
  kopieren: ({ p, f }) => p("M3.75 3.75h11v11h-11z") + f("M9.25 9.25h11v11h-11z"),
  drehen: ({ f, t, v }) => f("M3.75 12.25h8v8h-8z") + t("M8 6.5h4.5a6 6 0 0 1 6 6V16") + v("M4.5 6.5l4-2.6v5.2z"),
  spiegeln: ({ p, f, t }) => p("M9 5v14H2.5z") + f("M15 5v14h6.5z") + t("M12 2v20", 'stroke-dasharray="4 1.5 1 1.5"'),
  griffe: ({ t, f }) => t("M4 18 10 7l10 5") + f("M2 16h4v4H2zM8 5h4v4H8zM18 10h4v4h-4z"),
  teilen: ({ t, k, v }) => t("M2 9.5h7.5M2 14.5h7.5M14.5 9.5H22M14.5 14.5H22M2.75 9.5v5M21.25 9.5v5M10.5 18l3-12") ,
  umgehen: ({ k, t }) => t("M12 2v7.5M12 14v8", 'stroke-width="2.5"') + k("kalt", "M1.5 17H6l3-5.25h6L18 17h4.5"),
  gleiche: ({ f, p, t }) => f("M3.75 3.75h6.5v6.5h-6.5zM13.75 13.75h6.5v6.5h-6.5z") + t("M13.75 7a3.25 3.25 0 1 0 6.5 0 3.25 3.25 0 1 0-6.5 0zM7 13.5l3.75 6.75h-7.5z"),
  uebertragen: ({ f, p, t, v }) => p("M2 17.5 9.5 14l7.5 3.5L9.5 21z") + f("M2 7.5 9.5 4 17 7.5 9.5 11z") + t("M20.25 7.5v8") + v(PFEIL.u(20.25, 19)),
  // Beschriftung
  beschriften: ({ t, m, v }) => m("M9 4h13v8H9z") + t("M2.5 20.5 9 12h13M12 9.75l3-6.5 3 6.5M13.1 7.5h3.8"),
  massketten: ({ t, m }) => m("M4 14h16v6H4z") + t("M3.75 20V6M12 11V6M20.25 20V6M1.5 8.5h21M2.25 10l3-3M10.5 10l3-3M18.75 10l3-3M4 20.25h16"),
  masswand: ({ t, m, f }) => m("M2 3h4v18H2z") + t("M6 3v18M2.5 7 6 3.5M2.5 12.5 6 9M2.5 18 6 14.5M6 12h9M7 13.5l-2-3") + f("M15 8.25h6v7.5h-6z"),
  // Ausgabe
  pdf: ({ p, t, m }) => p(BLATT) + t(ECKE) + m("M6 11.5h12.25v7.5H6z") + t("M7 18.25v-5.5h2.25v2.75H7M10.9 12.75v5.5h1l1.35-1.35v-2.8l-1.35-1.35zM15 18.25v-5.5h2.5M15 15.4h2", 'stroke-width="1.15"'),
  dxf: ({ p, t, m, v }) => p(BLATT) + t(ECKE) + m("M7.5 11h9v7.5h-9z") + t("M8 18 16 11.5M8 11.5v6.5h8") ,
  ifc: ({ p, t, f }) => p(BLATT) + t(ECKE) + f("M12 9.75l4.5 2.4v4.7L12 19.25l-4.5-2.4v-4.7z") + t("M7.5 12.15 12 14.5l4.5-2.35M12 14.5v4.75", 'stroke-width="1.2"'),
  material: ({ t, m }) => m("M3.75 3.75h16.5V8H3.75z") + t("M3.75 3.75h16.5v16.5H3.75zM4 8h16M4 12.1h16M4 16.2h16M14.5 4v16"),
  raumbuch: ({ p, t, m }) => p("M4.25 2.75h15.5v18.5H4.25z") + m("M7 5.5h10v6H7z") + t("M7 5.5h10v6H7zM12.5 5.5v3M7 14.75h10M7 17.75h7"),
  // Projektbaum
  projekt: ({ p, k, t }) => p("M4 10v11h16V10l-8-6.5z") + t("M2 11.75 12 3.25l10 8.5") + k("warm", "M8 21v-7.5h4.5") + k("rueck", "M16 21v-4.5h-3.5"),
  geschoss: ({ p, f }) => p("M2.5 16 12 11.5l9.5 4.5-9.5 4.5z") + f("M2.5 9 12 4.5 21.5 9 12 13.5z"),
  g_abwasser: ({ k }) => k("sw", "M12 2v20M12 12.5 20.5 7", 3.5), g_trinkwasser: ({ k }) => k("kalt", "M2 9h20") + k("warm", "M2 15h20"), g_heizung: ({ t, k }) => t("M3.75 6.75h16.5v8.5H3.75zM8 7v8M12 7v8M16 7v8") + k("vor", "M6.5 15.5V21") + k("rueck", "M17.5 15.5V21"),
  g_bau: ({ m, t }) => m("M3 3h18v5H3z") + t("M3 3h18v5H3zM3 8v13h5V8"), g_allgemein: ({ f }) => f("M3 8 12 3.5 21 8l-9 4.5z") + `<path d="M3 12.25l9 4.5 9-4.5M3 16.5 12 21l9-4.500"/>`,
  e_bereich: ({ m, t }) => m("M4 6h16v12H4z") + t("M3.75 5.75h16.5v12.5H3.75z", 'stroke-dasharray="3 2"'),
  e_durchbruch: ({ t, f }) => t("M3 3.75h18M3 20.25h18M7 4v3.5M17 4v3.5M7 16.5V20M17 16.5V20") + f("M7 7.5h10v9H7z") + t("M7 7.5l10 9"),
  e_gegenstand: ({ f, t }) => f("M3.75 5.75h16.5V12a6 6 0 0 1-6 6h-4.5a6 6 0 0 1-6-6z") + t("M12 5.5V10M10.5 13.5h3"),
  e_hintergrund: ({ p, t, n }) => p("M3.75 3.75h16.5v16.5H3.75z") + n("M6 8h8v5H6zM14 10.5h4M10 13v4.5h8V13"),
  e_leitung: ({ k }) => k("sw", "M2 18.5h8.5v-13H22", 3.5), e_linie: ({ t }) => t("M3 20 21 4"), e_mass: ({ t }) => t("M4 5v14M20 5v14M2 12h20M2.5 13.5l3-3M18.5 13.5l3-3"),
  e_oeffnung: ({ m, t }) => m("M8 9h8v6H8z") + t("M2 9h6v6H2M22 9h-6v6h6M8 12h8"), e_raum: ({ f, t }) => f("M3.75 3.75h16.5v16.5H3.75z") + t("M8 10h8M9.5 14h5"),
  e_schnitt: ({ t, v }) => t("M3 17V9M21 17V9M3 17h18", 'stroke-dasharray="5 1.5 1 1.500"') + v(PFEIL.o(3, 4) + PFEIL.o(21, 4)),
  e_strang: ({ t, k, kv }) => t("M4.5 13a5.5 5.5 0 1 0 11 0 5.5 5.5 0 1 0-11 0z") + k("sw", "M4 19 17.5 5.500", 2) + kv("sw", "M21 2l-1.8 6.3-4.5-4.5z"),
  e_text: ({ t }) => t("M4.5 7V4h15v3M12 4v16M9 20h6"), e_wand: ({ m, t }) => m("M2 8h20v8H2z") + t("M2 8h20M2 16h20M4 16l8-8M10 16l8-8M16 16l6-6"),
  // Bereiche mit eigenem Fenster
  x_: ({ f }) => f("M4.75 4.75h14.5v14.5H4.75z"),
  x_einlesen: ({ p, t, m, v }) => p("M2.75 2.75h11.5v11.5H2.75z") + t("M2.75 8.5h5M10.5 3v4") + m("M12 12h9.5v9.5H12z") + t("M11.75 11.75h9.5v9.5h-9.5zM11.75 17h4.5M17.5 21v-3"),
  x_ganzes_haus: ({ p, k, f, t }) => p("M3 21.25V10.5L12 3l9 7.500v10.750z") + t("M1.500 11.750 12 3l10.500 8.750") + k("sw", "M8 21.250V11.500h8.500") + k("kalt", "M12 21.250V16h4.500") + f("M15.250 10h3v3h-3zM15.250 14.500h3v3h-3z"),
  x_berechnen: ({ p, m, t, v }) => p("M4.75 2.75h14.5v18.5H4.75z") + m("M7 5h10v4H7z") + t("M7 5h10v4H7z") + v("M7 11.5h2.2v2.2H7zM10.9 11.5h2.2v2.2h-2.2zM14.8 11.5H17v2.2h-2.2zM7 15.8h2.2V18H7zM10.9 15.8h2.2V18h-2.2zM14.8 15.8H17V18h-2.2z"),
  x_heizlast: ({ p, k, f }) => p("M3 21.25V10.5L12 3l9 7.5v10.75z") + k("warm", "M8 18.5v-3l1.500-1.500-1.500-2.500M12 18.500v-3l1.500-1.500-1.500-2.500M16 18.500v-3l1.500-1.500-1.500-2.500"),
  x_heizkreise: ({ p, k }) => p("M2.75 2.75h18.5v18.5H2.75z") + k("warm", "M6 21V6h12v11H9.500V9.500h5V13.500"),
  x_routing: ({ k, f }) => k("kalt", "M5 6h9v12h5") + f("M2.25 3.25h5.5v5.5h-5.5zM16.25 15.25h5.5v5.5h-5.5z"),
  x_schema: ({ k, t }) => k("sw", "M12 1.5v21M12 9l-7-3.5M12 17l7-3.500") + t("M2 3.25h6M16 11.25h6"),
  x_schema_tw: ({ k, t }) => k("kalt", "M9.5 22V4M9.5 7H3M9.5 14H3") + k("warm", "M14.5 22V4M14.5 10H21M14.5 17H21"),
  x_durchbrueche: ({ m, t, k }) => m("M8 3h8v18H8z") + t("M8 3v18M16 3v18M8 7l4-4M8 12.5 16 4.5M8 20.5l8-8M12 21l4-4") + k("sw", "M1.5 12h21", 3),
  x_skizze: ({ p, t, m, k, f }) => p("M2.75 3.75h15v16.5h-15z") + t("M2.75 9.5h6M12 3.75v4") + k("warm", "M5.500 17c1.500-4 3 1 4.500-3s2-1.500 3-2.500", 2) + f("M12.500 13.500 20 4.500l2.500 2-7.500 9-3 1z"),
  x_ifc_einlesen: ({ p, t, m, v }) => p("M3 21.25V10.5L10.5 4 18 10.5v10.75z") + m("M13.5 12h8v9.25h-8z") + t("M1.5 11.75 10.5 4l9 7.75M7.5 21v-6h3.5v6M17.5 11v6.5") + v(PFEIL.u(17.5, 21)),
  x_mengen: ({ p, t, m }) => p("M4.75 2.75h14.5v18.5H4.75z") + m("M14 5h3.5v14H14z") + t("M7 6.5h5M7 10.25h5M7 14h5M7 17.75h5M14 6.5h3M14 10.25h3M14 14h3M14 17.75h3"),
  x_wandansicht: ({ p, f, t }) => p("M2.75 3.75h18.5v16.5H2.75z") + f("M6 12h5v3.5H6z") + t("M8.5 15.5V20M14.5 9.5h4V20M14.5 9.5V20"),
  x_schnitt: ({ p, m, t }) => p("M3.75 9v12h16.5V9L12 3z") + m("M4.5 14h15v2h-15z") + t("M4 14h16M4 16h16M12 16v5M1.5 21h21"),
  x_plaene: ({ p, m, t }) => p("M2.75 3.75h18.5v16.5H2.75z") + t("M5.5 6.5h8v7h-8zM9.5 6.5v3") + m("M14 14h7v6h-7z") + t("M13.5 20v-6.25H21M13.5 17H21"),
  // Bedienteile der Tafel und der Dialoge
  "teile/ab": ({ v }) => v("M6 9h12l-6 7z"), "teile/auf": ({ v }) => v("M6 15h12l-6-7z"),
};
for (const [ordner, F, M] of [["", HELL, MEDIEN.hell], ["dunkel", DUNKEL, MEDIEN.dunkel]]) {
  mkdirSync(join(hier, ordner, "teile"), { recursive: true });
  const schreibe = (n, innen) => writeFileSync(join(hier, ordner, n + ".svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${F.text}" stroke-width="1.5" stroke-linejoin="miter">${innen}</svg>\n`);
  for (const [n, f] of Object.entries(S)) schreibe(n, f(z(F, M)));
  schreibe("teile/haken", `<path d="M4.5 12.5l5 5L19.5 6.500" stroke="${F["haupt-text"]}" stroke-width="3.200"/>`);
}
