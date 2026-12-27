"""Darstellung in FreeCAD: Planbild (Draufsicht mit Strichstärken, Symbolen, Text) und 3D-Körper.

Das Planbild kommt fertig aus web-app/public/cad/szene.js, damit Bildschirm, PDF und DXF gleich aussehen.
"""
import json
import math

import FreeCAD as App
import FreeCADGui as Gui
from pivy import coin
from PySide6.QtCore import QEvent, QObject, Qt

from . import kern, stil

M = 1000.0
# Reihenfolge übereinander im Plan (mm Höhenversatz, von oben nicht zu sehen)
RANG = {"hintergrund": 0, "raum": 10, "bereich": 20, "wand": 40, "oeffnung": 60, "heizkreis": 70, "linie": 80, "gegenstand": 100, "leitung": 120, "durchbruch": 1196, "strang": 1200, "schnitt": 1206, "mass": 1220, "text": 1240}
ROHRE_HOCH = 1060  # so viel Platz haben die Leitungen übereinander: was höher liegt, verdeckt, was tiefer liegt
MUSTER = {"strich": 0xFF0F, "strichpunkt": 0xFF18, "punkt": 0x3333}
HELL = (0.97, 0.97, 0.97)  # das Blatt: Hintergrund der Zeichenfläche und Feld hinter Texten, auch wenn FreeCAD dunkel ist
NUR_PLAN = {"text", "mass", "bereich", "linie", "raum", "schnitt"}
bild = stil.bild


def rgb(h):
    return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))


def _koord(punkte, z, raum=False):
    k = coin.SoCoordinate3()
    k.point.setValues(0, len(punkte), [(p[0] * M, p[1] * M, p[2] * M if raum else z) for p in punkte])
    return k


class ElementAnsicht:
    def __init__(self, vobj):
        vobj.Proxy = self

    def attach(self, vobj):
        self.vobj = vobj
        self.obj = vobj.Object
        self.wurzel = coin.SoSeparator()
        licht = coin.SoLightModel()
        licht.model = coin.SoLightModel.BASE_COLOR
        self.flaechen, self.linien, self.marker, self.gewaehlt, self.umriss = coin.SoSeparator(), coin.SoSeparator(), coin.SoSeparator(), False, []
        for n in (licht, self.marker, self.flaechen, self.linien):
            self.wurzel.addChild(n)
        vobj.addDisplayMode(self.wurzel, "Plan")

    def getDisplayModes(self, vobj):
        return ["Plan"]

    def getDefaultDisplayMode(self):
        return "Plan"

    def setDisplayMode(self, modus):
        return modus

    def getIcon(self):
        return bild("e_" + getattr(self.obj, "Typ", "leitung"))

    def getElementPicked(self, _):
        return ""

    def zeichnen(self, teile, layer, z0, papier, stufe=1.0):
        self.flaechen.removeAllChildren()
        self.linien.removeAllChildren()
        self.umriss = []  # Linien und Textfelder mit ihrer Höhe, daraus wird der Marker, wenn das Teil gewählt ist
        e = json.loads(self.obj.Daten)
        z = z0 * M + RANG.get(e["typ"], 0)
        if e["typ"] == "leitung" and teile:
            z += teile[0].get("o", 0) * stufe
        elif e["typ"] == "gegenstand" and kern.katalog().get(e.get("art"), {}).get("inLeitung"):
            z = z0 * M + RANG["strang"] - 4  # Ventil, Reinigungsöffnung …: liegt auf dem Rohr
        schritt = min(0.02, stufe * 0.9 / max(1, len(teile)))
        eigen = bool(teile) and "v" in teile[0]  # Layer nach vorn oder hinten gelegt (reihenfolge.js)
        if eigen:
            z, schritt = z0 * M + teile[0]["v"], min(0.02, teile[0]["vs"] / len(teile))
        oben = z0 * M + RANG["strang"] - 1  # Wandscheiben und runde Anschlüsse liegen auf dem Rohr, das dort endet
        for i, t in enumerate(teile):
            if t.get("m") and not (layer.get(t["m"]) or {}).get("sichtbar", True):  # Anschluss einer ausgeblendeten Leitungsart
                continue
            if t.get("anschluss") and not t.get("nurSchirm") and z < oben and not eigen:
                z = oben
            l = layer.get(t["l"]) or {}
            farbe = rgb(t.get("farbe") or l.get("farbe") or "#111827")
            z += schritt
            self.umriss.append((t, z - schritt / 2))
            if "t" in t:
                if t.get("maske") and t["t"]:  # helles Feld hinter dem Text, sonst läuft das Rohr durch die Schrift
                    self.flaechen.addChild(self._feld(t, HELL, z - schritt / 2))
                self.linien.addChild(self._text(t, farbe, z))
                continue
            p = t["p"] + ([t["p"][0]] if t.get("zu") else [])
            if t.get("fuell"):
                f = t["fuell"]
                fl = papier if f == "papier" else farbe if f == "layer" else rgb(f)
                self.flaechen.addChild(self._flaeche(t["p"], fl, 1 - int(f[7:9], 16) / 255 if f[0] == "#" and len(f) == 9 else 0, z))
            if t.get("ohneRand"):
                continue
            s = coin.SoSeparator()
            c = coin.SoBaseColor(); c.rgb.setValue(farbe)
            d = coin.SoDrawStyle()
            d.lineWidth = max(1.0, (t.get("staerke") or l.get("staerke") or 0.18) * 5.5)
            if e["typ"] == "wand":  # Umriss unter die Füllungen aller Wände: Wandanschlüsse wirken verschmolzen
                d.lineWidth = d.lineWidth.getValue() * 2
            m = MUSTER.get(t.get("linie") or l.get("linie"))
            if m:
                d.linePattern = m
            ls = coin.SoLineSet()
            ls.numVertices.setValue(len(p))
            for n in (c, d, _koord(p, z - 1 if e["typ"] == "wand" else z), ls):
                s.addChild(n)
            self.linien.addChild(s)
        self.markieren(self.gewaehlt)

    @classmethod
    def _feld(cls, t, farbe, z):
        w, b, h = math.radians(t.get("w") or 0), t.get("mb", 0) / 2 + t["h"] * 0.15, t["h"] * 0.62
        c, s = math.cos(w), math.sin(w)
        return cls._flaeche([(t["x"] + x * c - y * s, t["y"] + x * s + y * c) for x, y in ((-b, -h), (b, -h), (b, h), (-b, h))], farbe, 0, z)

    @staticmethod
    def _flaeche(p, farbe, durchsicht, z):
        s = coin.SoSeparator()
        h = coin.SoShapeHints(); h.faceType = coin.SoShapeHints.UNKNOWN_FACE_TYPE; h.vertexOrdering = coin.SoShapeHints.UNKNOWN_ORDERING
        m = coin.SoMaterial(); m.diffuseColor.setValue(farbe); m.transparency = durchsicht
        f = coin.SoFaceSet(); f.numVertices.setValue(len(p))
        for n in (h, m, _koord(p, z), f):
            s.addChild(n)
        return s

    @staticmethod
    def _text(t, farbe, z):
        s, h, w = coin.SoSeparator(), t["h"] * M, math.radians(t.get("w") or 0)
        c = coin.SoBaseColor(); c.rgb.setValue(farbe)
        v = coin.SoTransform()
        v.translation.setValue(t["x"] * M + math.sin(w) * h * 0.36, t["y"] * M - math.cos(w) * h * 0.36, z)
        v.rotation.setValue(coin.SbVec3f(0, 0, 1), w)
        f = coin.SoFont(); f.name = "Arial,DejaVu Sans,sans"; f.size = h * 1.35
        a = coin.SoAsciiText(); a.string = t["t"]
        a.justification = {"l": coin.SoAsciiText.LEFT, "r": coin.SoAsciiText.RIGHT}.get(t.get("anker"), coin.SoAsciiText.CENTER)
        for n in (c, v, f, a):
            s.addChild(n)
        return s

    def markieren(self, an):
        """Gewählt: gelber Textmarker unter dem Teil. Die eigene Farbe bleibt, sonst sähe Gewähltes aus wie ein anderes Medium."""
        self.gewaehlt = bool(an)
        self.marker.removeAllChildren()
        if not an:
            return
        gelb = rgb(stil.farbe("z-wahl"))
        c, d = coin.SoBaseColor(), coin.SoDrawStyle()
        c.rgb.setValue(gelb); d.lineWidth = 11
        self.marker.addChild(c); self.marker.addChild(d)
        for t, z in self.umriss:
            if "t" in t:
                if t["t"]:
                    b = t.get("mb") or len(t["t"]) * t["h"] * 0.6
                    self.marker.addChild(self._feld({**t, "mb": b + t["h"] * 0.5, "h": t["h"] * 1.25}, gelb, z - 0.02))
                continue
            p = t["p"] + ([t["p"][0]] if t.get("zu") else [])
            if len(p) > 1 and not t.get("ohneRand"):
                ls = coin.SoLineSet(); ls.numVertices.setValue(len(p))
                s = coin.SoSeparator(); s.addChild(_koord(p, z - 1.5 if json.loads(self.obj.Daten)["typ"] == "wand" else z)); s.addChild(ls)
                self.marker.addChild(s)

    def doubleClicked(self, vobj):
        from . import werkzeuge
        werkzeuge.starten("griffe", {"id": json.loads(vobj.Object.Daten)["id"]})
        return True

    def onDelete(self, vobj, _):
        """Mit einer Wand verschwinden ihre Fenster, mit einer Leitung ihre Beschriftung (im selben Rückgängig-Schritt)."""
        self.markieren(False)  # sonst bliebe das Teil nach „Rückgängig“ grün, obwohl nichts gewählt ist
        from .dokument import Sitzung
        s = Sitzung.von(vobj.Object.Document)
        if s and not s.beschaeftigt:
            i, gewaehlt = json.loads(vobj.Object.Daten)["id"], {o.Name for o in Gui.Selection.getSelection(s.doc.Name)}
            for e in s.projekt["elemente"]:
                o = s.nachId.get(e["id"])
                if o and i in (e.get("wand"), e.get("bezug")) and o.Name not in gewaehlt:
                    s.doc.removeObject(o.Name)
            # Beschriftung von Hand gelöscht: am Bauteil merken, damit Pläne sie nicht wieder ergänzen
            e = next((e for e in s.projekt["elemente"] if e["id"] == i), {})
            o = e["typ"] == "text" and s.nachId.get(e.get("bezug")) if e else None
            if o and o.Name not in gewaehlt:
                o.Daten = json.dumps({**json.loads(o.Daten), "ohneText": True}, ensure_ascii=False, separators=(",", ":"))
        return True

    def dumps(self):
        return None

    def loads(self, _):
        return None


class GruppeAnsicht:
    def __init__(self, vobj):
        vobj.Proxy = self

    def attach(self, vobj):
        self.obj = vobj.Object

    def getIcon(self):
        a = getattr(self.obj, "TgaArt", "")
        return bild({"projekt": "projekt", "geschoss": "geschoss"}.get(a, "g_" + (getattr(self.obj, "Gewerk", "") or "allgemein")))

    def doubleClicked(self, vobj):
        """Doppelklick auf ein Geschoss macht es zum aktiven."""
        from . import bruecke
        if getattr(self.obj, "TgaId", ""):
            bruecke._geschoss(self.obj.TgaId)
        return True

    def dumps(self):
        return None

    def loads(self, _):
        return None


class HintergrundAnsicht(ElementAnsicht):
    """Hinterlegter Grundriss: Bild oder Linien, liegt unter allem."""
    def getIcon(self):
        return bild("e_hintergrund")

    def onDelete(self, vobj, _):
        return True

    def zeichnen(self, h, z0, projekt):
        self.flaechen.removeAllChildren()
        self.linien.removeAllChildren()
        z, w, f = z0 * M, math.radians(h.get("drehung") or 0), h.get("faktor") or 1
        c, s, (x0, y0) = math.cos(w), math.sin(w), h.get("p") or (0, 0)
        ort = lambda x, y: (x0 + (x * c - y * s) * f, y0 + (x * s + y * c) * f)
        if h["art"] == "bild":
            b, t = h.get("breite") or 1, h.get("hoehe") or 1
            x = coin.SoTexture2(); x.filename = self.obj.Datei; x.model = coin.SoTexture2.REPLACE
            k = coin.SoTextureCoordinate2(); k.point.setValues(0, 4, [(0, 0), (1, 0), (1, 1), (0, 1)])
            q = self._flaeche([(x0 + a * c - d * s, y0 + a * s + d * c) for a, d in ((0, 0), (b, 0), (b, t), (0, t))], (1, 1, 1), 1 - (h.get("deckkraft") or 1), z)
            for n in (k, x):
                q.insertChild(n, 0)
            self.flaechen.addChild(q)
            return
        with open(self.obj.Datei, encoding="utf-8") as d:
            v = json.load(d)
        if h.get("ohneMasse"):
            v = kern.ruf("ausgabe", "planOhneMasse", {"elemente": [e for e in projekt["elemente"] if e["typ"] == "wand"]}, h, v)
        p = [ort(*q) for l in v.get("linien", []) for q in ((l[0], l[1]), (l[2], l[3]))]
        farbe = coin.SoBaseColor(); farbe.rgb.setValue(0.62, 0.66, 0.71)
        self.linien.addChild(farbe)
        if p:
            ls = coin.SoLineSet(); ls.numVertices.setValues(0, len(p) // 2, [2] * (len(p) // 2))
            self.linien.addChild(_koord(p, z)); self.linien.addChild(ls)
        self.texte = coin.SoSwitch(); self.texte.whichChild = coin.SO_SWITCH_ALL; self.linien.addChild(self.texte)
        for t in v.get("texte", [])[:4000]:
            q = ort(t["x"], t["y"])
            self.texte.addChild(self._text({"t": t["text"], "x": q[0], "y": q[1], "h": t["h"] * f, "w": (t.get("winkel") or 0) + (h.get("drehung") or 0), "anker": "l"}, (0.55, 0.59, 0.65), z))


# --- ganzes Projekt darstellen -------------------------------------------------------------------
def darstellen(s):
    """Nach jeder Änderung: nur die Elemente neu zeichnen, deren Planbild sich geändert hat."""
    alt, layer = getattr(s, "_gezeichnet", {}), {l["id"]: l for l in s.projekt["layer"]}
    ls = json.dumps(s.projekt["layer"])
    if getattr(s, "_layerstand", "") != ls:
        alt, s._layerstand = {}, ls
    z = {g["id"]: g["z"] for g in s.projekt["geschosse"]}
    from .hilfen import faerbung
    bunt = faerbung(s)  # Leitungen nach Nennweite, Geschwindigkeit … einfärben, sonst leer
    neu, zahl, nach_rohr = {}, {}, kern.ruf("rohre", "darstellung", {"einstellungen": s.projekt.get("einstellungen") or {}})["farbe3d"] == "rohrart"
    for e in s.projekt["elemente"]:
        if e["typ"] == "leitung":
            zahl[e["geschoss"]] = zahl.get(e["geschoss"], 0) + 1
    for e in s.projekt["elemente"]:
        i, o = e["id"], s.nachId[e["id"]]
        teile = bunt["teile"].get(i) or s.planbild.get(i, [])
        stufe = round(min(1.0, ROHRE_HOCH / max(1, zahl.get(e["geschoss"], 1))), 2)
        rohrfarbe = bunt["farben"].get(i) or (s.rohre[i]["farbe"] if nach_rohr and i in s.rohre else "")
        neu[i] = (o.Name, json.dumps([teile, z[e["geschoss"]], stufe, rohrfarbe]))
        if alt.get(i) != neu[i]:
            o.ViewObject.Proxy.zeichnen(teile, layer, z[e["geschoss"]], (1, 1, 1), stufe)
            l = layer.get(e["layer"], {})
            t = e["typ"]
            _setze(o.ViewObject, "ShapeColor", {"wand": (0.86, 0.87, 0.89), "gegenstand": (0.97, 0.97, 0.98), "oeffnung": (0.62, 0.78, 0.92)}.get(t) or rgb(rohrfarbe or l.get("farbe", "#666666")))
            if t in ("leitung", "strang", "heizkreis"):  # farbige Kanten: auch dünne Rohre bleiben in 3D im ganzen Haus sichtbar
                _setze(o.ViewObject, "LineColor", tuple(0.6 * x for x in rgb(rohrfarbe)) if rohrfarbe else rgb(l.get("farbe", "#666666"))); _setze(o.ViewObject, "LineWidth", 1.0 if rohrfarbe else 2.5)
            if t == "heizkreis" and not rohrfarbe:
                _ruecklauf_blau(s, o, i, layer)
            _setze(o.ViewObject, "Transparency", {"wand": 90, "oeffnung": 82, "durchbruch": 35}.get(t, 0))
    for h in s.projekt.get("hintergrund", []):
        o = s.hintergrund.get(h["id"])
        if o:
            neu[h["id"]] = json.dumps([o.Name, h, o.Datei, z.get(h["geschoss"], 0)])
            if alt.get(h["id"]) != neu[h["id"]]:
                o.ViewObject.Proxy.zeichnen(h, z.get(h["geschoss"], 0), s.projekt)
    s._gezeichnet = neu
    sichtbar(s)


def _ruecklauf_blau(s, o, i, layer):
    """Rohrschlange in 3D wie im Plan: bis zur Hälfte Vorlauf rot, danach Rücklauf blau."""
    r = (s.rohre.get(i) or {}).get("ruecklauf")
    if not r:
        return
    rot, blau, geraden = rgb(layer.get("hvl", {}).get("farbe", "#be123c")), rgb(layer.get("hrl", {}).get("farbe", "#1d4ed8")), len(s.rohre[i]["zylinder"])
    farbe = lambda n: blau if (n >= r[0] if n < geraden else n - geraden >= r[1]) else rot
    teile = o.Shape.childShapes()
    o.ViewObject.DiffuseColor = [farbe(n) for n, k in enumerate(teile) for _ in k.Faces]
    o.ViewObject.LineColorArray = [farbe(n) for n, k in enumerate(teile) for _ in k.Edges]


def _setze(v, feld, wert):
    if getattr(v, feld) != wert:
        setattr(v, feld, wert)


def sichtbar(s):
    dreid, an = getattr(s, "dreid", False), {l["id"] for l in s.projekt["layer"] if l.get("sichtbar", True)}
    aus = {e["id"] for e in s.projekt["elemente"] if e["typ"] in ("leitung", "strang", "gegenstand", "heizkreis") and e.get("layer") not in an}
    for e in s.projekt["elemente"]:
        v = s.nachId[e["id"]].ViewObject
        _setze(v, "DisplayMode", "Plan" if not dreid else "Flat Lines" if e["typ"] in ("leitung", "strang", "heizkreis") else "Shaded")
        _setze(v, "Visibility", e.get("layer") in an and not (e["typ"] == "text" and e.get("bezug") in aus) and (dreid and e["typ"] not in NUR_PLAN or not dreid and e["geschoss"] == s.geschoss))

    gebaut = {e["geschoss"] for e in s.projekt["elemente"] if e["typ"] == "wand"}  # in 3D stört der Plan, sobald die Wände stehen: Maße, Nordpfeil und Schriftfeld lägen im Haus
    for h in s.projekt.get("hintergrund", []):
        o = s.hintergrund.get(h["id"])
        if o:
            _setze(o.ViewObject, "DisplayMode", "Plan")
            t = getattr(o.ViewObject.Proxy, "texte", None)
            if t:  # in 3D lägen die Texte aller Geschosse durcheinander
                t.whichChild = coin.SO_SWITCH_NONE if dreid else coin.SO_SWITCH_ALL
            _setze(o.ViewObject, "Visibility", h.get("sichtbar", True) and "plan" in an and (h["geschoss"] not in gebaut if dreid else h["geschoss"] == s.geschoss))


class _Bildtasten(QObject):
    """Bild auf und Bild ab wechseln das Geschoss. FreeCAD würde dabei zusätzlich zoomen, der Plan sprang bei jedem Wechsel."""
    def eventFilter(self, _, ev):
        return ev.type() in (QEvent.Type.KeyPress, QEvent.Type.KeyRelease) and ev.key() in (Qt.Key.Key_PageUp, Qt.Key.Key_PageDown)


_bildtasten = _Bildtasten()


def papier(s):
    """Gezeichnet wird immer auf hellem Blatt wie im Druck, sonst wären die Layerfarben im dunklen FreeCAD nicht zu lesen."""
    for v in Gui.getDocument(s.doc.Name).mdiViewsOfType("Gui::View3DInventor"):
        b = v.getViewer()
        b.setGradientBackground("NO_GRADIENT")
        b.setBackgroundColor(*HELL)
        g = v.graphicsView()
        if not g.property("tgaTasten"):
            g.setProperty("tgaTasten", True); g.installEventFilter(_bildtasten); g.viewport().installEventFilter(_bildtasten)


def geschoss_zeigen(s, einpassen=False):
    sichtbar(s)
    papier(s)
    for f in list(wechsel):
        f(s)
    if einpassen:
        blatt_fuellen(s)


def ansicht_wechseln(s, dreid):
    s.dreid = dreid
    sichtbar(s)
    papier(s)
    v = Gui.getDocument(s.doc.Name).activeView()
    v.setCameraType("Perspective" if dreid else "Orthographic")
    if dreid:
        v.viewIsometric()
        v.fitAll()
    else:  # ohne langsame Fahrt: Die läuft sonst noch, wenn wir das Blatt einpassen, und der Plan landet neben dem Bild
        v.stopAnimating()
        fahrt = v.isAnimationEnabled()
        v.setAnimationEnabled(False)
        v.viewTop()
        blatt_fuellen(s)
        v.setAnimationEnabled(fahrt)
    if not dreid and not any(s.planbild.get(e["id"]) for e in s.projekt["elemente"] if e["geschoss"] == s.geschoss) and not s.projekt.get("hintergrund"):
        k = v.getCameraNode(); k.position.setValue(6 * M, 4 * M, k.position.getValue()[2]); k.height = 12 * M  # leeres Blatt in Hausgröße
    for f in list(wechsel):
        f(s)


def blatt_fuellen(s):
    """Geschoss so groß wie möglich zeigen. FreeCADs „Alles einpassen“ rechnet mit der Kugel ums ganze Haus und lässt rundum viel Platz.
    Das bleibt nur für leere Geschosse."""
    v = Gui.getDocument(s.doc.Name).activeView()
    hier = [e for e in s.projekt["elemente"] if e["geschoss"] == s.geschoss]
    if not any(s.planbild.get(e["id"]) for e in hier):
        return v.fitAll()
    k = v.getCameraNode()
    k.position.setValue(0, 0, max(g["z"] for g in s.projekt["geschosse"]) * M + 1e5)  # über dem höchsten Geschoss, sonst wird etwas abgeschnitten
    hinfahren(s, hier, rand=1.08)


def hinfahren(s, elemente, mindestens=4.0, rand=1.5):
    """Elemente ins Bild holen, mit etwas Umgebung (mindestens so viele Meter hoch)."""
    v = Gui.getDocument(s.doc.Name).activeView()
    if getattr(s, "dreid", False):
        return Gui.SendMsgToActiveView("ViewSelection")
    p = [q for e in elemente for t in s.planbild.get(e["id"], []) for q in (t.get("p") or [[t["x"], t["y"]]])]
    if not p:
        return
    x, y = [q[0] for q in p], [q[1] for q in p]
    k = v.getCameraNode()
    b, h = v.getSize()
    k.position.setValue((min(x) + max(x)) / 2 * M, (min(y) + max(y)) / 2 * M, k.position.getValue()[2])
    k.height = max(mindestens, (max(y) - min(y)) * rand, (max(x) - min(x)) * rand * h / max(b, 1)) * M


wechsel = []  # Funktionen, die beim Wechsel von Geschoss oder Ansicht laufen (Leiste, Tafeln)
