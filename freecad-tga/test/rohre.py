"""Läuft in FreeCAD mit Oberfläche: Reiter „Rohre“, Fenster „Darstellungsstile“, Rohrarten beim Zeichnen, Speichern und Fehlerfälle."""
import json, os, sys, tempfile, traceback
sys.path.insert(0, os.environ["TGA_ORDNER"])
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtWidgets
LOG = open("/tmp/tga-rohre.txt", "w", buffering=1)
fehler = 0


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def ruhe(ms=80):
    l = QtCore.QEventLoop(); QtCore.QTimer.singleShot(ms, l.quit); l.exec()


def foto(name, w=None):
    ruhe(250); os.makedirs("/tmp/tga-bilder", exist_ok=True); (w or Gui.getMainWindow()).grab().save(f"/tmp/tga-bilder/{name}.png")


def los():
    try:
        merken = App.ParamGet("User parameter:BaseApp/Preferences/Mod/TGA"); merken.RemString("Rohrstile")
        Gui.activateWorkbench("TGA"); ruhe(300)
        from tga import ansicht, bruecke, kern, rohrtafel, start, tafel, werkzeuge
        t = tafel._tafel; r = t.rohre
        pruefe("ohne Projekt ist der Reiter nicht zu sehen", not t.reiter.isVisible())
        Gui.runCommand("TGA_Beispiel"); ruhe(500); s = start.aktuell()
        el = lambda i: next(e for e in s.projekt["elemente"] if e["id"] == i)
        leitungen = lambda *m: [e for e in s.projekt["elemente"] if e["typ"] == "leitung" and e["medium"] in m and e["geschoss"] == s.geschoss]
        wahl = lambda c, d: (c.setCurrentIndex(c.findData(d)), c.activated.emit(c.currentIndex()), ruhe())
        def waehle(*ids):
            Gui.Selection.clearSelection(); [Gui.Selection.addSelection(s.nachId[i]) for i in ids]; ruhe(150)
        t.reiter.setCurrentWidget(r)
        # Umschalten
        pruefe("am Anfang Einstrich", r.modi["einstrich"].isChecked() and not r.modi["dreid"].isChecked())
        pruefe("ohne Auswahl steht da, was zu tun ist", not r.wahl.isVisible() and "anklicken" in r.was.text(), r.was.text())
        zahl = lambda: sum(len(s.planbild[e["id"]]) for e in leitungen("sw"))
        z0 = zahl(); foto("rohre-einstrich")
        for k in ("mehrstrich", "dreid"):
            r.modi[k].click(); ruhe(200); pruefe(f"{k} zeichnet anders", zahl() > z0 and r.modi[k].isChecked() and not r.modi["einstrich"].isChecked(), zahl()); foto("rohre-" + k)
        Gui.runCommand("Std_Undo"); ruhe(300); pruefe("Rückgängig stellt auch den Schalter zurück", r.modi["mehrstrich"].isChecked())
        # Auswahl
        a, b = leitungen("sw")[0], leitungen("twk")[0]
        wand = next(e for e in s.projekt["elemente"] if e["typ"] == "wand")
        waehle(wand["id"]); pruefe("Wand gewählt: keine Leitung", not r.wahl.isVisible() and "keine Leitung" in r.was.text(), r.was.text())
        waehle(a["id"], b["id"]); pruefe("zwei Gewerke: Rohrart gesperrt, Stil geht", not r.w_art.isEnabled() and r.w_stil.isEnabled() and "Gewerk" in r.was.text(), r.was.text())
        waehle(a["id"]); pruefe("eine Leitung gewählt", r.w_art.isEnabled() and r.was.text().startswith("1 Leitung ausgewählt"), r.was.text())
        pruefe("Abwasser bietet kein Kupfer an", r.w_art.findData("kupfer") < 0 and r.w_art.findData("sml") > 0)
        wahl(r.w_art, "sml"); pruefe("Rohrart SML gesetzt", el(a["id"]).get("rohrart") == "sml" and "SML" in s.nachId[a["id"]].Rohrart, el(a["id"]))
        pruefe("Rückmeldung unter der Auswahl", r.meldung.isVisible() and "SML" in r.meldung.text(), r.meldung.text()); foto("rohre-auswahl")
        s.nachId[a["id"]].Rohrart = "Vorgabe"; ruhe(200); pruefe("Eigenschaften-Fenster: zurück auf Vorgabe", "rohrart" not in el(a["id"]))
        # Vorgabe je Gewerk, Maße und Materialliste
        wahl(r.vorgaben["trinkwasser"], "kupfer")
        m = kern.ruf("material", "materialliste", s.projekt)
        pruefe("Trinkwasser Kupfer steht in der Materialliste", all("Kupfer" in x["material"] for x in m["rohre"] if x["medium"] in ("twk", "tww")), m["rohre"])
        d = s.rohre[b["id"]]["r"] * 2000; pruefe("3D-Rohr hat den Außendurchmesser von Kupfer", d in (12, 15, 18, 22, 28, 35, 42, 54), d)
        # Zeichnen-Reiter
        t.reiter.setCurrentIndex(0); t._medium("sw")
        pruefe("Vorgabe steht in der Auswahl", t.f_rohr.currentText().startswith("Vorgabe ("), t.f_rohr.currentText())
        t.f_rohr.setCurrentIndex(t.f_rohr.findData("kg")); t.f_dn.setCurrentText("90")
        pruefe("Nennweite gibt es nicht: Hinweis", "gibt es als" in t.f_mass.text() and "DN 100" in t.f_mass.text(), t.f_mass.text()); foto("rohre-zeichnen")
        pruefe("gezeichnet wird die nächste lieferbare", werkzeuge.rohr(s, "sw") == {"dn": 100, "rohrart": "kg"}, werkzeuge.rohr(s, "sw"))
        t.f_dn.setCurrentText(""); pruefe("Nennweite leer: Hinweis statt Fehler", "Zahl" in t.f_mass.text(), t.f_mass.text())
        t.f_dn.setCurrentText("abc"); pruefe("Nennweite mit Buchstaben: Hinweis", "Zahl" in t.f_mass.text())
        t.f_rohr.setCurrentIndex(0); t.f_dn.setCurrentText("100"); pruefe("echtes Maß steht dabei", "außen 110 mm" in t.f_mass.text(), t.f_mass.text())
        t._medium("twk"); pruefe("Kupfer ist jetzt die Vorgabe beim Zeichnen", "Kupfer" in t.f_rohr.currentText(), t.f_rohr.currentText())
        # Stile
        t.reiter.setCurrentWidget(r)
        F = rohrtafel.Stile(s); F.show(); ruhe(200); foto("stile-mitgeliefert", F)
        pruefe("mitgelieferter Stil: Name fest, nichts zurückzusetzen", not F.f_name.isEnabled() and F.k_weg.text() == "Zurücksetzen" and not F.k_weg.isEnabled())
        F.k_neu.click(); eigen = F.akt
        pruefe("neuer Stil angelegt", F.f_name.text() == "Neuer Stil" and F.f_name.isEnabled())
        for name, was in (("", "Namen geben"), (F.stile["rohr:kupfer"]["name"].upper(), "gibt es schon")):
            F.f_name.setText(name); F.f_name.textEdited.emit(name); F.waehlen("rohr:ht"); F.speichern()
            pruefe(f"Name „{name}“: Fenster bleibt offen und zeigt den Stil", F.isVisible() and was in F.fehler.text() and F.akt == eigen, F.fehler.text())
        foto("stile-fehler", F)
        F.f_name.setText("Bestand rot"); F.f_name.textEdited.emit("Bestand rot"); pruefe("Hinweis geht beim Ändern weg", not F.fehler.isVisible())
        F._setze("farbe", "#dc2626", True); F.f_linie.setCurrentIndex(F.f_linie.findData("strich")); F.f_staerke.setValue(0.5); F.f_marke.setCurrentIndex(F.f_marke.findData("kurz")); F.f_art.setCurrentIndex(F.f_art.findData("einstrich"))
        pruefe("Mehrstrich-Einstellungen sind bei „immer Einstrich“ aus", not F.b_mehr.isEnabled() and F.b_ein.isEnabled())
        F.f_gilt["kupfer"].setChecked(True); foto("stile-eigener", F)
        F.k_kopie.click(); pruefe("Kopie hat eigenen Namen, Kupfer bleibt beim Original", F.f_name.text() == "Kopie von Bestand rot" and F.zu == {"kupfer": eigen}, F.zu)
        F.k_weg.click(); pruefe("Kopie wieder gelöscht", len([x for x in F.stile.values() if x.get("eigen")]) == 1)
        F.waehlen("rohr:ht"); F.f_mitte.setChecked(False); pruefe("angepasster Stil lässt sich zurücksetzen", F.k_weg.isEnabled()); F.k_weg.click(); pruefe("zurückgesetzt", F.f_mitte.isChecked() and not F.k_weg.isEnabled())
        F.waehlen("rohr:ht"); F.f_fuellung.setCurrentIndex(F.f_fuellung.findData("eigen")); pruefe("eigene Füllfarbe", F.stile["rohr:ht"]["fuellung"].startswith("#") and F.f_fuellfarbe.isVisible()); F.f_fuellung.setCurrentIndex(F.f_fuellung.findData("medium"))
        n = s.nr; F.speichern(); ruhe(200)
        pruefe("gespeichert in einem Schritt", not F.isVisible() and s.nr == n + 1, s.nr - n)
        teile = s.planbild[leitungen("twk")[0]["id"]]; pruefe("Kupferleitungen sind rot gestrichelt", teile[0].get("farbe") == "#dc2626" and teile[0].get("linie") == "strich", teile[0]); foto("rohre-eigener-stil")
        waehle(a["id"]); wahl(r.w_stil, eigen); pruefe("Stil an einer einzelnen Leitung", el(a["id"]).get("stil") == eigen)
        F = rohrtafel.Stile(s); F.show(); F.waehlen(eigen); F.f_name.setText("X"); F.f_name.textEdited.emit("X"); n = s.nr; F.reject(); pruefe("Abbrechen ändert nichts", s.nr == n)
        # Speichern, schließen, öffnen
        datei = os.path.join(tempfile.mkdtemp(), "Rohre.FCStd"); vorher = json.dumps(s.projekt, sort_keys=True)
        s.doc.saveAs(datei); App.closeDocument(s.doc.Name); ruhe(200); App.openDocument(datei); ruhe(600); s = start.aktuell()
        pruefe("nach dem Öffnen ist alles gleich", json.dumps(s.projekt, sort_keys=True) == vorher)
        pruefe("Reiter zeigt den gespeicherten Stand", r.modi["mehrstrich"].isChecked() and r.vorgaben["trinkwasser"].currentData() == "kupfer")
        # Löschen eines benutzten Stils
        F = rohrtafel.Stile(s); F.show(); F.waehlen(eigen); gefragt = []; alt = QtWidgets.QMessageBox.question
        QtWidgets.QMessageBox.question = lambda *x: gefragt.append(x[2]) or QtWidgets.QMessageBox.StandardButton.No
        F.k_weg.click(); pruefe("benutzter Stil: Nachfrage, Nein behält ihn", len(gefragt) == 1 and "1 Leitung" in gefragt[0] and eigen in F.stile, gefragt)
        QtWidgets.QMessageBox.question = lambda *x: QtWidgets.QMessageBox.StandardButton.Yes
        F.k_weg.click(); F.merken.setChecked(False); F.speichern(); ruhe(200); QtWidgets.QMessageBox.question = alt
        pruefe("gelöscht, Leitung fällt auf ihre Rohrart zurück", "stil" not in el(a["id"]) and not any(x.get("eigen") for x in kern.ruf("rohre", "stile", s.projekt)))
        # 3D
        r.farbe3d.setCurrentIndex(1); r.farbe3d.activated.emit(1); ruhe(200)
        v = s.nachId[leitungen("twk")[0]["id"]].ViewObject; pruefe("3D-Farbe nach Rohrart", abs(v.ShapeColor[0] - 0xd0 / 255) < 0.01, v.ShapeColor)
        Gui.Selection.clearSelection(); ansicht.ansicht_wechseln(s, True); foto("rohre-3d-rohrart"); ansicht.ansicht_wechseln(s, False)
        # Eigenschaften-Fenster: eine Änderung ist ein Schritt, Zeichnung und Anzeige bleiben gleich
        wc = next(e["id"] for e in s.projekt["elemente"] if e["typ"] == "gegenstand" and e["art"] == "wc"); o = s.nachId[wc]; waehle(wc); ruhe(300); n = s.doc.UndoCount
        baum = next(x for x in Gui.getMainWindow().findChildren(QtWidgets.QTreeView) if x.objectName() == "propertyEditorData"); m = baum.model()
        def zeile(p=QtCore.QModelIndex()):
            for i in range(m.rowCount(p)):
                a = m.index(i, 0, p); f = m.index(i, 1, p) if str(m.data(a)) == "Einbau" else zeile(a)
                if f: return f
        baum.edit(zeile()); ruhe(200); k = next(w for w in baum.viewport().findChildren(QtWidgets.QComboBox)); i = k.findText("vor der Wand (sichtbar)"); k.setCurrentIndex(i); k.activated.emit(i); ruhe(400)
        stand = lambda: (o.Einbau, el(wc).get("einbauWahl"), el(wc)["einbau"])
        neu = ("vor der Wand (sichtbar)", "putz", "putz"); pruefe("Einbau im Eigenschaften-Fenster ändern ist ein Schritt", stand() == neu and s.doc.UndoCount == n + 1, (stand(), s.doc.UndoNames[:3]))
        Gui.runCommand("Std_Undo"); ruhe(300); pruefe("Rückgängig: Zeichnung und Eigenschaft gehen zusammen zurück", stand() == ("automatisch", None, "vorwand"), stand())
        Gui.runCommand("Std_Redo"); ruhe(300); pruefe("Wiederholen ebenso", stand() == neu, stand())
        # neues Projekt kennt den gemerkten Stil
        App.closeDocument(s.doc.Name); ruhe(200); s = start.neues_projekt(None, "Zweites"); ruhe(300)
        pruefe("neues Projekt kennt den gemerkten Stil", any(x["name"] == "Bestand rot" for x in kern.ruf("rohre", "stile", s.projekt)))
        merken.SetString("Rohrstile", "{kaputt"); App.closeDocument(s.doc.Name); ruhe(200); s = start.neues_projekt(None, "Drittes"); pruefe("kaputte Merkdaten stören nicht", s and not s.projekt["elemente"]); merken.RemString("Rohrstile")
    except Exception:
        traceback.print_exc(file=LOG); pruefe("Ablauf", False)
    print("FERTIG" if not fehler else f"{fehler} FEHLER", file=LOG); LOG.flush(); os._exit(1 if fehler else 0)


QtCore.QTimer.singleShot(1500, los)
