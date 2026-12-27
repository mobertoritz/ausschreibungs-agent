"""Läuft in FreeCAD mit Oberfläche: gespeichertes Projekt mehrmals öffnen, der Plan muss jedes Mal wirklich gezeichnet sein.
Beim zweiten Teil fragt schon während des Ladens jemand nach dem Projekt (wie unter Windows die offenen Fenster). Davon darf der Plan nicht leer bleiben."""
import os, sys, tempfile, traceback
sys.path[:0] = [os.environ["TGA_ORDNER"], os.path.join(os.environ["TGA_ORDNER"], "test")]
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore
from maus import ruhe
LOG = open("/tmp/tga-oeffnen.txt", "w", buffering=1, encoding="utf-8")
fehler = 0


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


class Frueh:
    """Fragt bei jedem geladenen Teil nach dem Projekt"""
    an, rufe = False, 0

    def slotChangedObject(self, *_):
        if self.an and App.isRestoring():
            from tga import start
            self.rufe += 1; start.aktuell()


def los():
    global fehler
    try:
        Gui.activateWorkbench("TGA"); ruhe(400)
        from tga import kern, start
        s = start.neues_projekt(kern.ruf("beispiel", "beispielProjekt")); soll = len(s.projekt["elemente"]); datei = os.path.join(tempfile.mkdtemp(), "Häuschen.FCStd"); s.doc.saveAs(datei); App.closeDocument(s.doc.Name); ruhe(300)
        w = Frueh(); App.addDocumentObserver(w)
        for i in range(6):
            w.an = i > 2; App.openDocument(datei); ruhe(1000); s = Gui.ActiveDocument and start.Sitzung.offen.get(App.ActiveDocument.Name); da = len(getattr(s, "_gezeichnet", {}))
            pruefe(f"{i + 1}. Öffnen{', beim Laden gestört' if w.an else ''}: Plan gezeichnet", s and da == soll == len(s.projekt["elemente"]) and start.ansicht.darstellen in s.hoerer, (da, soll)); App.closeDocument(App.ActiveDocument.Name); ruhe(300)
        pruefe("Störung kam wirklich an", w.rufe > 100, w.rufe)
    except Exception:
        fehler += 1; traceback.print_exc(file=LOG)
    print(f"\n{fehler} Fehler", file=LOG); LOG.flush(); os._exit(0)


QtCore.QTimer.singleShot(2500, los)
