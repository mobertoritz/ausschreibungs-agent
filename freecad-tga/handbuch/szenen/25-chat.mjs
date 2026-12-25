// Kapitel Chat, Sprache und Gedächtnis. Nur die Sätze ohne KI. Braucht 01-beispiel (bsp-berechnet).
import { bild, fc, projekt, pruefe, warte } from "../helfer.mjs";

const sag = async (t) => { await fc(`c = __import__("tga.chat", fromlist=["x"])._fenster; c.feld.setText(${JSON.stringify(t)}); QtCore.QTimer.singleShot(0, c.senden)`); await warte(500); for (let i = 0; i < 100 && await fc(`r = bool(c.auftrag)`); i++) await warte(200); await warte(400); return fc(`r = [x.text() for x in c.findChildren(QtWidgets.QLabel) if x.isVisible()][-6:]`); };
const knoepfe = () => fc(`r = [k.text() for k in c.nr_knopf.k] if c.nr_knopf else []`), klick = async (t) => { await fc(`QtCore.QTimer.singleShot(0, next(k for k in c.nr_knopf.k if k.text() == ${JSON.stringify(t)}).click)`); await warte(700); };
export default async function () {
  await projekt("bsp-berechnet"); await fc(`geschoss("eg"); zeig(-0.8, -0.8, 13.6, 10.3); import tga.chat as _ch; (_ch._fenster and _ch._fenster.isVisible()) or befehl("TGA_Chat")`); await warte(600);
  let a = await sag("Wie viele Meter Trinkwasser gibt es?"); pruefe("Frage nach Metern beantwortet", / m/.test(a.join(" ")), a);
  a = await sag("Setz noch ein Waschbecken ins Bad"); pruefe("Vorschau mit Übernehmen und Verwerfen", (await knoepfe()).includes("Übernehmen") && (await knoepfe()).includes("Verwerfen"), [a, await knoepfe()]);
  await fc(`zeig(4.4, 3.4, 11.6, 9.6)`); await bild("chat-vorschau", { wo: "c" }); 
  const n = await fc(`r = len(elemente("gegenstand"))`); await klick("Übernehmen"); pruefe("Übernehmen setzt es ein", await fc(`r = len(elemente("gegenstand"))`) === n + 1);
  await sag("rückgängig"); pruefe("„rückgängig“ nimmt es zurück", await fc(`r = len(elemente("gegenstand"))`) === n);
  a = await sag("Blende die Heizung aus"); pruefe("Heizung ausgeblendet", await fc(`r = not any(l["sichtbar"] for l in s().projekt["layer"] if l["id"] in ("hvl", "hrl"))`), a); await sag("Zeig alles");
  a = await sag("Heizungsleitungen immer mit 5 cm Abstand zur Wand"); console.log(a, await knoepfe()); await fc(`c.reiter.setCurrentIndex(1); ruhe(200)`); await bild("chat-gedaechtnis", { wo: "c" });
  pruefe("Regel steht im Gedächtnis", await fc(`r = any("Heiz" in x.text() for x in c.findChildren(QtWidgets.QWidget) if hasattr(x, "text") and x.isVisible() and x.objectName().startswith("text") or isinstance(x, QtWidgets.QLabel) and x.isVisible() and "Heiz" in x.text())`));
  await fc(`from tga import gedaechtnis; gedaechtnis.alles_loeschen(); c.reiter.setCurrentIndex(0); c.hide()`);
}
