// Kapitel Leitungen zeichnen und Gegenstände setzen, im Erdgeschoss des Beispiels. Braucht 01-beispiel (bsp-gebaeude).
import { bild, fc, projekt, pruefe, sichern, warte } from "../helfer.mjs";

export default async function () {
  await projekt("bsp-gebaeude");
  await fc(`geschoss("eg"); tafel._tafel.reiter.setCurrentIndex(0); zeig(4.4, 3.4, 11.6, 9.6)`);
  await bild("zei-tafel", { wo: "tafel._tafel", marken: [`finde("Schmutzwasser", None, tafel._tafel)`, `finde("Zeichnen", QtWidgets.QPushButton, tafel._tafel)`, `neben("Rohrart")`, `neben("Höhe über Boden")`, `finde("Nur 45°- und 90°-Bögen", None, tafel._tafel)`, `finde("objektfang", None, tafel._tafel)`, `neben("Steigstrang")`, `finde("Steigstrang setzen", None, tafel._tafel)`] });
  // Gegenstände von Hand: Liste, an die Wand klicken, drehen, spiegeln
  await fc(`tafel._tafel.reiter.setCurrentIndex(1); t = tafel._tafel; t.findChildren(QtWidgets.QLineEdit)[0].setText("wasch") if t.findChildren(QtWidgets.QLineEdit)[0].isVisible() else None; ruhe(200)`);
  await bild("zei-gegenstaende", { wo: "tafel._tafel" });
  await fc(`[e.clear() for e in tafel._tafel.findChildren(QtWidgets.QLineEdit) if e.isVisible()]
for a, x, y in (("wc", 8.6, 6.0), ("waschtisch", 7.6, 6.0), ("dusche", 10.4, 6.05)):
    werkzeuge.starten("gegenstand", {"art": a}); m = maus(); m.klick(x, y); m.rechts(9, 5)
werkzeuge.starten("gegenstand", {"art": "bidet"}); maus().hin(9.3, 6.0); ruhe(100)`);
  pruefe("WC und Waschtisch stehen an der Wand", await fc(`r = all(abs(e["p"][1] - 6.136) < 0.01 for e in elemente("gegenstand") if e["art"] in ("wc", "waschtisch"))`));
  await fc(`zeig(6.9, 3.7, 11.2, 6.7); maus().hin(9.35, 5.95); ruhe(200)`); await bild("zei-gegenstand-setzen", { ausschnitt: "zeichnung" });
  await fc(`m = maus(); m.taste("Space"); ruhe(100); m.taste("Escape"); werkzeuge.beenden()`);
  // Leitung vom WC zeichnen
  await fc(`tafel._tafel.reiter.setCurrentIndex(0); a = next(x for w in elemente("gegenstand") if w["art"] == "wc" for x in kern.anschluesse(s().projekt, s().geschoss) if x["el"] == w["id"] and x["medium"] == "sw")["p"]
druecke("Schmutzwasser", tafel._tafel)`); await warte(300);
  await fc(`m = maus(); m.hin(a[0] + 0.03, a[1] - 0.02); ruhe(200)`); await bild("zei-fang-anschluss", { ausschnitt: "zeichnung" });
  await fc(`m = maus(); m.klick(a[0] + 0.02, a[1] - 0.02); m.klick(a[0], 5.0); m.hin(7.6, 4.4); ruhe(200)`); await bild("zei-leitung", { ausschnitt: "zeichnung" });
  await fc(`m = maus(); m.klick(7.6, 4.4); m.rechts(8, 4.6); m.taste("Escape")`);
  pruefe("Leitung beginnt am WC", await fc(`l = elemente("leitung"); r = len(l) == 1 and l[0]["punkte"][0][:2] == a[:2]`), await fc(`r = elemente("leitung")`));
  // Abzweig vom Waschtisch auf die Leitung
  await fc(`b = next(x for w in elemente("gegenstand") if w["art"] == "waschtisch" for x in kern.anschluesse(s().projekt, s().geschoss) if x["el"] == w["id"] and x["medium"] == "sw")["p"]
z = elemente("leitung")[0]["punkte"]; tafel._tafel._leitung("sw"); m = maus(); m.klick(b[0], b[1]); m.hin(8.0, 4.8); ruhe(150)`);
  await fc(`p, q = z[-2], z[-1]; m = maus(); m.klick((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); ruhe(100); m.taste("Escape"); werkzeuge.beenden()`);
  pruefe("Waschtisch hängt an derselben Leitung", await fc(`n = kern.ruf("modell", "netz", s().projekt, {"medien": ["sw"]}); r = len(elemente("leitung")) == 2 and len(n["netze"]) == 1`), await fc(`r = [len(elemente("leitung")), len(n["netze"])]`));
  // Länge eintippen
  await fc(`tafel._tafel._leitung("twk"); m = maus(); m.klick(5.2, 8.5); m.hin(5.25, 7.6); m.taste("2", ",", "5"); ruhe(100); r = tafel._tafel.hinweis.text() if hasattr(tafel._tafel, "hinweis") else ""`);
  await fc(`m = maus(); m.taste("Return"); m.rechts(5.2, 6); m.taste("Escape")`);
  pruefe("getippte Länge 2,5 m", await fc(`q = elemente("leitung")[-1]["punkte"]; r = abs(q[0][1] - q[-1][1] - 2.5) < 0.001`), await fc(`r = q`));
  // Mehrere nebeneinander
  await fc(`c = next(c for c in tafel._tafel.findChildren(QtWidgets.QComboBox) if c.isVisible() and c.findText("Vorlauf + Rücklauf") >= 0); c.setCurrentIndex(c.findText("Vorlauf + Rücklauf")); zeig(4.4, 3.4, 11.6, 9.6); r = [c.itemText(i) for i in range(c.count())]; werkzeuge.starten("paket", {"paket": c.currentData()}); m = maus(); m.klick(6.1, 8.6); m.klick(6.1, 5.2); m.hin(5.2, 4.6); ruhe(200)`).then((x) => console.log("  Pakete: " + x));
  await bild("zei-paket", { ausschnitt: "zeichnung" }); await fc(`m = maus(); m.klick(5.2, 4.6); m.rechts(5.5, 5); m.taste("Escape")`);
  pruefe("Vorlauf und Rücklauf liegen 10 cm auseinander", await fc(`l = [e for e in elemente("leitung") if e["medium"] in ("hvl", "hrl")]; r = len(l) == 2 and abs(abs(l[0]["punkte"][0][0] - l[1]["punkte"][0][0]) - 0.1) < 0.001`));
  // Steigstrang
  await fc(`werkzeuge.optionen.update(medium="sw", pfeil="ab_lueftung"); tafel._tafel._medium("sw") if hasattr(tafel._tafel, "_medium") else None; druecke("Steigstrang setzen", tafel._tafel)`); await warte(300);
  await fc(`e = elemente("leitung")[0]["punkte"][-1]; QtCore.QTimer.singleShot(0, lambda: maus().klick(e[0], e[1]))`); await warte(700); await bild("zei-strang-dialog");
  await fc(`druecke("Setzen", fenster())`); await warte(900); await fc(`maus().taste("Escape"); werkzeuge.beenden()`);
  pruefe("Strang steht in beiden Geschossen", (await fc(`r = len(elemente("strang"))`)) === 2);
  await fc(`zeig(6.9, 3.7, 11.2, 6.7)`); await bild("zei-strang", { ausschnitt: "zeichnung" });
  await sichern("zei-stand");
  // Objektfang
  await fc(`werkzeuge.starten("mass"); zeig(6.9, 3.7, 11.2, 6.7); m = maus(); m.hin(7.115 + 0.02, 4.116 + 0.02); ruhe(150)`); await bild("zei-fang-ecke", { ausschnitt: "zeichnung" });
  pruefe("Fang nennt die Ecke", (await fc(`w = werkzeuge.aktiv; r = w.fang(w.roh)[1]`)) === "ecke");
  await fc(`werkzeuge.beenden(); tafel._tafel.b_fang.showMenu if 0 else None; QtCore.QTimer.singleShot(0, lambda: tafel._tafel.b_fang.menu().popup(tafel._tafel.b_fang.mapToGlobal(QtCore.QPoint(0, 0))))`); await warte(400);
  await bild("zei-fang-menue", { wo: "tafel._tafel.b_fang.menu()" }); await fc(`tafel._tafel.b_fang.menu().close()`);
  // Raum von Hand, Text, Maßkette, Maß zur Wand
  await fc(`tafel._tafel.reiter.setCurrentIndex(0); werkzeuge.starten("text"); QtCore.QTimer.singleShot(0, lambda: maus().klick(9.6, 4.6))`); await warte(500);
    await fc(`f = fenster(); e = f.findChildren(QtWidgets.QPlainTextEdit)[0]; e.setPlainText("Vorwand 20 cm")`); await bild("zei-text"); await fc(`f = fenster(); QtCore.QTimer.singleShot(0, f.accept)`); await warte(300);
  await fc(`werkzeuge.beenden()`); pruefe("freier Text steht", await fc(`r = any("Vorwand" in str(e.get("text", "")) for e in elemente("text"))`));
  await fc(`werkzeuge.starten("mass"); m = maus(); m.klick(7.115, 4.116); m.klick(10.876, 4.116); m.rechts(9, 5); m.hin(9, 3.9); ruhe(80); m.klick(9, 3.9); m.rechts(9, 5); werkzeuge.beenden()`);
  pruefe("Maßkette 3,76 m", await fc(`l = elemente("mass"); r = len(l) == 1 and len(l[0]["punkte"]) == 2`), await fc(`r = elemente("mass")`));
  await fc(`waehle(next(e["id"] for e in elemente("gegenstand") if e["art"] == "wc")); befehl("TGA_MassWand")`); await warte(400); await fc(`Gui.Selection.clearSelection(); ruhe(150)`);
  pruefe("Maß zur Wand gesetzt", (await fc(`r = len(elemente("mass"))`)) > 1); await bild("zei-masse", { ausschnitt: "zeichnung" });
}
