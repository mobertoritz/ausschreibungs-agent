"""Läuft in FreeCAD mit Oberfläche: Werkzeugfenster, Umschalten auf Leisten, Tastenkürzel."""
import os, sys, traceback
sys.path.insert(0, os.environ["TGA_ORDNER"])
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtTest, QtWidgets
LOG = open("/tmp/tga-werkzeuge.txt", "w", buffering=1)
fehler = 0


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def ruhe(ms=600):
    l = QtCore.QEventLoop(); QtCore.QTimer.singleShot(ms, l.quit); l.exec()


def foto(name):
    ruhe(300); os.makedirs("/tmp/tga-bilder", exist_ok=True); Gui.getMainWindow().grab().save(f"/tmp/tga-bilder/werkzeuge-{name}.png")


def los():
    global fehler
    try:
        mw, P = Gui.getMainWindow(), App.ParamGet("User parameter:BaseApp/Preferences/Mod/TGA")
        P.SetBool("WerkzeugeFenster", True); P.SetString("WerkzeugeZu", "")
        App.ParamGet("User parameter:BaseApp/Preferences/Mod/BIM").SetBool("FirstTime", False)  # sonst hält das Willkommensfenster von BIM alles an
        for b in list(Gui.listWorkbenches()):  # erst alle Bereiche laden, damit FreeCADs Kürzel vollständig sind
            try:
                Gui.activateWorkbench(b)
            except Exception as x:
                print("Bereich nicht geladen:", b, x, file=LOG)
        Gui.activateWorkbench("TGA"); ruhe()
        from tga import start, werkzeugfenster as wf, werkzeuge
        namen = [n for _, l in wf.gruppen for n in l]; f = wf._fenster
        leisten = lambda: [t.objectName() for t in mw.findChildren(QtWidgets.QToolBar) if t.objectName().startswith("TGA ") and t.isVisible()]
        knopf = lambda n: f.findChild(QtWidgets.QToolButton, "wz_" + n)
        klick = lambda w: (QtTest.QTest.mouseClick(w, QtCore.Qt.MouseButton.LeftButton), ruhe())

        pruefe("Fenster da, Leisten weg", f.isVisible() and not leisten(), leisten())
        pruefe("jedes Werkzeug steht mit Text im Fenster", len(namen) >= 40 and all(knopf(n) and knopf(n).text() for n in namen), [n for n in namen if not knopf(n)])
        belegt = {}
        for c in Gui.listCommands():
            t = Gui.Command.get(c).getShortcut()
            if t:
                belegt.setdefault(t.lower(), []).append(c)
        ohne = [n for n in namen + ["TGA_Werkzeuge"] if not Gui.Command.get(n).getShortcut()]; pruefe("jedes Werkzeug hat ein Tastenkürzel", not ohne, ohne)
        doppelt = {t: c for t, c in belegt.items() if len(c) > 1 and any(x.startswith("TGA_") for x in c)}; pruefe("kein Kürzel doppelt, auch nicht mit FreeCAD", not doppelt, doppelt)
        folge = [n for n in namen if "," in Gui.Command.get(n).getShortcut()]; pruefe("jedes Kürzel ist ein einziger Griff", not folge, folge)

        pruefe("ohne Projekt: Verschieben gesperrt, Beispielhaus frei", not knopf("TGA_Verschieben").isEnabled() and knopf("TGA_Beispiel").isEnabled())
        klick(knopf("TGA_Beispiel")); pruefe("Klick im Fenster öffnet das Beispielhaus", start.aktuell() is not None); ruhe(900)
        pruefe("mit Projekt frei", knopf("TGA_Teilen").isEnabled()); foto("fenster")
        t = mw.findChild(QtWidgets.QDockWidget, "TGA_Tafel"); alt = t.reiter.styleSheet()
        for groesse in ("", "* { font-size: 17px; }"):  # auch mit größerer Schrift, wie unter Windows
            t.reiter.setStyleSheet(groesse); zu = []
            for i in range(t.reiter.count()):
                t.reiter.setCurrentIndex(i); ruhe(400); r = t.reiter.currentWidget()
                if isinstance(r, QtWidgets.QScrollArea) and r.widget().width() > r.viewport().width():
                    zu.append((t.reiter.tabText(i), r.widget().width(), r.viewport().width()))
            pruefe("Tafel: nichts am rechten Rand abgeschnitten" + (", große Schrift" if groesse else ""), not zu, zu)
        t.reiter.setCurrentIndex(0); ruhe(); foto("tafel"); t.reiter.setStyleSheet(alt); ruhe()
        s = start.aktuell(); mw.activateWindow(); ruhe(200)
        S, U = QtCore.Qt.KeyboardModifier.ControlModifier, QtCore.Qt.KeyboardModifier.ShiftModifier
        vor = s.geschoss; QtTest.QTest.keyClick(mw, QtCore.Qt.Key.Key_PageUp); ruhe(); pruefe("Bild auf wechselt das Geschoss", s.geschoss != vor, s.geschoss)
        QtTest.QTest.keyClick(mw, QtCore.Qt.Key.Key_Q, S | U); ruhe(); pruefe("Strg+Umschalt+Q startet „Leitung teilen“", werkzeuge.aktiv is not None and werkzeuge.aktiv.name == "teilen", werkzeuge.aktiv); werkzeuge.beenden()

        u = next(x for x in f.findChildren(wf.Ueberschrift) if x.name == "Projekt"); klick(u); pruefe("Gruppe zugeklappt und gemerkt", not knopf("TGA_Neu").isVisible() and wf.zugeklappt() == {"Projekt"}, (wf.zugeklappt(), u.text(), u.isVisible(), f.isVisible(), u.geometry())); klick(u); pruefe("wieder auf", knopf("TGA_Neu").isVisible() and not wf.zugeklappt())
        f.setFloating(True); f.resize(620, 700); ruhe(); pruefe("frei schwebend und breit: zwei Spalten", f.isFloating() and f.findChildren(wf.Gruppe)[0].spalten == 2, (f.isFloating(), f.width(), [(g.width(), g.spalten) for g in f.findChildren(wf.Gruppe)])); f.grab().save("/tmp/tga-bilder/werkzeuge-frei.png"); f.setFloating(False); ruhe()

        klick(f.findChild(QtWidgets.QPushButton, "als_leiste")); pruefe("Knopf: Leisten da, Fenster weg", not f.isVisible() and len(leisten()) == len(wf.gruppen), leisten()); foto("leisten")
        Gui.activateWorkbench("PartDesignWorkbench"); ruhe(); pruefe("anderer Bereich: beides weg", not f.isVisible() and not leisten(), leisten())
        Gui.activateWorkbench("TGA"); ruhe(); pruefe("Leisten bleiben gewählt", not f.isVisible() and len(leisten()) == len(wf.gruppen), leisten())
        Gui.runCommand("TGA_Werkzeuge"); ruhe(); pruefe("Menü: wieder als Fenster", f.isVisible() and not leisten(), leisten())
        Gui.activateWorkbench("PartDesignWorkbench"); ruhe(); pruefe("anderer Bereich: Fenster weg", not f.isVisible()); Gui.activateWorkbench("TGA"); ruhe(); pruefe("zurück: Fenster da", f.isVisible() and not leisten(), leisten())
        f.close(); ruhe(); pruefe("Kreuz: Knöpfe kommen als Leisten zurück", not f.isVisible() and len(leisten()) == len(wf.gruppen), leisten())
        P.SetBool("WerkzeugeFenster", True)
        datei = "/tmp/tga-oeffnen.FCStd"; s.doc.saveAs(datei); n = len(s.projekt["elemente"]); App.closeDocument(s.doc.Name); Gui.activateWorkbench("PartDesignWorkbench"); ruhe()
        App.openDocument(datei); ruhe(1500); s = start.aktuell(); pruefe("TGA-Datei in Part Design geöffnet: wechselt zu TGA, Plan ist da", Gui.activeWorkbench().name() == "TGA" and s and len(s.projekt["elemente"]) == n); foto("datei")
        Gui.activateWorkbench("PartDesignWorkbench"); App.newDocument("Fremd"); ruhe(); pruefe("andere Dateien bleiben in ihrem Bereich", Gui.activeWorkbench().name() == "PartDesignWorkbench", Gui.activeWorkbench().name())
    except Exception:
        fehler += 1; traceback.print_exc(file=LOG)
    print(f"\n{fehler} Fehler", file=LOG)
    LOG.close(); os._exit(0)


QtCore.QTimer.singleShot(1500, los)
