"""Schacht mit Leitungen setzen: Dialog mit den Leitungen, danach ein Klick in den Grundriss. Gerechnet wird in schacht.js."""
import math

from PySide6.QtCore import QPointF, QRectF, Qt, QTimer
from PySide6.QtGui import QColor, QPainter, QPen
from PySide6.QtWidgets import QCheckBox, QComboBox, QDialog, QDoubleSpinBox, QFormLayout, QGridLayout, QLabel, QSpinBox, QWidget

from . import dialoge, kern, stil, werkzeuge

gemerkt = {}  # letzte Auswahl bleibt für den nächsten Schacht stehen


class Vorschau(QWidget):
    """Schacht von oben, maßstäblich"""
    def __init__(self):
        super().__init__(); self.setMinimumHeight(130); self.g, self.farben = None, {}

    def paintEvent(self, _):
        g = self.g
        if not g:
            return
        m = QPainter(self); m.setRenderHint(QPainter.RenderHint.Antialiasing)
        f = min((self.width() - 20) / g["breite"], (self.height() - 20) / g["tiefe"], 260)
        x, y = self.width() / 2, self.height() / 2
        m.setPen(QPen(QColor(stil.farbe("text")), 2)); m.setBrush(QColor(stil.farbe("flaeche2"))); m.drawRect(QRectF(x - g["breite"] / 2 * f, y - g["tiefe"] / 2 * f, g["breite"] * f, g["tiefe"] * f))
        for k in g["plaetze"]:
            c = stil.lesbar(self.farben.get(k["medium"], "#666666")); m.setPen(QPen(c, 2)); c = QColor(c); c.setAlpha(60); m.setBrush(c)
            m.drawEllipse(QPointF(x + k["x"] * f, y - k["y"] * f), k["r"] * f, k["r"] * f)
        m.end()


def cm(x):
    return f"{x * 100:.1f}".rstrip("0").rstrip(".").replace(".", ",")


def masse(g):
    return f"{cm(g['breite'])} × {cm(g['tiefe'])} cm"


def dialog(s):
    """→ {rohre, reihen, abstand, gedreht, von, bis, lueftung} oder None"""
    d, l, k, ok = dialoge._rahmen("Schacht mit Leitungen", "Im Grundriss platzieren")
    d.setObjectName("schacht")
    t = QLabel("Wie viele Leitungen gehen durch den Schacht? Die Größe ergibt sich von selbst: Rohr außen, Dämmung und Luft. Es sind übliche Werte, keine Normwerte. Platz für den Brandschutz bitte selbst prüfen."); t.setWordWrap(True); l.addWidget(t)
    r = QGridLayout(); l.addLayout(r); zeilen, farben = {}, {x["id"]: x["farbe"] for x in s.projekt["layer"]}
    for i, n in enumerate(("Leitung", "Anzahl", "Nennweite")):
        r.addWidget(QLabel(stil.fett(n)), 0, i)
    for i, x in enumerate(kern.ruf("schacht", "vorgabe"), 1):
        m = x["medium"]; anzahl, dn = gemerkt.get("rohre", {}).get(m, (x["anzahl"], x["dn"]))
        z = QSpinBox(); z.setRange(0, 9); z.setValue(anzahl); z.setObjectName("anzahl_" + m)
        w = QComboBox(); w.setObjectName("dn_" + m)
        for v in kern.ruf("modell", "DN_REIHE")[kern.medien()[m]["gewerk"]]:
            w.addItem(f"DN {v}", v)
        w.setCurrentIndex(max(0, w.findData(dn)))
        name = QLabel(f'<span style="color:{farben.get(m, "#666")}">■</span> {x["name"]}'); r.addWidget(name, i, 0); r.addWidget(z, i, 1); r.addWidget(w, i, 2); zeilen[m] = (z, w)
    f = QFormLayout(); l.addLayout(f)
    reihen = QComboBox(); reihen.setObjectName("reihen"); reihen.addItem("In einer Reihe", 1); reihen.addItem("In zwei Reihen", 2); reihen.setCurrentIndex(gemerkt.get("reihen", 1) - 1); f.addRow("Anordnung", reihen)
    ab = QDoubleSpinBox(); ab.setObjectName("abstand"); ab.setRange(0, 15); ab.setDecimals(1); ab.setSuffix(" cm"); ab.setValue(gemerkt.get("abstand", 0.05) * 100); f.addRow("Abstand zwischen den Rohren", ab)
    gs = sorted(s.projekt["geschosse"], key=lambda g: g["z"]); von, bis = QComboBox(), QComboBox(); von.setObjectName("von"); bis.setObjectName("bis")
    for g in gs:
        von.addItem(g["name"], g["id"]); bis.addItem(g["name"], g["id"])
    bis.setCurrentIndex(len(gs) - 1)
    if len(gs) > 1:
        f.addRow("Von", von); f.addRow("Bis", bis)
    luft = QCheckBox("Schmutzwasser über Dach entlüften"); luft.setChecked(gemerkt.get("lueftung", True)); f.addRow("", luft)
    bild, text = Vorschau(), QLabel(); bild.farben = farben; text.setObjectName("groesse"); text.setAlignment(Qt.AlignmentFlag.AlignCenter); l.addWidget(text); l.addWidget(bild); l.addWidget(k)

    def werte():
        return {"rohre": [{"medium": m, "dn": w.currentData()} for m, (z, w) in zeilen.items() for _ in range(z.value())], "reihen": reihen.currentData(), "abstand": round(ab.value() / 100, 4), "von": von.currentData(), "bis": bis.currentData(), "lueftung": luft.isChecked()}

    def neu(*_):
        o = werte(); hier = [g["id"] for g in gs]; dabei = hier.index(o["von"]) <= hier.index(o["bis"])
        ok.setEnabled(bool(o["rohre"]) and dabei)
        bild.g = kern.ruf("schacht", "schachtGroesse", {"einstellungen": s.projekt.get("einstellungen") or {}}, o["rohre"], o) if o["rohre"] else None
        text.setText("„Von“ muss unter „Bis“ liegen." if not dabei else stil.fett(f"Der Schacht muss innen {masse(bild.g)} groß sein.") if bild.g else "Bitte mindestens eine Leitung wählen.")
        bild.update()
    for z, w in zeilen.values():
        z.valueChanged.connect(neu); w.currentIndexChanged.connect(neu)
    for c in (reihen, von, bis):
        c.currentIndexChanged.connect(neu)
    ab.valueChanged.connect(neu); neu()
    if d.exec() != QDialog.DialogCode.Accepted:
        return None
    gemerkt.update(rohre={m: (z.value(), w.currentData()) for m, (z, w) in zeilen.items()}, reihen=reihen.currentData(), abstand=ab.value() / 100, lueftung=luft.isChecked())
    return werte()


class Schacht(werkzeuge.Werkzeug):
    """opt: rohre … aus dialog(). Ohne rohre fragt das Werkzeug zuerst."""
    name = "schacht"
    gedreht = False

    def an(self):
        super().an()
        if not self.opt.get("rohre"):
            return QTimer.singleShot(0, self._fragen)  # erst danach, sonst wartet das Fenster im Browser auf die Antwort
        self._rechnen()

    def _fragen(self):
        if self.beendet:
            return
        o = dialog(self.s)
        if o is None:
            return self.aus()
        self.opt.update(o)
        self._rechnen()

    def _rechnen(self):
        self.g = kern.ruf("schacht", "schachtGroesse", {"einstellungen": self.s.projekt.get("einstellungen") or {}}, self.opt["rohre"], {**self.opt, "gedreht": self.gedreht})
        self.hinweis = f"Schacht {masse(self.g)}: Stelle anklicken, an Wänden rastet er bündig ein. Leertaste dreht, Rechtsklick beendet."
        self.sag()

    def _lage(self):
        """Mitte des Schachts. In der Nähe einer Wand liegt die Kante bündig an der Wandfläche."""
        q, art, _ = self.fang(self.roh, None, rohr=False)
        x, y = self.roh
        b, t, nah = self.g["breite"] / 2, self.g["tiefe"] / 2, max(self.r() * 1.5, 0.08)
        if not werkzeuge.optionen["fang_an"]:
            return (x, y), []
        dx, dy = [], []
        for _, u in self.waende:
            for a, c in zip(u, u[1:] + u[:1]):
                if abs(a[0] - c[0]) < 0.002 and min(a[1], c[1]) < y + t and max(a[1], c[1]) > y - t:
                    dx += [a[0] + b - x, a[0] - b - x]
                if abs(a[1] - c[1]) < 0.002 and min(a[0], c[0]) < x + b and max(a[0], c[0]) > x - b:
                    dy += [a[1] + t - y, a[1] - t - y]
        dx, dy = min(dx, key=abs, default=9), min(dy, key=abs, default=9)
        if abs(dx) < nah or abs(dy) < nah:
            return (x + (dx if abs(dx) < nah else 0), y + (dy if abs(dy) < nah else 0)), []
        return q if art not in ("frei", "kante", "ecke") else (x, y), self.marke(q, art) if art not in ("frei", "kante", "ecke") else []

    def bewegen(self):
        if self.roh is None or not getattr(self, "g", None):
            return
        (x, y), marke = self._lage()
        b, t = self.g["breite"] / 2, self.g["tiefe"] / 2
        farben = {e["id"]: e["farbe"] for e in self.s.projekt["layer"]}
        kreis = lambda k: [(x + k["x"] + k["r"] * math.cos(i * math.pi / 12), y + k["y"] + k["r"] * math.sin(i * math.pi / 12)) for i in range(24)]
        self.zeige([{"p": [(x - b, y - t), (x + b, y - t), (x + b, y + t), (x - b, y + t)], "zu": True, "fuell": True}] + [{"p": kreis(k), "zu": True, "fuell": True, "farbe": farben.get(k["medium"])} for k in self.g["plaetze"]] + [{"t": masse(self.g), "x": x + b, "y": y + t}] + marke)

    def taste(self, k, z):
        if z != " ":
            return False
        self.gedreht = not self.gedreht
        self._rechnen(); self.bewegen()
        return True

    def klick(self):
        if not getattr(self, "g", None):
            return
        (x, y), _ = self._lage()
        r = self.s.kern_aendern("Schacht setzen", "schacht", "schachtSetzen", [round(x, 4), round(y, 4)], {**self.opt, "gedreht": self.gedreht})
        self.ergebnis = r["name"]
        self.sag(f"{r['name']} gesetzt: {masse(r)}, {', '.join(r['straenge'])}, {len(r['durchbrueche'])} Deckendurchbrüche. Weiter klicken für einen gleichen Schacht, Rechtsklick beendet.")


werkzeuge.ALLE["schacht"] = Schacht
