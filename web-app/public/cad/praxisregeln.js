// =====================================================================
//  TGA-CAD – Praxisregeln: So werden Leitungen auf der Baustelle wirklich verlegt (Daten, ohne Oberfläche)
//  Gesammelt aus frei zugänglichen Fachquellen, in eigenen Worten. NICHT mit den Normen abgeglichen: Normen sind nur als Hinweis genannt,
//  wo man nachschlagen kann. Vor der Ausführung gilt, was Planer, Statiker und Hersteller sagen.
//    WERTE          Zahlen, mit denen verlegt (routing.js) und geprüft (praxis-pruefen.js) wird
//    PRAXISREGELN   die Sammlung zum Lesen. PRAXISREGELN.md entsteht daraus: node scripts/praxisregeln-doku.mjs
//  sicherheit: fest = mehrere Quellen einig, üblich = verbreitete Praxis, unsicher = Quellen widersprechen sich oder nur eine Quelle
//  wirkt: verlegen = das Programm hält sich beim Verlegen daran, prüfen = Verstöße werden gemeldet, leer = nur zum Nachlesen
// =====================================================================
import { KATALOG } from "./katalog.js";
import { abstand, lot } from "./modell.js";
// Maße in Meter, boegenMax als Anzahl
export const WERTE = { trasseBreite: 0.3, trasseAbstand: 0.2, trasseWand: 0.2, tuerLaibung: 0.1, nahAmStrang: 0.6, nahAmAnschluss: 0.4, parallel: 0.35, parallelLaenge: 0.8, boegenMax: 3, anschlussHoehe: 1, anschlussGross: 10, reinigung: 20, fallhoehe: 10, fussFrei: 1 };
// Flächen, auf denen eine Vorwand steht: je Wand vom ersten bis zum letzten Gegenstand mit Vorwand, rand = Überstand an den Seiten
export function vorwandZonen(p, gid, rand = 0.3) {
  const jeWand = new Map(), aus = [];
  for (const e of p.elemente) {
    if (e.geschoss !== gid || e.typ !== "gegenstand" || e.einbau !== "vorwand") continue;
    const w = ((e.drehung || 0) * Math.PI) / 180, n = [-Math.sin(w), Math.cos(w)], u = [Math.cos(w), Math.sin(w)], b = (e.breite || (KATALOG[e.art] || {}).breite || 0.4) / 2, s = e.p[0] * u[0] + e.p[1] * u[1], d = e.p[0] * n[0] + e.p[1] * n[1];
    const k = Math.round(n[0] * 20) + "|" + Math.round(n[1] * 20) + "|" + Math.round(d * 20), x = jeWand.get(k) || { n, u, d, t: 0, l: [] }; x.l.push([s - b - rand, s + b + rand]); x.t = Math.max(x.t, e.vorwand || 0.13); jeWand.set(k, x);
  }
  for (const { n, u, d, t, l } of jeWand.values()) { const lo = Math.min(...l.map((x) => x[0])), hi = Math.max(...l.map((x) => x[1])), q = (s, y) => [u[0] * s + n[0] * (d + y), u[1] * s + n[1] * (d + y)]; aus.push([q(lo, -0.02), q(hi, -0.02), q(hi, t + 0.02), q(lo, t + 0.02)]); }
  return aus;
}
// So viel Wand muss hinter einem Schlitz stehen bleiben, je nach Wanddicke
export const restwand = (dicke) => (dicke >= 0.365 - 1e-6 ? 0.24 : dicke >= 0.3 - 1e-6 ? 0.175 : 0.115);

const Q = {
  tece: ["TECE, Technische Information TECEflex", "https://www.tece.com/sites/default/files/media-documents/main/2024-10/ti_2024_de_teceflex.pdf"],
  tecetw: ["TECE Academy, Trinkwasser kompakt", "https://www.tece.com/sites/default/files/media-documents/main/2024-08/BRO_TECE_Academy_Trinkwasser_Kompakt_DE_DS00100817d_low.pdf"],
  bauhandwerk: ["bauhandwerk, Leitungen unter schwimmendem Estrich", "https://www.bauhandwerk.de/artikel/bhw_Leitungen_unter_schwimmendem_Estrich-1959369.html"],
  sanier: ["sanier.de, Rohre und Leitungen unter dem Estrich", "https://www.sanier.de/bodenbelag/estrich/rohre-und-leitungen-unter-dem-estrich"],
  htd: ["HaustechnikDialog, Rohrleitungen auf Decken", "https://www.haustechnikdialog.de/SHKwissen/771/beheizter-Fussboden-Rohrleitungen-auf-Decken"],
  bosyschlitz: ["bosy-online.de, Aussparungen und Schlitze", "http://www.bosy-online.de/Aussparungen-Schlitze.htm"],
  bosyhygiene: ["bosy-online.de, Hygiene in Trinkwasserinstallationen", "http://www.bosy-online.de/Hygiene_in_Trinkwasserinstallationen.htm"],
  zapf: ["Zapf Daigfuss, Merkblatt Schlitze und Aussparungen", "https://www.zapf-daigfuss.de/sites/default/files/downloads/2016/merkblatt_schlitze_aussparungen_nach_ec_6_12.2015.pdf"],
  geberit: ["Geberit, Kompetenzbroschüre Abwasserhydraulik (05/2022)", "https://www.heinze.de/m2/52/62052/pdf/36/15230736px595x842.pdf"],
  baunetz: ["Baunetz Wissen, Verlegung von Abwasserleitungen", "https://www.baunetzwissen.de/gebaeudetechnik/fachwissen/entwaesserung/abwasserleitungen-verlegung-2459057"],
  sbzbogen: ["SBZ Monteur, Abwasserleitungen verlegen", "https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_233467.pdf"],
  sbzanschluss: ["SBZ Monteur, Anschlussleitungen mit und ohne Belüftung", "https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_294274.pdf"],
  sbzfall: ["SBZ Monteur, Fallleitungen", "https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_162746.pdf"],
  jade: ["Jade Hochschule, Gebäudeentwässerung", "https://www.jade-hs.de/fileadmin/fb_architektur/downloads/Organisation/Mitarbeiter/Mayer/Sanitaer/Kapitel_04-Gebaeudeentwaesserung-Auslegungen_von_Abwasseranlagen-ohne_VDI.pdf"],
  frankenthal: ["Stadt Frankenthal, Reinigungsöffnungen", "https://www.frankenthal.de/ewf/de/abwasser/grundstuecksentwaesserung/informationen-fuer-den-bauherrn/reinigungsoeffnungen.pdf?cid=3mi"],
  sbzgrund: ["SBZ, Grundleitungen", "https://www.sbz-online.de/sites/default/files/ulmer/de-sbz/document/file_157155.pdf"],
  viega: ["Viega, Kaltes Wasser häufig zu warm", "https://www.viega.de/content/dam/viegadm/en/temp/download_assets/de/sbz_maerz2019_kalteswasserhaeufigzuwarm.pdf"],
  nussbaum: ["Nussbaum, Thermische Trennung", "https://nussbaum.ch/upload/rm/pi/20/pi-2022-04-san-thermische-trennung-2.pdf"],
  sbzfrost: ["SBZ Monteur, Frostschutz", "https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_160886.pdf"],
  sbzbrand: ["SBZ Monteur, Brandschutz und Abstände", "https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_162184.pdf"],
  sbzschall: ["SBZ Monteur, Schallschutz", "https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_161746.pdf"],
  sbzfest: ["SBZ Monteur, Befestigung", "https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_315523.pdf"],
  ikz: ["IKZ Praxis, Kernbohrungen", "https://www.ikz.de/fileadmin/Kundenbereich/Medien/IKZ-PRAXIS/PRAXIS_19_11/15_Ausbildung.pdf"],
  wkoschacht: ["WKO, Innenausbau im Schacht", "https://www.wko.at/ooe/wirinstallateure/innenausbau-schacht.pdf"],
  wkogewerke: ["WKO, Koordination der Innenausbaugewerke", "https://www.wko.at/wirinstallateure/koordination-der-innenausbaugewerke"],
};
const V = ["verlegen", "prüfen"], N = ["prüfen"];
export const GRUPPEN = { boden: "Im Fußboden", wand: "Wand, Schlitz und Vorwand", abwasser: "Abwasser", wasser: "Trinkwasser und Heizung", schacht: "Schacht", ablauf: "Befestigung, Zugang und Reihenfolge" };
export const PRAXISREGELN = [
  { id: "boden-trasse", gruppe: "boden", titel: "Rohre bündeln, Streifen schmal halten", regel: "Rohre auf der Rohdecke dicht nebeneinander, gerade und parallel zur Wand führen. Ein Streifen ist samt Dämmung höchstens 30 cm breit, zwischen zwei Streifen bleiben 20 cm frei. Unter einer Vorwand zählt das nicht.", sicherheit: "üblich", quellen: [Q.tece, Q.tecetw, Q.bauhandwerk], norm: "ZDB-Merkblatt „Rohre, Kabel und Kabelkanäle auf Rohdecken“", wirkt: V },
  { id: "boden-wand", gruppe: "boden", titel: "Abstand zur Wand", regel: "Zwischen Wand und Leitung im Fußboden 20 cm frei lassen, damit der Estrich am Rand voll aufliegt. An Anschlüssen, am Schacht und unter Vorwänden geht es enger. Bei dünnem Estrich werden auch kleinere Maße genannt.", sicherheit: "üblich", quellen: [Q.tece, Q.sanier, Q.bauhandwerk], norm: "ZDB-Merkblatt „Rohre, Kabel und Kabelkanäle auf Rohdecken“", wirkt: V },
  { id: "tuer-laibung", gruppe: "boden", titel: "Türen", regel: "Im Fußboden mitten durch die Türöffnung, mindestens 10 cm neben der Laibung. Dort werden Zargen und Schienen verschraubt.", sicherheit: "üblich", quellen: [Q.tece], wirkt: V },
  { id: "boden-kreuzung", gruppe: "boden", titel: "Kreuzungen vermeiden", regel: "Jede Kreuzung kostet Höhe im Fußbodenaufbau. Lieber einen kleinen Umweg gehen. Wo es nicht anders geht, kreuzen die Rohre rechtwinklig und auf getrennter Höhe.", sicherheit: "üblich", quellen: [Q.tece, Q.htd], wirkt: V, pruefung: "Zusammenstoß (Prüfung in 3D)" },
  { id: "aussenwand-frost", gruppe: "wand", titel: "Kein Wasser in Außenwänden", regel: "Wasser- und Heizungsleitungen laufen nicht in der Außenwand. Dort können sie einfrieren und schwächen die Dämmung. An Außenwänden kommt eine Vorwand davor, in der Küche liegen die Rohre hinter den Schränken.", sicherheit: "fest", quellen: [Q.bosyschlitz, Q.sbzfrost], norm: "DIN 1988-200, DIN 4108", wirkt: V },
  { id: "schlitz-rest", gruppe: "wand", titel: "Schlitze nur in dicken Wänden", regel: "Hinter einem Schlitz muss genug Wand stehen bleiben, je dicker die Wand, desto mehr. Gerechnet wird mit 11,5 cm, ab 30 cm Wand mit 17,5 cm und ab 36,5 cm mit 24 cm. Reicht es nicht, kommt eine Vorwand davor. Nachträglich gefräste Schlitze sind viel flacher erlaubt, waagerechte fast nie. Im Zweifel entscheidet der Statiker.", sicherheit: "üblich", quellen: [Q.zapf, Q.bosyschlitz], norm: "Eurocode 6 (DIN EN 1996-1-1/NA)", wirkt: V },
  { id: "vorwand-noetig", gruppe: "wand", titel: "Über dem Fußboden nur in der Vorwand", regel: "Was über dem Fußboden an der Wand entlangläuft, braucht eine Vorwand oder Verkleidung. Sonst gehört die Leitung in den Fußboden. Im Keller darf sie sichtbar sein.", sicherheit: "üblich", quellen: [Q.wkoschacht, Q.bosyschlitz], wirkt: V },
  { id: "wand-gerade", gruppe: "wand", titel: "Gerade durch die Wand", regel: "Wände werden rechtwinklig durchbohrt, abgebogen wird davor oder dahinter. Das Rohr bekommt eine Hülle aus Dämmung.", sicherheit: "üblich", quellen: [Q.tece, Q.ikz], wirkt: V },
  { id: "tragend", gruppe: "wand", titel: "Tragende Bauteile", regel: "Durch tragende Wände, Unterzüge und Decken nur nach Rücksprache mit dem Statiker. Nie nahe an der Unterkante eines Unterzugs und mit Abstand zu Ecken, Öffnungen und Auflagern.", sicherheit: "fest", quellen: [Q.ikz, Q.bosyschlitz], wirkt: ["prüfen"], pruefung: "Abstand der Durchbrüche zu Ecken und Öffnungen (Prüfung in 3D). Ob eine Wand trägt, weiß das Programm nicht." },
  { id: "abwasser-gefaelle", gruppe: "abwasser", titel: "Gefälle", regel: "Liegende Abwasserleitungen fallen durchgehend, im Haus mindestens etwa 1 cm je Meter, mehr als 5 cm sind nicht nötig.", sicherheit: "fest", quellen: [Q.baunetz, Q.jade], norm: "DIN EN 12056-2, DIN 1986-100", wirkt: V, pruefung: "Gefälle (Prüfung in 3D)" },
  { id: "abwasser-bogen", gruppe: "abwasser", titel: "Zwei Bögen mit 45°", regel: "Abwasser geht nie mit einem Bogen von 90° um die Ecke, sondern mit zwei Bögen von 45°, auch von senkrecht nach waagerecht. Das CAD baut jede Ecke so und meldet, wo der Platz nicht reicht. Auf dem Weg vom Gegenstand zum Fallstrang höchstens drei Ecken.", sicherheit: "fest", hinweis: "Für liegende Leitungen ist das Vorschrift. Am Fuß kurzer Fallstränge wäre ein Bogen mit 88° erlaubt, zwei mit 45° werden empfohlen.", quellen: [Q.geberit, Q.baunetz, Q.sbzbogen, Q.sbzanschluss], norm: "DIN 1986-100", wirkt: V },
  { id: "abwasser-abzweig", gruppe: "abwasser", titel: "Abzweige mit 45°", regel: "Leitungen münden mit 45° in Fließrichtung in liegende Leitungen ein, auch von oben. Am senkrechten Fallstrang sind es 87° bis 88,5°. Seitliche Anschlüsse kommen leicht von oben, 15° bis 45°. Doppelabzweige, also zwei Leitungen von links und rechts an derselben Stelle, gibt es in liegenden Leitungen nicht.", sicherheit: "fest", quellen: [Q.geberit, Q.baunetz, Q.sbzbogen], norm: "DIN 1986-100", wirkt: V },
  { id: "abwasser-anschluss", gruppe: "abwasser", titel: "Kurze Wege zum Fallstrang", regel: "Ohne Belüftung ist die Anschlussleitung höchstens etwa 4 m lang, ab DN 80 bis 10 m, und fällt höchstens 1 m. Sonst wird der Geruchverschluss leer gesaugt. Mit Belüftung gehen bis 10 m.", sicherheit: "unsicher", hinweis: "Eine Quelle nennt 4 m für alle Rohrgrößen, eine andere 10 m ab DN 80.", quellen: [Q.sbzanschluss], norm: "DIN 1986-100, DIN EN 12056-2", wirkt: V },
  { id: "abwasser-enger", gruppe: "abwasser", titel: "Nie enger werden", regel: "In Fließrichtung bleibt das Rohr gleich weit oder wird weiter.", sicherheit: "fest", quellen: [Q.jade], norm: "DIN EN 12056", wirkt: V },
  { id: "abwasser-ruhe", gruppe: "abwasser", titel: "Ruhige Räume schützen", regel: "Abwasser nicht durch Schlaf-, Wohn-, Kinder- und Arbeitszimmer führen und nicht an deren Wänden befestigen. Fallstränge gehören an die Wand zu Bad, WC oder Küche.", sicherheit: "üblich", quellen: [Q.sbzschall], norm: "DIN 4109", wirkt: N },
  { id: "abwasser-reinigung", gruppe: "abwasser", titel: "Reinigungsöffnungen", regel: "In liegenden Leitungen unter Decke oder Bodenplatte mindestens alle 20 m eine Reinigungsöffnung, dazu am Fuß der Fallleitung und vor dem Austritt aus dem Haus. Sie muss zugänglich bleiben.", sicherheit: "üblich", quellen: [Q.sbzbogen, Q.frankenthal], norm: "DIN 1986-100", wirkt: N },
  { id: "fallstrang-fuss", gruppe: "abwasser", titel: "Fuß langer Fallstränge", regel: "Fällt der Strang mehr als 10 m, kommt unten zwischen die zwei Bögen mit 45° ein gerades Stück von 25 cm. Im ersten Meter dahinter wird nichts angeschlossen. Ab 22 m Fallhöhe braucht es zusätzlich eine Umgehungsleitung, die zeichnet das CAD nicht.", sicherheit: "üblich", quellen: [Q.geberit, Q.baunetz, Q.sbzfall], norm: "DIN 1986-100", wirkt: N },
  { id: "grundleitung", gruppe: "abwasser", titel: "Wenig unter die Bodenplatte", regel: "Leitungen unter der Bodenplatte kurz halten, denn dort kommt später niemand mehr heran. Gibt es einen Keller, laufen sie besser sichtbar unter der Kellerdecke.", sicherheit: "üblich", quellen: [Q.sbzgrund], norm: "DIN 1986-100", wirkt: [] },
  { id: "gleiche-parallel", gruppe: "wasser", titel: "Eine Leitung mit Abzweigen", regel: "Laufen zwei Leitungen mit demselben Inhalt nebeneinander her, reicht eine gemeinsame mit Abzweigen. Das spart Rohr, Platz und stehendes Wasser. Ausnahme: Einzelanschlüsse ab Verteiler.", sicherheit: "üblich", quellen: [Q.bosyhygiene, Q.tecetw], wirkt: V },
  { id: "kalt-ueber-warm", gruppe: "wasser", titel: "Kaltwasser vor Wärme schützen", regel: "Liegen Rohre übereinander, gehört das warme nach oben, denn Wärme steigt auf. Kaltwasser soll unter 25 °C bleiben und läuft möglichst nicht unter der Fußbodenheizung.", sicherheit: "fest", quellen: [Q.tece, Q.bosyhygiene, Q.nussbaum], norm: "DIN EN 806-2, VDI 6023", wirkt: N },
  { id: "totstrecken", gruppe: "wasser", titel: "Wasser darf nicht stehen", regel: "Stichleitungen kurz halten. Selten benutzte Zapfstellen in Reihe oder im Ring mit oft benutzten verbinden. Stehen mehr als 3 Liter Warmwasser bis zur Zapfstelle in der Leitung, braucht es eine Zirkulation.", sicherheit: "fest", quellen: [Q.bosyhygiene], norm: "DVGW W 551, VDI 6023", wirkt: ["verlegen"], pruefung: "Zirkulation wird ab 3 Litern mitverlegt" },
  { id: "vorlauf-ruecklauf", gruppe: "wasser", titel: "Vor- und Rücklauf nebeneinander", regel: "Vor- und Rücklauf gehen denselben Weg nebeneinander, ebenso Warmwasser und Zirkulation.", sicherheit: "üblich", quellen: [Q.tece], wirkt: ["verlegen"] },
  { id: "schacht-kalt", gruppe: "schacht", titel: "Kaltwasser an den Rand", regel: "Im Schacht steht das Kaltwasser neben dem Abwasser, die warmen Leitungen auf der anderen Seite. Noch besser sind getrennte Schächte für kalt und warm.", sicherheit: "üblich", quellen: [Q.viega, Q.nussbaum], norm: "DIN EN 806-2, VDI 6023", wirkt: V },
  { id: "schacht-platz", gruppe: "schacht", titel: "Platz im Schacht", regel: "Zwischen gedämmten Rohren an Deckendurchführungen sind je nach Dämmung und Zulassung 0 bis 16 cm Abstand gefordert. Dazu kommt Platz zum Greifen und Dämmen.", sicherheit: "unsicher", quellen: [Q.sbzbrand, Q.wkoschacht], norm: "Leitungsanlagen-Richtlinie (MLAR), Zulassung des Herstellers", wirkt: ["prüfen"], pruefung: "Fenster „Schacht“ rechnet mit einstellbarem Abstand" },
  { id: "zugang", gruppe: "ablauf", titel: "Zugänglich bleiben", regel: "Absperrungen, Ventile, Zähler und Reinigungsöffnungen brauchen eine Klappe oder einen offenen Platz. Im Schacht eine Revisionsöffnung je Geschoss einplanen.", sicherheit: "üblich", quellen: [Q.wkoschacht, Q.frankenthal], wirkt: [] },
  { id: "befestigung", gruppe: "ablauf", titel: "Befestigung", regel: "Rohre schallgedämmt befestigen. Verbundrohr auf der Rohdecke höchstens alle 1 m, Gussrohr etwa alle 2 m, Fallleitungen zweimal je Geschoss. Sonst gilt die Angabe des Herstellers.", sicherheit: "üblich", quellen: [Q.tece, Q.sbzfest], wirkt: [] },
  { id: "reihenfolge", gruppe: "ablauf", titel: "Reihenfolge der Gewerke", regel: "Zuerst Abwasser, weil es Gefälle und den meisten Platz braucht, dann Lüftung, Trinkwasser und Heizung, zuletzt Strom. Eine feste Vorschrift gibt es nicht, die Gewerke stimmen sich ab.", sicherheit: "üblich", quellen: [Q.wkogewerke], wirkt: ["verlegen"] },
];
export const praxisRegel = (id) => PRAXISREGELN.find((r) => r.id === id);
export const SICHERHEIT = { fest: "Fachquellen sind sich einig", üblich: "Übliche Praxis", unsicher: "Quellen sind sich nicht einig" };
// Kurzer Nachsatz zu einer Meldung: woher die Regel kommt
export const herkunft = (id) => { const r = praxisRegel(id); return r ? `${SICHERHEIT[r.sicherheit]}, nicht mit der Norm abgeglichen. Quelle: ${r.quellen.map((q) => q[0]).join("; ")}.` : ""; };
// Die Sammlung als lesbarer Text (PRAXISREGELN.md)
export function alsText() {
  const z = ["# Praxisregeln fürs Leitungsverlegen", "", "Wie Leitungen auf der Baustelle verlegt werden, in einfachen Worten. Danach verlegt und prüft das TGA-CAD, auch die Vorschläge der KI.", "",
    "**Ungeprüft:** Die Regeln stammen aus frei zugänglichen Fachquellen und sind nicht mit den Normen abgeglichen. Genannte Normen zeigen nur, wo man nachschlagen kann. Für die Ausführung gelten Planer, Statiker und Hersteller.", "",
    "Sicherheit: **fest** = Fachquellen sind sich einig, **üblich** = verbreitete Praxis, **unsicher** = Quellen widersprechen sich oder es hängt vom Einzelfall ab.", "",
    "_Diese Datei wird aus `public/cad/praxisregeln.js` erzeugt: `node scripts/praxisregeln-doku.mjs`. Nicht von Hand ändern._", ""];
  for (const [g, name] of Object.entries(GRUPPEN)) {
    z.push(`## ${name}`, "");
    for (const r of PRAXISREGELN.filter((x) => x.gruppe === g)) {
      const tut = r.wirkt.length ? [r.wirkt.includes("verlegen") && "wird beim Verlegen beachtet", r.wirkt.includes("prüfen") && "Verstöße werden gemeldet"].filter(Boolean).join(", ") : "nur zum Nachlesen, prüft das Programm noch nicht";
      z.push(`### ${r.titel}`, "", r.regel, "", `- Sicherheit: **${r.sicherheit}**${r.hinweis ? `. ${r.hinweis}` : ""}`, `- Im Programm: ${tut}${r.pruefung ? `. ${r.pruefung}` : ""}`, ...(r.norm ? [`- Nachschlagen (ungeprüft): ${r.norm}`] : []), `- Quellen: ${r.quellen.map(([n, u]) => `[${n}](${u})`).join(", ")}`, "");
    }
  }
  return z.join("\n");
}
