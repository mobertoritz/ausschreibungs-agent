"""Zeichenwerkzeuge im Grundriss: Leitung, Gegenstand, Steigstrang, Bereich, Text, Maß, Verschieben, Griffe.

Gemeinsam: Linksklick setzt, Rechtsklick oder Eingabetaste schließt ab, Esc bricht ab, Rückschritt nimmt den letzten Punkt weg.
Zahl tippen und Eingabetaste: genaue Länge in Metern in der Richtung, in die der Zeiger gerade zeigt.
"""
import json
import math
import time
import traceback

import FreeCAD as App
import FreeCADGui as Gui
from pivy import coin
from PySide6.QtCore import QEvent, QObject, Qt, QTimer
from PySide6.QtWidgets import QAbstractSpinBox, QApplication, QLineEdit, QPlainTextEdit, QTextEdit

from . import ansicht, fangen, kern, start, stil
from .stil import QInputDialog

M = 1000.0
FANG = 14  # Pixel bei 100 % Bildschirmskalierung
aktiv = None
optionen = {"medium": "sw", "dn": {}, "z": {}, "rohrart": {}, "gefaelle": 1.0, "winkel": True, "beschriften": True, "fang_an": True, "fang": dict.fromkeys(fangen.ARTEN, True), "pfeil": "durch_ab", "art": "wc", "vorlagen": {}}  # merkt sich die Tafel „Zeichnen“
hoerer = []  # Tafel: neuer Hinweis oder anderes Werkzeug


def _hinweis(text):
    for h in hoerer:
        h(aktiv, text)


def passt(a, b):
    m = kern.medien()
    return a == b or m[a]["gruppe"] == m[b]["gruppe"] or {a, b} == {"mw", "rw"}


def dn_vorgabe(medium):
    return optionen["dn"].get(medium) or kern.medien()[medium]["dn"]


def rohr(s, medium, dn=None):
    """Rohrart und lieferbare Nennweite für eine neue Leitung oder einen Strang"""
    art = optionen["rohrart"].get(medium) or ""
    gilt = art or kern.ruf("rohre", "rohrVorgabe", {"einstellungen": s.projekt.get("einstellungen") or {}}, kern.medien()[medium]["gewerk"])
    return {"dn": kern.ruf("rohre", "dnPassend", gilt, dn or dn_vorgabe(medium)), **({"rohrart": art} if art else {})}


def z_vorgabe(medium):
    std = {"abwasser": 0.05, "trinkwasser": 0.1, "heizung": 0.08}
    return optionen["z"].get(medium, std[kern.medien()[medium]["gewerk"]])


def _a(p, q):
    return math.hypot(p[0] - q[0], p[1] - q[1])


def _lot(a, b, p):
    dx, dy = b[0] - a[0], b[1] - a[1]
    l2 = dx * dx + dy * dy
    t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) if l2 else 0
    return (a[0] + dx * t, a[1] + dy * t)


P = lambda: App.ParamGet("User parameter:BaseApp/Preferences/Mod/TGA")


def fang_laden():
    try:
        w = json.loads(P().GetString("Fang", "") or "{}")
        optionen["fang_an"] = bool(w.get("an", True))
        optionen["fang"].update({k: bool(v) for k, v in w.items() if k in fangen.ARTEN})
    except (ValueError, AttributeError):
        pass  # unlesbar: Vorgaben gelten


def fang_setzen(**neu):
    """Fangarten oder an=True/False. Bleibt auf diesem PC gemerkt."""
    if "an" in neu:
        optionen["fang_an"] = bool(neu.pop("an"))
    optionen["fang"].update(neu)
    P().SetString("Fang", json.dumps({"an": optionen["fang_an"], **optionen["fang"]}))
    for h in fang_hoerer:
        h()


fang_hoerer = []  # Tafel: Schalter nachziehen
fang_laden()


class _TabFang(QObject):
    """Qt nimmt sich die Tab-Taste zum Wechseln zwischen Fenstern, in der Zeichnung käme sie sonst nie an."""
    def eventFilter(self, _, ev):
        if ev.type() == QEvent.Type.MouseButtonPress and aktiv:
            _kein_langdruck()
        if ev.type() == QEvent.Type.ShortcutOverride and aktiv and ev.text().isprintable() and ev.text() and not ev.modifiers() & (Qt.KeyboardModifier.ControlModifier | Qt.KeyboardModifier.AltModifier):
            ev.accept()  # sonst dreht FreeCAD bei 0 bis 6 die Ansicht und blendet mit der Leertaste aus, statt das Werkzeug zu bedienen
            return True
        if ev.type() in (QEvent.Type.KeyPress, QEvent.Type.ShortcutOverride) and ev.key() == Qt.Key.Key_F3 and aktiv:  # wie in AutoCAD: Objektfang an und aus
            ev.accept()
            if ev.type() == QEvent.Type.KeyPress and not ev.isAutoRepeat():
                fang_setzen(an=not optionen["fang_an"])
                aktiv.sag("Objektfang ist " + ("an." if optionen["fang_an"] else "aus. Anschlüsse und Leitungen fangen weiter."))
                aktiv.bewegen()
            return True
        if ev.type() == QEvent.Type.KeyPress and ev.key() in (Qt.Key.Key_Tab, Qt.Key.Key_Backtab) and aktiv:
            aktiv.tab(ev.key() == Qt.Key.Key_Backtab)
            return True
        return False


def _kein_langdruck():
    """Eine Sekunde gedrückt halten öffnet in FreeCAD ein Auswahlmenü und schluckt das Loslassen. Mitten im Zeichnen stört das.
    FreeCAD liest die Einstellung nur beim Drücken, also ist sie bloß für diesen einen Moment aus und bleibt sonst, wie sie war."""
    g = App.ParamGet("User parameter:BaseApp/Preferences/View")
    if g.GetBool("EnableLongPressClarifySelection", True):
        g.SetBool("EnableLongPressClarifySelection", False)
        QTimer.singleShot(0, lambda: g.SetBool("EnableLongPressClarifySelection", True))


def _auswaehlbar(view, an):
    """FreeCADs eigene Auswahl per Klick. Solange ein Werkzeug läuft, ist sie aus: Sonst nimmt FreeCAD manchmal das
    Loslassen der Maus für sich, wählt die Wand darunter aus und das Werkzeug erfährt nichts vom Loslassen."""
    v = view.getViewer()
    for o in (view, v):  # sonst klappt beim Rechtsklick, der ein Werkzeug abschließt, zusätzlich FreeCADs Menü auf
        if hasattr(o, "setPopupMenuEnabled"):
            o.setPopupMenuEnabled(an)
    g = view.getSceneGraph()
    for i in range(g.getNumChildren()):
        f = g.getChild(i).getField("selectionEnabled")
        if f:
            f.setValue(an)


_plaene = {}  # Raster der hinterlegten Pläne: Aufbau dauert bei großen Plänen, sie ändern sich aber selten


def _plan_raster(s, h):
    schl = (s.doc.Name, h["id"])
    stand = json.dumps([s.hintergrund[h["id"]].Datei, h.get("drehung"), h.get("faktor"), h.get("p")])
    if _plaene.get(schl, ("",))[0] != stand:
        w, f = math.radians(h.get("drehung") or 0), h.get("faktor") or 1
        c, si, (x0, y0), x = math.cos(w) * f, math.sin(w) * f, h.get("p") or (0, 0), fangen.Raster()
        o = lambda a, b: (x0 + a * c - b * si, y0 + a * si + b * c)
        for l in s.hintergrund_lesen(h["id"]).get("linien", [])[:60000]:
            x.strecke(o(l[0], l[1]), o(l[2], l[3]))
        _plaene[schl] = (stand, x)
    return _plaene[schl][1]


class Werkzeug:
    name = ""
    hinweis = ""
    dreid = False  # True = läuft auch in der 3D-Ansicht
    gid = None  # Geschoss, in dem gefangen wird. None = das gewählte
    auswahl_bleibt = False
    fangweite = 1.0  # Anteil von FANG
    nur_rohre = False  # True = nur Anschlüsse und Leitungen fangen, keine Ecken und Kanten

    def __init__(self, s, opt, fertig):
        self.s, self.opt, self.fertig = s, opt, fertig
        self.punkte, self.zahl, self.zeiger, self.roh = [], "", None, None
        self.ergebnis = None
        self.ohne, self.spuren, self.zuletzt, self.hilfslinien, self.fname = set(), [], None, [], ""
        self.view = Gui.getDocument(s.doc.Name).activeView()
        self.bild = coin.SoSeparator()
        self.rueck = None

    # --- Lebenslauf
    def an(self):
        self.view.getSceneGraph().addChild(self.bild)
        self.rueck = self.view.addEventCallbackPivy(coin.SoEvent.getClassTypeId(), self._ereignis)
        g = self.view.graphicsView()
        self.fang_tab, self.fang_an = _TabFang(), (g, g.viewport())
        for w in self.fang_an:
            w.installEventFilter(self.fang_tab)
        self.kandidaten()
        self.s.hoerer.append(self._geaendert)
        ansicht.wechsel.append(self._geaendert)
        if not self.auswahl_bleibt:
            Gui.Selection.clearSelection()
        _auswaehlbar(self.view, False)
        self.sag()

    def aus(self):
        global aktiv
        aktiv = None
        self.beendet = True
        self.bild.removeAllChildren()
        if not self.gedrueckt:
            QTimer.singleShot(0, self._abmelden)
        for l in (self.s.hoerer, ansicht.wechsel):
            if self._geaendert in l:
                l.remove(self._geaendert)
        _hinweis("")
        if self.fertig:
            self.fertig(self.ergebnis)

    beendet = gedrueckt = False
    nach_loslassen = False  # True = beim Klick kann ein Dialog aufgehen. Dann zählt erst das Loslassen, siehe _spaeter
    _meldung = None

    def _spaeter(self, fn):
        """Dialoge nie öffnen, solange die Maustaste unten ist: Das Loslassen landet sonst im Dialog, FreeCAD hält die Taste
        für lang gedrückt und startet nach einer Sekunde mitten im Dialog seine eigene Auswahl. Danach hängt das Werkzeug."""
        def los():
            if self.beendet:
                return
            try:
                fn()
            except Exception as x:
                self._fehler(x)
        QTimer.singleShot(0, los)

    def _fehler(self, x):
        App.Console.PrintError(traceback.format_exc())
        self._meldung = str(x)
        self.abbruch()
        if not self.gedrueckt:
            self._melden()

    def _melden(self):
        text, self._meldung = self._meldung, None
        if text:
            from .befehle import fehler
            QTimer.singleShot(0, lambda: fehler(text))

    def _abmelden(self):
        """Erst nach dem Loslassen der Taste, sonst bekommt FreeCAD ein Loslassen ohne Drücken und wählt etwas aus."""
        try:
            for w in self.fang_an:
                w.removeEventFilter(self.fang_tab)
            self.view.removeEventCallbackPivy(coin.SoEvent.getClassTypeId(), self.rueck)
            self.view.getSceneGraph().removeChild(self.bild)
            if not (aktiv and aktiv.view == self.view):
                _auswaehlbar(self.view, True)
        except Exception:
            pass  # Ansicht wurde geschlossen

    def _geaendert(self, *_):
        self.kandidaten()

    def sag(self, text=None):
        _hinweis((f"Länge: {self.zahl} m, Eingabetaste setzt den Punkt" if self.zahl else text) or self.hinweis)

    # --- Fangen
    def kandidaten(self):
        g, p = self.gid or self.s.geschoss, self.s.projekt
        self.anschl = [a for a in kern.anschluesse(p, g)]
        hier = [e for e in p["elemente"] if e["geschoss"] == g]
        self.rohre = [e for e in hier if e["typ"] == "leitung"]
        self.waende = [(e, self.s.planbild[e["id"]][0]["p"]) for e in hier if e["typ"] == "wand" and self.s.planbild.get(e["id"])]
        self.oeffnungen = [e for e in hier if e["typ"] == "oeffnung"]
        sicht, x = {l["id"] for l in p["layer"] if l["sichtbar"]}, fangen.Raster()
        for e in hier:
            if e["layer"] not in sicht or e["typ"] in ("leitung", "strang", "text", "mass"):
                continue
            if e["typ"] in ("bereich", "linie", "raum"):
                x.zug(e.get("umriss") or e.get("punkte") or [], "umriss" in e or e.get("geschlossen"), e["id"])
                continue
            teile = [k for k in self.s.planbild.get(e["id"], []) if k.get("p") and not k.get("anschluss")]
            for k in teile[:1] if e["typ"] == "wand" else teile:
                x.zug(k["p"], k.get("zu"), e["id"])
            if e["typ"] == "durchbruch":
                x.punkt(e["p"], "zentrum", e["id"])
        self.raster = [x] + [_plan_raster(self.s, h) for h in p.get("hintergrund", []) if h["geschoss"] == g and h["art"] == "vektor" and h["id"] in self.s.hintergrund and h.get("sichtbar", True) and "plan" in sicht]

    def r(self):
        """Fangabstand in Metern beim jetzigen Zoom."""
        return FANG * Gui.getMainWindow().devicePixelRatioF() * self.view.getCameraNode().height.getValue() / max(self.view.getSize()[1], 1) / M

    def fang(self, p, medium=None, rohr=True, alle=False):
        """Liefert (Punkt, Art, Bezug). Art: anschluss | ende | rohr | ecke | mitte | schnitt | zentrum | lot | kante | flucht | frei."""
        erg = self._fang(p, medium, rohr, alle)
        q, art, _ = erg
        if art in ("anschluss", "ende", "ecke", "mitte", "schnitt", "zentrum"):  # hier kurz stehen bleiben merkt den Punkt für die Flucht
            if not self.zuletzt or _a(self.zuletzt[0], q) > 1e-6:
                self._spur()
                self.zuletzt = (q, time.monotonic())
        else:
            self._spur()
        return erg

    def _spur(self):
        if self.zuletzt and time.monotonic() - self.zuletzt[1] > 0.5:
            self.spuren = [self.zuletzt[0]] + [s for s in self.spuren if _a(s, self.zuletzt[0]) > 0.01][:2]
        self.zuletzt = None

    def _fang(self, p, medium, rohr, alle):
        r, self.hilfslinien, self.fname = self.r() * self.fangweite, [], ""
        an = {k for k, v in optionen["fang"].items() if v} if optionen["fang_an"] and not self.nur_rohre else set()
        def best(l):
            l = [(d, x) for d, x in l if d <= r]
            return min(l, key=lambda x: x[0])[1] if l else None
        x = best([(_a(a["p"], p), a) for a in self.anschl if a["el"] not in self.ohne and (alle or medium is None or passt(a["medium"], medium))])
        if x:
            return (x["p"][0], x["p"][1]), "anschluss", x
        nah = []
        if rohr:
            rohre = [e for e in self.rohre if e["id"] not in self.ohne and (medium is None or passt(e["medium"], medium))]
            x = best([(_a(q, p), (q, e)) for e in rohre for q in e["punkte"]])
            if x:
                return (x[0][0], x[0][1]), "ende", x[1]
            nah = [(d, e, a, b) for e in rohre for a, b in zip(e["punkte"], e["punkte"][1:]) for d in [_a(_lot(a, b, p), p)] if d <= r]
        andere = [(a[:2], b[:2]) for e in self.rohre if e["id"] not in self.ohne for a, b in zip(e["punkte"], e["punkte"][1:]) if _a(_lot(a, b, p), p) <= r]
        if nah:
            linien = [(u, v) for x in self.raster for u, v, el in x.nahe(p, min(r, 3))[1] if el not in self.ohne] if "schnitt" in an else []
            besonders = [(_a(q, p), (q, e, "mitte")) for _, e, a, b in nah if "mitte" in an and _a(a, b) > 0.08 for q in [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)]]
            besonders += [(_a(q, p) * 0.9, (q, e, "schnitt")) for _, e, a, b in nah if "schnitt" in an for u, v in linien + andere for q in [fangen.kreuz(a, b, u, v)] if q]
            x = best([(d * 1.6, k) for d, k in besonders])  # nur aus der Nähe, sonst käme man auf der Leitung kaum an andere Stellen
            if x:
                self.fname = fangen.NAMEN[x[2]]
                return (round(x[0][0], 4), round(x[0][1], 4)), "rohr", x[1]
            q, e = best([(_a(q, p), (q, e)) for _, e, a, b in nah for q in [self._auf(a, b, p)]]) or (None, None)
            if q:
                return q, "rohr", e
        von, w = self.punkte[-1] if self.punkte else None, None
        if von and optionen["winkel"]:
            w = round(math.atan2(p[1] - von[1], p[0] - von[0]) / (math.pi / 4)) * math.pi / 4
        if self.umschalt:  # frei zeichnen: nur feste Punkte
            an -= {"lot", "kante", "flucht"}
        x = fangen.suche(self.raster, p, r, an, self.ohne, von, w, andere, self.spuren) if an else None
        if x:
            q, art, self.hilfslinien = x
            return (round(q[0], 4), round(q[1], 4)), art, None
        return (round(p[0], 3), round(p[1], 3)), "frei", None

    umschalt = strg = False

    def _auf(self, a, b, p):
        """Punkt auf der Strecke. Vom letzten Punkt aus bevorzugt rechtwinklig oder unter 45°."""
        q = _lot(a, b, p)
        if self.punkte:
            v, l = self.punkte[-1], _a(a, b) or 1
            u, bester = ((b[0] - a[0]) / l, (b[1] - a[1]) / l), None
            f = _lot((a[0] - u[0] * 1e3, a[1] - u[1] * 1e3), (b[0] + u[0] * 1e3, b[1] + u[1] * 1e3), v)
            h = _a(v, f)
            for d in (0, h, -h):
                z = (f[0] + u[0] * d, f[1] + u[1] * d)
                if _a(z, _lot(a, b, z)) < 1e-6 and _a(z, p) < self.r() * 1.6 and (bester is None or _a(z, p) < _a(bester, p)):
                    bester = z
            q = bester or q
        return (round(q[0], 4), round(q[1], 4))

    def richten(self, p):
        """Freie Punkte auf 45°-Richtungen zum letzten Punkt ziehen, Länge auf ganze Zentimeter."""
        if not self.punkte or not optionen["winkel"]:
            return p
        a = self.punkte[-1]
        l, w = _a(a, p), math.atan2(p[1] - a[1], p[0] - a[0])
        w2 = round(w / (math.pi / 4)) * math.pi / 4
        l2 = round(l * math.cos(w - w2), 2)
        return (round(a[0] + math.cos(w2) * l2, 4), round(a[1] + math.sin(w2) * l2, 4))

    def an_die_wand(self, p, art, halb=0, fenster=0.3):
        """Nächste Wandfläche: (Punkt, Drehung mit dem Rücken zur Wand) oder None. halb: so weit bleibt die Mitte von den Enden der Fläche weg.
        fenster: so nah rastet ein Heizkörper mittig unters Fenster."""
        best = None
        for w, u in self.waende:
            laengs = (w["b"][0] - w["a"][0], w["b"][1] - w["a"][1])
            for a, b in zip(u, u[1:] + u[:1]):
                d = (b[0] - a[0], b[1] - a[1])
                if abs(d[0] * laengs[1] - d[1] * laengs[0]) > 1e-6 * (abs(d[0]) + abs(d[1]) + 1):
                    continue  # Stirnseite
                l = math.hypot(*d)
                if 0 < 2 * halb < l:
                    a, b = (a[0] + d[0] / l * halb, a[1] + d[1] / l * halb), (b[0] - d[0] / l * halb, b[1] - d[1] / l * halb)
                q = _lot(a, b, p)
                if _a(q, p) < max(0.45, self.r()) and (best is None or _a(q, p) < best[0]):
                    c = _lot(w["a"], w["b"], q)
                    best = (_a(q, p), q, math.degrees(math.atan2(q[1] - c[1], q[0] - c[0])) - 90, w)
        if not best:
            return None
        _, q, grad, w = best
        if art in ("heizkoerper", "roehrenheizkoerper"):  # mittig unters Fenster
            l = _a(w["a"], w["b"]) or 1
            for o in self.oeffnungen:
                if o["wand"] == w["id"] and o["art"] == "fenster":
                    t = o["abstand"] / l
                    m = (w["a"][0] + (w["b"][0] - w["a"][0]) * t, w["a"][1] + (w["b"][1] - w["a"][1]) * t)
                    n = (math.cos(math.radians(grad + 90)) * w["dicke"] / 2, math.sin(math.radians(grad + 90)) * w["dicke"] / 2)
                    m = (m[0] + n[0], m[1] + n[1])
                    if _a(m, q) < fenster:
                        q = m
        return (round(q[0], 3), round(q[1], 3)), grad

    # --- Vorschau
    def zeige(self, teile, farbe=""):
        """teile: [{p, zu?, fuell?, farbe?, b? (Linienbreite), raum? (p hat eine Höhe, sie gilt in 3D), geschoss? (Grundriss zeigt nur das gewählte)} | {t, x, y}]"""
        self.bild.removeAllChildren()
        b = coin.SoLightModel(); b.model = coin.SoLightModel.BASE_COLOR
        self.bild.addChild(b)
        z = max(g["z"] + g["hoehe"] for g in self.s.projekt["geschosse"]) * M + 100
        dreid = getattr(self.s, "dreid", False)
        for t in teile:
            if not dreid and t.get("geschoss", self.s.geschoss) != self.s.geschoss:
                continue  # im Grundriss nur das eigene Geschoss
            f = ansicht.rgb(t.get("farbe") or farbe or stil.farbe("z-vorschau"))
            if "t" in t:
                px = self.r() / FANG
                self.bild.addChild(ansicht.ElementAnsicht._text({"t": t["t"], "x": t["x"] + 14 * px, "y": t["y"] + 14 * px, "h": t.get("h", 10) * px, "anker": "l"}, f, z))
                continue
            p = list(t["p"]) + ([t["p"][0]] if t.get("zu") else [])
            if len(p) < 2:
                continue
            if t.get("fuell") and len(p) > 3:
                self.bild.addChild(ansicht.ElementAnsicht._flaeche(t["p"], f, 0.75, z))
            s, c, d, l = coin.SoSeparator(), coin.SoBaseColor(), coin.SoDrawStyle(), coin.SoLineSet()
            c.rgb.setValue(f); d.lineWidth = t.get("b") or 2; l.numVertices.setValue(len(p))
            for n in (c, d, ansicht._koord(p, z, t.get("raum") and dreid), l):
                s.addChild(n)
            self.bild.addChild(s)

    def marke(self, q, art):
        """Fangzeichen wie in AutoCAD: Quadrat = Ende oder Ecke, Dreieck = Mitte, Kreuz = Schnittpunkt, Kreis = Mittelpunkt, Winkel = Lot, Sanduhr = Kante. Grün = verbindet."""
        px = self.r() / FANG
        d, (x, y) = px * 7, q[:2]
        spur = [{"p": [(s[0] + k * px * 5, s[1] + l * px * 5), (s[0] - k * px * 5, s[1] - l * px * 5)], "farbe": stil.farbe("z-spur")} for s in self.spuren for k, l in ((1, 0), (0, 1))]
        if art not in fangen.NAMEN:
            return spur
        name = self.fname or fangen.NAMEN[art]
        zeichen = {"Mitte": "mitte", "Schnittpunkt": "schnitt"}.get(name, art)
        f = stil.farbe("z-fest") if art in ("anschluss", "ende", "rohr") else stil.farbe("z-fang")
        v = lambda *k: [(x + a * d, y + b * d) for a, b in k]
        kreuz = [v((-1, -1), (1, 1)), v((-1, 1), (1, -1))]
        formen = {"mitte": [v((-1, -0.8), (1, -0.8), (0, 1), (-1, -0.8))], "schnitt": kreuz, "rohr": kreuz, "flucht": kreuz, "zentrum": [v(*[(math.cos(i * math.pi / 8), math.sin(i * math.pi / 8)) for i in range(17)])],
                  "lot": [v((-1, 1), (-1, -1), (1, -1)), v((-1, 0), (0, 0), (0, -1))], "kante": [v((-1, -1), (1, -1), (-1, 1), (1, 1), (-1, -1))]}.get(zeichen, [v((-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1))])
        return spur + [{"p": [a, b], "farbe": stil.farbe("z-spur"), "b": 1} for a, b in self.hilfslinien] + [{"p": k, "farbe": f} for k in formen] + [{"t": name, "x": x, "y": y - 40 * px, "farbe": f, "h": 9}]

    # --- Ereignisse
    def _ereignis(self, ruf):
        ev = ruf.getEvent()
        try:
            if self.beendet:
                if ev.isOfType(coin.SoMouseButtonEvent.getClassTypeId()):
                    ruf.setHandled()
                    if ev.getState() == coin.SoButtonEvent.UP and self.gedrueckt:
                        self.gedrueckt = False
                        QTimer.singleShot(0, self._abmelden)
                        self._melden()
                return
            if ev.isOfType(coin.SoLocation2Event.getClassTypeId()):
                self._zeig(ev)
                self.bewegen()
                return
            if ev.isOfType(coin.SoMouseButtonEvent.getClassTypeId()):
                b, runter = ev.getButton(), ev.getState() == coin.SoButtonEvent.DOWN
                if b in (coin.SoMouseButtonEvent.BUTTON1, coin.SoMouseButtonEvent.BUTTON2):
                    self.gedrueckt = runter
                if b == coin.SoMouseButtonEvent.BUTTON1:
                    self._zeig(ev)
                    ruf.setHandled()
                    if self.nach_loslassen:
                        if not runter:
                            self._spaeter(self.klick)
                    else:
                        (self.klick if runter else self.los)()
                    if not runter:
                        self._melden()
                elif b == coin.SoMouseButtonEvent.BUTTON2:
                    ruf.setHandled()
                    if not runter:
                        self._spaeter(self.abschluss) if self.nach_loslassen else self.abschluss()
                return
            if ev.isOfType(coin.SoKeyboardEvent.getClassTypeId()) and ev.getState() == coin.SoButtonEvent.DOWN:
                if self._taste(ev):
                    ruf.setHandled()
        except Exception as x:
            self._fehler(x)

    def _zeig(self, ev):
        x, y = ev.getPosition().getValue()
        q = self.view.getPoint(int(x), int(y))
        self.roh = (q.x / M, q.y / M)
        self.umschalt, self.strg = bool(ev.wasShiftDown()), bool(ev.wasCtrlDown())

    def _taste(self, ev):
        k, z = ev.getKey(), ev.getPrintableCharacter()
        K = coin.SoKeyboardEvent
        if k == K.ESCAPE:
            self.abbruch()
        elif k in (K.RETURN, K.PAD_ENTER):
            if self.zahl:
                try:
                    l = float(self.zahl.replace(",", "."))
                except ValueError:
                    l = 0
                self.zahl = ""
                self.laenge(l) if l > 0 else None
            else:
                self.abschluss()
        elif k == K.BACKSPACE:
            if self.zahl:
                self.zahl = self.zahl[:-1]
            elif self.punkte:
                self.punkte.pop()
            self.bewegen()
        elif self.punkte and (z.isdigit() or z in ",."):
            self.zahl += z
        else:
            return self.taste(k, z)
        self.sag() if aktiv is self else None
        return True

    def laenge(self, l):
        if self.punkte and self.roh:
            a, b = self.punkte[-1], self.richten(self.roh)
            d = _a(a, b)
            if d > 1e-6:
                self.setzen((round(a[0] + (b[0] - a[0]) / d * l, 4), round(a[1] + (b[1] - a[1]) / d * l, 4)), "frei", None)

    # --- vom Werkzeug auszufüllen
    def klick(self): pass
    def los(self): pass
    def bewegen(self): pass
    def setzen(self, q, art, x): pass
    def taste(self, k, z): return False
    def tab(self, zurueck): self.taste(coin.SoKeyboardEvent.TAB, "")
    def abschluss(self): self.aus()
    def abbruch(self): self.aus()


class Leitung(Werkzeug):
    name = "leitung"
    hinweis = "Startpunkt anklicken. Anschlüsse und Leitungen fangen, Länge kann getippt werden. Rechtsklick beendet."

    def __init__(self, *a):
        super().__init__(*a)
        self.variante, self.ueber = 0, []

    def m(self):
        return self.opt.get("medium") or optionen["medium"]

    def weg(self):
        a = self.punkte[-1]
        q, art, x = self.fang(self.roh, self.m())
        if optionen["winkel"]:
            if art == "frei" and not self.umschalt:
                return [a, self.richten(self.roh)], art, x
            w = kern.ruf("bearbeiten", "knick", list(a), list(q), self.variante)
            return [tuple(k[:2]) for k in w], art, x
        return [a, q], art, x

    def bewegen(self):
        if self.roh is None:
            return
        f = next((l["farbe"] for l in self.s.projekt["layer"] if l["id"] == self.m()), stil.farbe("z-vorschau"))
        if not self.punkte:
            q, art, _ = self.fang(self.roh, self.m(), alle=True)
            return self.zeige(self.marke(q, art), f)
        w, art, _ = self.weg()
        l = sum(_a(a, b) for a, b in zip(w, w[1:]))
        self.zeige([{"p": self.punkte, "b": 4}, {"p": w, "b": 3}, {"t": f"{l:.2f} m".replace(".", ","), "x": w[-1][0], "y": w[-1][1]}] + self.marke(w[-1], art), f)

    def klick(self):
        if not self.punkte:
            q, art, x = self.fang(self.roh, self.m())
            if art != "anschluss":  # auf dem Anschluss eines anderen Mediums begonnen: Medium übernehmen
                q2, art2, x2 = self.fang(self.roh, None, rohr=False)
                if art2 == "anschluss" and art == "frei":
                    q, art, x = q2, art2, x2
                    optionen["medium"] = self.opt["medium"] = x["medium"]
            if art == "anschluss" and x.get("dn") and self.m() not in optionen["dn"]:
                self.dn = x["dn"]
            self.punkte = [q]
            return self.sag(f"{kern.medien()[self.m()]['name']}: nächsten Punkt anklicken. Tab wechselt den Knick, Rückschritt nimmt einen Punkt weg.")
        w, art, x = self.weg()
        self._dazu(w[1:], art)

    def setzen(self, q, art, x):
        self._dazu([q], art)

    def _dazu(self, w, art):
        w = [q for q in w if _a(q, self.punkte[-1]) > 0.002]
        if not w:
            return
        self.punkte += w
        self.variante = 0
        if art in ("anschluss", "ende", "rohr"):  # angeschlossen: Leitung ist fertig, Werkzeug bleibt
            self.speichern()
        self.bewegen()

    def taste(self, k, z):
        if k == coin.SoKeyboardEvent.TAB:
            self.variante = (self.variante + 1) % 4
            self.bewegen()
            return True
        return False

    def speichern(self):
        p, self.punkte = self.punkte, []
        if len(p) < 2:
            return
        m = self.m()
        ab = kern.medien()[m]["gewerk"] == "abwasser" and m != "lu"
        e = kern.ruf("modell", "neuesElement", "leitung", {"geschoss": self.s.geschoss, "medium": m, "layer": m, **rohr(self.s, m, getattr(self, "dn", None)), "z": z_vorgabe(m), "punkte": kern.ruf("bearbeiten", "bereinigen", [list(q) for q in p]), **({"gefaelle": optionen["gefaelle"]} if ab and optionen["gefaelle"] else {})})
        if hasattr(self, "dn"):
            del self.dn
        def rein(q):
            q["elemente"].append(e)
            if optionen["beschriften"]:
                q["elemente"] = kern.aendern(q, "bearbeiten", "autoBeschriften", self.s.geschoss, {"ids": [e["id"]], "min": 1.2})[0]["elemente"]
        self.s.aendern("Leitung zeichnen", rein)
        self.ergebnis = e["id"]
        self.sag()

    def abschluss(self):
        if self.punkte:
            self.speichern()
            self.bewegen()
        else:
            self.aus()

    def abbruch(self):
        if self.punkte:
            self.punkte = []
            self.sag()
            self.bewegen()
        else:
            self.aus()


class Gegenstand(Werkzeug):
    name = "gegenstand"
    hinweis = "An die Wand oder frei in den Raum klicken. Leertaste dreht, S spiegelt, Rechtsklick beendet."

    def __init__(self, *a):
        super().__init__(*a)
        self.dreh, self.spiegel = 0, False
        typ = next((t for t in ((self.s.projekt.get("einstellungen") or {}).get("bauteile") or []) if t["id"] == self.opt.get("typ")), None)
        if typ:  # eigener Typ
            f = kern.ruf("eigenschaften", "typVorlage", typ); self.opt["art"] = f["art"]
        else:  # zuletzt gesetzte Größe dieser Art gilt weiter
            f = optionen["vorlagen"].get(self.opt["art"]) or {}
        self.k = kern.katalog()[self.opt["art"]]
        self.e = kern.ruf("modell", "neuesElement", "gegenstand", {**f, "art": self.opt["art"], "p": [0, 0]})

    def vorlage_setzen(self, e):
        """Im Fenster „Eigenschaften“ geändert: gilt ab jetzt für alles, was gesetzt wird"""
        self.e = e; self.opt["art"] = e["art"]; self.k = kern.katalog()[e["art"]]
        if not e.get("bauteil"):
            optionen["vorlagen"][e["art"]] = json.loads(json.dumps({k: e[k] for k in ("breite", "tiefe", "hoehe", "werte", "merkmale") if e.get(k)}))
        self.bewegen()

    def lage(self):
        """(Punkt, Drehung, Art): an der Wand, in der Leitung oder frei."""
        p = self.roh
        if self.k.get("inLeitung") or self.k.get("schacht"):
            q, art, x = self.fang(p, None)
            if art in ("rohr", "ende"):
                a, b = min(zip(x["punkte"], x["punkte"][1:]), key=lambda s: _a(_lot(s[0], s[1], q), q))
                return q, math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) + self.dreh, "rohr"
            return q, self.dreh, "frei"
        if self.k.get("ende"):  # Kanal, Rigole und andere Ziele rasten am Leitungsende ein
            q, art, _ = self.fang(p, None)
            if art in ("rohr", "ende"):
                return q, self.dreh, "rohr"
        w = None if self.k.get("mittig") or self.umschalt else self.an_die_wand(p, self.opt["art"])
        if w:
            return w[0], w[1] + self.dreh, "wand"
        return (round(p[0], 2), round(p[1], 2)), self.dreh, "frei"

    def eingebaut(self):
        """So steht das Teil nach dem Klick: freie Seite für die Anschlüsse, im Schlitz, in der Vorwand oder sichtbar davor.
        Die Vorschau zeigt genau das, sonst spränge das Teil beim Setzen um die Tiefe der Vorwand."""
        e, p = dict(self.e), self.s.projekt
        if self.opt.get("werte"):
            e["werte"] = {**e.get("werte", {}), **self.opt["werte"]}
        if not (self.k.get("hindernis") or self.k.get("anDerWand")):
            return e
        klein = {**{k: p[k] for k in ("massstab", "geschosse", "einstellungen") if k in p}, "elemente": [x for x in p["elemente"] if x["typ"] in ("wand", "gegenstand") and x["geschoss"] == e["geschoss"]]}  # läuft bei jeder Mausbewegung
        if self.k.get("hindernis"):  # Anschlüsse nicht in die Wand: dann auf die andere Seite
            e["spiegel"] = kern.ruf("modell", "freieSeite", klein, e)
        if self.k.get("anDerWand"):
            e.update(kern.ruf("einbau", "einbauFuer", klein, e))
        return e

    def bewegen(self):
        if self.roh is None:
            return
        q, w, art = self.lage()
        self.e.update(p=list(q), drehung=round(w % 360, 2), spiegel=self.spiegel, geschoss=self.s.geschoss)
        self.gesetzt = self.eingebaut()
        teile = kern.ruf("szene", "einzelTeile", {"massstab": self.s.projekt["massstab"], "layer": self.s.projekt["layer"], "elemente": []}, self.gesetzt)
        self.zeige([{"p": t["p"], "zu": t.get("zu"), "farbe": (t.get("fuell") or t.get("farbe")) if t.get("anschluss") else None, "fuell": bool(t.get("anschluss") and t.get("fuell"))} for t in teile if t.get("p")], stil.farbe("z-vorschau") if art != "frei" else stil.farbe("z-spur"))

    def klick(self):
        self.bewegen()
        e = {**self.gesetzt, "id": kern.ruf("modell", "neueId")}
        self.s.aendern((e.get("name") or self.k["name"]) + " setzen", lambda p: p["elemente"].append(e))
        self.ergebnis = e["id"]

    def taste(self, k, z):
        if z == " ":
            self.dreh = (self.dreh + 90) % 360
        elif z.lower() == "s":
            self.spiegel = not self.spiegel
        else:
            return False
        self.bewegen()
        return True


class Strang(Werkzeug):
    name = "strang"
    nach_loslassen = True
    hinweis = "Stelle für den Steigstrang anklicken. Danach wählst du, wie er in den anderen Geschossen weitergeht."

    def _e(self, q):
        m = self.opt.get("medium") or optionen["medium"]
        return {"id": "neu", "typ": "strang", "geschoss": self.s.geschoss, "layer": m, "medium": m, **rohr(self.s, m), "pfeil": self.opt.get("pfeil") or optionen["pfeil"], "p": list(q), "strang": ""}

    def bewegen(self):
        if self.roh is None:
            return
        q, art, _ = self.fang(self.roh, self.opt.get("medium") or optionen["medium"])
        e = self._e(q)
        teile = kern.ruf("szene", "einzelTeile", {"massstab": self.s.projekt["massstab"], "layer": self.s.projekt["layer"], "elemente": []}, e)
        f = next((l["farbe"] for l in self.s.projekt["layer"] if l["id"] == e["medium"]), None)
        self.zeige([{"p": t["p"], "zu": t.get("zu"), "farbe": f} for t in teile if t.get("p")] + self.marke(q, art))

    def klick(self):
        q, _, _ = self.fang(self.roh, self.opt.get("medium") or optionen["medium"])
        e = self._e(q)
        p = self.s.projekt
        e = kern.ruf("modell", "neuesElement", "strang", {**{k: v for k, v in e.items() if k != "id"}, "strang": kern.ruf("bearbeiten", "naechsterStrang", p, e["medium"])})
        ziele = []
        if len(p["geschosse"]) > 1:
            from .tafel import strang_dialog
            r = strang_dialog(self.s, e)
            if r is None:
                return
            e["strang"], e["pfeil"], ziele = r
        def rein(q):
            q["elemente"].append(e)
            q["elemente"] = kern.aendern(q, "bearbeiten", "autoBeschriften", e["geschoss"], {"ids": [e["id"]]})[0]["elemente"]
            if ziele:
                q["elemente"] = kern.aendern(q, "bearbeiten", "strangUebernehmen", e["id"], ziele)[0]["elemente"]
        self.s.aendern("Steigstrang setzen", rein)
        self.ergebnis = e["id"]


class Vieleck(Werkzeug):
    """Zwei Punkte = Rechteck, mehr Punkte = Vieleck. Endet nach einem Element."""

    def bewegen(self):
        if self.roh is None:
            return
        q, art, _ = self.fang(self.roh, None, rohr=False)
        self.q = q if art != "frei" else (self.richten(q) if len(self.punkte) > 1 else q)
        if len(self.punkte) == 1:
            a = self.punkte[0]
            u = [a, (self.q[0], a[1]), self.q, (a[0], self.q[1])]
            t = [{"t": f"{abs(a[0] - q[0]):.2f} × {abs(a[1] - q[1]):.2f} m".replace(".", ","), "x": q[0], "y": q[1]}]
        else:
            u, t = self.punkte + [self.q], []
        self.zeige([{"p": u, "zu": True, "fuell": True}] + t + self.marke(self.q, art), self.farbe)

    farbe = stil.farbe("z-bereich")

    def klick(self):
        self.bewegen()
        self.setzen(self.q, "", None)

    def setzen(self, q, art, x):
        if len(self.punkte) > 2 and _a(q, self.punkte[0]) < self.r():
            return self.abschluss()
        if not self.punkte or _a(q, self.punkte[-1]) > 0.005:
            self.punkte.append(q)
        self.sag("Gegenüberliegende Ecke anklicken und mit Rechtsklick abschließen, oder weitere Ecken setzen.")

    def abschluss(self):
        u = self.punkte
        if len(u) == 2:
            a, b = u
            u = [a, (b[0], a[1]), b, (a[0], b[1])]
        if len(u) > 2 and kern.ruf("modell", "flaeche", [list(q) for q in u]) > 0.001:
            self.anlegen([list(q) for q in u])
        self.aus()


class Bereich(Vieleck):
    name = "bereich"
    hinweis = "Erste Ecke des Bereichs anklicken."

    def __init__(self, *a):
        super().__init__(*a)
        self.farbe = {"sperre": stil.farbe("z-sperre"), "schacht": stil.farbe("z-schacht")}.get(self.opt.get("art"), stil.farbe("z-bereich"))

    def anlegen(self, u):
        e = kern.ruf("modell", "neuesElement", "bereich", {"geschoss": self.s.geschoss, "umriss": u, "art": self.opt.get("art") or "trasse", "medien": self.opt.get("medien") or []})
        self.s.aendern("Bereich zeichnen", lambda p: p["elemente"].append(e))
        self.ergebnis = e["id"]


class Raum(Vieleck):
    name = "raum"
    nach_loslassen = True
    hinweis = "Erste Ecke des Raums anklicken (Innenkante der Wand)."
    farbe = stil.farbe("z-vorschau")

    def anlegen(self, u):
        name, ok = QInputDialog.getText(Gui.getMainWindow(), "Raum", "Name des Raums:")
        if ok:
            e = kern.ruf("modell", "neuesElement", "raum", {"geschoss": self.s.geschoss, "umriss": u, "name": name.strip() or "Raum"})
            self.s.aendern("Raum anlegen", lambda p: p["elemente"].append(e))
            self.ergebnis = e["id"]


class Text(Werkzeug):
    name = "text"
    nach_loslassen = True
    hinweis = "Leitung, Strang oder Gegenstand anklicken, um ihn zu beschriften, oder frei in den Plan klicken."

    def bewegen(self):
        if self.roh and not self.punkte:
            q, art, _ = self.fang(self.roh)
            self.zeige(self.marke(q, art))
        elif self.roh:
            self.zeige([{"p": [self.punkte[0], self.roh]}])

    def klick(self):
        if not self.punkte:
            q, art, x = self.fang(self.roh)
            i = (x["el"] if art == "anschluss" else x["id"]) if x else None
            if i:
                self.punkte, self.bezug = [q], next(e for e in self.s.projekt["elemente"] if e["id"] == i)
                return self.sag("Stelle für die Beschriftung anklicken.")
            text, ok = QInputDialog.getMultiLineText(Gui.getMainWindow(), "Beschriftung", "Text:")
            if ok and text.strip():
                self._rein({"p": list(self.roh), "text": text.strip()})
            return
        b = self.bezug
        v = {"gegenstand": "{name}"}.get(b["typ"]) or self.stil()[b["typ"]]["vorlage"]
        self._rein({"p": list(self.roh), "vorlage": v, "bezug": b["id"], **({} if b["typ"] == "gegenstand" else {"auto": {"p": None, "vorlage": v}}), **({"ziel": list(self.punkte[0])} if _a(self.roh, self.punkte[0]) > 8 * self.s.projekt["massstab"] / 1000 else {})})
        self.punkte = []
        self.sag()

    def stil(self):
        return kern.ruf("stile", "stilVon", {k: v for k, v in self.s.projekt.items() if k != "elemente"})

    def _rein(self, f):
        b = getattr(self, "bezug", None) if f.get("bezug") else None
        e = kern.ruf("modell", "neuesElement", "text", {"geschoss": self.s.geschoss, "hoehe": self.stil()[b["typ"] if b and b["typ"] != "gegenstand" else "text"]["hoehe"], **f})
        def rein(p):
            p["elemente"].append(e)
            for x in p["elemente"]:
                if x["id"] == e.get("bezug"):
                    x.pop("ohneText", None)
        self.s.aendern("Beschriften", rein)
        self.ergebnis = e["id"]


class Mass(Werkzeug):
    name = "mass"
    hinweis = "Punkte der Maßkette anklicken, dann Rechtsklick und die Lage der Maßlinie wählen."

    def __init__(self, *a):
        super().__init__(*a)
        self.hoehe = kern.ruf("stile", "stilVon", {k: v for k, v in self.s.projekt.items() if k != "elemente"})["mass"]["hoehe"]
        self.lagewahl = False

    def _e(self):
        p = [list(q) for q in self.punkte]
        a, b = p[0], p[-1]
        dx, dy = abs(a[0] - b[0]), abs(a[1] - b[1])
        schraeg = min(dx, dy) > 0.05 and self.umschalt
        w = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) % 180 if schraeg else (0 if dx >= dy else 90)
        return {"id": "neu", "typ": "mass", "layer": "mass", "geschoss": self.s.geschoss, "punkte": p, "lage": list(self.roh), "winkel": round(w, 3), "hoehe": self.hoehe}

    def bewegen(self):
        if self.roh is None:
            return
        if self.lagewahl:
            t = kern.ruf("szene", "einzelTeile", {"massstab": self.s.projekt["massstab"], "layer": self.s.projekt["layer"], "elemente": []}, self._e())
            return self.zeige([{"p": x["p"]} if x.get("p") else {"t": x["t"], "x": x["x"], "y": x["y"]} for x in t])
        q, art, _ = self.fang(self.roh)
        self.zeige([{"p": self.punkte + [q]}] + self.marke(q, art))

    def klick(self):
        if self.lagewahl:
            e = kern.ruf("modell", "neuesElement", "mass", {k: v for k, v in self._e().items() if k != "id"})
            self.s.aendern("Maßkette", lambda p: p["elemente"].append(e))
            self.ergebnis, self.punkte, self.lagewahl = e["id"], [], False
            return self.sag()
        self.punkte.append(self.fang(self.roh)[0])
        self.sag(f"{len(self.punkte)} Punkte. Weitere anklicken oder Rechtsklick, um die Maßlinie zu setzen." if len(self.punkte) > 1 else None)

    def abschluss(self):
        if len(self.punkte) > 1 and not self.lagewahl:
            self.lagewahl = True
            self.sag("Lage der Maßlinie anklicken.")
            self.bewegen()
        else:
            self.aus()


class Verschieben(Werkzeug):
    """opt: ids, kopieren"""
    name = "verschieben"
    hinweis = "Bezugspunkt anklicken."

    def an(self):
        super().an()
        self.teile = [t for i in self.opt["ids"] for t in self.s.planbild.get(i, []) if t.get("p")]

    def ziel(self):
        q, art, _ = self.fang(self.roh)
        q = q if art != "frei" or self.umschalt else self.richten(self.roh)
        return (q if self.umschalt else self._vor_die_wand(q)), art

    def _vor_die_wand(self, q):
        """Der Bezugspunkt liegt oft am Anschluss, also vor der Wand. Rastet er auf der Wandkante ein, stünde der Gegenstand sonst
        ein Stück in der Wand: dann rückt alles so weit zurück, dass er bündig davor steht."""
        dx, dy = q[0] - self.punkte[0][0], q[1] - self.punkte[0][1]
        for e in self.s.projekt["elemente"]:
            if e["id"] not in self.opt["ids"] or e["typ"] != "gegenstand" or kern.katalog()[e["art"]].get("mittig"):
                continue
            x, y, w = e["p"][0] + dx, e["p"][1] + dy, math.radians(e["drehung"] + 90)
            n = (math.cos(w), math.sin(w))  # zeigt von der Wand in den Raum
            for wand, _ in self.waende:
                a, b = wand["a"], wand["b"]
                l = _a(a, b) or 1
                u = ((b[0] - a[0]) / l, (b[1] - a[1]) / l)
                laengs, tief = (x - a[0]) * u[0] + (y - a[1]) * u[1], wand["dicke"] / 2 - (x - a[0]) * n[0] - (y - a[1]) * n[1]
                if abs(u[0] * n[0] + u[1] * n[1]) < 0.01 and 0 < laengs < l and 0.001 < tief < wand["dicke"] - 0.001:
                    return (q[0] + n[0] * tief, q[1] + n[1] * tief)
        return q

    def bewegen(self):
        if self.roh is None:
            return
        if not self.punkte:
            q, art, _ = self.fang(self.roh)
            return self.zeige(self.marke(q, art))
        q, art = self.ziel()
        dx, dy = q[0] - self.punkte[0][0], q[1] - self.punkte[0][1]
        self.zeige([{"p": [(a[0] + dx, a[1] + dy) for a in t["p"]], "zu": t.get("zu")} for t in self.teile] + [{"p": [self.punkte[0], q], "farbe": stil.farbe("z-spur")}, {"t": f"{math.hypot(dx, dy):.2f} m".replace(".", ","), "x": q[0], "y": q[1]}] + self.marke(q, art))

    def klick(self):
        if not self.punkte:
            self.punkte = [self.fang(self.roh)[0]]
            if not self.opt.get("kopieren"):
                self.ohne = set(self.opt["ids"])  # sonst rastet das Ziel bei kurzen Wegen an der eigenen alten Ecke ein
            return self.sag("Ziel anklicken oder Länge tippen. Umschalttaste hebt die 45°-Führung und den Halt an der Wand auf, mit Strg löst sich die Auswahl von ihren Anschlüssen.")
        self.setzen(self.ziel()[0], "", None)

    def setzen(self, q, art, x):
        dx, dy = q[0] - self.punkte[0][0], q[1] - self.punkte[0][1]
        ids = self.opt["ids"]
        if self.opt.get("kopieren"):
            el = [e for e in self.s.projekt["elemente"] if e["id"] in ids or e.get("bezug") in ids or e.get("wand") in ids]
            self.ergebnis = self.s.kern_aendern("Kopieren", "bearbeiten", "kopieren", el, dx, dy)
            return self.sag("Weitere Kopie setzen oder Rechtsklick zum Beenden.")
        self.s.kern_aendern("Verschieben", "bearbeiten", "verschieben", ids, dx, dy, *([{"loesen": True}] if self.strg else []))
        self.ergebnis = ids
        self.aus()


class Griffe(Werkzeug):
    """Punkte eines Elements mit der Maus ziehen, bei Leitungen auch ganze Strecken. opt: id"""
    name = "griffe"
    hinweis = "Punkte ziehen oder anklicken und neu setzen. Rechtsklick oder Esc beendet."
    zug = None  # (Feld, Index, alter Punkt) in Arbeit, Feld „strecke“ = Punkt i bis i + 1
    klebt = False  # nur angeklickt: hängt am Zeiger bis zum nächsten Klick

    def e(self):
        return next((e for e in self.s.projekt["elemente"] if e["id"] == self.opt["id"]), None)

    def griffe(self):
        e, aus = self.e(), []
        for f in ("p", "a", "b", "lage", "ziel"):
            if isinstance((e or {}).get(f), list):
                aus.append((f, None, e[f]))
        for f in ("punkte", "umriss"):
            aus += [(f, i, q) for i, q in enumerate((e or {}).get(f) or [])]
        return aus

    def strecken(self):
        e = self.e()
        return [(i, a, b) for i, (a, b) in enumerate(zip(e["punkte"], e["punkte"][1:])) if _a(a, b) > 0.01] if e and e["typ"] == "leitung" else []

    def _bild(self, zusatz=()):
        d = self.r() / FANG * 6
        teile = [{"p": [(q[0] - d, q[1] - d), (q[0] + d, q[1] - d), (q[0] + d, q[1] + d), (q[0] - d, q[1] + d)], "zu": True, "fuell": True} for _, _, q in self.griffe()]
        for _, a, b in self.strecken():  # Balken längs der Leitung: ganze Strecke ziehen
            l = _a(a, b)
            if l > 5 * d:
                x, y, u, v = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / l * d, (b[1] - a[1]) / l * d
                teile.append({"p": [(x + k * 1.8 * u - m * 0.6 * v, y + k * 1.8 * v + m * 0.6 * u) for k, m in ((-1, -1), (1, -1), (1, 1), (-1, 1))], "zu": True, "fuell": True, "farbe": stil.farbe("z-fest")})
        self.zeige(teile + list(zusatz))

    def _geaendert(self, *_):
        super()._geaendert()
        self._bild() if self.e() else self.aus()

    def an(self):
        super().an()
        self.ohne = {self.opt["id"]}
        if self.strecken():
            self.hinweis = "Blaue Punkte oder grüne Balken ziehen, Abzweige kommen mit. Mit Strg nur diesen Punkt. Rechtsklick oder Esc beendet."
            self.sag()
        self._bild()

    def _schub(self):
        """Strecke quer verschieben: (dx, dy, Art, Fangpunkt)."""
        _, i, start = self.zug
        a, b = self.e()["punkte"][i:i + 2]
        l = _a(a, b)
        n = (-(b[1] - a[1]) / l, (b[0] - a[0]) / l)
        q, art, _ = self.fang(self.roh, self.e()["medium"])
        von = a if art != "frei" else start  # gefangen: die Strecke läuft genau durch den Punkt
        w = (q[0] - von[0]) * n[0] + (q[1] - von[1]) * n[1]
        if art == "frei" and not self.umschalt:
            w = round(w, 2)
        return n[0] * w, n[1] * w, art, q

    def _ziel(self):
        e = self.e()
        q, art, _ = self.fang(self.roh, e.get("medium"))
        f, i, alt = self.zug
        nachbarn = [e[f][j] for j in (i - 1, i + 1) if 0 <= j < len(e[f])] if i is not None else [alt]
        if art == "frei" and not self.umschalt:  # auf gleiche Flucht wie die Nachbarpunkte ziehen
            q = list(q)
            for n in nachbarn:
                for a in (0, 1):
                    if abs(q[a] - n[a]) < self.r():
                        q[a] = n[a]
        return (round(q[0], 4), round(q[1], 4)), art, nachbarn if i is not None else []

    def _auftrag(self, q=None):
        """(Titel, Funktion im Rechenkern, Argumente) für die Stelle unter dem Zeiger oder für q."""
        (f, i, alt), e = self.zug, self.e()
        if f == "strecke":
            dx, dy = (q[0] - alt[0], q[1] - alt[1]) if q else self._schub()[:2]
            return "Leitung verschieben", "streckeSchieben", (e["id"], i, dx, dy), math.hypot(dx, dy)
        q = q or self._ziel()[0]
        lose = [{"loesen": True}] if self.strg else []
        if f == "p" and e["typ"] in ("gegenstand", "strang"):
            return "Verschieben", "verschieben", ([e["id"]], q[0] - alt[0], q[1] - alt[1], *lose), _a(q, alt)
        return "Punkt verschieben", "punktSetzen", (e["id"], f, i, list(q), *lose), _a(q, alt)

    def _vorschau(self, auftrag):
        """So sehen die Leitungen danach aus, auch die mitgezogenen."""
        if self.klein is None:
            return []
        neu = kern.aendern(self.klein, "bearbeiten", auftrag[1], *auftrag[2])[0]["elemente"]
        alt = {e["id"]: e for e in self.klein["elemente"]}
        return [{"p": e["punkte"], "b": 3, "farbe": self.farben.get(e["medium"])} for e in neu if e["typ"] == "leitung" and e["punkte"] != alt[e["id"]]["punkte"]]

    klein = None

    def bewegen(self):
        if self.zug is None or self.roh is None:
            return self._bild()
        if self.zug[0] == "strecke":
            dx, dy, art, q = self._schub()
            a = self.zug[2]
            return self._bild(self._vorschau(self._auftrag()) + [{"t": f"{math.hypot(dx, dy):.2f} m".replace(".", ","), "x": a[0] + dx, "y": a[1] + dy}] + self.marke(q, art))
        q, art, n = self._ziel()
        self._bild((self._vorschau(self._auftrag()) or [{"p": [k, q], "b": 3} for k in n]) + self.marke(q, art))

    def klick(self):
        if self.klebt:
            return self._fertig()
        d, g = min([(_a(q, self.roh), (f, i, q)) for f, i, q in self.griffe()], key=lambda x: x[0])
        if d >= self.r():
            d, g = min([(_a(q, self.roh), ("strecke", i, q)) for i, a, b in self.strecken() for q in [_lot(a, b, self.roh)]], key=lambda x: x[0], default=(9e9, None))
        self.zug = g if d < self.r() else None
        self.ab = self.roh
        if self.zug:
            self.punkte = [tuple(self.zug[2][:2])]
            p, hier = self.s.projekt, self.e()
            self.farben = {l["id"]: l["farbe"] for l in p["layer"]}
            self.klein = {**p, "hintergrund": [], "layouts": [], "elemente": [e for e in p["elemente"] if e["typ"] in ("leitung", "strang", "gegenstand") and (e["geschoss"] == hier["geschoss"] or e["typ"] == "strang")]} if hier["typ"] in ("leitung", "strang", "gegenstand") else None

    def los(self):
        if self.zug and not self.klebt:
            if _a(self.ab, self.roh) < self.r() / FANG * 3:  # nur geklickt, nicht gezogen
                self.klebt = True
                return self.sag("Neue Stelle anklicken oder Abstand tippen. Esc bricht ab.")
            self._fertig()

    def laenge(self, l):
        """Getippter Abstand in Zeigerrichtung."""
        a, q = self.zug[2], self.roh
        if self.zug[0] == "strecke":
            dx, dy, _, _ = self._schub()
            q = (a[0] + dx, a[1] + dy)
        d = _a(a, q)
        if d > 1e-6:
            if self.zug[0] != "strecke" and not self.umschalt and optionen["winkel"]:
                w = round(math.atan2(q[1] - a[1], q[0] - a[0]) / (math.pi / 4)) * math.pi / 4
                q, d = (a[0] + math.cos(w), a[1] + math.sin(w)), 1
            self._fertig((a[0] + (q[0] - a[0]) / d * l, a[1] + (q[1] - a[1]) / d * l))

    def _fertig(self, q=None):
        titel, fn, werte, weit = self._auftrag(q)
        self._ruhe()
        if weit > 0.0005:
            self.s.kern_aendern(titel, "bearbeiten", fn, *werte)
        self.sag()
        self._bild()

    def _ruhe(self):
        self.zug, self.klebt, self.punkte, self.zahl = None, False, [], ""

    def abschluss(self):
        self.abbruch()

    def abbruch(self):
        if self.zug:
            self._ruhe()
            self.sag()
            return self._bild()
        self.aus()


ALLE = {w.name: w for w in (Leitung, Gegenstand, Strang, Bereich, Raum, Text, Mass, Verschieben, Griffe)}


def starten(name, opt=None, fertig=None):
    """Startet ein Werkzeug im Grundriss. fertig(Id oder None) läuft am Ende."""
    global aktiv
    if name not in ALLE:
        raise ValueError(f"Das Werkzeug „{name}“ gibt es nicht.")
    beenden()
    s = start.aktuell()
    if getattr(s, "dreid", False) and not ALLE[name].dreid:
        ansicht.ansicht_wechseln(s, False)
    aktiv = ALLE[name](s, dict(opt or {}), fertig)
    aktiv.an()
    if not aktiv.opt.get("still"):
        Gui.getMainWindow().activateWindow()
        tasten_hierher(aktiv)
    return aktiv


def tasten_hierher(w):
    """Tasten gehen an die Zeichnung, nicht mehr an den eben gedrückten Knopf: Sonst drückt die Leertaste ihn noch einmal, statt zu drehen.
    Wer gerade in ein Feld schreibt, darf zu Ende schreiben."""
    if not isinstance(QApplication.focusWidget(), (QAbstractSpinBox, QLineEdit, QPlainTextEdit, QTextEdit)):
        w.view.graphicsView().setFocus()


def beenden():
    if aktiv:
        aktiv.punkte = []
        aktiv.aus()
