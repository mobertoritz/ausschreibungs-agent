"""Läuft in FreeCAD mit Oberfläche: Fußbodenheizung statt Heizkörpern per Chat, hin und zurück, zu wenig Leistung,
Rückgängig, 3D, Speichern und Öffnen. Ohne KI. Im Beispielhaus oder in einem eigenen Projekt (TGA_PROJEKT)."""
import json, os, sys, time, traceback
sys.path.insert(0, os.environ["TGA_ORDNER"])
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtTest, QtWidgets
NAME = os.environ.get("TGA_NAME", "")
LOG = open(f"/tmp/tga-fussboden{NAME}.txt", "w", buffering=1)
fehler = 0


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def ruhe(ms=80):
    l = QtCore.QEventLoop(); QtCore.QTimer.singleShot(ms, l.quit); l.exec()


def bis(fn, s=180):
    t = time.time()
    while time.time() - t < s:
        if fn():
            return True
        ruhe(50)
    return False


def foto(name):
    ruhe(500); os.makedirs("/tmp/tga-bilder", exist_ok=True); Gui.getMainWindow().grab().save(f"/tmp/tga-bilder/fussboden{NAME}-{name}.png")


def los():
    try:
        Gui.activateWorkbench("TGA"); ruhe(400)
        from tga import ansicht, bruecke, chat, kern, start
        if os.environ.get("TGA_PROJEKT"):
            p = json.load(open(os.environ["TGA_PROJEKT"]))
        else:
            p = kern.ruf("beispiel", "beispielProjekt")
        start.neues_projekt(p); ruhe(800); s = start.aktuell(); c = chat._fenster
        if not c.isVisible():
            Gui.runCommand("TGA_Chat"); ruhe(300)
        texte = lambda: [c.liste.itemAt(i).widget().text() for i in range(1, c.liste.count()) if isinstance(c.liste.itemAt(i).widget(), QtWidgets.QLabel)]
        knoepfe = lambda: [k.text() for k in c.nr_knopf.k] if c.nr_knopf else []

        def klick(t):
            k = next((k for k in (c.nr_knopf.k if c.nr_knopf else []) if k.text() == t), None)
            if not k:
                return pruefe(f"Knopf „{t}“ ist da", False, (knoepfe(), texte()[-3:]))
            n = len(texte()); QtTest.QTest.mouseClick(k, QtCore.Qt.MouseButton.LeftButton); ruhe(200); bis(lambda: not c.auftrag and not c.ki_lauf); ruhe(300)
            return " ".join(texte()[n:])

        def sag(t):
            n, t0 = len(texte()), time.time(); c.feld.setFocus(); c.feld.setText(t); QtTest.QTest.keyClick(c.feld, QtCore.Qt.Key.Key_Return)
            bis(lambda: not c.auftrag and not c.ki_lauf); ruhe(200); a = " ".join(texte()[n + 1:])
            print(f"\n> {t}  ({time.time() - t0:.1f} s)\n{a}\n{knoepfe()}", file=LOG); return a

        zahl = lambda gid, typ, **m: sum(1 for e in s.projekt["elemente"] if (gid is None or e["geschoss"] == gid) and e["typ"] == typ and all(e.get(k) == w for k, w in m.items()))
        hk = lambda gid=None: zahl(gid, "gegenstand", art="heizkoerper") + zahl(gid, "gegenstand", art="badheizkoerper")
        RECHNUNG = ("abschnitte", "berechnet", "dnBerechnet", "warnung")  # Rohrgrößen kommen bei jedem Umbau neu dazu
        bild = lambda: json.dumps(sorted(({k: w for k, w in sorted(e.items()) if k not in RECHNUNG} for e in s.projekt["elemente"]), key=lambda e: e["id"]), sort_keys=True)

        def anders():
            a, b = ({e["id"]: e for e in json.loads(t)} for t in (start_bild, bild()))
            return [(i, a.get(i, {}).get("typ"), {k: (a.get(i, {}).get(k), b.get(i, {}).get(k)) for k in {**a.get(i, {}), **b.get(i, {})} if a.get(i, {}).get(k) != b.get(i, {}).get(k)}) for i in {**a, **b} if a.get(i) != b.get(i)][:4]

        gid = "og" if NAME and any(g["id"] == "og" for g in s.projekt["geschosse"]) else "eg"
        bruecke._geschoss(gid); ruhe(400); start_bild, start_hk = bild(), hk(gid); pruefe("am Anfang Heizkörper", start_hk > 0)

        # hin: Vorschau ändert nichts, Übernehmen baut um
        a = sag("Fußbodenheizung statt Heizkörpern in der Etage und dafür einen separaten Heizkreis"); foto("1-vorschau")
        pruefe("Vorschau ändert das Projekt nicht", bild() == start_bild and "Übernehmen" in knoepfe()); pruefe("Mischer und Pumpe genannt", "Mischer" in a, a)
        klick("Übernehmen"); foto("2-plan"); pruefe("Rohrschlangen da, Heizkörper weg", zahl(gid, "heizkreis") > 0 and hk(gid) < start_hk, (zahl(gid, "heizkreis"), hk(gid)))
        v = [e for e in s.projekt["elemente"] if e.get("art") == "fbh_verteiler"]; ansicht.hinfahren(s, v[:1], 1.6, 0.4); foto("3-verteiler")
        ansicht.ansicht_wechseln(s, True); ruhe(800); foto("4-3d"); ansicht.hinfahren(s, v[:1], 1.6, 0.4); foto("5-3d-verteiler"); ansicht.ansicht_wechseln(s, False); ruhe(400)
        voll = bild()

        # Rückgängig und Wiederholen über FreeCAD
        Gui.runCommand("Std_Undo"); ruhe(600); pruefe("Rückgängig: genau wie vorher", bild() == start_bild); Gui.runCommand("Std_Redo"); ruhe(600); pruefe("Wiederholen: Fußbodenheizung wieder da", bild() == voll)

        # Speichern und Öffnen
        pfad = f"/tmp/tga-fussboden{NAME}.FCStd"; s.doc.saveAs(pfad); App.closeDocument(s.doc.Name); ruhe(400); App.openDocument(pfad); ruhe(1200); s = start.aktuell(); pruefe("gespeichert und geöffnet: alles noch da", s and bild() == voll)
        bruecke._geschoss(gid); ruhe(300)

        # zu wenig Leistung
        a = sag("Mach die Fußbodenheizung mit 35 Grad Vorlauf"); foto("6-35-grad"); pruefe("35 Grad: Antwort mit Vorschau", "Übernehmen" in knoepfe() and "35" in a, a); klick("Übernehmen"); foto("7-35-grad-fertig")
        pruefe("35 Grad: zu wenig Leistung wird gesagt", "reicht" in a, a)
        if "Trotzdem ohne Heizkörper" in knoepfe():
            klick("Trotzdem ohne Heizkörper"); foto("8-trotzdem"); klick("Übernehmen"); pruefe("trotzdem ohne Heizkörper", hk(gid) == 0, hk(gid))

        # zurück per Satz
        a = sag("Doch wieder Heizkörper statt Fußbodenheizung"); foto("9-zurueck"); klick("Übernehmen"); ruhe(300)
        pruefe("zurück: Heizkörper wie vorher, keine Schlangen", hk(gid) == start_hk and not zahl(gid, "heizkreis"), (hk(gid), start_hk)); pruefe("zurück: genau der Anfang", bild() == start_bild, anders()); foto("10-wie-vorher")

        # nur ein Raum
        r = max((e for e in s.projekt["elemente"] if e["typ"] == "raum" and e["geschoss"] == gid and "wohn" in e["name"].lower()), key=lambda e: len(e["name"]), default=None)
        if r:
            a = sag(f"Im {r['name']} Fußbodenheizung statt Heizkörper"); klick("Übernehmen"); foto("11-ein-raum"); pruefe("ein Raum: nur dort Schlangen", zahl(gid, "heizkreis") > 0 and hk(gid) > 0, a); sag("rückgängig"); ruhe(300); pruefe("ein Raum: rückgängig", bild() == start_bild, anders())

        # ganzes Haus
        a = sag("Im ganzen Haus Fußbodenheizung statt Heizkörpern"); pruefe("ganzes Haus: Vorschau", "Übernehmen" in knoepfe(), a); klick("Übernehmen"); foto("12-ganzes-haus"); ansicht.ansicht_wechseln(s, True); ruhe(800); foto("13-ganzes-haus-3d"); ansicht.ansicht_wechseln(s, False)
        pruefe("ganzes Haus: Schlangen in mehreren Geschossen", len({e["geschoss"] for e in s.projekt["elemente"] if e["typ"] == "heizkreis"}) > 1)
        sag("Im ganzen Haus wieder Heizkörper statt Fußbodenheizung"); klick("Übernehmen"); pruefe("ganzes Haus zurück: genau der Anfang", bild() == start_bild, anders())
    except Exception:
        global fehler
        fehler += 1; traceback.print_exc(file=LOG)
    print(f"\n{fehler} Fehler", file=LOG)
    LOG.close(); os._exit(1 if fehler else 0)


QtCore.QTimer.singleShot(1500, los)
