"""Öffnet das Beispielhaus und stellt die Fenster aus TGA_FENSTER bereit (siehe freecad.sh).
Dateidialoge gibt es ohne Bildschirm nicht: Gespeichertes landet in /tmp/tga-ausgabe/."""
import os, sys, traceback
sys.path.insert(0, os.environ["TGA_ORDNER"])
import FreeCAD as App
import FreeCADGui as Gui
from PySide6 import QtCore, QtWidgets


def los():
    try:
        Gui.activateWorkbench("TGA")
        from tga import bruecke, kern, start
        os.makedirs("/tmp/tga-ausgabe", exist_ok=True)
        QtWidgets.QFileDialog.getSaveFileName = staticmethod(lambda *a, **k: (os.path.join("/tmp/tga-ausgabe", os.path.basename(a[2])), ""))
        datei = os.environ.get("TGA_DATEI")  # vorhandene FCStd statt des Beispielhauses, „leer“ = neues Projekt
        App.openDocument(datei) if datei and datei != "leer" else start.neues_projekt(None if datei else kern.ruf("beispiel", "beispielProjekt"))
        start.aktuell()
        with open("/tmp/tga-adressen.neu", "w") as f:
            for i in os.environ["TGA_FENSTER"].split():
                f.write(f"{i} {bruecke.fenster(i)}\n")
        os.rename("/tmp/tga-adressen.neu", "/tmp/tga-adressen.txt")
        # Bild der FreeCAD-Zeichnung auf Wunsch: Datei /tmp/tga-foto anlegen → /tmp/tga-foto.png
        def foto():
            if os.path.exists("/tmp/tga-foto"):
                os.remove("/tmp/tga-foto"); Gui.getMainWindow().grab().save("/tmp/tga-foto.png")
        uhr = QtCore.QTimer(Gui.getMainWindow()); uhr.timeout.connect(foto); uhr.start(300)
    except Exception:
        traceback.print_exc(file=sys.__stderr__); os._exit(1)


QtCore.QTimer.singleShot(1500, los)
