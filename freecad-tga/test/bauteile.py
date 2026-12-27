"""Läuft in FreeCAD mit Oberfläche: Teile anklicken, Fenster „Eigenschaften“, eigene Typen und Bauteile, Speichern und Fehlerfälle."""
import json, os, sys, tempfile, traceback
sys.path[:0] = [os.environ["TGA_ORDNER"], os.path.join(os.environ["TGA_ORDNER"], "test")]
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtWidgets
LOG = open("/tmp/tga-bauteile.txt", "w", buffering=1)
fehler = 0


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def ruhe(ms=120):
    l = QtCore.QEventLoop(); QtCore.QTimer.singleShot(ms, l.quit); l.exec()


def foto(name, w=None):
    ruhe(300); os.makedirs("/tmp/tga-bilder", exist_ok=True); (w or Gui.getMainWindow()).grab().save(f"/tmp/tga-bilder/{name}.png")


def los():
    try:
        merken = App.ParamGet("User parameter:BaseApp/Preferences/Mod/TGA"); merken.RemString("Bauteile")
        Gui.activateWorkbench("TGA"); ruhe(400)
        from maus import Maus
        from tga import ansicht, eigenschaften, kern, start, tafel, werkzeuge
        F, t = eigenschaften._fenster, tafel._tafel
        pruefe("ohne Projekt steht da, was zu tun ist", F.isVisible() and F.titel.text() == "Kein Projekt offen" and not F.rolle.isVisible(), F.titel.text())
        eigenschaften.QMessageBox.question = lambda *x: QtWidgets.QMessageBox.StandardButton.Yes
        Gui.runCommand("TGA_Beispiel"); ruhe(900); s = start.aktuell(); M = Maus(s)
        el = lambda i: next((e for e in s.projekt["elemente"] if e["id"] == i), None)
        feld = lambda k: F.form.felder[k][1]

        def setze(k, wert, form=None):
            w = (form or F.form).felder[k][1]
            if isinstance(w, QtWidgets.QComboBox) and not isinstance(wert, str) or isinstance(w, QtWidgets.QComboBox) and w.findText(wert) >= 0:
                i = w.findText(wert) if isinstance(wert, str) else next(i for i in range(w.count()) if json.loads(w.itemData(i)) == wert); w.setCurrentIndex(i); w.activated.emit(i)
            else:
                e = w.lineEdit() if isinstance(w, QtWidgets.QComboBox) else w
                e.setText(wert); e.editingFinished.emit()
            ruhe(250)

        def dialog(tun):
            """tun(Dialog) läuft, sobald das nächste Fenster offen ist"""
            def jetzt():
                d = QtWidgets.QApplication.activeModalWidget()
                if not d:
                    return QtCore.QTimer.singleShot(50, jetzt)
                try:
                    tun(d)
                except Exception:
                    traceback.print_exc(file=LOG); pruefe("Fenster", False)
                if QtWidgets.QApplication.activeModalWidget() is d:
                    d.reject()
            QtCore.QTimer.singleShot(150, jetzt)
        kind = lambda d, art, n: d.findChild(art, n)
        ok = lambda d: d.knoepfe.button(QtWidgets.QDialogButtonBox.StandardButton.Ok).click()

        # Leerer Zustand und erster Klick
        pruefe("Projekt offen, nichts gewählt: Hinweis zum Anklicken", F.titel.text() == "Nichts ausgewählt" and "anklicken" in F.unter.text(), F.titel.text()); foto("bauteile-1-leer")
        hk = next(e for e in s.projekt["elemente"] if e["typ"] == "gegenstand" and e["art"] == "heizkoerper" and e["geschoss"] == s.geschoss); i = hk["id"]
        g = kern.ruf("bauteile", "groesseVon", hk); ecke = s.nachId[i].Shape.BoundBox; m0 = (ecke.Center.x / 1000, ecke.Center.y / 1000)
        M.klick(*m0); ruhe(300)
        pruefe("Heizkörper mit der Maus angeklickt: Eigenschaften stehen da", F.ids == [i] and "eizkörper" in F.titel.text(), (F.ids, i, F.titel.text()))
        if F.ids != [i]:
            Gui.Selection.clearSelection(); Gui.Selection.addSelection(s.nachId[i]); ruhe(300)
        print("        Felder:", [(k, f["name"], f["wert"]) for k, (f, _) in F.form.felder.items()], file=LOG)
        foto("bauteile-2-heizkoerper")
        # Typ und Größe
        breit = lambda: s.nachId[i].Shape.BoundBox
        def form2(): return json.dumps(s.planbild[i])
        b0, p0, n = breit(), form2(), s.doc.UndoCount
        setze("werte.typ", kern.ruf("bauteile", "plattenName", "33"))
        pruefe("Typ 33 gewählt, ein Schritt", el(i)["werte"].get("typ") == "33" and s.doc.UndoCount == n + 1, (el(i), s.doc.UndoCount - n))
        setze("breite", "1400"); pruefe("Baulänge 1400 mm", abs(el(i)["breite"] - 1.4) < 1e-6, el(i))
        setze("werte.hoehe", "500"); pruefe("Bauhöhe 500 mm", abs(kern.ruf("bauteile", "groesseVon", el(i))["hoehe"] - 0.5) < 1e-6, el(i))
        pruefe("Zeichnung im Grundriss hat sich geändert", form2() != p0); foto("bauteile-3-typ33")
        e = kern.ruf("bauteile", "normleistung", el(i)); pruefe("Leistung passt zum Typ und hat eine Quelle", e["watt"] > 1000 and e["quelle"], e)
        # Fehler
        for k, w in (("breite", "abc"), ("breite", "-5"), ("breite", "99999")):
            vor = json.dumps(el(i)); setze(k, w); pruefe(f"Falsche Eingabe {w}: Meldung, Wert bleibt", F.meldung.isVisible() and json.dumps(el(i)) == vor and w not in (feld("breite").lineEdit().text() if isinstance(feld("breite"), QtWidgets.QComboBox) else feld("breite").text()), (F.meldung.text(), el(i)))
            print("        Meldung:", F.meldung.text(), file=LOG)
        foto("bauteile-4-fehler")
        Gui.runCommand("Std_Undo"); ruhe(300); pruefe("Rückgängig: Höhe zurück, Feld auch", abs(kern.ruf("bauteile", "groesseVon", el(i))["hoehe"] - g["hoehe"]) < 1e-6, el(i)); Gui.runCommand("Std_Redo"); ruhe(300)
        # Eigene Angabe
        def angabe(d):
            ok(d); pruefe("leere Eigenschaft wird erklärt", d.fehler.isVisible(), d.fehler.text()); d.name.setText("Farbe"); d.wert.setText("RAL 9016"); foto("bauteile-5-angabe", d); ok(d)
        dialog(angabe); F.b_merkmal.click(); ruhe(300)
        pruefe("eigene Eigenschaft steht am Heizkörper und im Fenster", el(i).get("merkmale") == [{"name": "Farbe", "wert": "RAL 9016"}] and "merkmal:Farbe" in F.form.felder, el(i).get("merkmale"))
        # Eigener Typ
        def typname(d):
            ok(d); pruefe("Typ ohne Namen wird erklärt", d.fehler.isVisible(), d.fehler.text()); d.name.setText("Büro 33"); foto("bauteile-6-typname", d); ok(d)
        dialog(typname); F.b_typ_neu.click(); ruhe(400)
        T = lambda: s.projekt["einstellungen"].get("bauteile") or []
        pruefe("eigener Typ angelegt und zugewiesen", len(T()) == 1 and el(i).get("bauteil") == T()[0]["id"] and F.f_typ.currentText() == "Büro 33", (T(), F.f_typ.currentText())); foto("bauteile-7-eigener-typ")
        # Zweiten Heizkörper auf den Typ stellen
        j = next(e["id"] for e in s.projekt["elemente"] if e["typ"] == "gegenstand" and e["art"] == "heizkoerper" and e["id"] != i and e["geschoss"] == s.geschoss)
        waehle = lambda *x: (Gui.Selection.clearSelection(), [Gui.Selection.addSelection(s.nachId[y]) for y in x], ruhe(300))
        waehle(j); k = F.f_typ.findText("Büro 33"); F.f_typ.setCurrentIndex(k); F.f_typ.activated.emit(k); ruhe(300)
        pruefe("zweiter Heizkörper nimmt den Typ", el(j).get("bauteil") == T()[0]["id"] and abs(el(j)["breite"] - 1.4) < 1e-6, el(j))
        def bearbeiten(d):
            setze("breite", "1200", d.form); d.f_name.setText("Büro 33 kurz"); foto("bauteile-8-typ-bearbeiten", d); ok(d)
        dialog(bearbeiten); F.b_typ.click(); ruhe(500)
        pruefe("Typ geändert: beide Heizkörper ändern sich mit", all(abs(el(x)["breite"] - 1.2) < 1e-6 for x in (i, j)) and T()[0]["name"] == "Büro 33 kurz", (el(i), el(j), T()))
        # Mehrere zugleich
        setze("breite", "1000"); waehle(i, j)
        pruefe("zwei gewählt: Titel und „verschieden“", "2" in F.titel.text() + F.unter.text() and F.form.felder["breite"][0].get("verschieden"), (F.titel.text(), F.form.felder["breite"][0])); foto("bauteile-9-mehrere")
        setze("breite", "800"); pruefe("beide auf 800 mm", all(abs(el(x)["breite"] - 0.8) < 1e-6 for x in (i, j)), (el(i)["breite"], el(j)["breite"]))
        # Rohr, Raum, Wand
        r = next(e for e in s.projekt["elemente"] if e["typ"] == "leitung" and e["medium"] == "hvl" or e["typ"] == "leitung")
        waehle(r["id"]); print("        Rohr:", F.titel.text(), [(k, f["name"], f["wert"]) for k, (f, _) in F.form.felder.items()], file=LOG); foto("bauteile-10-rohr")
        dialog(lambda d: (d.name.setText("Hersteller"), d.wert.setText("Muster"), ok(d))); F.b_merkmal.click(); ruhe(300)
        pruefe("Rohr trägt eigene Angaben", el(r["id"]).get("merkmale") == [{"name": "Hersteller", "wert": "Muster"}], el(r["id"]))
        for art in ("raum", "wand", "oeffnung"):
            x = next((e for e in s.projekt["elemente"] if e["typ"] == art and e["geschoss"] == s.geschoss), None)
            if x:
                waehle(x["id"]); pruefe(f"{art}: Felder da", len(F.form.felder) > 1, F.titel.text())
        # Katalog
        t.reiter.setCurrentIndex(1); ruhe(200); L = t.liste
        zu_sehen = lambda: [L.item(k).text() for k in range(L.count()) if not L.item(k).isHidden()]
        pruefe("eigener Typ vorn, dann das Häufige", zu_sehen()[:2] == ["Büro 33 kurz", "WC"], zu_sehen()[:4]); foto("bauteile-11-katalog")
        for wort, soll in (("therme", "Wärmeerzeuger"), ("kessel", "Wärmeerzeuger"), ("büro", "Büro 33 kurz")):
            t.suche.setText(wort); pruefe(f"Suche „{wort}“", any(soll in x for x in zu_sehen()), zu_sehen())
        t.suche.setText("xyz"); ruhe(); pruefe("nichts gefunden: Satz statt leerer Fläche", t.leer.isVisible() and not L.isVisible()); foto("bauteile-12-nichts"); t.suche.setText("")
        kachel = lambda name: next(L.item(k) for k in range(L.count()) if L.item(k).text() == name)
        L.itemClicked.emit(kachel("WC")); ruhe(); L.itemClicked.emit(kachel("Waschtisch")); ruhe(200)
        pruefe("Kachel bleibt beim Wechseln markiert", L.currentItem() is not None and L.currentItem().text() == "Waschtisch" and L.currentItem().isSelected(), L.currentItem() and L.currentItem().text())
        werkzeuge.beenden(); ruhe()
        # Heizkörper vor dem Setzen einstellen
        L.itemClicked.emit(next(L.item(k) for k in range(L.count()) if L.item(k).data(256) == "heizkoerper" and not L.item(k).data(257))); ruhe(300)
        pruefe("beim Setzen gelten die Felder für den nächsten", "setzt" in F.unter.text() and "werte.typ" in F.form.felder, F.unter.text())
        setze("werte.typ", kern.ruf("bauteile", "plattenName", "11")); setze("breite", "600"); foto("bauteile-13-setzen")
        raum = next(e for e in s.projekt["elemente"] if e["typ"] == "raum" and e["geschoss"] == s.geschoss); p = kern.ruf("modell", "schwerpunkt", raum["punkte"]) if "punkte" in raum else m0
        z = len(s.projekt["elemente"]); M.klick(*p[:2]); ruhe(300); neu = s.projekt["elemente"][-1]
        pruefe("gesetzt mit Typ 11, 600 mm", len(s.projekt["elemente"]) == z + 1 and neu["werte"].get("typ") == "11" and abs(neu["breite"] - 0.6) < 1e-6, neu)
        werkzeuge.beenden(); ruhe(200)
        # Eigenes Bauteil
        def bauteil(d):
            foto("bauteile-14-neu-leer", d)
            ok(d); pruefe("Bauteil ohne Namen wird erklärt", d.fehler.isVisible() and d.isVisible(), d.fehler.text()); d.f_name.setText("Enthärtungsanlage")
            print("        Bauteilfelder:", [(k, f["name"], f["wert"]) for k, (f, _) in d.form.felder.items()], file=LOG)
            a = d.findChild(QtWidgets.QPushButton, "anschluss_neu"); a.click(); a.click(); ruhe(200)
            d.zeilen[1][4].setText("20"); d.zeilen[1][4].editingFinished.emit(); d.zeilen[0][4].setText("-20"); d.zeilen[0][4].editingFinished.emit()
            d.zeilen[0][1].setText("x"); d.zeilen[0][1].editingFinished.emit(); pruefe("Buchstabe in der Nennweite wird erklärt", d.fehler.isVisible(), d.fehler.text()); d.zeilen[0][1].setText("20"); d.zeilen[0][1].editingFinished.emit(); ruhe(200)
            foto("bauteile-15-neu", d); ok(d)
        dialog(bauteil); t.findChild(QtWidgets.QPushButton, "bauteil_neu").click(); ruhe(400)
        a = werkzeuge.aktiv; pruefe("neues Bauteil hängt an der Maus", a and a.opt.get("art") == "eigenes" and a.e.get("typName") == "Enthärtungsanlage", a and a.e)
        M.klick(p[0] + 0.9, p[1]); ruhe(300); werkzeuge.beenden(); neu = s.projekt["elemente"][-1]; x = neu["id"]
        an = kern.ruf("modell", "anschluesse", neu, s.projekt["massstab"]); pruefe("gesetzt, mit zwei Anschlüssen", neu["art"] == "eigenes" and len(an) == 2, (neu, an))
        waehle(x); foto("bauteile-16-eigenes")
        # 3D
        ansicht.ansicht_wechseln(s, True); ruhe(500); pruefe("Bauteil hat einen Körper in 3D", s.nachId[x].Shape.Volume > 0 and abs(s.nachId[x].Shape.BoundBox.ZLength - 800) < 60, s.nachId[x].Shape.BoundBox)
        Gui.Selection.clearSelection(); foto("bauteile-17-3d"); ansicht.ansicht_wechseln(s, False); ruhe(300)
        # Ausgaben
        ml = json.dumps(kern.ruf("material", "materialliste", s.projekt), ensure_ascii=False); pruefe("Materialliste nennt Bauteil und Heizkörper mit Maß", "Enthärtungsanlage" in ml and "Typ 33" in ml, ml[-900:])
        # Speichern und neu laden
        vor = {k: el(k) for k in (i, j, x, r["id"])}; typen = T(); pfad = os.path.join(tempfile.mkdtemp(), "bauteile.FCStd")
        s.doc.saveAs(pfad); App.closeDocument(s.doc.Name); ruhe(500); pruefe("nach dem Schließen: kein Projekt", F.titel.text() == "Kein Projekt offen", F.titel.text())
        App.openDocument(pfad); ruhe(900); s = start.aktuell()
        pruefe("neu geladen: Teile und Typen unverändert", all(el(k) == v for k, v in vor.items()) and T() == typen, ([(el(k), v) for k, v in vor.items() if el(k) != v], T()))
        waehle(i); pruefe("Eigenschaften nach dem Laden", "merkmal:Farbe" in F.form.felder and F.form.felder["werte.typ"][0]["wert"] == "33", F.form.felder.keys()); foto("bauteile-18-geladen")
        # Typ löschen
        waehle(x); F.b_typ_weg.click(); ruhe(300); pruefe("Typ gelöscht, Teil bleibt mit Namen und Maßen", len(T()) == len(typen) - 1 and el(x) and not el(x).get("bauteil") and len(kern.ruf("modell", "anschluesse", el(x), s.projekt["massstab"])) == 2, el(x))
        # anderes Projekt kennt den gemerkten Typ
        App.closeDocument(s.doc.Name); ruhe(300); s = start.neues_projekt(None, "Zweites"); ruhe(500); t.reiter.setCurrentIndex(1)
        pruefe("neues Projekt bietet den gemerkten Typ an, den gelöschten nicht", "Büro 33 kurz" in zu_sehen() and "Enthärtungsanlage" not in zu_sehen(), zu_sehen()[:4])
        L.itemClicked.emit(kachel("Büro 33 kurz")); ruhe(300); pruefe("Klick darauf holt ihn ins Projekt", werkzeuge.aktiv and werkzeuge.aktiv.e.get("typName") == "Büro 33 kurz" and len(T()) == 1, T()); werkzeuge.beenden()
        merken.SetString("Bauteile", "{kaputt"); pruefe("kaputte Merkdaten stören nicht", eigenschaften.gemerkte() == []); merken.RemString("Bauteile")
    except Exception:
        traceback.print_exc(file=LOG); pruefe("Ablauf", False)
    print("FERTIG" if not fehler else f"{fehler} FEHLER", file=LOG); LOG.flush(); os._exit(1 if fehler else 0)


QtCore.QTimer.singleShot(1500, los)
