"""„Automatisch verbinden“ in der Zeichnung: anklicken, was angeschlossen werden soll, Vorschau ansehen, übernehmen.

Hier wird nur gezeigt und gemeldet. Was ein Klick bedeutet und den Weg rechnet das Fenster „Leitungen verlegen“
(web-app/public/cad/verbinden-fenster.js), weil der Browser um ein Vielfaches schneller rechnet als der Kern in FreeCAD.
Oben in der Zeichnung steht eine Leiste mit dem nächsten Schritt und den Knöpfen dazu.
"""
import math

import shiboken6
from pivy import coin
from PySide6.QtCore import QEvent, QObject, Qt, QTimer
from PySide6.QtWidgets import QFrame, QHBoxLayout, QLabel, QPushButton, QVBoxLayout

from . import ansicht, stil, werkzeuge
from .werkzeuge import FANG, _a, _lot


class Leiste(QFrame):
    """Liegt oben links über der Zeichnung. Die Knöpfe nehmen der Zeichnung die Tasten nicht weg."""
    def __init__(self, ueber, tun):
        super().__init__(ueber)
        self.ueber, self.tun, self.knoepfe = ueber, tun, {}
        self.setObjectName("tga_verbinden"); self.setAttribute(Qt.WidgetAttribute.WA_StyledBackground)
        w = stil.werte()
        self.setStyleSheet(stil.anziehen(self).styleSheet() + f"\nQFrame#tga_verbinden {{ background: {w['weiss']}; border: 1px solid {w['text']}; }}\nQLabel#titel {{ font-size: {w['groesse']}; font-weight: 600; }}")
        l = QVBoxLayout(self); l.setContentsMargins(14, 10, 14, 10); l.setSpacing(4)
        self.titel, self.text, self.warnung, self.schritt = (QLabel() for _ in range(4))
        for x in (self.titel, self.text, self.warnung, self.schritt):
            x.setWordWrap(True); x.setTextFormat(Qt.TextFormat.PlainText); l.addWidget(x)
        self.titel.setObjectName("titel"); self.warnung.setProperty("art", "meldung")
        self.reihe = QHBoxLayout(); self.reihe.setSpacing(6); l.addLayout(self.reihe)
        ueber.installEventFilter(self)

    def eventFilter(self, _, ev):
        if ev.type() == QEvent.Type.Resize:
            self.platz()
        return False

    def fuellen(self, titel, text, warnung, schritt, knoepfe):
        for x, t in ((self.titel, titel), (self.text, text), (self.warnung, warnung), (self.schritt, schritt)):
            x.setText(t); x.setVisible(bool(t))
        while self.reihe.count():
            w = self.reihe.takeAt(0).widget()
            if w:
                w.hide(); w.deleteLater()
        self.knoepfe = {}
        for k in knoepfe:
            b = QPushButton(k["text"]); b.setObjectName("haupt" if k.get("haupt") else "verbinden_" + k["id"]); b.setFocusPolicy(Qt.FocusPolicy.NoFocus); b.setMinimumHeight(30)
            b.clicked.connect(lambda _=0, i=k["id"]: self.tun(i))
            self.reihe.addWidget(b); self.knoepfe[k["id"]] = b
        self.reihe.addStretch(1)
        self.show(); self.raise_(); self.platz()
        QTimer.singleShot(0, self.platz)  # Qt kennt die Höhe neuer Knöpfe erst, wenn sie einmal gezeigt wurden

    def platz(self):
        if not shiboken6.isValid(self) or not shiboken6.isValid(self.ueber):
            return
        b = min(640, max(260, self.ueber.width() - 40))
        self.setFixedWidth(b)
        for x in self.children():
            if hasattr(x, "ensurePolished"):
                x.ensurePolished()
        self.layout().invalidate(); self.layout().activate()
        self.setFixedHeight(max(self.layout().totalHeightForWidth(b), self.layout().totalMinimumSize().height()))
        self.move(12, 12)  # links, rechts sitzt FreeCADs Ansichtswürfel


class Verbinden(werkzeuge.Werkzeug):
    name = "verbinden"
    hinweis = "Gegenstand, Raum oder Leitung anklicken. Was zu tun ist, steht oben in der Zeichnung."

    def __init__(self, *a):
        super().__init__(*a)
        self.b = {"titel": "Automatisch verbinden", "schritt": "Offene Anschlüsse werden gesucht …", "knoepfe": [], "ringe": []}
        self.ueber, self.shift, self.gezeichnet, self.versteckt, self.leiste, self.flaechen, self.schild, self.maus = None, False, None, [], None, [], None, None

    def an(self):
        super().an()
        self.leiste = Leiste(self.view.graphicsView(), self.tun)
        self.schild = QLabel(self.view.graphicsView()); self.schild.setObjectName("tga_schild"); self.schild.setStyleSheet(stil.blatt() + f"\nQLabel#tga_schild {{ background: {stil.farbe('weiss')}; border: 1px solid {stil.farbe('text')}; padding: 3px 6px; }}"); self.schild.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents)
        self.leiste.fuellen(self.b["titel"], "", "", self.b["schritt"], [])
        self.zeichne()
        self.view.graphicsView().setFocus()

    def aus(self):
        if self.beendet:
            return
        if self.leiste and shiboken6.isValid(self.leiste):
            self.leiste.ueber.removeEventFilter(self.leiste); self.leiste.hide(); self.leiste.deleteLater(); self.leiste = None
            self.schild.hide(); self.schild.deleteLater(); self.schild = None
            self._zurueck()
        super().aus()

    def _zurueck(self):
        if self.versteckt:
            self.versteckt = []
            ansicht.sichtbar(self.s)

    # --- vom Fenster
    def bild_setzen(self, b):
        self.bilder += 1
        if b.get("nr") != self.s.nr:  # die Zeichnung ist schon weiter, das Fenster schickt gleich ein neues Bild
            return
        self.b = b
        self._zurueck()
        for i in b.get("weg") or []:  # alte Leitungen, die ersetzt würden
            if i in self.s.nachId:
                self.s.nachId[i].ViewObject.Visibility = False; self.versteckt.append(i)
        self.leiste.fuellen(b["titel"], b.get("text") or "", "\n".join(b.get("warnung") or []), b["schritt"], b["knoepfe"])
        self.sag(b["schritt"])
        self.zeichne()

    def tun(self, was, **mehr):
        """An das Fenster melden. Ist es zu, geht es nicht weiter: dann neu öffnen."""
        self.view.graphicsView().setFocus()
        if was == "ende":
            return self.aus()
        if was == "oeffnen" or not self.opt["offen"]():
            if was != "oeffnen":
                return self.zu()
            from . import bruecke
            s = self.s
            self.aus()
            return bruecke.automatisch_verbinden(s)
        self.opt["sende"](was=was, **mehr)
        if was != "weiter":  # gerade geschlossen: FreeCAD merkt es erst daran, dass keine Antwort kommt
            n = self.bilder
            QTimer.singleShot(5000, lambda: self.zu() if not self.beendet and self.bilder == n else None)

    def zu(self):
        self.leiste.fuellen("Das Fenster „Leitungen verlegen“ antwortet nicht", "", "", "Dort wird der Weg gerechnet. Öffne es wieder, dann geht es hier weiter.", [{"id": "oeffnen", "text": "Fenster öffnen", "haupt": True}, {"id": "ende", "text": "Beenden"}])

    bilder = 0  # so viele Bilder hat das Fenster schon geschickt

    # --- Zeichnung
    def kandidaten(self):
        g, p = self.s.geschoss, self.s.projekt
        hier = [e for e in p["elemente"] if e["geschoss"] == g]
        self.nach = {e["id"]: e for e in hier}
        self.flaechen = []
        for e in hier:
            if e["typ"] == "gegenstand":
                q = [k for t in self.s.planbild.get(e["id"], []) if t.get("p") and not t.get("anschluss") for k in t["p"]]
                if q:
                    self.flaechen.append((e["id"], min(k[0] for k in q), min(k[1] for k in q), max(k[0] for k in q), max(k[1] for k in q)))

    def _geaendert(self, *_):
        if self.beendet:
            return
        if not shiboken6.isValid(self.leiste) or getattr(self.s, "dreid", False):  # Datei geschlossen, oder in 3D lässt sich nichts sicher anklicken
            return self.aus()
        self.kandidaten()
        self.b = {**self.b, "teile": [], "weg": [], "ringe": [], "markiert": [], "raum": None}
        self.ueber = None
        self._zurueck()
        self.zeichne()

    def treffer(self, q):
        """Was liegt unter dem Zeiger? Id oder None (dann zählt der Raum)."""
        r = self.r()
        stark = [(_a(e["p"], q), e["id"]) for e in self.nach.values() if e["typ"] == "strang"]
        rohr = [(_a(_lot(a, b, q), q), e["id"]) for e in self.nach.values() if e["typ"] == "leitung" for a, b in zip(e["punkte"], e["punkte"][1:])]
        ring = [(_a(x["p"], q), x["el"]) for x in self.b.get("ringe") or [] if x.get("el")]
        d, i = min(stark, default=(9e9, None))
        if d <= r:
            return i
        d, i = min(ring, default=(9e9, None))
        if d <= r * 0.8:
            return i
        d, rohrid = min(rohr, default=(9e9, None))
        rand = r * 0.3
        l = [((x1 - x0) * (y1 - y0), i) for i, x0, y0, x1, y1 in self.flaechen if x0 - rand <= q[0] <= x1 + rand and y0 - rand <= q[1] <= y1 + rand]
        if l:
            return min(l)[1]
        return rohrid if d <= r else None

    def umriss(self, i, farbe, b=2):
        e = self.nach.get(i)
        if not e:
            return []
        if e["typ"] == "leitung":
            return [{"p": [k[:2] for k in e["punkte"]], "farbe": farbe, "b": b + 3}]
        px = self.r() / FANG
        if e["typ"] == "strang":
            return [self.kreis(e["p"], 13 * px, farbe, b)]
        for j, x0, y0, x1, y1 in self.flaechen:
            if j == i:
                d = 4 * px
                return [{"p": [(x0 - d, y0 - d), (x1 + d, y0 - d), (x1 + d, y1 + d), (x0 - d, y1 + d)], "zu": True, "farbe": farbe, "b": b}]
        return []

    @staticmethod
    def kreis(p, r, farbe, b=2, voll=False):
        return {"p": [(p[0] + r * math.cos(k * math.pi / 8), p[1] + r * math.sin(k * math.pi / 8)) for k in range(16)], "zu": True, "fuell": voll, "farbe": farbe, "b": b}

    def zeichne(self):
        px, b = self.r() / FANG, self.b
        t, name, orange = [], "", stil.farbe("z-fang")
        if b.get("raum"):
            t.append({"p": b["raum"], "zu": True, "fuell": True, "farbe": stil.farbe("z-bereich"), "b": 2})
        t += [{**x, "b": 4} for x in b.get("teile") or []]
        for i in b.get("markiert") or []:
            t += self.umriss(i, stil.farbe("z-vorschau"))
        for x in b.get("ringe") or []:
            t.append(self.kreis(x["p"], (7 if x.get("voll") else 6) * px, x["farbe"], 3 if x.get("voll") else 2, x.get("voll")))
        for i in b.get("fest") or []:
            e = self.nach.get(i)
            if e:
                a, c = max(zip(e["punkte"], e["punkte"][1:]), key=lambda s: _a(s[0], s[1]))
                x, y = (a[0] + c[0]) / 2, (a[1] + c[1]) / 2
                t += [{"p": [(x + u * 5 * px, y + v * 5 * px) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], "zu": True, "fuell": True, "farbe": orange, "b": 2}, {"t": "fest", "x": x - 6 * px, "y": y - 2 * px, "h": 9, "farbe": orange}]
        if self.ueber and self.roh:
            e = self.nach.get(self.ueber)
            t += self.umriss(self.ueber, stil.farbe("z-spur"))
            name = (b.get("namen") or {}).get(self.ueber) or (e and (self.s.nachId[self.ueber].Label + (": Ziel wählen" if b.get("belegt") else "")))
        self.zeige(t)
        self.schild_zeigen(name)
        self.gezeichnet = (self.ueber, round(px, 7))

    def schild_zeigen(self, text):
        """Name neben dem Zeiger, immer ganz im Bild."""
        if not self.schild:
            return
        self.schild.setVisible(bool(text and self.maus))
        if text and self.maus:
            self.schild.setText(text); self.schild.adjustSize()
            g = self.schild.parentWidget()
            self.schild.move(max(4, min(self.maus[0] + 16, g.width() - self.schild.width() - 4)), max(4, min(self.maus[1] + 18, g.height() - self.schild.height() - 4)))

    def _zeig(self, ev):
        super()._zeig(ev)
        x, y = ev.getPosition().getValue()
        g = self.view.graphicsView()
        f = g.devicePixelRatio()
        self.maus = (int(x / f), int(g.height() - y / f))

    # --- Maus und Tasten
    def bewegen(self):
        if self.roh is None:
            return
        self.ueber = self.treffer(self.roh)
        if self.ueber or self.gezeichnet != (self.ueber, round(self.r() / FANG, 7)):
            self.zeichne()

    def klick(self):
        if not self.b.get("rechnet") or self.strg:
            self.tun("klick", el=self.treffer(self.roh), punkt=list(self.roh), strg=self.strg)

    def abschluss(self):  # Rechtsklick
        if self.b.get("wahl"):
            self.tun("nehmen")
        elif not self.b.get("belegt"):
            self.aus()

    def _ereignis(self, ruf):
        ev = ruf.getEvent()
        K = coin.SoKeyboardEvent
        if not self.beendet and ev.isOfType(K.getClassTypeId()) and ev.getKey() in (K.LEFT_SHIFT, K.RIGHT_SHIFT):
            if ev.getState() == coin.SoButtonEvent.DOWN:
                self.shift = True
            elif self.shift:  # nur angetippt
                self.shift = False
                self.tun("weiter", wert=1)
            return
        if ev.isOfType(K.getClassTypeId()) or ev.isOfType(coin.SoMouseButtonEvent.getClassTypeId()):
            self.shift = False
        super()._ereignis(ruf)

    def _taste(self, ev):
        k, K = ev.getKey(), coin.SoKeyboardEvent
        if k == K.ESCAPE:
            self.tun("leeren") if self.b.get("belegt") and self.opt["offen"]() else self.aus()
        elif k in (K.RETURN, K.PAD_ENTER, K.ENTER):
            if self.b.get("wahl"):
                self.tun("nehmen")
        else:
            return False
        return True

    def tab(self, zurueck):
        self.shift = False
        if self.b.get("wahl"):
            self.tun("weiter", wert=-1 if zurueck else 1)


werkzeuge.ALLE[Verbinden.name] = Verbinden
