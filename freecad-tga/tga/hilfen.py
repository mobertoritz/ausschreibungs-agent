"""Zeichenhilfen und Auswertung: Leitungspaket, Teilen, Umgehen, Schnittlinie, Durchbruch von Hand, Gleiche auswählen, Einfärben.

Gerechnet wird in web-app/public/cad (hilfen.js, faerbung.js, durchbrueche.js, schnitt.js), hier steht nur die Bedienung.
"""
import FreeCADGui as Gui
from PySide6.QtWidgets import QCheckBox, QLabel

from . import dialoge, kern, stil, werkzeuge
from .stil import QInputDialog

werkzeuge.optionen.setdefault("abstand", 0.1)  # Achsabstand im Leitungspaket in m


def _leitung(w):
    """Leitung unter dem Zeiger: (Punkt, Element) oder (None, None)."""
    q, art, x = werkzeuge.Werkzeug.fang(w, w.roh, None)
    if art == "anschluss":  # am Anschluss liegt meist auch ein Leitungsende
        best = [(werkzeuge._a(werkzeuge._lot(a, b, w.roh), w.roh), e) for e in w.rohre for a, b in zip(e["punkte"], e["punkte"][1:])]
        x = min(best, key=lambda t: t[0], default=(9e9, None))
        return (q, x[1]) if x[0] <= w.r() else (None, None)
    return (q, x) if art in ("ende", "rohr") else (None, None)


class Paket(werkzeuge.Leitung):
    """Mehrere Leitungen nebeneinander in einem Zug. opt: paket"""
    name = "paket"
    hinweis = "Startpunkt anklicken. Die Leitungen laufen nebeneinander, der Zeiger führt die Mitte. Rechtsklick schließt ab."

    def __init__(self, *a):
        super().__init__(*a)
        self.medien = kern.ruf("hilfen", "PAKETE")[self.opt["paket"]]["medien"]
        self.farben = {l["id"]: l["farbe"] for l in self.s.projekt["layer"]}

    def m(self):
        return self.medien[0]

    def fang(self, p, medium=None, rohr=True, alle=False):  # das Paket hängt sich nirgends an, fängt aber Ecken, Mitten und Kanten
        q, art, x = super().fang(p, medium, False, alle)
        return (q, art, x) if art not in ("anschluss", "ende", "rohr", "frei") else ((round(p[0], 3), round(p[1], 3)), "frei", None)

    def bewegen(self):
        if self.roh is None:
            return
        if not self.punkte:
            q, art, _ = self.fang(self.roh)
            return self.zeige(self.marke(q, art))
        w, art, _ = self.weg()
        alle = [list(q) for q in self.punkte + [q for q in w[1:] if werkzeuge._a(q, self.punkte[-1]) > 0.002]]
        teile = []
        if len(alle) > 1:
            teile = [{"p": x, "b": 3, "farbe": self.farben.get(m)} for m, x in zip(self.medien, kern.ruf("hilfen", "paketWege", alle, len(self.medien), werkzeuge.optionen["abstand"]))]
        l = sum(werkzeuge._a(a, b) for a, b in zip(w, w[1:]))
        self.zeige(teile + [{"t": f"{l:.2f} m".replace(".", ","), "x": w[-1][0], "y": w[-1][1]}] + self.marke(w[-1], art))

    def klick(self):
        if not self.punkte:
            self.punkte = [self.fang(self.roh)[0]]
            return self.sag("Nächsten Punkt anklicken. Rückschritt nimmt einen Punkt weg, Rechtsklick schließt ab.")
        w, art, _ = self.weg()
        self._dazu(w[1:], art)

    def speichern(self):
        p, self.punkte = self.punkte, []
        if len(p) < 2:
            return
        r = {m: werkzeuge.rohr(self.s, m) for m in self.medien}  # gewählte Rohrart, nur Nennweiten, die es darin gibt
        f = {"geschoss": self.s.geschoss, "punkte": [list(q) for q in p], "paket": self.opt["paket"], "abstand": werkzeuge.optionen["abstand"], "dn": {m: x["dn"] for m, x in r.items()}, "rohrart": {m: x.get("rohrart", "") for m, x in r.items()}, "z": {m: werkzeuge.z_vorgabe(m) for m in self.medien}}
        def rein(q):
            r, ids = kern.aendern(q, "hilfen", "paketZeichnen", f)
            if werkzeuge.optionen["beschriften"]:
                r = kern.aendern(r, "bearbeiten", "autoBeschriften", self.s.geschoss, {"ids": ids, "min": 1.2})[0]
            q["elemente"] = r["elemente"]
            return ids
        self.ergebnis = self.s.aendern("Leitungspaket zeichnen", rein)
        self.sag()


class Teilen(werkzeuge.Werkzeug):
    name = "teilen"
    hinweis = "Leitung an der Stelle anklicken, an der sie geteilt werden soll. Rechtsklick beendet."

    def bewegen(self):
        if self.roh:
            q, e = _leitung(self)
            self.zeige([{"p": e["punkte"], "b": 4}] + self.marke(q, "rohr") if e else [])

    def klick(self):
        q, e = _leitung(self)
        if not e:
            return self.sag("Dort liegt keine Leitung. Bitte genau auf eine Leitung klicken.")
        try:
            self.ergebnis = self.s.kern_aendern("Leitung teilen", "hilfen", "teilen", e["id"], list(q))
        except kern.KernFehler as x:
            return self.sag(str(x))
        self.sag("Geteilt. Beide Teile bleiben verbunden und haben jetzt eigene Eigenschaften. Weiter anklicken oder Rechtsklick.")


class Umgehen(werkzeuge.Werkzeug):
    name = "umgehen"
    nach_loslassen = True
    hinweis = "Leitung vor der Kreuzung anklicken."

    def bewegen(self):
        if not self.roh:
            return
        q, e = _leitung(self)
        if self.punkte:
            q = min((werkzeuge._lot(a, b, self.roh) for a, b in zip(self.e["punkte"], self.e["punkte"][1:])), key=lambda x: werkzeuge._a(x, self.roh))
            return self.zeige([{"p": self.e["punkte"], "b": 2}, {"p": [self.punkte[0], q], "b": 5, "farbe": stil.farbe("z-fang")}] + self.marke(self.punkte[0], "rohr") + self.marke(q, "rohr"))
        self.zeige([{"p": e["punkte"], "b": 4}] + self.marke(q, "rohr") if e else [])

    def klick(self):
        if not self.punkte:
            q, e = _leitung(self)
            if not e:
                return self.sag("Dort liegt keine Leitung. Bitte genau auf eine Leitung klicken.")
            if kern.medien()[e["medium"]]["gewerk"] == "abwasser":
                return self.sag("Abwasser braucht durchgehendes Gefälle und kann nicht springen. Bitte die andere Leitung anklicken.")
            self.punkte, self.e = [q], e
            return self.sag("Dieselbe Leitung hinter der Kreuzung anklicken.")
        a, b = self.punkte[0], min((werkzeuge._lot(a, b, self.roh) for a, b in zip(self.e["punkte"], self.e["punkte"][1:])), key=lambda x: werkzeuge._a(x, self.roh))
        cm, ok = QInputDialog.getDouble(Gui.getMainWindow(), "Umgehen", "Um wie viele cm soll die Leitung dort höher liegen?\nMinus davor heißt tiefer.", getattr(Umgehen, "cm", 10.0), -300, 300, 1)
        self.punkte = []
        if not ok:
            return self.sag()
        try:
            self.ergebnis = self.s.kern_aendern("Leitung umgehen lassen", "hilfen", "umgehen", self.e["id"], list(a), list(b), cm / 100)
        except kern.KernFehler as x:
            return self.sag(str(x))
        Umgehen.cm = cm
        wert = f"{abs(cm):g}".replace(".", ",")
        self.sag(f"Die Leitung liegt dort jetzt {wert} cm {'höher' if cm > 0 else 'tiefer'}, im Schnitt und in 3D zu sehen. Nächste anklicken oder Rechtsklick.")

    def abbruch(self):
        if self.punkte:
            self.punkte = []
            return self.sag()
        self.aus()


class Schnitt(werkzeuge.Werkzeug):
    name = "schnitt"
    hinweis = "Anfang der Schnittlinie anklicken, am besten außerhalb des Hauses."

    def _ziel(self):
        q, art, _ = self.fang(self.roh, None, rohr=False)
        return (q if art != "frei" or self.umschalt else self.richten(self.roh)), art

    def _seite(self):
        """(Seite, Tiefe, Ecken des Blickfelds)"""
        a, b = self.punkte
        l = werkzeuge._a(a, b)
        n = (-(b[1] - a[1]) / l, (b[0] - a[0]) / l)
        d = (self.roh[0] - a[0]) * n[0] + (self.roh[1] - a[1]) * n[1]
        v, t = (1 if d >= 0 else -1), max(0.5, round(abs(d), 1))
        return v, t, [a, b, (b[0] + n[0] * v * t, b[1] + n[1] * v * t), (a[0] + n[0] * v * t, a[1] + n[1] * v * t)]

    def bewegen(self):
        if self.roh is None:
            return
        if len(self.punkte) == 2:
            _, t, u = self._seite()
            return self.zeige([{"p": u, "zu": True, "fuell": True, "farbe": stil.farbe("z-spur")}, {"p": self.punkte, "b": 4, "farbe": stil.farbe("z-vorschau")}, {"t": f"Blicktiefe {t:.1f} m".replace(".", ","), "x": self.roh[0], "y": self.roh[1]}])
        q, art = self._ziel()
        self.zeige([{"p": self.punkte + [q], "b": 3, "farbe": stil.farbe("z-vorschau")}] + self.marke(q, art))

    def klick(self):
        if len(self.punkte) < 2:
            return self.setzen(self._ziel()[0], "", None)
        v, t, _ = self._seite()
        a, b = self.punkte
        e = kern.ruf("modell", "neuesElement", "schnitt", {"geschoss": self.s.geschoss, "a": list(a), "b": list(b), "seite": v, "tiefe": t, "name": kern.ruf("schnitt", "naechsterName", self.s.projekt)})
        self.s.aendern("Schnittlinie", lambda p: p["elemente"].append(e))
        self.ergebnis = e["id"]
        self.aus()

    def setzen(self, q, art, x):
        if self.punkte and werkzeuge._a(q, self.punkte[-1]) < 0.3:
            return self.sag("Die Schnittlinie muss mindestens 30 cm lang sein. Bitte das Ende weiter weg anklicken.")
        if len(self.punkte) < 2:
            self.punkte.append(q)
        self.sag("Ende der Schnittlinie anklicken." if len(self.punkte) == 1 else "Auf die Seite klicken, in die du schaust. Der Abstand zur Linie ist die Blicktiefe.")

    def abschluss(self):
        self.aus() if not self.punkte else None


class Durchbruch(werkzeuge.Werkzeug):
    """opt: breite, hoehe, uk, form, bei Schlitzen schlitz und tiefe"""
    name = "durchbruch"
    hinweis = "Stelle anklicken: auf einer Wand wird es ein Wanddurchbruch, sonst ein Deckendurchbruch. Rechtsklick beendet."

    def an(self):
        if self.opt.get("schlitz"):
            self.hinweis = "Wand anklicken, auf der Seite, auf der der Schlitz liegen soll. Rechtsklick beendet."
        super().an()
        p = self.s.projekt
        self.klein = {**p, "hintergrund": [], "elemente": [e for e in p["elemente"] if e["typ"] == "wand" and e["geschoss"] == self.s.geschoss]}

    def _masse(self):
        return {k: self.opt[k] for k in ("breite", "hoehe", "uk", "form", "schlitz", "tiefe") if k in self.opt}

    def bewegen(self):
        if self.roh is None:
            return
        q, art, _ = self.fang(self.roh, None, rohr=True)
        try:
            p, i = kern.aendern(self.klein, "durchbrueche", "vonHand", self.s.geschoss, list(q), self._masse())
        except kern.KernFehler:  # Schlitz ohne Wand unter der Maus
            return self.zeige(self.marke(q, art), stil.farbe("z-vorschau"))
        teile = kern.ruf("szene", "einzelTeile", {"massstab": p["massstab"], "layer": p["layer"], "elemente": []}, next(e for e in p["elemente"] if e["id"] == i))
        self.zeige([{"p": t["p"], "zu": t.get("zu")} for t in teile if t.get("p")] + self.marke(q, art), stil.farbe("z-vorschau"))

    def klick(self):
        q, _, _ = self.fang(self.roh, None, rohr=True)
        def rein(p):
            r, i = kern.aendern(p, "durchbrueche", "vonHand", self.s.geschoss, list(q), self._masse())
            p["elemente"] = kern.aendern(r, "bearbeiten", "autoBeschriften", self.s.geschoss, {"ids": [i]})[0]["elemente"]
            return i
        try:
            self.ergebnis = self.s.aendern("Schlitz setzen" if self.opt.get("schlitz") else "Durchbruch setzen", rein)
        except kern.KernFehler as x:
            self.sag(str(x))


for w in (Paket, Teilen, Umgehen, Schnitt, Durchbruch):
    werkzeuge.ALLE[w.name] = w


# --- Gleiche auswählen -------------------------------------------------------------------
def gleiche_dialog(s, ids):
    """Fragt, was übereinstimmen soll: {merkmale, geschoss} oder None."""
    typen = {e["typ"] for e in s.projekt["elemente"] if e["id"] in ids}
    d, l, k, _ = dialoge._rahmen("Gleiche auswählen", "Auswählen")
    t = QLabel("Wählt alles aus, was der jetzigen Auswahl gleicht. Danach lassen sich zum Beispiel Nennweite oder Rohrart links unten im Eigenschaften-Fenster für alle auf einmal ändern."); t.setWordWrap(True); l.addWidget(t)
    m = kern.ruf("hilfen", "MERKMALE")
    da = {a: b for typ in m if typ in typen for a, b in m[typ].items()}
    haken = dialoge._haken(l, "Das muss übereinstimmen", list(da.items()), {"medium", "dn", "art"}) if da else {}
    hier = QCheckBox("Nur in diesem Geschoss"); hier.setChecked(True); l.addWidget(hier)
    l.addWidget(k)
    if d.exec() != dialoge.QDialog.DialogCode.Accepted:
        return None
    return {"merkmale": dialoge._gewaehlt(haken), "geschoss": s.geschoss if hier.isChecked() else None}


def gleiche(s, ids):
    w = gleiche_dialog(s, ids)
    if w is None:
        return None
    treffer = kern.ruf("hilfen", "gleiche", s.projekt, ids, w)
    Gui.Selection.clearSelection()
    for i in treffer:
        Gui.Selection.addSelection(s.nachId[i])
    return len(treffer)


# --- Einfärben nach Werten (nur Anzeige) ----------------------------------------------------
def faerbung(s):
    """Farben zum jetzigen Stand: {teile, farben, legende, hinweis}. Leer, wenn normal gezeichnet wird."""
    nach = getattr(s, "faerben", "")
    if not nach:
        return {"teile": {}, "farben": {}, "legende": [], "hinweis": ""}
    if getattr(s, "_faerbstand", None) != (nach, s.nr):
        s._faerbung, s._faerbstand = kern.ruf("faerbung", "faerbung", s.projekt, nach), (nach, s.nr)
    return s._faerbung


def einfaerben(s, nach):
    from . import ansicht
    s.faerben = nach
    ansicht.darstellen(s)


def legende_html(s):
    f = faerbung(s) if s else {"legende": [], "hinweis": ""}
    raeume = f["legende"] and "anzahl" in f["legende"][0]
    if f["hinweis"] and not raeume:
        return f["hinweis"]
    menge = lambda x: f'{x["anzahl"]} {"Raum" if x["anzahl"] == 1 else "Räume"}' if raeume else x["meter"] + " m" if x["meter"] != "0,0" else ""
    return "<table>" + "".join(f'<tr><td style="background:{x["farbe"]}">&nbsp;&nbsp;&nbsp;&nbsp;</td><td>&nbsp;{x["text"]}&nbsp;&nbsp;</td><td align="right">{menge(x)}</td></tr>' for x in f["legende"]) + "</table>" + (f["hinweis"] if raeume else "") if f["legende"] else ""
