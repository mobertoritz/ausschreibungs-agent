// Eigenschaften beim Anklicken, Heizkörpertypen, eigenes Bauteil. Nimmt das Beispielhaus.
import { bild, fc, projekt, pruefe, warte } from "../helfer.mjs";

export default async function () {
  await projekt(); await fc(`geschoss("eg"); hk = next(e for e in elemente("gegenstand", "eg") if e["art"] == "heizkoerper"); waehle(hk["id"])
from tga import eigenschaften; F = eigenschaften._fenster; ruhe(500)`);
  pruefe("Heizkörper zeigt Typ und Größe", await fc(`r = "werte.typ" in F.form.felder and "breite" in F.form.felder`));
  await bild("kat-eigenschaften", { wo: "F" });
  await fc(`s().kern_aendern("Typ", "eigenschaften", "setzen", [hk["id"]], "werte.typ", "33"); ruhe(300)`);
  pruefe("Typ 33 steht im Titel", await fc(`r = "Typ 33" in F.unter.text()`), await fc(`r = F.unter.text()`));
  await fc(`tafel._tafel.reiter.setCurrentIndex(1); QtCore.QTimer.singleShot(0, lambda: eigenschaften.anlegen(tafel._tafel))`); await warte(900);
  await fc(`d = fenster(); d.f_name.setText("Enthärtungsanlage"); d.resize(600, 680)
for q in ("-20", "20"): d._zeile({"medium": "twk", "dn": 25, "seite": "hinten", "hoehe": 0.5, "lage": 0}); d.zeilen[-1][4].setText(q); d.zeilen[-1][4].editingFinished.emit()
ruhe(300)`);
  await bild("kat-bauteil", { wo: "d" });
  await fc(`QtCore.QTimer.singleShot(0, d.speichern)`); await warte(900);
  pruefe("eigenes Bauteil hängt am Zeiger", await fc(`r = werkzeuge.aktiv is not None and werkzeuge.aktiv.e.get("typName") == "Enthärtungsanlage"`));
  await fc(`werkzeuge.beenden(); tafel._tafel.reiter.setCurrentIndex(0); App.ParamGet(eigenschaften.MERKEN).RemString("Bauteile")`);
}
