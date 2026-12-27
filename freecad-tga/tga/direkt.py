"""Direkt anfassen: Teil in der Zeichnung anklicken und mit der Maus ziehen, ohne vorher ein Werkzeug zu wählen.

„Direkt“ hört auf die Maus, solange kein Werkzeug läuft. Ein Klick wählt aus und zeigt die Griffe, Drücken und Ziehen startet das
Werkzeug „ziehen“. Alles, was hier nicht getroffen wird (Wände, Räume, leere Fläche), bekommt FreeCAD wie bisher.
Gerechnet wird in web-app/public/cad/bearbeiten.js und ziehen.js.
"""
import json
import math

import FreeCAD as App
import FreeCADGui as Gui
import shiboken6
from pivy import coin
from PySide6.QtCore import QEvent, QObject, QPoint, Qt, QTimer
from PySide6.QtGui import QCursor
from PySide6.QtWidgets import QLabel

from . import ansicht, kern, stil, werkzeuge
from .werkzeuge import FANG, M, _a, _lot

ZIEHBAR = ("leitung", "strang", "gegenstand", "text")
MIT_GRIFFEN = ZIEHBAR + ("mass", "linie", "bereich", "durchbruch", "schnitt")
AB = 5  # so viele Pixel muss die Maus wandern, bis aus dem Klick ein Ziehen wird


def _komma(x, stellen=2):
    return f"{x:.{stellen}f}".replace(".", ",")


def _d3(a, b):
    return math.dist(a[:3], b[:3])


class Ziehen(werkzeuge.Griffe):
    """Ein Zug mit der Maus, danach ist das Werkzeug zu Ende. opt: ids (Auswahl), id (das angefasste Teil), griff (Feld, Index, Punkt)"""
    name = "ziehen"
    dreid = auswahl_bleibt = True
    fangweite = 0.6  # sonst käme man beim ganzen Haus im Bild kaum neben einen Anschluss
    ebene = None  # 3D: Höhe in m, in der gezogen wird
    warnung = ()

    def __init__(self, *a):
        super().__init__(*a)
        self.opt.setdefault("ids", [self.opt["id"]])
        e = self.e()
        self.gid = e["geschoss"] if e else None

    def e(self):
        p = self.s.projekt
        if getattr(self, "_stand", None) is not p:
            self._stand, self._e = p, next((e for e in p["elemente"] if e["id"] == self.opt["id"]), None)
        return self._e

    def in3d(self):
        return bool(getattr(self.s, "dreid", False))

    # --- Griffe und Bild
    def griffe(self):
        return super().griffe() if len(self.opt["ids"]) == 1 and self.e() and self.e()["typ"] in MIT_GRIFFEN else []

    def dreher(self):
        """Runder Griff vor dem Gegenstand: (Mitte des Geräts, Griff) oder None."""
        e = self.e()
        if len(self.opt["ids"]) != 1 or not e or e["typ"] != "gegenstand" or self.in3d():
            return None
        k = kern.katalog().get(e["art"], {})
        if k.get("inLeitung") or k.get("papier"):
            return None
        w, px = math.radians((e.get("drehung") or 0) + 90), self.r() / FANG
        weit = (k.get("tiefe") or 0.3) / (2 if k.get("mittig") else 1) + (e.get("vorwand") or 0) + 26 * px
        return tuple(e["p"][:2]), (e["p"][0] + math.cos(w) * weit, e["p"][1] + math.sin(w) * weit)

    def griff_bei(self, q):
        """Griff der Auswahl unter dem Zeiger oder None. Ecken gehen vor Strecken."""
        weit = self.r() * 0.6
        l = [(_a(k, q), ("dreh", None, k)) for d in [self.dreher()] if d for k in [d[1]]] + [(_a(k, q), (f, i, k)) for f, i, k in self.griffe()]
        d, g = min(l, key=lambda x: x[0], default=(9e9, None))
        return g if d <= weit else None

    def strecke_bei(self, q):
        """Strecke der Leitung an dieser Stelle. Senkrechte Leitungen haben keine, dort wird der Punkt gezogen."""
        e = self.e()
        if e["typ"] != "leitung":
            return ("p", None, e["p"])
        if len(q) > 2:  # 3D: nah an einer Ecke die Ecke, sonst die Strecke
            z0 = self._z0()
            p3 = [(k[0], k[1], z0 + self._z(e, k)) for k in e["punkte"]]
            d, i = min((_d3(k, q), i) for i, k in enumerate(p3))
            if d <= self.r() * 0.6:
                return ("punkte", i, e["punkte"][i])
            def ab(i):
                a, b = p3[i], p3[i + 1]
                l2 = sum((y - x) ** 2 for x, y in zip(a, b))
                t = max(0, min(1, sum((k - x) * (y - x) for k, x, y in zip(q, a, b)) / l2)) if l2 else 0
                return _d3([x + (y - x) * t for x, y in zip(a, b)], q)
            i = min(range(len(p3) - 1), key=ab)
            a, b = e["punkte"][i:i + 2]
        else:
            i, a, b = min(((i, a, b) for i, (a, b) in enumerate(zip(e["punkte"], e["punkte"][1:]))), key=lambda x: (_a(_lot(x[1], x[2], q), q), -_a(x[1], x[2])))
        return ("strecke", i, _lot(a, b, q)) if _a(a, b) > 0.01 else ("punkte", i, a)

    def _z0(self):
        return next(g["z"] for g in self.s.projekt["geschosse"] if g["id"] == self.gid)

    @staticmethod
    def _z(e, q):
        return q[2] if len(q) > 2 and q[2] is not None else e.get("z") or 0

    def _bild(self, zusatz=()):
        if self.in3d():
            return self.zeige([{**t, **({"p": [(q[0], q[1], self.ebene) for q in t["p"]], "raum": True} if t.get("p") and not t.get("raum") else {})} for t in zusatz])
        d = self.dreher()
        if d and not (self.zug and self.zug[0] != "dreh"):
            px, (_, k) = self.r() / FANG, d
            kreis = [(k[0] + math.cos(i * math.pi / 10) * 7 * px, k[1] + math.sin(i * math.pi / 10) * 7 * px) for i in range(20)]
            zusatz = [{"p": [d[0], k], "b": 1, "farbe": stil.farbe("z-fest")}, {"p": kreis, "zu": True, "fuell": True, "farbe": stil.farbe("z-fest")}, *zusatz]
        super()._bild(zusatz)

    def r(self):
        k = self.view.getCameraNode()
        if not self.in3d() or not hasattr(k, "heightAngle"):
            return super().r()
        hoch = 2 * k.focalDistance.getValue() * math.tan(k.heightAngle.getValue() / 2)
        return FANG * Gui.getMainWindow().devicePixelRatioF() * hoch / max(self.view.getSize()[1], 1) / M

    # --- Ablauf
    def an(self):
        werkzeuge.Werkzeug.an(self)
        self.ohne = set(self.opt["ids"])
        e = self.e()
        if e["typ"] == "leitung":  # was dranhängt, kommt mit und darf nicht selbst fangen
            self.ohne |= {x["id"] for x in self.rohre if werkzeuge.passt(x["medium"], e["medium"]) and self._beruehrt(x, e)}

    @staticmethod
    def _beruehrt(x, e):
        an = lambda a, b: any(_a(_lot(u, v, q), q) < 0.015 for q in (a["punkte"][0], a["punkte"][-1]) for u, v in zip(b["punkte"], b["punkte"][1:]))
        return an(x, e) or an(e, x)

    def fassen(self, griff, roh):
        """Maustaste ist unten: Dieses Teil hängt jetzt am Zeiger."""
        self.zug, self.ab, self.roh = griff, roh, roh
        self.punkte = [tuple(griff[2][:2])]
        self.nur_rohre = griff[0] == "strecke" or len(self.opt["ids"]) > 1 or self.e()["typ"] in ("text", "strang")
        p, ids = self.s.projekt, set(self.opt["ids"])
        self.farben = {l["id"]: l["farbe"] for l in p["layer"]}
        self.klein = {**p, "hintergrund": [], "layouts": [], "elemente": [e for e in p["elemente"] if e["typ"] in ("leitung", "strang", "gegenstand", "wand", "raum") and (e["geschoss"] == self.gid or e["typ"] == "strang") or e["id"] in ids]}
        self.teile = [t["p"] for i in ids for t in self.s.planbild.get(i, []) if t.get("p")] if self.e()["typ"] != "leitung" or len(ids) > 1 else []
        self.sag("Loslassen setzt ab, Esc bricht ab. Umschalt hebt das Einrasten auf, Strg löst das Teil von seinen Anschlüssen.")

    def klick(self):  # der Griff hing nach einem einfachen Klick am Zeiger
        self._fertig() if self.klebt else self.aus()

    def _zeig(self, ev):
        super()._zeig(ev)
        if self.in3d():
            self.roh = self.im_raum(*ev.getPosition().getValue()) or self.ab

    def im_raum(self, x, y):
        """3D: Stelle auf der waagerechten Ebene in Höhe des gezogenen Teils."""
        a, b = self.view.projectPointToLine(int(x), int(y))
        if abs(b.z - a.z) < 1e-6:
            return None
        t = (self.ebene * M - a.z) / (b.z - a.z)
        return ((a.x + (b.x - a.x) * t) / M, (a.y + (b.y - a.y) * t) / M) if 0 < t < 1 else None

    # --- Was der Zug bedeutet
    def _lage(self, q=None):
        """Gegenstand: (Stelle, Drehung). An Wänden bleibt er mit dem Rücken zur Wand, Einbauteile bleiben auf ihrer Leitung."""
        e = self.e()
        k, grad, p = kern.katalog().get(e["art"], {}), e.get("drehung") or 0, self.zug[2]
        ziel = q or (p[0] + self.roh[0] - self.ab[0], p[1] + self.roh[1] - self.ab[1])
        if k.get("inLeitung") and not self.strg:
            nah = lambda pt: min(((_a(_lot(a, b, pt), pt), x, a, b) for x in self.rohre for a, b in zip(x["punkte"], x["punkte"][1:]) if _a(a, b) > 0.01), key=lambda t: t[0], default=None)
            da = nah(p)
            if da and da[0] < 0.02:
                w = lambda a, b: math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
                _, a, b = min(((_a(_lot(a, b, ziel), ziel), a, b) for a, b in zip(da[1]["punkte"], da[1]["punkte"][1:]) if _a(a, b) > 0.01), key=lambda t: t[0])
                return tuple(round(x, 4) for x in _lot(a, b, ziel)), round((grad + w(a, b) - w(da[2], da[3])) % 360, 2)
        if not self.umschalt and q is None:
            if k.get("mittig") or k.get("ende") or k.get("papier"):
                f, art, _ = self.fang(ziel, None)
                return (f if art in ("anschluss", "ende", "rohr") else (round(ziel[0], 2), round(ziel[1], 2))), grad
            w = self.an_die_wand(ziel, e["art"], (e.get("breite") or k.get("breite") or 0) / 2, 0.1)
            if w:
                return w[0], round(w[1] % 360, 2)
        return (round(ziel[0], 3), round(ziel[1], 3)), grad

    def _winkel(self):
        """Drehen am runden Griff: neue Gradzahl. In 15°-Schritten, mit Umschalt frei."""
        e, m = self.e(), self.zug_mitte
        grad = math.degrees(math.atan2(self.roh[1] - m[1], self.roh[0] - m[0])) - 90
        return (round(grad, 1) if self.umschalt else round(grad / 15) * 15) % 360

    @property
    def zug_mitte(self):
        return self.e()["p"][:2]

    def _auftrag(self, q=None):
        f, i, alt = self.zug
        e, ids, lose = self.e(), self.opt["ids"], [{"loesen": True}] if self.strg else []
        if f == "dreh":
            d = (self._winkel() - (e.get("drehung") or 0) + 180) % 360 - 180
            return "Drehen", "drehen", ([e["id"]], d, list(self.zug_mitte)), abs(d)
        if len(ids) > 1 or f == "p" and e["typ"] in ("text", "strang"):
            z = self._frei(q)
            return "Verschieben", "verschieben", (ids, z[0] - alt[0], z[1] - alt[1], *lose), _a(z, alt)
        if f == "p" and e["typ"] == "gegenstand":
            z, grad = self._lage(q)
            return "Verschieben", "umsetzen", (e["id"], list(z), grad, *lose), _a(z, alt) + abs(grad - (e.get("drehung") or 0))
        return super()._auftrag(q)

    def _frei(self, q=None):
        """Auswahl als Ganzes verschieben: Schritt auf ganze Zentimeter, ein Strang rastet an Leitungen und Anschlüssen ein."""
        alt = self.zug[2]
        if q:
            return q
        z = (alt[0] + self.roh[0] - self.ab[0], alt[1] + self.roh[1] - self.ab[1])
        if self.umschalt:
            return z
        e = self.e()
        if e["typ"] == "strang" and len(self.opt["ids"]) == 1:
            f, art, _ = self.fang(z, e["medium"])
            if art != "frei":
                return f
        return tuple(a + round(b - a, 2) for a, b in zip(alt, z))

    def _schub(self):
        if not self.nur_rohre or self.umschalt:
            return super()._schub()
        dx, dy, art, q = super()._schub()
        return (dx, dy, art, q) if art in ("anschluss", "ende", "rohr") else (dx, dy, "frei", q)

    def bewegen(self):
        if self.zug is None or self.roh is None:
            return self._bild()
        try:
            auftrag = self._auftrag()
            modul, fn, werte = ("ziehen" if auftrag[1] == "umsetzen" else "bearbeiten"), auftrag[1], auftrag[2]
            erg = kern.ruf("ziehen", "probe", self.klein, fn, list(werte), self.opt["ids"]) if auftrag[3] > 0.0005 else {"leitungen": [], "gegenstaende": [], "straenge": [], "warnung": []}
        except kern.KernFehler as x:
            self.warnung = [str(x)]
            self._schild("", [str(x)])
            return self._bild()
        self.warnung, e, f = erg["warnung"], self.e(), self.zug[0]
        rot, z0 = stil.farbe("z-sperre"), self._z0()
        teile = [{"p": [(q[0], q[1], z0 + self._z(x, q)) for q in x["punkte"]] if self.in3d() else x["punkte"], "raum": self.in3d(), "b": 4, "farbe": rot if self.warnung else self.farben.get(x["medium"])} for x in erg["leitungen"]]
        for x in erg["gegenstaende"]:
            bild = kern.ruf("szene", "einzelTeile", {"massstab": self.s.projekt["massstab"], "layer": self.s.projekt["layer"], "elemente": []}, x)
            teile += [{"p": t["p"], "zu": t.get("zu"), "farbe": rot if self.warnung else None} for t in bild if t.get("p")]
        if f == "dreh":
            text = f"{self._winkel():g}°".replace(".", ",")
        else:
            text = f"{_komma(self._weg(auftrag))} m"
            if f == "strecke":
                text += self._wandabstand(erg)
        if e["typ"] in ("strang", "text") or len(self.opt["ids"]) > 1:
            dx, dy = werte[1:3]
            teile += [{"p": [(q[0] + dx, q[1] + dy) for q in t]} for t in self.teile]
        marke = []
        if f not in ("dreh", "p"):
            q, art = (self._schub()[3], self._schub()[2]) if f == "strecke" else self._ziel()[:2]
            marke = [] if self.in3d() or f == "strecke" and art == "frei" else self.marke(q, art)
        self._bild(teile + marke)
        self._schild(text, self.warnung[:3])

    def _weg(self, auftrag):
        alt = self.zug[2]
        return _a(auftrag[2][1], alt) if auftrag[1] == "umsetzen" else auftrag[3]

    schild = None

    def _schild(self, text, warnung=()):
        """Feld neben dem Zeiger: Weg, Wandabstand und in Rot, was so nicht gebaut werden kann."""
        g = self.view.graphicsView()
        if not self.schild:
            self.schild = QLabel(g)
            self.schild.setObjectName("tga_schild"); self.schild.setTextFormat(Qt.TextFormat.PlainText)
            self.schild.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents)
        f = stil.farbe("rot" if warnung else "text")
        self.schild.setStyleSheet(stil.blatt() + f"\nQLabel#tga_schild {{ background: {stil.farbe('weiss')}; color: {f}; border: 1px solid {f}; padding: 3px 6px; }}")
        self.schild.setText("\n".join(x for x in (text, *warnung) if x)); self.schild.adjustSize()
        p = (self.maus or g.mapFromGlobal(QCursor.pos())) + QPoint(18, 18)
        self.schild.move(max(0, min(p.x(), g.width() - self.schild.width() - 4)), max(0, min(p.y(), g.height() - self.schild.height() - 4)))
        self.schild.show()

    maus = None  # Zeiger in der Zeichnung, setzt „Direkt“

    def aus(self):
        if self.schild and shiboken6.isValid(self.schild):
            self.schild.hide(); self.schild.deleteLater()
        self.schild = None
        super().aus()

    def _wandabstand(self, erg):
        """Abstand der geschobenen Strecke zur nächsten Wand daneben, als Text."""
        x = next((x for x in erg["leitungen"] if x["id"] == self.opt["id"]), None)
        if not x:
            return ""
        a, b = min(zip(x["punkte"], x["punkte"][1:]), key=lambda s: (_a(_lot(s[0], s[1], self.roh), self.roh), -_a(*s)))
        l, best = _a(a, b), None
        if l < 0.01:
            return ""
        u, m = ((b[0] - a[0]) / l, (b[1] - a[1]) / l), ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        for _, um in self.waende:
            for c, d in zip(um, um[1:] + um[:1]):
                lw = _a(c, d)
                if lw < 0.01 or abs((d[0] - c[0]) * u[1] - (d[1] - c[1]) * u[0]) > 0.02 * lw:
                    continue
                s = sorted((q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1] for q in (c, d))
                if min(s[1], l) - max(s[0], 0) > 0.05:
                    w = abs((c[0] - m[0]) * u[1] - (c[1] - m[1]) * u[0])
                    best = w if best is None or w < best else best
        return f", {_komma(best)} m zur Wand" if best is not None and best < 3 else ""

    def los(self):
        if not self.zug or self.klebt:
            return
        if _a(self.ab, self.roh) < self.r() / FANG * 3:  # nur geklickt
            if self.zug[0] == "dreh":  # ein Klick auf den runden Griff dreht um 90°
                e = self.e()
                self._ruhe()
                self.s.kern_aendern("Drehen", "bearbeiten", "drehen", [e["id"]], 90, list(e["p"][:2]))
                return self.aus()
            self.klebt, self.maus = True, None
            return self.sag("Neue Stelle anklicken oder Abstand in Metern tippen. Esc bricht ab.")
        self._fertig()

    def laenge(self, l):
        if self.zug[0] == "dreh":
            return
        if self.zug[0] == "p" or len(self.opt["ids"]) > 1:
            a, q = self.zug[2], self._frei() if self.e()["typ"] != "gegenstand" else self._lage()[0]
            d = _a(a, q)
            return self._fertig((round(a[0] + (q[0] - a[0]) / d * l, 4), round(a[1] + (q[1] - a[1]) / d * l, 4))) if d > 1e-6 else None
        super().laenge(l)

    def _fertig(self, q=None):
        titel, fn, werte, weit = self._auftrag(q)
        if weit > 0.0005:
            try:
                warnung = kern.ruf("ziehen", "probe", self.klein, fn, list(werte), self.opt["ids"])["warnung"]
                self.s.kern_aendern(titel, "ziehen" if fn == "umsetzen" else "bearbeiten", fn, *werte)
                self.ergebnis = {"warnung": warnung}
            except kern.KernFehler as x:
                self.ergebnis = {"warnung": [str(x)]}
        self._ruhe()
        self.aus()

    def abbruch(self):
        if self.zug:
            self._ruhe()
        self.aus()

    def _geaendert(self, *_):
        werkzeuge.Werkzeug._geaendert(self)
        if not self.beendet and not self.e():
            self.aus()


werkzeuge.ALLE["ziehen"] = Ziehen


class Direkt(QObject):
    """Hört auf eine Zeichnung, solange kein Werkzeug läuft."""

    def __init__(self, s, view):
        super().__init__()
        self.s, self.view, self.g = s, view, view.graphicsView()
        self.w = self.g.viewport()
        self.hand = None      # Ziehen-Objekt, das nur die Griffe zeigt
        self.wurzel = coin.SoSeparator()
        pick = coin.SoPickStyle(); pick.style = coin.SoPickStyle.UNPICKABLE  # FreeCAD soll durch die Griffe hindurch auswählen
        self.wurzel.addChild(pick)
        view.getSceneGraph().addChild(self.wurzel)
        self.druck = self.zieht = self.zeiger = None
        self.mass = 0
        for x in (self.g, self.w):
            x.installEventFilter(self)

    def lebt(self):
        return shiboken6.isValid(self.g) and shiboken6.isValid(self.w)

    def frei(self):
        return bereit and not werkzeuge.aktiv and self.s.doc is App.ActiveDocument and not getattr(App, "activeDraftCommand", None) and not Gui.getDocument(self.s.doc.Name).getInEdit()

    # --- Griffe der Auswahl zeigen
    def ids(self):
        nach = {e["id"] for e in self.s.projekt["elemente"]}
        return [i for o in Gui.Selection.getSelection(self.s.doc.Name) if getattr(o, "TgaArt", "") == "element" for i in [json.loads(o.Daten)["id"]] if i in nach]

    def zeigen(self):
        if not self.lebt():
            return
        while self.wurzel.getNumChildren() > 1:
            self.wurzel.removeChild(1)
        self.hand = None
        ids = self.ids() if self.frei() else []
        if ids:
            self.hand = Ziehen(self.s, {"ids": ids, "id": ids[-1]}, None)
            self.hand.view = self.view
            if not self.hand.in3d() and self.hand.gid == self.s.geschoss:
                self.hand._bild()
                self.wurzel.addChild(self.hand.bild)
        self.mass = self._pixel()
        return self.hand

    def _pixel(self):
        k = self.view.getCameraNode()
        return k.height.getValue() / max(self.view.getSize()[1], 1) if hasattr(k, "height") else 0

    def sagen(self, warnung=()):
        """Hinweis in der Tafel: Was geht mit dem gewählten Teil?"""
        if warnung:
            return werkzeuge._hinweis("Achtung: " + ". ".join(warnung) + ". Strg+Z nimmt es zurück.")
        h = self.hand
        e = h and h.e()
        if not e or e["typ"] not in ZIEHBAR:
            return werkzeuge._hinweis("")
        n, dreid = len(h.opt["ids"]), h.in3d()
        if n > 1:
            text = f"{n} Teile gewählt. Eines davon mit gedrückter Maustaste ziehen verschiebt alle."
        elif e["typ"] == "leitung":
            text = "Leitung gewählt. Mit gedrückter Maustaste ziehen verschiebt die Strecke" + (" waagerecht, an der Ecke die Ecke." if dreid else ", ein blauer Punkt die Ecke.")
        elif e["typ"] == "gegenstand":
            text = f"{e.get('name') or kern.katalog().get(e['art'], {}).get('name', 'Gegenstand')} gewählt. Mit gedrückter Maustaste ziehen verschiebt, die Leitungen kommen mit." + (" Runder Griff oder Leertaste dreht." if h.dreher() else "")
        else:
            text = ("Steigstrang gewählt. Ziehen verschiebt ihn in allen Geschossen." if e["typ"] == "strang" else "Beschriftung gewählt. Ziehen verschiebt sie.")
        werkzeuge._hinweis(text + (" Tab wählt das nächste Teil an dieser Stelle." if n == 1 and e["id"] in self.stapel else "") + " Entf löscht.")

    # --- Was liegt unter dem Zeiger?
    def ort(self, ev):
        """(x, y) in Bildpunkten von FreeCAD, von unten gezählt."""
        f, p = self.w.devicePixelRatioF(), ev.position()
        return round(p.x() * f), round((self.w.height() - 1 - p.y()) * f)

    def stelle(self, x, y):
        q = self.view.getPoint(x, y)
        return q.x / M, q.y / M

    def treffer(self, q):
        """Id des Teils unter dem Zeiger im Grundriss."""
        return next(iter(self.alle_treffer(q)), None)

    def alle_treffer(self, q):
        """Alle Teile an dieser Stelle, das naheliegendste zuerst. Dünnes geht vor Flächen."""
        s = self.s
        px = self._pixel() / M * Gui.getMainWindow().devicePixelRatioF()
        if getattr(self, "_schl", None) != (s.nr, s.geschoss):
            self._schl = (s.nr, s.geschoss)
            an = {l["id"] for l in s.projekt["layer"] if l.get("sichtbar", True)}
            hier = [e for e in s.projekt["elemente"] if e["geschoss"] == s.geschoss and e["layer"] in an]
            self.rohre = [(e["id"], a, b) for e in hier if e["typ"] == "leitung" for a, b in zip(e["punkte"], e["punkte"][1:])]
            self.enden = {e["id"]: (e["punkte"][0], e["punkte"][-1]) for e in hier if e["typ"] == "leitung"}
            self.straenge = [(e["id"], e["p"]) for e in hier if e["typ"] == "strang"]
            self.kaesten, self.texte = [], []
            for e in hier:
                teile = s.planbild.get(e["id"], [])
                k = [q for t in teile if t.get("p") and not t.get("anschluss") for q in t["p"]]
                if e["typ"] == "gegenstand" and k:
                    x, y = [q[0] for q in k], [q[1] for q in k]
                    self.kaesten.append((e["id"], min(x), min(y), max(x), max(y), bool(kern.katalog().get(e["art"], {}).get("inLeitung"))))
                elif e["typ"] == "text":
                    for t in teile:
                        if t.get("t"):
                            self.texte.append((e["id"], t["x"], t["y"], math.radians(t.get("w") or 0), (t.get("mb") or len(t["t"]) * t["h"] * 0.6), t["h"] * 1.3, t.get("anker")))
        kasten = lambda klein: [i for _, i in sorted(((x1 - x0) * (y1 - y0), i) for i, x0, y0, x1, y1, ein in self.kaesten if ein == klein and x0 - 3 * px <= q[0] <= x1 + 3 * px and y0 - 3 * px <= q[1] <= y1 + 3 * px)]
        rohre = sorted((_a(_lot(a, b, q), q), i) for i, a, b in self.rohre)
        straenge = sorted((_a(p, q), i) for i, p in self.straenge)
        texte = []
        for i, x, y, w, b, h, anker in self.texte:
            dx, dy = q[0] - x, q[1] - y
            u, v = dx * math.cos(w) + dy * math.sin(w), -dx * math.sin(w) + dy * math.cos(w)
            u += {"l": -b / 2, "r": b / 2}.get(anker, 0)
            if abs(u) <= b / 2 and abs(v) <= h / 2:
                texte.append(i)
        liste = [i for d, i in straenge if d <= 8 * px] + kasten(True) + [i for d, i in rohre if d <= 4 * px] + kasten(False) + texte + [i for d, i in rohre if d <= 8 * px]
        # auf dem WC selbst ist das WC gemeint, nicht das letzte Stück seiner eigenen Leitung
        for i, x0, y0, x1, y1, ein in self.kaesten:
            if not ein and x0 <= q[0] <= x1 and y0 <= q[1] <= y1:
                eigene = [n for n, r in enumerate(liste) if r in self.enden and any(x0 - 0.1 <= p[0] <= x1 + 0.1 and y0 - 0.1 <= p[1] <= y1 + 0.1 for p in self.enden[r])]
                if eigene:
                    liste.insert(eigene[0], i)
        return list(dict.fromkeys(liste))

    def treffer3d(self, x, y):
        """(Id, Punkt im Raum in m). Leitungen und Gegenstände gehen vor durchscheinenden Wänden."""
        for o in self.view.getObjectsInfo((x, y)) or []:
            ob = self.s.doc.getObject(o.get("Object", ""))
            if ob and getattr(ob, "Typ", "") in ("leitung", "strang", "gegenstand"):
                return json.loads(ob.Daten)["id"], (o["x"] / M, o["y"] / M, o["z"] / M)
        return None, None

    def _wuerfel(self, ev):
        """Über dem Ansichtswürfel oben rechts gehört die Maus FreeCAD."""
        return App.ParamGet("User parameter:BaseApp/Preferences/View").GetBool("ShowNaviCube", True) and ev.position().x() > self.w.width() - 150 and ev.position().y() < 150

    # --- Ereignisse
    def eventFilter(self, ob, ev):
        try:
            return self._ereignis(ob, ev)
        except Exception as x:
            self.druck = None
            w, self.zieht = self.zieht, None
            if w and not w.beendet:
                w._fehler(x)
            else:
                import traceback
                App.Console.PrintError(traceback.format_exc())
            return False

    def _ereignis(self, ob, ev):
        T, art = QEvent.Type, ev.type()
        if art in (T.KeyPress, T.ShortcutOverride):
            return self._taste(ev, art) if self.frei() else False
        if ob is not self.w or art not in (T.MouseButtonPress, T.MouseButtonDblClick, T.MouseMove, T.MouseButtonRelease, T.Wheel, T.Leave):
            return False
        links = Qt.MouseButton.LeftButton
        if self.zieht:
            return self._weiter(ev, art)
        if self.druck:
            if art == T.MouseMove:
                return self._anfangen(ev)
            if art == T.MouseButtonRelease and ev.button() == links:
                self._geklickt()
                return True
            return art != T.Wheel
        if not self.frei():
            return False
        if art == T.Wheel:
            QTimer.singleShot(0, self._nachzoomen)
            return False
        if art == T.MouseMove and not ev.buttons():
            self._schwebt(ev)
            return False
        if art in (T.MouseButtonPress, T.MouseButtonDblClick) and ev.button() == links and not ev.modifiers() & Qt.KeyboardModifier.AltModifier:
            return self._druecken(ev, art == T.MouseButtonDblClick)
        return False

    def _nachzoomen(self):
        if self.lebt() and self.hand and abs(self._pixel() - self.mass) > 1e-6 * self.mass:
            self.zeigen()

    def _unter(self, ev):
        """(Id, Griff, Stelle) unter dem Zeiger, Id None = nichts zum Anfassen."""
        x, y = self.ort(ev)
        if getattr(self.s, "dreid", False):
            i, q = self.treffer3d(x, y)
            return i, None, q
        q = self.stelle(x, y)
        h = self.hand if self.hand and self.hand.gid == self.s.geschoss else None
        g = h and h.griff_bei(q)
        return (h.opt["id"], g, q) if g else (self.treffer(q), None, q)

    def _schwebt(self, ev):
        """Mauszeiger zeigt, was sich anfassen lässt."""
        self._nachzoomen()
        if getattr(self.s, "dreid", False) or self._wuerfel(ev):
            i = None
        else:
            i = self._unter(ev)[0]
        if i and self.zeiger is None:
            self.zeiger = self.w.cursor()
            self.w.setCursor(Qt.CursorShape.SizeAllCursor)
        elif not i:
            self._zeiger_weg()

    def _zeiger_weg(self):
        if self.zeiger is not None:
            self.w.setCursor(self.zeiger)
            self.zeiger = None

    def _druecken(self, ev, doppelt):
        if self._wuerfel(ev):
            return False
        i, griff, q = self._unter(ev)
        dreid = bool(getattr(self.s, "dreid", False))
        if not i and doppelt and not dreid and len(self.ids()) == 1:
            i = self.ids()[0]  # Wand, Raum …: FreeCAD meldet Doppelklicks auf unsere Teile nicht, der erste Klick hat das Teil gewählt
        if not i:
            return False
        if dreid and i not in self.ids() and "CAD" not in self.view.getNavigationType():
            return False  # bei anderer Mausbelegung dreht die linke Taste die Ansicht
        self.g.setFocus()
        self.druck = {"id": i, "griff": griff, "q": q, "ort": ev.position(), "strg": bool(ev.modifiers() & Qt.KeyboardModifier.ControlModifier), "doppelt": doppelt, "dreid": dreid}
        return True

    def _geklickt(self):
        """Losgelassen, ohne zu ziehen: auswählen, oder den Griff an den Zeiger hängen."""
        d, self.druck = self.druck, None
        o = self.s.nachId.get(d["id"])
        if not o:
            return
        if d["griff"]:
            return self._los(d).los()
        if d["doppelt"]:
            return QTimer.singleShot(0, lambda: o.ViewObject.Proxy.doubleClicked(o.ViewObject))
        if d["strg"]:
            (Gui.Selection.removeSelection if d["id"] in self.ids() else Gui.Selection.addSelection)(o)
        else:
            self._waehlen(o)
            alle = [] if d["dreid"] else self.alle_treffer(d["q"])
            self.stapel = alle if len(alle) > 1 and d["id"] in alle else []

    stapel = ()  # Teile übereinander an der zuletzt angeklickten Stelle, Tab geht sie durch

    @staticmethod
    def _waehlen(o):
        Gui.Selection.clearSelection()
        Gui.Selection.addSelection(o)

    def _los(self, d):
        """Werkzeug „ziehen“ starten, das Teil hängt am Zeiger."""
        ids = self.ids()
        if d["id"] not in ids:
            self._waehlen(self.s.nachId[d["id"]])
            ids = [d["id"]]
        w = werkzeuge.starten("ziehen", {"id": d["id"], "ids": ids, "still": True}, self._zu_ende)
        if d["dreid"]:
            w.ebene = d["q"][2]
        griff = d["griff"] or (("p", None, d["q"]) if len(ids) > 1 else w.strecke_bei(d["q"]))
        w.fassen(griff, tuple(d["q"][:2]))
        return w

    def _anfangen(self, ev):
        d = self.druck
        if (ev.position() - d["ort"]).manhattanLength() < AB:
            return True
        ids = self.ids()
        if not d["griff"] and not d["dreid"] and len(ids) == 1 and ids[0] in self.alle_treffer(d["q"]):
            d["id"] = ids[0]  # liegt mehreres übereinander, wird das gezogen, was schon gewählt ist
        if self.hand and self.hand.opt["id"] == d["id"] and self.hand.e()["typ"] not in ZIEHBAR and not d["griff"]:
            return True
        if d["dreid"] and d["id"] not in self.ids():
            return True  # in 3D erst auswählen, dann ziehen: dort liegt zu viel hintereinander
        self.druck = None
        self.zieht = self._los(d)
        return self._weiter(ev, QEvent.Type.MouseMove)

    def _weiter(self, ev, art):
        w, T = self.zieht, QEvent.Type
        if art in (T.MouseMove, T.MouseButtonRelease) and not w.beendet:
            x, y = self.ort(ev)
            w.roh = (w.im_raum(x, y) or w.roh) if w.in3d() else self.stelle(x, y)
            w.maus = ev.position().toPoint()
            w.umschalt, w.strg = bool(ev.modifiers() & Qt.KeyboardModifier.ShiftModifier), bool(ev.modifiers() & Qt.KeyboardModifier.ControlModifier)
        if art == T.MouseMove:
            if not w.beendet:
                w.bewegen()
            return True
        if art == T.MouseButtonRelease and ev.button() == Qt.MouseButton.LeftButton:
            self.zieht = None
            if not w.beendet:
                w.los()
                if not w.beendet:  # zurück an den Anfang gezogen: nichts ändern
                    w.abbruch()
            return True
        return art not in (T.Wheel, T.Leave)

    def _zu_ende(self, ergebnis):
        self.zeigen_spaeter((ergebnis or {}).get("warnung") or ())

    def zeigen_spaeter(self, warnung=()):
        def los():
            if self.lebt():
                self.zeigen()
                if not werkzeuge.aktiv:
                    self.sagen(warnung)
        QTimer.singleShot(0, los)

    def _taste(self, ev, art):
        """Leertaste dreht den gewählten Gegenstand, Tab wählt das nächste Teil darunter, Esc hebt die Auswahl auf."""
        h, k = self.hand, ev.key()
        if not h or ev.modifiers() & ~Qt.KeyboardModifier.KeypadModifier:
            return False
        dreht = k == Qt.Key.Key_Space and h.dreher()
        i = h.opt["id"]
        darunter = k == Qt.Key.Key_Tab and len(h.opt["ids"]) == 1 and i in self.stapel
        if not dreht and not darunter and k != Qt.Key.Key_Escape:
            return False
        ev.accept()
        if art == QEvent.Type.KeyPress and not ev.isAutoRepeat():
            if dreht:
                e = h.e()
                probe = kern.ruf("ziehen", "probe", json.loads(json.dumps({**self.s.projekt, "hintergrund": [], "elemente": [x for x in self.s.projekt["elemente"] if x["geschoss"] == e["geschoss"]]})), "drehen", [[e["id"]], 90, e["p"][:2]], [e["id"]])
                self.s.kern_aendern("Drehen", "bearbeiten", "drehen", [e["id"]], 90, e["p"][:2])
                self.zeigen_spaeter(probe["warnung"])
            elif darunter:
                nach = [x for x in self.stapel if x in self.s.nachId]
                self._waehlen(self.s.nachId[nach[(nach.index(i) + 1) % len(nach)]])
            else:
                Gui.Selection.clearSelection()
        return True


# --- Anschluss an die Oberfläche --------------------------------------------------------------
bereit = False  # nur im Arbeitsbereich „TGA“
_da = {}  # Dokumentname → Direkt


def _fuer(s):
    d = _da.get(s.doc.Name)
    if d and d.s is s and d.lebt():
        return d
    v = Gui.getDocument(s.doc.Name).activeView()
    if not hasattr(v, "graphicsView"):
        return None  # gerade ist keine Zeichnung vorn, zum Beispiel eine Tabelle
    _da[s.doc.Name] = d = Direkt(s, v)
    return d


def einschalten(an):
    global bereit
    bereit = an
    auffrischen()


_takt = QTimer()
_takt.setSingleShot(True)


def auffrischen(*_):
    """Nach Auswahl, Änderung, Geschoss- oder Ansichtswechsel: Griffe neu setzen. Mehrere Anlässe hintereinander zählen einmal."""
    _takt.start(0)


def _jetzt():
    from .dokument import Sitzung
    for n in [n for n in _da if n not in App.listDocuments()]:
        del _da[n]
    s = Sitzung.von() if App.ActiveDocument else None
    d = s and s.projekt and Gui.getDocument(s.doc.Name) and _fuer(s)
    if d:
        vorher = d.hand and d.hand.opt["ids"]
        d.zeigen()
        if (d.hand and d.hand.opt["ids"]) != vorher and not werkzeuge.aktiv:
            d.sagen()


_takt.timeout.connect(_jetzt)


def _werkzeug(werkzeug, text):
    """Ein Werkzeug fängt an oder ist fertig."""
    if werkzeug is None and text == "" or werkzeug and any(d.hand for d in _da.values()):
        auffrischen()


werkzeuge.hoerer.append(_werkzeug)
ansicht.wechsel.append(auffrischen)
