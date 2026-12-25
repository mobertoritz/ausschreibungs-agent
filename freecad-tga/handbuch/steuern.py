"""Läuft in FreeCAD (über bilder.sh) und führt kleine Aufträge aus szenen/*.mjs aus: Maus bewegen, Knöpfe drücken, Bilder machen.

Aufträge kommen als Datei auftrag.py in /tmp/tga-handbuch/, das Ergebnis (Variable r) geht als antwort.json zurück.
Die Uhr läuft auch weiter, während ein Dialog offen ist. So lassen sich Dialoge bedienen und fotografieren.
"""
import json, os, sys, traceback
sys.path[:0] = [os.environ["TGA_ORDNER"], os.environ["TGA_ORDNER"] + "/test"]
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtGui, QtWidgets
from PySide6.QtCore import Qt
from maus import Maus, ruhe

ORT = "/tmp/tga-handbuch"
W = {"App": App, "Gui": Gui, "QtCore": QtCore, "QtGui": QtGui, "QtWidgets": QtWidgets, "Qt": Qt, "ruhe": ruhe, "json": json, "os": os}


def fenster():
    return QtWidgets.QApplication.activeModalWidget() or Gui.getMainWindow()


def finde(name, art=None, wo=None):
    """Bedienteil nach Objektname oder sichtbarem Text"""
    wo = wo or fenster()
    alle = [w for w in wo.findChildren(art or QtWidgets.QWidget) if w.isVisible()]
    for w in alle:
        if w.objectName() == name:
            return w
    for w in alle:
        if hasattr(w, "text") and callable(w.text) and str(w.text()).replace("&", "") == name:
            return w
    raise LookupError(f"nicht zu sehen: {name}")


def druecke(name, wo=None):
    """Klickt wie mit der Maus. Kommt erst nach dem Auftrag dran, damit ein Dialog die Steuerung nicht anhält."""
    w = finde(name, QtWidgets.QAbstractButton, wo)
    if not w.isEnabled():
        raise RuntimeError(f"ausgegraut: {name}")
    QtCore.QTimer.singleShot(0, w.click)


def befehl(name):
    if not Gui.Command.get(name).isActive():
        raise RuntimeError(f"ausgegraut: {name}")
    QtCore.QTimer.singleShot(0, lambda: Gui.runCommand(name))


def s():
    from tga import start
    return start.aktuell()


def maus():
    return Maus(s())


def elemente(typ=None, geschoss=None):
    return [e for e in s().projekt["elemente"] if (not typ or e["typ"] == typ) and (not geschoss or e["geschoss"] == geschoss)]


def zeig(x0, y0, x1, y1):
    """Ausschnitt der Zeichnung in Metern"""
    v = Gui.activeDocument().activeView(); k = v.getCameraNode(); b, h = v.getSize()
    k.height.setValue(max((y1 - y0), (x1 - x0) * h / b) * 1000)
    p = k.position.getValue(); k.position.setValue((x0 + x1) * 500, (y0 + y1) * 500, p[2]); ruhe(150)


def bild(name, wo=None, rechteck=None):
    """Bild eines Bedienteils oder Fensters. Gibt die Lage aller Teile zurück, die Nummern bekommen können."""
    w = wo or fenster(); ruhe(250)
    b = w.grab(QtCore.QRect(*rechteck)) if rechteck else w.grab()
    b.save(f"{ORT}/{name}.png")
    return [b.width(), b.height()]


def lage(w, bezug=None):
    q = w.mapTo(bezug or fenster(), QtCore.QPoint(0, 0))
    return [q.x(), q.y(), w.width(), w.height()]


def lage_plan(x, y, bezug=None):
    """Stelle in der Zeichnung (Meter) als Bildpunkt im Fenster"""
    m = maus(); q = m.w.mapTo(bezug or Gui.getMainWindow(), m.ort(x, y).toPoint())
    return [q.x(), q.y()]


def geschoss(kurz):
    bruecke = W["bruecke"]; bruecke._geschoss(next(g["id"] for g in s().projekt["geschosse"] if g["kurz"].lower() == kurz.lower())); ruhe(200)


def wuerfel(an):
    """Drehwürfel oben rechts in der Zeichnung"""
    App.ParamGet("User parameter:BaseApp/Preferences/View").SetBool("ShowNaviCube", bool(an)); ruhe(50)


def ausschnitt(was):
    """Teil des Hauptfensters: zeichnung oder arbeit (Zeichnung mit Tafel)"""
    x, y, b, h = lage(maus().w, Gui.getMainWindow()); t = W["tafel"]._tafel
    if was == "zeichnung":
        return [x, y, b, h]
    q = lage(t, Gui.getMainWindow()); return [x, y, q[0] + q[2] - x, max(h, q[3])]


def knopf(befehl):
    """Stelle unter dem Knopf eines Befehls in den Leisten, für eine Nummer"""
    k = next(k for k in Gui.getMainWindow().findChildren(QtWidgets.QToolButton) if k.isVisible() and k.defaultAction() and k.defaultAction().objectName() == befehl)
    x, y, b, h = lage(k, Gui.getMainWindow()); return [x + b / 2, y + h + 5]


def neben(text, wo=None):
    """Stelle links neben einem sichtbaren Text der Tafel, für eine Nummer"""
    t = W["tafel"]._tafel; x, y, b, h = lage(finde(text, None, t), wo or t); return [x - 2, y + h / 2]


def aufraeumen():
    """Offene Dialoge und Werkzeuge schließen"""
    for _ in range(5):
        d = QtWidgets.QApplication.activeModalWidget()
        if not d:
            break
        d.reject(); ruhe(100)
    W["werkzeuge"].beenden()


def waehle(*ids):
    Gui.Selection.clearSelection()
    for i in ids:
        Gui.Selection.addSelection(s().nachId[i])
    ruhe(100)


def zeiger(x, y):
    maus().hin(x, y); ruhe(120)


W.update({f.__name__: f for f in (aufraeumen, knopf, neben, waehle, zeiger, geschoss, wuerfel, ausschnitt, fenster, finde, druecke, befehl, s, maus, elemente, zeig, bild, lage, lage_plan)})


def arbeite():
    pfad = f"{ORT}/auftrag.py"
    if not os.path.exists(pfad) or getattr(arbeite, "dran", False):
        return
    code = open(pfad).read(); os.remove(pfad); arbeite.dran = True
    try:
        W["r"] = None; exec(compile(code, "auftrag", "exec"), W); a = {"r": W["r"]}
    except Exception:
        a = {"fehler": traceback.format_exc()}
    arbeite.dran = False
    with open(f"{ORT}/antwort.neu", "w") as f:
        json.dump(a, f, default=str)
    os.rename(f"{ORT}/antwort.neu", f"{ORT}/antwort.json")


def los():
    os.makedirs(ORT + "/ausgabe", exist_ok=True)
    Gui.setLocale("German"); QtCore.QLocale.setDefault(QtCore.QLocale(QtCore.QLocale.Language.German, QtCore.QLocale.Country.Germany))  # wie auf einem deutschen PC
    App.ParamGet("User parameter:BaseApp/Preferences/View").SetBool("EnableLongPressClarifySelection", False)  # Auswahlmenü beim langen Drücken: hält sonst offene Dialoge an (Fehler ist gemeldet, danach diese Zeile entfernen)
    Gui.activateWorkbench("TGA")
    from tga import ansicht, befehle, bruecke, kern, start, tafel, werkzeuge
    W.update(ansicht=ansicht, befehle=befehle, bruecke=bruecke, kern=kern, start=start, tafel=tafel, werkzeuge=werkzeuge, ORT=ORT)
    sichern = staticmethod(lambda *a, **k: (os.path.join(ORT, "ausgabe", os.path.basename(a[2])), ""))
    QtWidgets.QFileDialog.getSaveFileName = sichern
    uhr = QtCore.QTimer(Gui.getMainWindow()); uhr.timeout.connect(arbeite); uhr.start(40)
    open(f"{ORT}/bereit", "w").close()


QtCore.QTimer.singleShot(1500, los)
