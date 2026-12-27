// Wissensfragen im Chat: Ein Gegenstand, der nur nebenbei vorkommt, ist nicht gemeint, und eine Frage ändert nie die Zeichnung
import { test } from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { rechnen, verstehen } from "../public/cad/chat.js";
import { antwortPruefen } from "../public/cad/chat-ki.js";
import { medienAus } from "../public/cad/chat-verstehen.js";

const p = beispielProjekt(), C = { geschoss: "og", auswahl: [], vorlieben: [] }, V = (t) => verstehen(t, p, C);
const sag = (t) => { const v = V(t); assert.ok(v && v.befehle, `${t}: ${JSON.stringify(v)}`); const r = rechnen(p, v.befehle, C); assert.ok(!r.projekt, t + " darf nichts ändern"); return r.zeilen.map((z) => z.text).join(" "); };

test("Welches Rohr nimmt man? Antwort sind die Rohre, nicht die Maße des Gegenstands", () => {
  for (const t of ["Was für ein Rohr nimmt man eigentlich beim WC?", "Welchen Durchmesser braucht ein WC?", "Kann man ein WC an ein DN 50 Rohr anschließen?"]) { const x = sag(t); assert.match(x, /Schmutzwasser DN 90/, t); assert.match(x, /übliche/, t); assert.doesNotMatch(x, /Breite|Tiefe/, t); }
  assert.match(sag("Welches Rohr brauche ich für die Dusche?"), /DN 50/, "auch ohne Dusche in der Zeichnung");
});

test("Das Rohr am Gegenstand im eigenen Haus", () => {
  for (const t of ["Was für ein Rohr geht zum WC im Bad?", "Wie dick ist das Rohr am WC?"]) assert.match(sag(t), /^WC in „Bad“: Schmutzwasser DN 90 \(.+\) und Trinkwasser kalt DN 15 \(.+\)\.$/, t);
  assert.doesNotMatch(sag("Welche Abwasserleitung geht vom WC weg?"), /Trinkwasser/); assert.match(sag("Welche Nennweite hat der Anschluss vom Waschbecken?"), /warm DN 15/);
  const leer = { ...p, elemente: p.elemente.filter((e) => e.typ !== "leitung") }; assert.match(rechnen(leer, V("Wie dick ist das Rohr am WC?").befehle, C).zeilen[0].text, /noch nicht angeschlossen, vorgesehen ist DN 90/);
});

test("Andere Fachfragen gehen an die KI und führen keinen Befehl aus", () => {
  for (const t of ["Wie viel Gefälle braucht die Leitung vom WC?", "Wie hoch hängt man ein Waschbecken?", "Warum braucht ein WC ein Lüftungsrohr?", "Wie viel Platz braucht man vor dem WC?", "Welcher Heizkörper ist besser, Typ 22 oder 33?", "Was ist ein Steigstrang?", "Darf man Kaltwasser neben Heizung verlegen?", "Welche Rohrart nimmt man für Trinkwasser?", "Welche Größe sollte die Badewanne haben?", "Wie lösche ich eine Leitung?"]) assert.equal(V(t), null, t);
});

test("Fragen zum eigenen Haus und Bitten bleiben, wie sie sind", () => {
  assert.match(sag("Was für ein WC ist im Bad?"), /Breite/); assert.match(sag("Wie groß muss der Heizkörper im Schlafzimmer sein?"), /Gebraucht werden/); assert.match(sag("Welche Leistung hat der Heizkörper im Schlafzimmer?"), /W Normleistung/); assert.match(sag("Wie viel Watt braucht das Bad?"), /^Bad:/);
  assert.match(sag("Welche Räume brauchen noch einen Heizkörper?"), /Räume ohne|In jedem Raum/);
  assert.equal(V("Kannst du alle Heizkörper größer machen?").befehle[0].tun, "eigenschaft"); assert.match(V("Kann man das WC nach links schieben?").frage, /Zentimeter/);
});

test("Abwasserleitung ist kein Trinkwasser", () => {
  for (const t of ["abwasserleitung", "schmutzwasserleitungen", "regenwasserleitung"]) assert.ok(!medienAus("verlege die " + t).some((m) => m.startsWith("tw")), t); assert.deepEqual(medienAus("die wasserleitung"), ["twk", "tww", "twz"]);
  assert.deepEqual(V("Verleg die Abwasserleitung im Bad neu").befehle[0].wahl.medien, ["sw", "mw", "rw", "lu"]);
});

test("Die KI kommt an dieselbe Auskunft", () => {
  const b = antwortPruefen({ befehle: [{ tun: "auskunft", auskunft: "anschluss", art: "wc", medien: ["sw"] }] }, p, C).befehle; const r = rechnen(p, b, C); assert.match(r.zeilen[0].text, /^WC in „Bad“: Schmutzwasser DN 90/);
});
