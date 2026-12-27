// Kapitel Ändern: verschieben, kopieren, drehen, spiegeln, Strecken ziehen, teilen, kreuzen, gleiche auswählen. Braucht 11-zeichnen (zei-stand).
import { bild, fc, projekt, pruefe, warte } from "../helfer.mjs";

const zeichnung = { ausschnitt: "zeichnung" };
export default async function () {
  await projekt("zei-stand");
  await fc(`geschoss("eg"); tafel._tafel.reiter.setCurrentIndex(0); zeig(6.9, 3.7, 11.2, 6.7); wc = next(e for e in elemente("gegenstand") if e["art"] == "wc"); ruhe(300)`);
  // ohne Werkzeug: anfassen, ziehen, Esc
  await fc(`L = QtCore.Qt.MouseButton; m = maus(); m.halte(8.6, 5.9, 100)
for i in range(1, 9): m._e(QtCore.QEvent.Type.MouseMove, m.ort(8.6 + i * 0.1, 5.9), L.NoButton, L.LeftButton); ruhe(60)
ruhe(300)`); await bild("aen-ziehen", zeichnung);
  await fc(`m.lass(9.4, 5.9); ruhe(400)`); pruefe("WC gezogen, Leitung kommt mit", await fc(`n = next(e for e in elemente("gegenstand") if e["id"] == wc["id"]); r = n["p"][0] - wc["p"][0] > 0.6 and any(abs(e["punkte"][0][0] - n["p"][0]) < 0.01 for e in elemente("leitung"))`));
  await fc(`Gui.runCommand("Std_Undo"); ruhe(400); r = next(e for e in elemente("gegenstand") if e["id"] == wc["id"])["p"] == wc["p"]`).then((r) => pruefe("Rückgängig holt das WC zurück", r));
  await fc(`waehle(wc["id"]); befehl("TGA_Verschieben")`); await warte(300);
  await fc(`m = maus(); m.klick(8.6, 6.136); m.hin(9.45, 6.136); ruhe(200)`); await bild("aen-verschieben", zeichnung); await fc(`m = maus(); m.klick(9.45, 6.136); ruhe(200)`);
  pruefe("WC verschoben, Leitung kommt mit", await fc(`n = next(e for e in elemente("gegenstand") if e["id"] == wc["id"]); r = n["p"][0] - wc["p"][0] > 0.6 and any(abs(e["punkte"][0][0] - n["p"][0]) < 0.01 for e in elemente("leitung"))`));
  await fc(`waehle(wc["id"]); n0 = len(elemente("gegenstand")); befehl("TGA_Kopieren")`); await warte(300); await fc(`m = maus(); m.klick(9.45, 6.136); m.klick(9.45, 5.0); m.rechts(9, 5); werkzeuge.beenden()`);
  pruefe("Kopie steht", await fc(`r = len(elemente("gegenstand")) == n0 + 1`));
  await fc(`k = elemente("gegenstand")[-1]; waehle(k["id"]); befehl("TGA_Drehen")`); await warte(400);
  pruefe("um 90° gedreht", await fc(`j = next(e for e in elemente("gegenstand") if e["id"] == k["id"]); r = (j["drehung"] - k["drehung"]) % 360 == 90`));
  await fc(`waehle(k["id"]); befehl("TGA_Spiegeln")`); await warte(400); pruefe("gespiegelt", await fc(`j = next(e for e in elemente("gegenstand") if e["id"] == k["id"]); r = bool(j.get("spiegel")) != bool(k.get("spiegel"))`));
  await fc(`waehle(k["id"]); Gui.runCommand("Std_Delete"); ruhe(300)`); pruefe("gelöscht", await fc(`r = len(elemente("gegenstand")) == n0`));
  // Strecke ziehen: Beispielleitung mit Abzweig
  await fc(`def rohr(i, m, *pk): return kern.ruf("modell", "neuesElement", "leitung", {"id": i, "geschoss": "eg", "medium": m, "layer": m, "dn": 20, "z": 0.1, "punkte": [list(q) for q in pk]})
g = s().geschoss; s().aendern("Rohre", lambda p: p["elemente"].extend([{**rohr(*x), "geschoss": g} for x in (("h1", "twk", (0.7, 2.0), (3.0, 2.0), (3.0, 4.2)), ("z1", "twk", (1.6, 3.6), (1.6, 2.0)), ("q1", "hvl", (2.3, 0.9), (2.3, 3.2)))]))
zeig(0.2, 0.4, 4.7, 4.8); waehle("h1"); befehl("TGA_Griffe")`); await warte(500);
  await bild("aen-griffe", zeichnung);
  await fc(`m = maus(); ruhe(300); m.klick(1.2, 2.0); m.hin(1.2, 1.5); ruhe(200)`); await bild("aen-griffe-ziehen", zeichnung); await fc(`m.taste("0", ",", "5", "Return"); ruhe(300); m.taste("Escape"); m.taste("Escape"); werkzeuge.beenden()`);
  pruefe("Strecke um 0,5 m verschoben, Abzweig kommt mit", await fc(`l = {e["id"]: e["punkte"] for e in elemente("leitung")}; r = all(abs(q[1] - 1.5) < 0.01 for q in l["h1"][:2]) and abs(l["z1"][-1][1] - 1.5) < 0.01`), await fc(`r = [l["h1"], l["z1"]]`));
  // Leitung kreuzen
  await fc(`Gui.Selection.clearSelection(); befehl("TGA_Umgehen")`); await warte(300); await fc(`m = maus(); m.klick(2.3, 1.2); m.hin(2.3, 1.8); ruhe(200)`); await bild("aen-kreuzen", zeichnung);
  await fc(`QtCore.QTimer.singleShot(0, lambda: maus().klick(2.3, 1.8))`); await warte(500); await bild("aen-kreuzen-dialog"); await fc(`f = fenster(); QtCore.QTimer.singleShot(0, f.accept)`); await warte(400); await fc(`werkzeuge.beenden()`);
  pruefe("Leitung springt 10 cm höher", await fc(`q = next(e for e in elemente("leitung") if e["id"] == "q1"); hz = sorted({round(x[2] if len(x) > 2 else q["z"], 3) for x in q["punkte"]}); r = abs(hz[-1] - hz[0] - 0.1) < 0.001`), await fc(`r = q`));
  // Teilen
  await fc(`n0 = len(elemente("leitung")); befehl("TGA_Teilen")`); await warte(300); await fc(`m = maus(); m.klick(3.0, 3.0); m.rechts(2, 4); werkzeuge.beenden()`); pruefe("Leitung geteilt", await fc(`r = len(elemente("leitung")) == n0 + 1`));
  // Gleiche auswählen
  await fc(`waehle("h1"); befehl("TGA_Gleiche")`); await warte(500); await bild("aen-gleiche"); await fc(`f = fenster(); QtCore.QTimer.singleShot(0, f.accept)`); await warte(400);
  pruefe("mehrere gleiche Leitungen gewählt", (await fc(`r = len(Gui.Selection.getSelection())`)) >= 3); await fc(`Gui.Selection.clearSelection()`);
  await fc(`n0 = len(elemente("leitung")); Gui.runCommand("Std_Undo"); ruhe(400)`); pruefe("Rückgängig nimmt den letzten Schritt zurück", await fc(`r = len(elemente("leitung")) == n0 - 1`));
}
