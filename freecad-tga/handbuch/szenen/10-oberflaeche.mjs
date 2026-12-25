// Kapitel 3: Oberfläche, Leisten, Eigenschaften-Fenster, Ansicht, Geschosse
import { bild, fc, projekt, pruefe, warte } from "../helfer.mjs";

export default async function () {
  await fc(`aufraeumen()
for n in list(App.listDocuments()): App.closeDocument(n)
ruhe(300)`);
  await bild("ui-einstieg", { wo: "tafel._tafel", ausschnitt: [0, 0, 501, 160] });
  await fc(`druecke("Beispielhaus öffnen", tafel._tafel)`); await warte(1500);
  pruefe("Beispielhaus offen", await fc(`r = len(elemente()) > 140`));
  await fc(`wuerfel(True); tafel._tafel.reiter.setCurrentIndex(0); Gui.runCommand("TGA_Plan"); e = next(e for e in elemente("leitung", s().geschoss) if e["medium"] == "sw"); Gui.Selection.addSelection(s().nachId[e["id"]]); ruhe(300)`); await warte(900); await fc(`zeig(-2, -2, 13, 11); ruhe(400)`);
  await bild("ui-ueberblick", { marken: [`knopf("TGA_Neu")`, "[285, 39]", `knopf("TGA_Tiefer")`, "[14, 155]", "[14, lage(Gui.getMainWindow().findChildren(QtWidgets.QTabWidget)[0], Gui.getMainWindow())[1] + 400]", "lage_plan(5, 6.2)", `neben("Beispiel: Einfamilienhaus", Gui.getMainWindow())`, "[lage(tafel._tafel.reiter, Gui.getMainWindow())[0] - 2, lage(tafel._tafel.reiter, Gui.getMainWindow())[1] + 12]", "[Gui.getMainWindow().width() - 150, Gui.getMainWindow().height() - 14]"] });
  await fc(`wuerfel(False)`);
  // Eigenschaften ändern: Nennweite an der gewählten Leitung
  await fc(`o = Gui.Selection.getSelection()[0]; o.Nennweite = 70 if hasattr(o.Nennweite, "real") else "70"; App.ActiveDocument.recompute(); ruhe(400)`);
  pruefe("Nennweite im Eigenschaften-Fenster geändert", await fc(`r = json.loads(Gui.Selection.getSelection()[0].Daten)["dn"] == 70`), await fc(`r = [Gui.Selection.getSelection()[0].Daten, s().geschoss]`));
  // Geschosswechsel über Knöpfe
  const vorher = await fc(`r = s().geschoss`);
  await fc(`befehl("TGA_Hoeher") if s().geschoss == "eg" else befehl("TGA_Tiefer")`); await warte(500);
  pruefe("Bild auf / Bild ab wechselt das Geschoss", (await fc(`r = s().geschoss`)) !== vorher);
  await fc(`befehl("TGA_DreiD")`); await warte(900); await bild("ui-3d", { ausschnitt: "zeichnung" }); await fc(`befehl("TGA_Plan")`); await warte(300);
  await fc(`tafel._tafel.reiter.setCurrentIndex(4); ruhe(200)`); await bild("ui-geschosse", { wo: "tafel._tafel", marken: [`finde("Darüber anlegen", None, tafel._tafel)`, `finde("Darunter anlegen", None, tafel._tafel)`, `finde("Löschen", None, tafel._tafel)`, `finde("Planung in andere Geschosse übertragen …", None, tafel._tafel)`] });
  await fc(`geschoss("og"); druecke("Darüber anlegen", tafel._tafel)`); await warte(500);
  const offen = await fc(`d = QtWidgets.QApplication.activeModalWidget(); r = d.windowTitle() if d else ""`);
  if (offen) { await fc(`fenster().findChild(QtWidgets.QLineEdit).setText("2. Obergeschoss")`); await bild("ui-geschoss-neu"); await fc(`f = fenster(); QtCore.QTimer.singleShot(0, f.accept)`); await warte(500);
    await bild("ui-geschoss-waende"); await fc(`f = fenster(); QtCore.QTimer.singleShot(0, f.button(QtWidgets.QMessageBox.StandardButton.Yes).click)`); await warte(600); }
  pruefe("Geschoss darüber angelegt", (await fc(`r = len(s().projekt["geschosse"])`)) === 3, offen);
  // Geschoss übertragen
  await fc(`geschoss("og"); befehl("TGA_Uebertragen")`); await warte(500); await fc(`finde("2. Obergeschoss").setChecked(True)`); await bild("ui-uebertragen");
  await fc(`f = fenster(); QtCore.QTimer.singleShot(0, f.accept)`); await warte(900);
  pruefe("Geschoss übertragen", await fc(`g = sorted(s().projekt["geschosse"], key=lambda g: g["z"]); n = lambda i: len([e for e in elemente("gegenstand") if e["geschoss"] == i]); r = n(g[1]["id"]) == n(g[2]["id"]) > 0`));
}
