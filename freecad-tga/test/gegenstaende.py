"""Läuft in FreeCAD mit Oberfläche: setzt jeden Entwässerungsgegenstand wie ein Nutzer (Liste anklicken, in die Zeichnung
klicken), schließt ihn mit einer gezeichneten Leitung an, prüft Berechnung, Schema, 3D, Speichern und Öffnen.
Mit TGA_BLEIBEN=1 bleibt FreeCAD danach offen, die Adressen der Fenster stehen in /tmp/tga-adressen.txt."""
import json, os, sys, traceback
sys.path[:0] = [os.environ["TGA_ORDNER"], os.environ["TGA_ORDNER"] + "/test"]
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtGui, QtWidgets
from PySide6.QtCore import Qt
from maus import Maus, ruhe
LOG = open("/tmp/tga-gegenstaende.txt", "w", buffering=1)
fehler = 0


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def foto(name):
    ruhe(400); os.makedirs("/tmp/tga-bilder", exist_ok=True); Gui.getMainWindow().grab().save(f"/tmp/tga-bilder/{name}.png")


def los():
    try:
        Gui.activateWorkbench("TGA"); ruhe(300)
        from tga import bruecke, kern, start, tafel, werkzeuge
        katalog = kern.katalog()
        wand = lambda i, a, b: {"id": i, "a": a, "b": b, "dicke": 0.3}
        p = kern.ruf("modell", "neuesProjekt", "Alle Entwässerungsgegenstände")
        g = {"name": "Erdgeschoss", "z": 0, "hoehe": 2.75, "oeffnungen": [], "raeume": [], "waende": [wand("w1", [0, 24], [50, 24]), wand("w2", [0, 15], [48, 15])]}
        p, _ = kern.aendern(p, "modell", "geschossUebernehmen", g, {"geschoss": "eg"})
        s = start.neues_projekt(p); ruhe(500)
        t = tafel._tafel; seite = t.suche.parentWidget()
        for reiter in t.findChildren(QtWidgets.QTabWidget):
            for i in range(reiter.count()):
                if reiter.widget(i) is seite or reiter.widget(i).isAncestorOf(seite): reiter.setCurrentIndex(i)
        # ganze Halle ins Bild, damit jeder Klick sichtbar ist
        v = Gui.activeDocument().activeView(); v.viewTop(); ruhe(200)
        kam = v.getCameraNode(); groesse = v.graphicsView().viewport(); kam.height.setValue(max(36, 54 * groesse.height() / groesse.width()) * 1000); kam.position.setValue(25000, 8000, kam.position.getValue()[2]); ruhe(300)
        m = Maus(s); el = lambda art: [e for e in s.projekt["elemente"] if e.get("art") == art]

        def setze(art, x, y):
            """Gegenstand in der Liste suchen, anklicken und in die Zeichnung klicken."""
            t.suche.setText(katalog[art]["name"]); ruhe(20)
            i = next(t.liste.item(i) for i in range(t.liste.count()) if t.liste.item(i).data(Qt.ItemDataRole.UserRole) == art)
            t.liste.scrollToItem(i); ruhe(20); o = QtCore.QPointF(t.liste.visualItemRect(i).center()); w = t.liste.viewport()
            for a, k in ((QtCore.QEvent.Type.MouseButtonPress, Qt.MouseButton.LeftButton), (QtCore.QEvent.Type.MouseButtonRelease, Qt.MouseButton.NoButton)):
                QtWidgets.QApplication.sendEvent(w, QtGui.QMouseEvent(a, o, QtCore.QPointF(w.mapToGlobal(o.toPoint())), Qt.MouseButton.LeftButton, k, Qt.KeyboardModifier.NoModifier))
            n = len(el(art)); m.klick(x, y); m.taste("Escape")
            return el(art)[-1] if len(el(art)) == n + 1 else None

        def anschluss(e, medium="sw", id=None):
            return next(a["p"] for a in kern.anschluesse(s.projekt, "eg") if a["el"] == e["id"] and a["medium"] in (medium, "mw") and (id is None or a.get("anschluss", a.get("id")) == id))

        def leitung(medium, *punkte):
            t._leitung(medium)
            for q in punkte: m.klick(*q)
            m.taste("Return"); m.taste("Escape")

        ablauf = [k for k in katalog.values() if k.get("seite") and any(a["medium"] in ("sw", "mw", "rw") for a in k["anschluesse"])]  # ein Seitenbild haben auch Trinkwassergeräte
        sw = [k["art"] for k in ablauf if not k.get("regen")]; rw = [k["art"] for k in ablauf if k.get("regen")]
        # 1. Sammelleitungen und Abläufe
        halb = (len(sw) + 1) // 2; nicht = []
        reihen = [("sw", sw[:halb], 23.7, 20.5), ("sw", sw[halb:], 14.7, 11.5), ("rw", rw, 4, 2)]
        leitung("sw", (1, 20.5), (49, 20.5), (49, 8), (1, 8)); leitung("sw", (1, 11.5), (49, 11.5)); leitung("rw", (1, 2), (49, 2))
        for medium, liste, y, sammel in reihen:
            for i, art in enumerate(liste):
                x = 2 + i * 2.3; mittig = katalog[art].get("mittig")
                e = setze(art, x, y - 1.2 if mittig and medium == "sw" else y)
                if not e: nicht.append(art); continue
                a = anschluss(e, medium); leitung(medium, a[:2], (a[0], sammel))
        pruefe(f"{len(sw) + len(rw)} Abläufe aus der Liste gesetzt", not nicht, nicht)
        # 2. Ziele und Einbauteile auf der Leitung
        setze("kanal", 1, 8); setze("kanal_rw", 49, 2)
        teile = [k["art"] for k in katalog.values() if k.get("einbau") or k.get("schacht")]
        rohr = max(e["punkte"][-1][1] for e in s.projekt["elemente"] if e["typ"] == "leitung" and len(e["punkte"]) == 4)
        for i, art in enumerate(teile):
            e = setze(art, 3 + i * 2.8, 8)
            if not e or abs(e["p"][1] - rohr) > 0.002: nicht.append(art)
        pruefe(f"{len(teile)} Einbauteile und Schächte sitzen auf der Leitung", not nicht, nicht)
        # 3. übrige Ziele: jedes bekommt einen eigenen Ablauf
        ziele = [k["art"] for k in katalog.values() if k.get("ende") and k["art"] not in ("kanal", "kanal_rw")]
        for i, art in enumerate(ziele):
            regen = katalog[art]["ende"] == "regen"; x = 3 + i * 5; e = setze(art, x, -3)
            z = setze("hofablauf" if regen else "bodenablauf", x + 2.2, -3)
            if e and z: leitung("rw" if regen else "sw", anschluss(z, "rw" if regen else "sw")[:2], anschluss(e, "rw" if regen else "sw")[:2])
            else: nicht.append(art)
        # 4. Pumpen: Bodenablauf → Pumpe → Kanal
        pumpen = [k["art"] for k in katalog.values() if k.get("pumpe")]
        for i, art in enumerate(pumpen):
            x = 29 + i * 7; e = setze(art, x, -3); b = setze("bodenablauf", x - 2, -3)
            if not e or not b: nicht.append(art); continue
            leitung("sw", anschluss(b)[:2], anschluss(e, id="sw")[:2]); d = anschluss(e, id="druck")[:2]; leitung("sw", d, (x + 2.5, d[1])); setze("kanal", x + 2.5, d[1])
        pruefe("Ziele und Pumpen gesetzt", not nicht, nicht)
        alle = {k["art"] for k in katalog.values() if k["gruppe"] in ("sanitaer", "entwaesserung", "regen")}
        fehlt = alle - {e.get("art") for e in s.projekt["elemente"]}; pruefe(f"alle {len(alle)} Gegenstände stehen in der Zeichnung", not fehlt, fehlt)
        # Regenflächen wie im Eigenschaften-Fenster eintragen
        def flaeche(q):
            for e in q["elemente"]:
                if katalog.get(e.get("art"), {}).get("regen"): e["werte"] = {**(e.get("werte") or {}), "flaeche": 40}
        s.aendern("Flächen eintragen", flaeche); ruhe(300)
        leer = [e["art"] for e in s.projekt["elemente"] if e["typ"] == "gegenstand" and (s.nachId[e["id"]].Shape.isNull() or not s.nachId[e["id"]].Shape.Solids or not s.nachId[e["id"]].Shape.isValid())]
        pruefe("jeder Gegenstand hat einen gültigen 3D-Körper", not leer, leer)
        # Der 3D-Körper steht dort, wo das Zeichen im Plan ist
        weit = [e["art"] for e in s.projekt["elemente"] if e["typ"] == "gegenstand" and not s.nachId[e["id"]].Shape.BoundBox.isInside(App.Vector(e["p"][0] * 1000, e["p"][1] * 1000, s.nachId[e["id"]].Shape.BoundBox.Center.z)) and s.nachId[e["id"]].Shape.BoundBox.Center.distanceToPoint(App.Vector(e["p"][0] * 1000, e["p"][1] * 1000, s.nachId[e["id"]].Shape.BoundBox.Center.z)) > 700]
        pruefe("3D-Körper stehen an der richtigen Stelle", not weit, weit)
        t.suche.setText(""); t.gruppe.setCurrentIndex(t.gruppe.findText("Sanitär")); foto("gegenstaende-plan"); t.gruppe.setCurrentIndex(t.gruppe.findText("Entwässerung")); foto("gegenstaende-liste")
        n = kern.ruf("modell", "netz", s.projekt, {"medien": ["sw", "mw", "rw"]}); print("Netze:", len(n["netze"]), file=LOG)
        # Speichern und Öffnen
        os.makedirs("/tmp/tga-ausgabe", exist_ok=True); vorher = json.dumps(s.projekt, sort_keys=True); datei = "/tmp/tga-ausgabe/Gegenstaende.FCStd"
        s.doc.saveAs(datei); App.closeDocument(s.doc.Name); ruhe(300); App.openDocument(datei); ruhe(800); s = start.aktuell()
        pruefe("nach Speichern und Öffnen ist alles gleich", json.dumps(s.projekt, sort_keys=True) == vorher)
        json.dump(s.projekt, open("/tmp/tga-ausgabe/gegenstaende.json", "w"), ensure_ascii=False)
        Gui.runCommand("TGA_DreiD"); ruhe(600); foto("gegenstaende-3d")
        # Nahaufnahmen, immer vier Nachbarn einer Reihe
        for i in range(0, len(sw) + len(rw), 4):
            Gui.Selection.clearSelection()
            for a in (sw + rw)[i:i + 4]: Gui.Selection.addSelection(s.nachId[next(e["id"] for e in s.projekt["elemente"] if e.get("art") == a)])
            Gui.SendMsgToActiveView("ViewSelection"); Gui.Selection.clearSelection(); ruhe(150)
            Gui.activeDocument().activeView().saveImage(f"/tmp/tga-bilder/nah-{i // 4:02d}.png", 900, 560, "White")
        Gui.SendMsgToActiveView("ViewFit")
    except Exception:
        traceback.print_exc(file=LOG); pruefe("Ablauf", False)
    print("FERTIG" if not fehler else f"{fehler} FEHLER", file=LOG); LOG.flush()
    if not os.environ.get("TGA_BLEIBEN"): os._exit(1 if fehler else 0)
    QtWidgets.QFileDialog.getSaveFileName = staticmethod(lambda *a, **k: (os.path.join("/tmp/tga-ausgabe", os.path.basename(a[2])), ""))
    with open("/tmp/tga-adressen.txt", "w") as f:
        for i in ("schema", "berechnen"): f.write(f"{i} {bruecke.fenster(i)}\n")

    def bild():
        if os.path.exists("/tmp/tga-foto"): os.remove("/tmp/tga-foto"); Gui.getMainWindow().grab().save("/tmp/tga-foto.png")
    global uhr
    uhr = QtCore.QTimer(Gui.getMainWindow()); uhr.timeout.connect(bild); uhr.start(300)


QtCore.QTimer.singleShot(1500, los)
