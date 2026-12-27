"""Läuft in FreeCAD mit Oberfläche: Alltagssätze aus ki-saetze.txt im echten Chatfenster, auch mit der echten KI. Kostet Geld.
Schreibt je Satz, ob die KI gefragt wurde, was sie kostet und was der Chat antwortet. Vorschauen werden verworfen, gespeichert wird nichts.
  TGA_ERGEBNIS  Ordner für Ergebnis (saetze.txt) und Bilder
  TGA_GRENZE    höchstens so viele US-Dollar, danach wird die KI nicht mehr gefragt (Vorgabe 0.90)
  TGA_ZUGANG    user.cfg eines anderen FreeCAD-Profils: Die Verbindung zum Auftragsmanager wird daraus gelesen, nur im Speicher gehalten und nirgends ausgegeben
  TGA_SAETZE    andere Satzdatei"""
import os, sys, time, traceback, xml.etree.ElementTree as ET
sys.path.insert(0, os.environ["TGA_ORDNER"])
import FreeCADGui as Gui
from PySide6 import QtCore, QtTest, QtWidgets
AUS = os.environ["TGA_ERGEBNIS"]; os.makedirs(AUS, exist_ok=True)
LOG = open(os.path.join(AUS, "saetze.txt"), "w", buffering=1, encoding="utf-8")
GRENZE = float(os.environ.get("TGA_GRENZE", "0.90"))


def ruhe(ms=80):
    l = QtCore.QEventLoop(); QtCore.QTimer.singleShot(ms, l.quit); l.exec()


def zugang_leihen(v, datei):
    pfad = ["BaseApp", "Preferences", "Mod", "TGA"]; k = ET.parse(datei).getroot().find("FCParamGroup")
    for n in pfad:
        k = next((x for x in k.findall("FCParamGroup") if x.get("Name") == n), None) if k is not None else None
    werte = {x.get("Name"): x.text or "" for x in (k.findall("FCText") if k is not None else [])}
    class Leihe:
        GetString = staticmethod(lambda n, sonst="": werte.get(n, sonst))
        SetString = staticmethod(lambda n, w: None)
        RemString = staticmethod(lambda n: werte.pop(n, None))
    v.P = lambda: Leihe


def los():
    try:
        Gui.activateWorkbench("TGA"); ruhe(500)
        from tga import chat, kern, start, verbindung as v
        if os.environ.get("TGA_ZUGANG"):
            zugang_leihen(v, os.environ["TGA_ZUGANG"])
        print("KI verbunden:", "ja" if v.verbunden() or v.ki_code() else "nein", file=LOG)
        summe, letzte, echt = [0.0], [None], v.holen
        def holen(pfad, *a):
            if summe[0] >= GRENZE:
                raise RuntimeError("Kostengrenze des Tests erreicht")
            t = time.time(); r = echt(pfad, *a); k = float(r.get("kosten") or 0); summe[0] += k; letzte[0] = (k, time.time() - t); return r
        v.holen = holen
        start.neues_projekt(kern.ruf("beispiel", "beispielProjekt")); ruhe(800)
        # Knöpfe wie „PDF“ öffnen ein Fenster zum Speichern, das ohne Nutzer stehen bliebe: hier nur mitschreiben, was gedrückt würde
        gedrueckt = []
        chat.Gui = type("G", (), {"__getattr__": lambda _, n: gedrueckt.append if n == "runCommand" else getattr(Gui, n)})()
        c = chat.fenster(); s = start.aktuell()
        if not c.isVisible():
            Gui.runCommand("TGA_Chat"); ruhe(300)
        texte = lambda: [c.liste.itemAt(i).widget().text() for i in range(1, c.liste.count()) if isinstance(c.liste.itemAt(i).widget(), QtWidgets.QLabel)]
        for nr, satz in enumerate(x.strip() for x in open(os.environ.get("TGA_SAETZE") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "ki-saetze.txt"), encoding="utf-8") if x.strip()):
            n, letzte[0], t = len(texte()), None, time.time()
            c.feld.setFocus(); c.feld.setText(satz); QtTest.QTest.keyClick(c.feld, QtCore.Qt.Key.Key_Return)
            while (c.auftrag or c.ki_lauf) and time.time() - t < 150:
                ruhe(50)
            ruhe(300); k = letzte[0]
            print(f"\n{nr + 1}. {satz}\n   {'KI ' + format(k[0] * 100, '.2f') + ' Cent, ' + format(k[1], '.1f') + ' s' if k else 'ohne KI'}, zusammen {time.time() - t:.1f} s", file=LOG)
            for x in texte()[n + 1:]:
                print("   > " + x.replace("\n", " "), file=LOG)
            print("   Knöpfe:", ", ".join(x.text() for x in c.nr_knopf.k) if c.nr_knopf else "keine", file=LOG)
            if nr % 6 == 3:
                Gui.getMainWindow().grab().save(os.path.join(AUS, f"satz-{nr + 1}.png"))
            if c.auftrag or c.ki_lauf:
                print("   HÄNGT, abgebrochen", file=LOG); c.abbrechen()
            if c.vorschau:
                c.verwerfen(); ruhe(150)
            c.offen = None
        print(f"\nFERTIG, KI zusammen {summe[0]:.3f} US-Dollar", file=LOG)
    except Exception:
        print("ABBRUCH\n" + traceback.format_exc(), file=LOG)
    LOG.close(); os._exit(0)


QtCore.QTimer.singleShot(1500, los)
