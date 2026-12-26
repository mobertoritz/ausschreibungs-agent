"""Läuft in FreeCAD mit Oberfläche: ein ganzer Arbeitstag mit dem Beispielhaus über die echten Knöpfe,
dazu leere Zustände und Fehler. Dialoge werden dabei automatisch beantwortet."""
import json, os, shutil, sys, traceback
sys.path.insert(0, os.environ["TGA_ORDNER"])
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtWidgets
LOG = open("/tmp/tga-durchlauf.txt", "w", buffering=1)
ZIEL = "/tmp/tga-durchlauf/Größe & Übergabe"
fehler = 0


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def ruhe(ms=80):
    l = QtCore.QEventLoop(); QtCore.QTimer.singleShot(ms, l.quit); l.exec()


def foto(name):
    ruhe(300); os.makedirs("/tmp/tga-bilder", exist_ok=True); Gui.getMainWindow().grab().save(f"/tmp/tga-bilder/{name}.png")


def los():
    try:
        shutil.rmtree("/tmp/tga-durchlauf", ignore_errors=True); os.makedirs(ZIEL)
        Gui.activateWorkbench("TGA"); ruhe(300)
        from tga import ansicht, befehle, bruecke, dokument, start, tafel
        hinweise, antwort = [], {"datei": "", "name": ("", False)}
        befehle.QMessageBox = type("M", (), {"warning": staticmethod(lambda w, t, x: hinweise.append(x)), "information": staticmethod(lambda w, t, x: hinweise.append(x))})
        befehle.QFileDialog = type("F", (), {"getSaveFileName": staticmethod(lambda *a: (antwort["datei"], ""))})
        befehle.QInputDialog = type("I", (), {"getText": staticmethod(lambda *a: antwort["name"])})
        plan = {"weg": False}
        def plan_ja(s):
            return None if plan["weg"] else {"geschosse": [g["id"] for g in s.projekt["geschosse"]], "blattart": plan.get("art", "alles"), "format": "auto", "massstab": 50, "plankopf": {"nummer": "TGA-07", "bauherr": "Müller"}}
        echt, befehle.dialoge.plan = befehle.dialoge.plan, plan_ja
        an = lambda n: Gui.Command.get("TGA_" + n).isActive()
        # leer
        foto("leer")
        pruefe("ohne Projekt sind Zeichenbefehle aus, Neu und Beispiel an", not an("PDF") and not an("Beschriften") and an("Neu") and an("Beispiel"))
        pruefe("ohne Projekt zeigt die Tafel nur den Einstieg", tafel._tafel.start.isVisible() and not tafel._tafel.reiter.isVisible())
        Gui.runCommand("TGA_Neu"); pruefe("Neu abgebrochen legt nichts an", not App.listDocuments())
        antwort["name"] = ("Müller, Köln", True); Gui.runCommand("TGA_Neu"); ruhe(300); s = start.aktuell()
        pruefe("neues Projekt mit Umlauten", s and s.projekt["name"] == "Müller, Köln", s and s.projekt["name"])
        foto("neu")
        v = Gui.activeDocument().activeView(); a, b = v.getPoint(0, 0), v.getPoint(*[x - 1 for x in v.getSize()])
        pruefe("leeres Blatt ist hausgroß", 8000 < (b - a).x < 40000, b - a); pruefe("Tafel zeigt jetzt die Werkzeuge", tafel._tafel.reiter.isVisible())
        for b in ("Massketten", "Beschriften"): Gui.runCommand("TGA_" + b)
        pruefe("Maßketten und Beschriften ohne Inhalt machen nichts kaputt", not s.projekt["elemente"] and not hinweise, hinweise)
        antwort["datei"] = ZIEL + "/leer.pdf"; Gui.runCommand("TGA_PDF"); pruefe("leerer Plan als PDF", os.path.getsize(antwort["datei"]) > 500)
        App.closeDocument(s.doc.Name); ruhe(200); pruefe("nach dem Schließen wieder der Einstieg", tafel._tafel.start.isVisible())
        # Beispielhaus
        Gui.runCommand("TGA_Beispiel"); ruhe(500); s = start.aktuell(); n = len(s.projekt["elemente"])
        foto("beispiel-eg"); h = Gui.getMainWindow().findChild(QtWidgets.QTabWidget, "OverlayRight"); pruefe("nichts liegt über dem Plan", not h or not h.isVisible() or h.mask().boundingRect().width() == 1)
        pruefe("Beispielhaus offen", n > 140, n)
        Gui.runCommand("TGA_Hoeher"); ruhe(200); pruefe("Bild auf: Obergeschoss", s.geschoss == "og", s.geschoss); foto("beispiel-og")
        Gui.runCommand("TGA_Hoeher"); pruefe("über dem obersten Geschoss passiert nichts", s.geschoss == "og")
        Gui.runCommand("TGA_Tiefer"); ruhe(200); pruefe("Bild ab: Erdgeschoss", s.geschoss == "eg")
        Gui.runCommand("TGA_DreiD"); ruhe(300); foto("beispiel-3d"); Gui.runCommand("TGA_Plan"); ruhe(300)
        Gui.Selection.clearSelection(); hinweise.clear(); Gui.runCommand("TGA_Drehen")
        pruefe("Drehen ohne Auswahl erklärt, was fehlt", len(hinweise) == 1 and "anklicken" in hinweise[0], hinweise)
        # Ausgabe
        for art in ("dxf", "pdf"):
            antwort["datei"] = ""; Gui.runCommand("TGA_" + art.upper())
            antwort["datei"] = f"{ZIEL}/plan.{art}"; Gui.runCommand("TGA_" + art.upper())
            for datei in ([f"{ZIEL}/plan_{g}.dxf" for g in ("EG", "OG")] if art == "dxf" else [antwort["datei"]]):
                pruefe(f"{os.path.basename(datei)} in Ordner mit Umlauten", os.path.exists(datei) and os.path.getsize(datei) > 20000)
            hinweise.clear(); antwort["datei"] = f"/tmp/gibt-es-nicht/plan.{art}"; Gui.runCommand("TGA_" + art.upper())
            pruefe(f"{art.upper()}: Ordner fehlt, verständlicher Hinweis", len(hinweise) == 1 and "gespeichert" in hinweise[0], hinweise)
        pruefe("Plankopf bleibt im Projekt", s.projekt["plankopf"]["nummer"] == "TGA-07" and s.projekt["plankopf"]["bauherr"] == "Müller", s.projekt["plankopf"])
        antwort["datei"] = f"{ZIEL}/material.xlsx"; Gui.runCommand("TGA_Material")
        import zipfile
        with zipfile.ZipFile(antwort["datei"]) as z: pruefe("Materialliste als Excel", "Schmutzwasser" in z.read("xl/worksheets/sheet1.xml").decode() and "WC" in z.read("xl/worksheets/sheet3.xml").decode() and "Kupferrohr" in z.read("xl/worksheets/sheet4.xml").decode())
        # Maßstab der Zeichnung wechseln: Beschriftung passt sich an, von Hand Verschobenes bleibt je Maßstab stehen
        t = tafel._tafel; texte = lambda: {e["id"]: e for e in s.projekt["elemente"] if e["typ"] == "text"}
        def massstab(m): i = t.massstab.findData(m); t.massstab.setCurrentIndex(i); t.massstab.activated.emit(i); ruhe(200)
        stand50 = json.dumps(sorted(map(json.dumps, texte().values()))); massstab(100); foto("massstab-100")
        pruefe("Zeichnung 1:100 mit kleinerer Schrift", s.projekt["massstab"] == 100 and {e["hoehe"] for e in texte().values() if e.get("bezug")} == {1.8}, {e["hoehe"] for e in texte().values()})
        pruefe("Maßketten für 1:100", {e["hoehe"] for e in s.projekt["elemente"] if e["typ"] == "mass"} == {1.8})
        hand = next(i for i, e in texte().items() if e.get("auto") and e["geschoss"] == "eg")
        s.aendern("Verschieben", lambda p: next(e for e in p["elemente"] if e["id"] == hand).update(p=[3.3, 2.2])); massstab(50); massstab(100)
        pruefe("verschobener Text steht in 1:100 wieder an seinem Platz", texte().get(hand, {}).get("p") == [3.3, 2.2], texte().get(hand))
        # Text im Plan gelöscht: Pläne ergänzen ihn nicht wieder
        bez = texte()[hand]["bezug"]; Gui.Selection.clearSelection(); Gui.Selection.addSelection(s.nachId[hand]); Gui.runCommand("Std_Delete"); ruhe(300)
        pruefe("gelöschte Beschriftung wird am Bauteil gemerkt", hand not in texte() and next(e for e in s.projekt["elemente"] if e["id"] == bez).get("ohneText") is True)
        # Stil und Plan stecken in der FreeCAD-Datei
        from tga import kern
        def stil(p):
            q, st = kern.aendern(p, "stile", "stilSpeichern", {"name": "Baustelle", "massstaebe": [100], "leitung": {"hoehe": 3}})
            q["layouts"] = [{"id": "l1", "name": "EG 1:100", "geschoss": "eg", "massstab": 100, "stil": st["id"], "format": "A3", "ausrichtung": "", "gewerke": None, "ausschnitt": None, "plan": "aus", "masse": ["unten"], "ergaenzen": True, "inhalt": "", "nummer": ""}]
            p.clear(); p.update(q)
        s.aendern("Stil", stil); datei = ZIEL + "/Stile.FCStd"; s.doc.saveCopy(datei); d = App.openDocument(datei); ruhe(600); x = start.aktuell().projekt
        pruefe("Stil und Plan sind nach dem Öffnen noch da", any(q["name"] == "Baustelle" and q["leitung"]["hoehe"] == 3 for q in x["beschriftungsstile"]) and x["layouts"][0]["name"] == "EG 1:100" and x["massstab"] == 100)
        App.closeDocument(d.Name); App.setActiveDocument(s.doc.Name); ruhe(300)
        while s.projekt["massstab"] != 50 or s.projekt.get("layouts") or "Baustelle" in json.dumps(s.projekt.get("beschriftungsstile", "")) or hand not in texte() or texte()[hand].get("lagen") or json.dumps(sorted(map(json.dumps, texte().values()))) != stand50:
            if not s.doc.UndoCount: break
            s.doc.undo(); ruhe(150)
        pruefe("alles rückgängig: Beschriftung wie vorher", json.dumps(sorted(map(json.dumps, texte().values()))) == stand50)
        # Geschoss übertragen: Haus bekommt ein zweites Obergeschoss
        def drauf(p): p["geschosse"].append({"id": "og2", "name": "2. Obergeschoss", "kurz": "2. OG", "z": 5.6, "hoehe": 2.75})
        s.aendern("Geschoss", drauf); bruecke._geschoss("og"); zahl = lambda g: sum(e["geschoss"] == g and e["typ"] in ("gegenstand", "leitung", "strang") for e in s.projekt["elemente"])
        befehle.dialoge.uebertragen = lambda s: {"nach": ["og2"], "was": ["gegenstand", "leitung", "strang", "text"], "ersetzen": False}
        Gui.runCommand("TGA_Uebertragen"); pruefe("Geschoss übertragen", zahl("og2") == zahl("og") > 5, (zahl("og"), zahl("og2")))
        s.doc.undo(); s.doc.undo(); ruhe(200); pruefe("Übertragen rückgängig", len(s.projekt["geschosse"]) == 2 and not zahl("og2"))
        # Speichern, schließen, öffnen, weiterarbeiten
        vorher = json.dumps(s.projekt, sort_keys=True); datei = ZIEL + "/Haus.FCStd"
        s.doc.saveAs(datei); App.closeDocument(s.doc.Name); ruhe(200); App.openDocument(datei); ruhe(600); s = start.aktuell()
        pruefe("nach Speichern und Öffnen ist alles gleich", json.dumps(s.projekt, sort_keys=True) == vorher)
        foto("geoeffnet")
        wc = next(e for e in s.projekt["elemente"] if e.get("art") == "wc")
        Gui.Selection.clearSelection(); Gui.Selection.addSelection(s.nachId[wc["id"]]); Gui.runCommand("TGA_MassWand"); ruhe(200)
        pruefe("Maß zur Wand nach dem Öffnen", len(s.projekt["elemente"]) > n, len(s.projekt["elemente"]) - n)
        Gui.runCommand("Std_Undo"); ruhe(300); pruefe("Rückgängig nach dem Öffnen", len(s.projekt["elemente"]) == n, len(s.projekt["elemente"]) - n)
        for e in [e for e in s.projekt["elemente"]]:
            if e["typ"] == "text" and e["geschoss"] == "eg": s.doc.removeObject(s.nachId[e["id"]].Name)
        ruhe(200); k = len(s.projekt["elemente"]); Gui.runCommand("TGA_Beschriften"); ruhe(200)
        pruefe("Beschriftung neu gesetzt", len(s.projekt["elemente"]) > k + 10, len(s.projekt["elemente"]) - k)
    except Exception:
        traceback.print_exc(file=LOG); pruefe("Ablauf", False)
    print("FERTIG" if not fehler else f"{fehler} FEHLER", file=LOG); LOG.flush(); os._exit(1 if fehler else 0)


QtCore.QTimer.singleShot(1500, los)
