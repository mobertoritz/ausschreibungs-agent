"""Vorschläge fürs Verlegen in der Zeichnung durchschalten. Gegenstück zu cad.vorschlaege() in CAD.md.

Tab oder Umschalt kurz antippen: nächster Vorschlag. Umschalt+Tab: voriger. Eingabetaste übernimmt, Esc bricht ab.
Ins Projekt kommt hier nichts, das macht das Fenster erst nach dem Übernehmen.
"""
from pivy import coin

from . import ansicht, werkzeuge


class Vorschau(werkzeuge.Werkzeug):
    """opt: { titel, liste:[{ name, text, teile:[{ p, farbe, b }] }], fest:[Teile], weg:[Ids], i, haus? (Vorschlag gilt für mehrere Geschosse) }. Ergebnis: { i } oder { grund } oder None."""
    name = "vorschau"
    dreid = True  # geht auch in der 3D-Ansicht

    def __init__(self, *a):
        super().__init__(*a)
        self.i = int(self.opt.get("i") or 0) % max(1, len(self.opt["liste"]))
        self.nr, self.geschoss, self.shift, self.gemeldet = self.s.nr, self.s.geschoss, False, None

    def an(self):
        super().an()
        self._ausblenden()
        self.zeichne()
        self.view.graphicsView().setFocus()

    def _ausblenden(self):
        for i in self.opt.get("weg") or []:  # alte Leitungen, die ersetzt würden
            if i in self.s.nachId:
                self.s.nachId[i].ViewObject.Visibility = False

    def aus(self):
        if not self.beendet and self.opt.get("weg"):
            ansicht.sichtbar(self.s)
        super().aus()

    def kandidaten(self):  # hier wird nichts gefangen
        pass

    def _geaendert(self, *_):
        if self.beendet:
            return
        if self.opt.get("haus"):  # gilt für alle Geschosse, blättern ist erlaubt
            self.geschoss = self.s.geschoss
        if self.s.nr != self.nr or self.s.geschoss != self.geschoss:
            self.ergebnis = {"grund": "Die Zeichnung wurde inzwischen geändert." if self.s.nr != self.nr else "Das Geschoss wurde gewechselt."}
            self.aus()
        else:  # nur Ansicht gewechselt
            self._ausblenden()
            self.zeichne()

    def zeichne(self):
        v, n = self.opt["liste"][self.i], len(self.opt["liste"])
        kopf = f"{self.opt.get('titel', '')}  Vorschlag {self.i + 1} von {n}: {v['name']}" if n > 1 or v["name"] else self.opt.get("titel", "")
        teile = [{**t, "b": 2} for t in self.opt.get("fest") or []] + [{**t, "b": t.get("b") or 3} for t in v["teile"]]
        q = [p for e in self.s.projekt["elemente"] if e["typ"] == "wand" and e["geschoss"] == self.geschoss for p in (e["a"], e["b"])] or [p for t in v["teile"] for p in t.get("p") or [[t["x"], t["y"]]]]
        if q and not getattr(self.s, "dreid", False):
            px = self.r() / werkzeuge.FANG
            x, y = min(p[0] for p in q), max(p[1] for p in q + [p for l in [self.opt.get("fest") or [], *(v["teile"] for v in self.opt["liste"])] for t in l for p in t.get("p") or [[t["x"], t["y"]]]])  # über allem, sonst liegt die Schrift auf einer Leitung
            teile += [{"t": kopf, "x": x - 14 * px, "y": y + 34 * px, "h": 14}, {"t": v["text"], "x": x - 14 * px, "y": y + 12 * px, "h": 12}]
        self.zeige(teile)
        self.hinweis = f"{kopf}" + (f" ({v['text']})" if v["text"] else "") + ". " + ("Tab oder Umschalt antippen: nächster. " if n > 1 else "") + "Eingabetaste übernimmt, Esc bricht ab."
        self.sag()
        if self.opt.get("meldung") and self.gemeldet != self.i:
            self.gemeldet = self.i
            self.opt["meldung"](self.i)

    def schalte(self, i):
        self.i = i % len(self.opt["liste"])
        self.zeichne()

    def ende(self, uebernehmen):
        self.ergebnis = {"i": self.i} if uebernehmen else None
        self.aus()

    def _ereignis(self, ruf):
        ev = ruf.getEvent()
        K = coin.SoKeyboardEvent
        if not self.beendet and ev.isOfType(K.getClassTypeId()):
            runter, k = ev.getState() == coin.SoButtonEvent.DOWN, ev.getKey()
            if k in (K.LEFT_SHIFT, K.RIGHT_SHIFT):
                if runter:
                    self.shift = True
                elif self.shift:  # nur angetippt, nichts anderes dazwischen
                    self.shift = False
                    self.schalte(self.i + 1)
                return
            self.shift = False
        elif ev.isOfType(coin.SoMouseButtonEvent.getClassTypeId()):
            self.shift = False
        super()._ereignis(ruf)

    def _taste(self, ev):
        k, K = ev.getKey(), coin.SoKeyboardEvent
        if k == K.ESCAPE:
            self.ende(False)
        elif k in (K.RETURN, K.PAD_ENTER, K.ENTER):
            self.ende(True)
        else:
            return False
        return True

    def tab(self, zurueck):
        self.shift = False
        self.schalte(self.i + (-1 if zurueck else 1))

    def abschluss(self):  # Rechtsklick übernimmt hier nicht, das wäre zu leicht aus Versehen
        pass


werkzeuge.ALLE[Vorschau.name] = Vorschau
