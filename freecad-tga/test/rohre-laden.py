"""Läuft in FreeCAD mit Oberfläche: Datei mit Rohren und Geräten über das Fenster „IFC-Gebäude laden“ holen und sie bearbeiten wie selbst gezeichnete.
Ohne Angabe: das Beispielhaus, vorher als IFC ausgegeben. TGA_DATEI: eigene *.ifc oder *.rvt (dafür muss der Umwandler da sein, siehe umwandler/README.md)."""
import json, math, os, sys, tempfile, time, traceback
sys.path[:0] = [os.environ["TGA_ORDNER"], os.path.join(os.environ["TGA_ORDNER"], "test")]
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore
from PySide6.QtCore import Qt
from browser import Seite
from maus import Maus, ruhe
LOG = open("/tmp/tga-rohre-laden.txt", "w", buffering=1, encoding="utf-8")
fehler, f = 0, None


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {str(mehr)[:600]}"), file=LOG)


def bis(fn, s=60):
    ende = time.time() + s
    while time.time() < ende:
        if fn():
            return True
        ruhe(80)
    return False


def foto(name):
    ruhe(500); os.makedirs("/tmp/tga-bilder", exist_ok=True); Gui.getMainWindow().grab().save(f"/tmp/tga-bilder/rohre-laden-{name}.png")
    if f:
        f.foto(f"/tmp/tga-bilder/rohre-laden-{name}-fenster.png")


def los():
    global fehler, f
    try:
        Gui.activateWorkbench("TGA"); ruhe(400)
        from tga import ansicht, befehle, bruecke, eigenschaften, kern, start
        sys.excepthook = lambda *a: (traceback.print_exception(*a, file=LOG), pruefe("kein Fehler im Hintergrund", False))
        pfad, meldungen, L = os.environ.get("TGA_DATEI"), [], Qt.MouseButton.LeftButton; befehle.fehler = meldungen.append
        if not pfad:
            Gui.runCommand("TGA_Beispiel"); ruhe(1200); pfad = os.path.join(tempfile.mkdtemp(), "haus.ifc"); befehle._speicherort = lambda s, endung, art: pfad; Gui.runCommand("TGA_IFC"); pruefe("Beispielhaus als IFC ausgegeben", os.path.getsize(pfad) > 3000 and not meldungen, meldungen)
        start.neues_projekt(None, "Rohre"); ruhe(500); s = start.aktuell(); rohre = lambda: [e for e in s.projekt["elemente"] if e["typ"] in ("leitung", "strang")]; el = lambda i: next((e for e in s.projekt["elemente"] if e["id"] == i), None)
        def laden():
            global f
            e = next(e for e in kern.erweiterungen() if e["id"] == "ifc_einlesen"); f = Seite(bruecke.fenster("ifc_einlesen", *e["groesse"]) or bruecke.server().adresse("ifc_einlesen"), *e["groesse"]); bis(lambda: "Datei wählen" in f.text())
            o = f.ruf("Runtime.evaluate", expression="document.querySelector('input[type=file]')")["result"]["objectId"]; f.ruf("DOM.setFileInputFiles", files=[pfad], objectId=o); return bis(lambda: f.js("!!document.querySelector('[data-rein]')"), 300)
        def rein():
            f.klick("[data-rein]"); return bis(lambda: f.js("!!document.querySelector('.stand.gut,.stand.schlecht[role=alert]')"), 120) and f.js("!!document.querySelector('.stand.gut')")
        def zu():
            global f
            pruefe("Fenster ohne Fehler im Browser", not f.fehler, f.fehler); f.zu(); f = None; ruhe(400)

        # 1. Laden
        t = time.time(); pruefe("Datei gelesen, Rohre stehen im Fenster", laden() and "Rohre aus der Datei" in f.text(), f.text()); print(f"        {time.time() - t:.0f} s", file=LOG); f.js("document.querySelector('[data-rohrteil]').scrollIntoView()"); foto("1-vorschau")
        n = s.doc.UndoCount; leer = json.dumps(s.projekt, sort_keys=True); t = time.time(); pruefe("Übernommen", rein() and rohre(), f.text()); print(f"        {time.time() - t:.0f} s, {len([e for e in rohre() if e['typ'] == 'leitung'])} Leitungen, {len([e for e in rohre() if e['typ'] == 'strang'])} Strangstücke", file=LOG)
        print("        " + f.js("document.querySelector('.stand.gut').textContent"), file=LOG); f.js("document.querySelector('.ig-rand').scrollTop=1e6"); foto("2-uebernommen"); zu()
        pruefe("Laden ist ein Schritt", s.doc.UndoCount == n + 1, s.doc.UndoCount - n)
        koerper = [(e, s.nachId[e["id"]].Shape) for e in rohre()]; pruefe("jedes Rohr hat einen Körper in FreeCAD", all(not k.isNull() and k.BoundBox.DiagonalLength > 1 for _, k in koerper), [e for e, k in koerper if k.isNull()][:2]); pruefe("kein Teil mit Fehler in FreeCAD", not [o.Label for o in s.doc.Objects if "Invalid" in o.State])
        voll = json.dumps(s.projekt, sort_keys=True); Gui.runCommand("Std_Undo"); ruhe(500); pruefe("Rückgängig nimmt alles zurück", json.dumps(s.projekt, sort_keys=True) == leer); Gui.runCommand("Std_Redo"); ruhe(500); pruefe("Wiederholen bringt alles zurück", json.dumps(s.projekt, sort_keys=True) == voll)

        # 2. Lange waagerechte Leitung im Plan anklicken, ziehen, Weite ändern
        def strecken():
            for e in rohre():
                if e["typ"] == "leitung":
                    for a, b in zip(e["punkte"], e["punkte"][1:]):
                        yield ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.5, e, a, b
        def frei(x):  # keine andere Leitung daneben, damit der Klick eindeutig ist
            m = [(x[2][k] + x[3][k]) / 2 for k in (0, 1)]
            def ab(a, b):
                d = [b[0] - a[0], b[1] - a[1]]; t = max(0, min(1, ((m[0] - a[0]) * d[0] + (m[1] - a[1]) * d[1]) / ((d[0] ** 2 + d[1] ** 2) or 1))); return ((a[0] + d[0] * t - m[0]) ** 2 + (a[1] + d[1] * t - m[1]) ** 2) ** 0.5
            return min([9] + [ab(a, b) for _, e, a, b in strecken() if e["id"] != x[1]["id"] and e["geschoss"] == x[1]["geschoss"]])
        _, e, a, b = max((x for x in strecken() if x[0] > 1), key=lambda x: min(frei(x), 0.5) * 100 + min(x[0], 10)); i = e["id"]; bruecke._geschoss(e["geschoss"]); ruhe(800)
        m = Maus(s); mitte = [(a[k] + b[k]) / 2 for k in (0, 1)]; quer = [0, 0.4] if abs(a[1] - b[1]) < abs(a[0] - b[0]) else [0.4, 0]; ziel = [mitte[0] + quer[0], mitte[1] + quer[1]]; wahl = lambda: [json.loads(o.Daten)["id"] for o in Gui.Selection.getSelection()]
        foto("3-plan"); c = Gui.ActiveDocument.ActiveView.getCameraNode(); q = c.position.getValue().getValue(); c.position.setValue(mitte[0] * 1000, mitte[1] * 1000, q[2]); c.height.setValue(8000); ruhe(500); m.klick(*mitte); ruhe(500); pruefe("Klick wählt das Rohr, Eigenschaften zeigen es", wahl() == [i] and eigenschaften._fenster.ids == [i], (wahl(), i)); foto("4-angeklickt")
        pruefe("Eigenschaften sagen, woher es kommt", "datei" in eigenschaften._fenster.form.felder or any(x.get("key") == "datei" for g in kern.ruf("eigenschaften", "eigenschaften", s.projekt, [i])["gruppen"] for x in g["felder"]))
        m.hin(*mitte); m._e(QtCore.QEvent.Type.MouseButtonPress, m.ort(*mitte), L, L); ruhe()
        for k in (0.1, 0.4, 0.8, 1):
            m._e(QtCore.QEvent.Type.MouseMove, m.ort(*[mitte[j] + quer[j] * k for j in (0, 1)]), Qt.MouseButton.NoButton, L); ruhe(40)
        m._e(QtCore.QEvent.Type.MouseButtonRelease, m.ort(*ziel), L, Qt.MouseButton.NoButton); ruhe(500)
        pruefe("Ziehen verschiebt das Rohr", el(i) and el(i)["punkte"] != e["punkte"] and any(abs(q[j] - ziel[j]) < 0.1 for j in (0, 1) if quer[j] for q in el(i)["punkte"]), el(i)); foto("5-gezogen")
        weite = next(d for d in (32, 50, 100) if d != el(i)["dn"]) if e["medium"] not in ("sw", "rw", "mw", "lu") else next(d for d in (70, 125) if d != el(i)["dn"])
        w = eigenschaften._fenster.form.felder["dn"][1]; k = next((j for j in range(w.count()) if w.itemText(j) == f"DN {weite}"), -1); w.setCurrentIndex(k); w.activated.emit(k); ruhe(500); pruefe("Nennweite ändern", el(i)["dn"] == weite, (el(i)["dn"], weite, k))
        ansicht.ansicht_wechseln(s, True); ruhe(1000); foto("6-3d"); ansicht.ansicht_wechseln(s, False); ruhe(400)

        # 2b. Gerät anklicken, ziehen, Breite ändern: Die Rohre kommen mit
        def geraete():
            return [x for x in s.projekt["elemente"] if x["typ"] == "gegenstand" and x.get("datei")]
        pruefe("Geräte aus der Datei sind da und haben einen Körper", geraete() and all(s.nachId[x["id"]].Shape.BoundBox.DiagonalLength > 1 for x in geraete()), [x["art"] for x in geraete()]); print(f"        {len(geraete())} Gegenstände, {len([x for x in geraete() if x.get('anschluesse')])} angeschlossen", file=LOG)
        def kern_mitte(x):
            w, k = math.radians(x.get("drehung") or 0), kern.eintrag(x); y = (k.get("tiefe") or 0.3) / 2; return [x["p"][0] - math.sin(w) * y, x["p"][1] + math.cos(w) * y]
        def platz(x):  # Abstand der Mitte zur nächsten Leitung und zum nächsten Gegenstand, damit Klick und Zug eindeutig sind
            m = kern_mitte(x); l = [9]
            for _, e, a, b in strecken():
                if e["geschoss"] == x["geschoss"]:
                    d = [b[0] - a[0], b[1] - a[1]]; t = max(0, min(1, ((m[0] - a[0]) * d[0] + (m[1] - a[1]) * d[1]) / ((d[0] ** 2 + d[1] ** 2) or 1))); l.append(math.hypot(a[0] + d[0] * t - m[0], a[1] + d[1] * t - m[1]))
            return min(l + [math.dist(m, kern_mitte(y)) for y in geraete() if y is not x and y["geschoss"] == x["geschoss"]])
        g = max((x for x in geraete() if x.get("anschluesse")), key=platz); gi = g["id"]; bruecke._geschoss(g["geschoss"]); ruhe(800); mitte = kern_mitte(g)
        haengt = lambda: sum(1 for a in kern.anschluesse(s.projekt, g["geschoss"]) if a.get("el") == gi and any(x["typ"] == "leitung" and x["geschoss"] == g["geschoss"] and any(math.dist(q[:2], a["p"][:2]) < 0.003 for q in (x["punkte"][0], x["punkte"][-1])) for x in rohre())); vorher = haengt()
        m = Maus(s); c = Gui.ActiveDocument.ActiveView.getCameraNode(); q = c.position.getValue().getValue(); c.position.setValue(mitte[0] * 1000, mitte[1] * 1000, q[2]); c.height.setValue(6000); ruhe(500); m.klick(*mitte); ruhe(500); pruefe("Klick wählt das Gerät", wahl() == [gi], (wahl(), gi, g["art"])); foto("6a-geraet")
        m.hin(*mitte); m._e(QtCore.QEvent.Type.MouseButtonPress, m.ort(*mitte), L, L); ruhe()
        for k in (0.1, 0.4, 0.8, 1):
            m._e(QtCore.QEvent.Type.MouseMove, m.ort(mitte[0] + 0.5 * k, mitte[1] + 0.4 * k), Qt.MouseButton.NoButton, L); ruhe(40)
        m._e(QtCore.QEvent.Type.MouseButtonRelease, m.ort(mitte[0] + 0.5, mitte[1] + 0.4), L, Qt.MouseButton.NoButton); ruhe(500)
        pruefe("Ziehen verschiebt das Gerät", math.dist(el(gi)["p"], g["p"]) > 0.2, el(gi)["p"]); pruefe(f"Rohre hängen weiter daran ({vorher})", vorher and haengt() >= vorher, (vorher, haengt())); foto("6b-geraet-gezogen")
        kern_neu = kern.ruf("eigenschaften", "eigenschaften", s.projekt, [gi]); pruefe("Eigenschaften des Geräts", any(x["key"] in ("breite", "art") for gr in kern_neu["gruppen"] for x in gr["felder"]), kern_neu)

        # 3. Speichern, öffnen, dieselbe Datei noch einmal laden
        vor = json.dumps(s.projekt, sort_keys=True); datei = os.path.join(tempfile.mkdtemp(), "Rohre.FCStd"); s.doc.saveAs(datei); App.closeDocument(s.doc.Name); ruhe(400); App.openDocument(datei); ruhe(1500); s = start.aktuell(); pruefe("gespeichert und geöffnet: genau gleich", json.dumps(s.projekt, sort_keys=True) == vor)
        n = len(rohre()) + len(geraete()); e = el(i); g = el(gi); pruefe("noch einmal laden", laden() and rein(), f and f.text()); foto("7-noch-einmal"); pruefe("nichts doppelt, Geändertes bleibt geändert", len(rohre()) + len(geraete()) == n and el(i) == e and el(gi) == g, (len(rohre()) + len(geraete()), n, el(i) == e, el(gi) == g)); zu()
    except Exception:
        fehler += 1; traceback.print_exc(file=LOG)
        if f:
            f.zu()
    print("FERTIG" if not fehler else f"{fehler} FEHLER", file=LOG); LOG.flush(); os._exit(1 if fehler else 0)


QtCore.QTimer.singleShot(2500, los)
