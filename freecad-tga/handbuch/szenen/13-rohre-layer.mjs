// Kapitel Rohrarten und Darstellung, Layer. Braucht 01-beispiel (bsp-berechnet).
import { bild, fc, projekt, pruefe, warte } from "../helfer.mjs";

export default async function () {
  await projekt("bsp-berechnet");
  await fc(`geschoss("eg"); tafel._tafel.reiter.setCurrentIndex(2); zeig(4.4, 0, 8.8, 4.4); waehle(next(e["id"] for e in elemente("leitung", s().geschoss) if e["medium"] == "hvl")); ruhe(200)`);
  await bild("roh-tafel", { wo: "tafel._tafel" });
  await fc(`Gui.Selection.clearSelection()`);
  for (const [knopf, name] of [["Einstrich", "roh-einstrich"], ["Mehrstrich", "roh-mehrstrich"], ["3D-Rohr", "roh-3d"]]) { await fc(`druecke("${knopf}", tafel._tafel)`); await warte(700); await bild(name, { ausschnitt: "zeichnung" }); }
  pruefe("Darstellung 3D-Rohr aktiv", await fc(`r = finde("3D-Rohr", None, tafel._tafel).isChecked()`)); await fc(`druecke("Einstrich", tafel._tafel)`); await warte(400);
  await fc(`druecke("Darstellungsstile …", tafel._tafel)`); await warte(700); await bild("roh-stile"); await fc(`fenster().reject()`); await warte(300);
  // Layer
  await fc(`tafel._tafel.reiter.setCurrentIndex(3); geschoss("eg"); tafel._tafel.layer_waehlen("sw"); ruhe(200)`); await bild("lay-tafel", { wo: "tafel._tafel", marken: [`finde("layer", None, tafel._tafel)`, `finde("reihe_ganz_vor", None, tafel._tafel)`, `finde("reihe_standard", None, tafel._tafel)`] });
  await fc(`zeig(6.8, 4.0, 11.2, 6.6); ruhe(200)`); await bild("lay-vorher", { ausschnitt: "zeichnung" }); await fc(`druecke("reihe_ganz_zurueck", tafel._tafel)`); await warte(600); await bild("lay-nachher", { ausschnitt: "zeichnung" });
  pruefe("Schmutzwasser liegt hinten", (await fc(`r = tafel._tafel.l_reihe.text()`)).includes("liegt unter"), await fc(`r = tafel._tafel.l_reihe.text()`));
  await fc(`druecke("reihe_standard", tafel._tafel)`); await warte(300);
  // Einfärben nach
  const wahl = await fc(`c = next(c for c in tafel._tafel.findChildren(QtWidgets.QComboBox) if c.isVisible() and "Medium (normal)" in [c.itemText(i) for i in range(c.count())]); r = [c.itemText(i) for i in range(c.count())]`); console.log("  Einfärben: " + wahl);
  await fc(`i = next(i for i in range(c.count()) if "Nennweite" in c.itemText(i)); c.setCurrentIndex(i); c.activated.emit(i); zeig(-0.8, -0.8, 13.6, 10.3); ruhe(600)`); await bild("lay-einfaerben", { ausschnitt: "arbeit" }); await fc(`c.setCurrentIndex(0); c.activated.emit(0)`);
}
