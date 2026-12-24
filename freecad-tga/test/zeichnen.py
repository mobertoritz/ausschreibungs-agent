"""Läuft in FreeCAD mit Oberfläche: bedient die Werkzeuge mit echten Maus- und Tastenereignissen."""
import json, os, sys, traceback
sys.path.insert(0, os.environ["TGA_ORDNER"])
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtGui, QtWidgets
from PySide6.QtCore import Qt
LOG = open("/tmp/tga-hilfen.txt" if os.environ.get("TGA_NUR_MAUS") else "/tmp/tga-zeichnen.txt", "w", buffering=1)  # hilfen.py benutzt die Maus mit
fehler = 0


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def ruhe(ms=60):
    l = QtCore.QEventLoop(); QtCore.QTimer.singleShot(ms, l.quit); l.exec()


class Maus:
    def __init__(self, s):
        self.s, self.v = s, Gui.activeDocument().activeView()
        self.w = self.v.graphicsView().viewport()
        self.f = self.w.devicePixelRatio()

    def ort(self, x, y):
        q = self.v.getPointOnViewport(App.Vector(x * 1000, y * 1000, 0))
        return QtCore.QPointF(q[0] / self.f, self.w.height() - 1 - q[1] / self.f)

    def _e(self, art, o, knopf, knoepfe, tasten=Qt.KeyboardModifier.NoModifier):
        QtWidgets.QApplication.sendEvent(self.w, QtGui.QMouseEvent(art, o, QtCore.QPointF(self.w.mapToGlobal(o.toPoint())), knopf, knoepfe, tasten))

    def hin(self, x, y):
        self._e(QtCore.QEvent.Type.MouseMove, self.ort(x, y), Qt.MouseButton.NoButton, Qt.MouseButton.NoButton); ruhe(15)

    def klick(self, x, y, knopf=Qt.MouseButton.LeftButton):
        self.hin(x, y); o = self.ort(x, y)
        self._e(QtCore.QEvent.Type.MouseButtonPress, o, knopf, knopf); self._e(QtCore.QEvent.Type.MouseButtonRelease, o, knopf, Qt.MouseButton.NoButton); ruhe()

    def rechts(self, x, y): self.klick(x, y, Qt.MouseButton.RightButton)

    def ziehe(self, a, b):
        self.hin(*a); L = Qt.MouseButton.LeftButton
        self._e(QtCore.QEvent.Type.MouseButtonPress, self.ort(*a), L, L); ruhe()
        for i in (0.3, 0.7, 1): self._e(QtCore.QEvent.Type.MouseMove, self.ort(a[0] + (b[0] - a[0]) * i, a[1] + (b[1] - a[1]) * i), Qt.MouseButton.NoButton, L); ruhe(15)
        self._e(QtCore.QEvent.Type.MouseButtonRelease, self.ort(*b), L, Qt.MouseButton.NoButton); ruhe()

    def taste(self, *t):
        for x in t:
            k, z = (getattr(Qt.Key, "Key_" + x), "\r" if x == "Return" else "") if len(x) > 1 else (Qt.Key(ord(x.upper())), x)
            for art in (QtCore.QEvent.Type.KeyPress, QtCore.QEvent.Type.KeyRelease):
                QtWidgets.QApplication.sendEvent(self.w, QtGui.QKeyEvent(art, k, Qt.KeyboardModifier.NoModifier, z))
            ruhe(20)


def foto(name):
    ruhe(250); os.makedirs("/tmp/tga-bilder", exist_ok=True); Gui.getMainWindow().grab().save(f"/tmp/tga-bilder/{name}.png")


def los():
    try:
        Gui.activateWorkbench("TGA"); ruhe(300)
        from tga import ansicht, bruecke, kern, start, tafel, werkzeuge
        p = kern.ruf("modell", "neuesProjekt", "Probehaus")
        g = {"name": "Erdgeschoss", "z": 0, "hoehe": 2.75, "waende": [{"id": "w1", "a": [0, 0], "b": [8, 0], "dicke": 0.3}, {"id": "w2", "a": [8, 0], "b": [8, 6], "dicke": 0.3}, {"id": "w3", "a": [8, 6], "b": [0, 6], "dicke": 0.3}, {"id": "w4", "a": [0, 6], "b": [0, 0], "dicke": 0.3}],
             "oeffnungen": [{"id": "f", "wand": "w1", "art": "fenster", "abstand": 4, "breite": 1.2, "hoehe": 1.3, "bruestung": 0.9}], "raeume": [{"name": "Bad", "umriss": [[0.15, 0.15], [7.85, 0.15], [7.85, 5.85], [0.15, 5.85]]}]}
        p, _ = kern.aendern(p, "modell", "geschossUebernehmen", g, {"geschoss": "eg"})
        p["geschosse"].append({"id": "og", "name": "Obergeschoss", "kurz": "OG", "z": 2.75, "hoehe": 2.75})
        s = start.neues_projekt(p); ruhe(500)
        m = Maus(s); el = lambda t: [e for e in s.projekt["elemente"] if e["typ"] == t]
        # Gegenstand an die Wand
        werkzeuge.starten("gegenstand", {"art": "wc"}); m.klick(2, 5.7); m.klick(5, 5.7); m.rechts(3, 3)
        wc = el("gegenstand")
        pruefe("WC rastet an der Wand ein und zeigt in den Raum", len(wc) == 2 and abs(wc[0]["p"][1] - 5.85) < 0.002 and abs(wc[0]["drehung"] - 180) < 0.01, wc)
        werkzeuge.starten("gegenstand", {"art": "heizkoerper"}); m.klick(3.9, 0.3); m.rechts(3, 3)
        pruefe("Heizkörper setzt sich mittig unters Fenster", abs(el("gegenstand")[-1]["p"][0] - 4) < 0.002, el("gegenstand")[-1])
        # Leitungen von Hand an die beiden runden Anschlüsse
        hk = el("gegenstand")[-1]; hv, hr = [next(x for x in kern.anschluesse(s.projekt, "eg") if x["el"] == hk["id"] and x["medium"] == n)["p"] for n in ("hvl", "hrl")]
        for n, q, y in (("hvl", hv, 1.6), ("hrl", hr, 1.75)):
            tafel._tafel._leitung(n); m.klick(q[0], y); m.klick(q[0] + 0.02, q[1] + 0.02); m.rechts(3, 3); m.taste("Escape")
        h = [e for e in el("leitung") if e["medium"] in ("hvl", "hrl")]
        pruefe("Vorlauf und Rücklauf enden getrennt am runden Anschluss", [e["punkte"][-1][:2] for e in h] == [hv[:2], hr[:2]], (h, hv, hr))
        pruefe("Leitungen laufen nicht durch den Heizkörper", kern.ruf("modell", "durchGeraete", s.projekt, "eg") == [], h); foto("heizkoerper")
        ids = [e["id"] for e in h] + [e["id"] for e in el("text")]; s.aendern("weg", lambda p: p.update(elemente=[e for e in p["elemente"] if e["id"] not in ids])); ruhe(200)
        # In der Ecke kommen die Anschlüsse auf die freie Seite
        werkzeuge.starten("gegenstand", {"art": "heizkoerper"}); m.klick(7.3, 0.3); m.rechts(3, 3); hk = el("gegenstand")[-1]
        pruefe("Heizkörper neben der Wand: Anschlüsse auf der freien Seite", hk["spiegel"] and all(x["p"][0] < hk["p"][0] for x in kern.anschluesse(s.projekt, "eg") if x["el"] == hk["id"]), hk)
        Gui.runCommand("Std_Undo"); ruhe(200)
        # Leitung vom Anschluss zum Strang
        a = [next(x for x in kern.anschluesse(s.projekt, "eg") if x["el"] == w["id"] and x["medium"] == "sw")["p"] for w in wc]
        tafel._tafel._leitung("sw"); m.klick(a[0][0] + 0.02, a[0][1] + 0.02); m.klick(a[0][0], 4.9); m.hin(6.5, 4.88); foto("leitung"); m.klick(7, 4.9); m.rechts(6, 3)
        l = el("leitung")
        pruefe("Leitung beginnt genau am Anschluss", len(l) == 1 and l[0]["punkte"][0][:2] == a[0][:2], l)
        pruefe("Leitung ist gerade und beschriftet", len(l[0]["punkte"]) == 3 and abs(l[0]["punkte"][1][1] - l[0]["punkte"][2][1]) < 1e-6 and len(el("text")) == 1, (l, el("text")))
        m.klick(a[1][0], a[1][1]); m.klick(a[1][0] + 0.03, 4.88)  # Abzweig: endet von selbst auf der Leitung
        pruefe("Abzweig rastet auf der Hauptleitung ein", len(el("leitung")) == 2 and werkzeuge.aktiv and not werkzeuge.aktiv.punkte, el("leitung"))
        n = kern.ruf("modell", "netz", s.projekt, {"medien": ["sw"]})
        pruefe("beide WCs hängen an einem Netz", len(n["netze"]) == 1 and len(n["offen"]) == 1, n["netze"])
        m.taste("Escape")
        # genaue Länge tippen
        tafel._tafel._leitung("twk"); m.klick(1, 1); m.hin(3, 1.05); m.taste("2", ",", "5", "Return"); m.rechts(3, 1); m.taste("Escape")
        q = el("leitung")[-1]["punkte"]
        pruefe("getippte Länge 2,5 m", abs(q[-1][0] - q[0][0] - 2.5) < 1e-6 and abs(q[-1][1] - q[0][1]) < 1e-6, q)
        pruefe("Werkzeug ist beendet", werkzeuge.aktiv is None)
        # Steigstrang mit Dialog
        def dialog():
            d = QtWidgets.QApplication.activeModalWidget(); foto("strang"); d.accept()
        werkzeuge.optionen.update(medium="sw", pfeil="ab_lueftung"); QtCore.QTimer.singleShot(400, dialog)
        werkzeuge.starten("strang"); m.klick(7.01, 4.9); m.taste("Escape")
        st = el("strang")
        pruefe("Strang steht in beiden Geschossen", len(st) == 2 and {x["geschoss"] for x in st} == {"eg", "og"} and st[0]["strang"] == st[1]["strang"], st)
        n = kern.ruf("modell", "netz", s.projekt, {"medien": ["sw", "lu"]})
        pruefe("Leitung ist mit dem Strang verbunden", not n["offen"], n["offen"])
        # Verschieben nimmt Leitungen mit
        Gui.Selection.addSelection(s.nachId[wc[0]["id"]]); ruhe(100); Gui.runCommand("TGA_Verschieben"); m.klick(2, 5.85); m.klick(3, 5.85)
        e = next(e for e in s.projekt["elemente"] if e["id"] == wc[0]["id"]); r = next(e for e in s.projekt["elemente"] if e["id"] == l[0]["id"])
        pruefe("verschobenes WC nimmt seine Leitung mit", abs(e["p"][0] - wc[0]["p"][0] - 1) < 0.02 and abs(r["punkte"][0][0] - e["p"][0]) < 0.002, (e["p"], r["punkte"]))
        # Griffe
        w = el("leitung")[2]; werkzeuge.starten("griffe", {"id": w["id"]}); b = w["punkte"][-1]
        ruhe(400)  # direkt nach einem Klick (unter 0,1 s) verschluckt FreeCAD den nächsten Tastendruck der Maus
        m.ziehe(b[:2], (b[0], 2)); m.taste("Escape")
        pruefe("Leitungsende mit der Maus gezogen", abs(next(e for e in s.projekt["elemente"] if e["id"] == w["id"])["punkte"][-1][1] - 2) < 0.03, (w, next(e for e in s.projekt["elemente"] if e["id"] == w["id"])))
        # Tab wechselt den Knick, statt in ein anderes Fenster zu springen
        werkzeuge.starten("leitung", {"medium": "twk"}); m.klick(1, 1); v = werkzeuge.aktiv.variante; m.taste("Tab")
        pruefe("Tab kommt beim Leitungswerkzeug an", werkzeuge.aktiv.variante != v, v)
        werkzeuge.beenden()
        # Vorschläge durchschalten: nichts landet im Projekt, alte Leitungen sind solange ausgeblendet
        ruhe(300); from tga import vorschau
        n, l0, aus, gezeigt = s.nr, el("leitung")[0], [], []
        opt = lambda: {"titel": "Entwässerung", "weg": [l0["id"]], "liste": [{"name": f"V{i}", "text": f"{i} m", "teile": [{"p": [[1, 1, 0], [2 + i, 1, 0], [2 + i, 2, 0]], "raum": True, "farbe": "#8b4513"}]} for i in range(3)], "meldung": gezeigt.append}
        werkzeuge.starten("vorschau", opt(), aus.append)
        pruefe("alte Leitung ausgeblendet", not s.nachId[l0["id"]].ViewObject.Visibility)
        m.taste("Tab", "Shift"); foto("vorschlaege"); m.taste("Backtab", "Shift", "Shift")
        pruefe("Tab und Umschalt vor, Umschalt+Tab zurück", gezeigt == [0, 1, 2, 1, 2, 0], gezeigt)
        m.taste("Tab"); m.rechts(3, 3); pruefe("Rechtsklick beendet die Vorschau nicht", werkzeuge.aktiv is not None)
        m.taste("Return"); pruefe("Eingabetaste übernimmt, Projekt unverändert", aus == [{"i": 1}] and s.nr == n and werkzeuge.aktiv is None, (aus, s.nr, n))
        pruefe("alte Leitung wieder da", s.nachId[l0["id"]].ViewObject.Visibility)
        werkzeuge.starten("vorschau", opt(), aus.append); m.taste("Escape"); pruefe("Esc bricht ab", aus[-1] is None and s.nr == n, aus)
        # Bereich, Text, Maß
        aus = []; werkzeuge.starten("bereich", {"art": "trasse", "medien": ["twk"]}, aus.append); m.klick(1, 2.5); m.klick(6, 3.5); m.rechts(6, 3.5)
        pruefe("Bereich als Rechteck, Id kommt zurück", el("bereich") and aus == [el("bereich")[0]["id"]] and len(el("bereich")[0]["umriss"]) == 4, aus)
        werkzeuge.starten("mass"); m.klick(0.15, 5.85); m.klick(7.85, 5.85); m.rechts(7, 5); m.klick(4, 5.4); m.rechts(4, 5)
        pruefe("Maßkette", len(el("mass")) == 1 and el("mass")[0]["winkel"] == 0 and el("mass")[0]["punkte"] == [[0.15, 5.85], [7.85, 5.85]], el("mass"))
        pruefe("nach dem Werkzeug ist nichts versehentlich ausgewählt", not Gui.Selection.getSelection(), Gui.Selection.getSelection())
        ruhe(400); m.klick(1.5, 5.85); w = [json.loads(o.Daten)["typ"] for o in Gui.Selection.getSelection()]
        pruefe("ohne Werkzeug wählt ein Klick wieder aus", w == ["wand"], w); Gui.Selection.clearSelection()
        Gui.runCommand("TGA_Massketten"); ruhe(100); Gui.SendMsgToActiveView("ViewFit"); foto("plan")
        # Rückgängig über FreeCAD
        n = len(s.projekt["elemente"]); Gui.runCommand("Std_Undo"); ruhe(200)
        pruefe("Rückgängig über FreeCAD", len(s.projekt["elemente"]) < n, n)
        # Löschen über FreeCAD: Beschriftung geht mit, Rückgängig holt beides
        n = len(s.projekt["elemente"]); Gui.Selection.clearSelection(); Gui.Selection.addSelection(s.nachId[l[0]["id"]]); Gui.runCommand("Std_Delete"); ruhe(300)
        pruefe("Löschen nimmt die Beschriftung mit", len(s.projekt["elemente"]) == n - 2, len(s.projekt["elemente"]) - n)
        Gui.runCommand("Std_Undo"); ruhe(300); pruefe("Rückgängig holt beides zurück", len(s.projekt["elemente"]) == n, len(s.projekt["elemente"]) - n)
        tafel._tafel.reiter.setCurrentIndex(1); foto("gegenstaende"); tafel._tafel.reiter.setCurrentIndex(3); foto("layer"); tafel._tafel.reiter.setCurrentIndex(4); foto("geschosse")
        ansicht.ansicht_wechseln(s, True); foto("dreid")
    except Exception:
        traceback.print_exc(file=LOG); pruefe("Ablauf", False)
    print("FERTIG" if not fehler else f"{fehler} FEHLER", file=LOG); LOG.flush(); os._exit(1 if fehler else 0)


if not os.environ.get("TGA_NUR_MAUS"):
    QtCore.QTimer.singleShot(1500, los)
