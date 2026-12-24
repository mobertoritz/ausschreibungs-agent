"""Dialoge für Ausgabe und Geschosse. Jeder liefert die Eingaben oder None (abgebrochen)."""
import datetime

import FreeCADGui as Gui
from PySide6.QtWidgets import QCheckBox, QComboBox, QDialog, QDialogButtonBox, QFormLayout, QGroupBox, QLabel, QLineEdit, QVBoxLayout

from . import kern

MASSSTAEBE = (20, 25, 50, 75, 100, 200, 250)
gemerkt = {}  # Blattart und Format bleiben für den nächsten Plan stehen


def _rahmen(titel, knopf):
    d = QDialog(Gui.getMainWindow()); d.setWindowTitle(titel); d.setMinimumWidth(430); l = QVBoxLayout(d)
    k = QDialogButtonBox(QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel)
    ok = k.button(QDialogButtonBox.StandardButton.Ok); ok.setText(knopf); k.button(QDialogButtonBox.StandardButton.Cancel).setText("Abbrechen")
    k.accepted.connect(d.accept); k.rejected.connect(d.reject)
    return d, l, k, ok


def _haken(l, titel, eintraege, an):
    """Gruppe mit Haken: eintraege = [(Schlüssel, Text)], an = gesetzte Schlüssel. Liefert {Schlüssel: Haken}."""
    b = QGroupBox(titel); r = QVBoxLayout(b); aus = {}
    for k, t in eintraege:
        c = QCheckBox(t); c.setChecked(k in an); r.addWidget(c); aus[k] = c
    l.addWidget(b)
    return aus


def _pflicht(ok, *gruppen):
    """Knopf nur an, wenn in jeder Gruppe etwas gewählt ist."""
    def pruefen(*_):
        ok.setEnabled(all(any(c.isChecked() for c in g.values()) for g in gruppen))
    for g in gruppen:
        for c in g.values():
            c.toggled.connect(pruefen)
    pruefen()


def _gewaehlt(g):
    return [k for k, c in g.items() if c.isChecked()]


def _geschosse(s):
    return [(g["id"], g["name"]) for g in sorted(s.projekt["geschosse"], key=lambda g: -g["z"])]


def plan(s):
    """→ {geschosse, blattart, format, massstab, plankopf}"""
    d, l, k, ok = _rahmen("PDF-Plan", "Plan speichern …")
    f = QFormLayout(); l.addLayout(f)
    kopf = {"bauvorhaben": s.projekt["name"], "datum": datetime.date.today().strftime("%d.%m.%Y"), **{a: b for a, b in (s.projekt.get("plankopf") or {}).items() if b}}
    felder = {}
    for feld, name, hilfe in (("bauvorhaben", "Bauvorhaben", ""), ("bauherr", "Bauherr", ""), ("plan", "Planinhalt", "z. B. Ausführungsplanung"), ("nummer", "Plan-Nr.", "z. B. TGA-01, Geschoss kommt von selbst dazu"), ("datum", "Datum", ""), ("firma", "Planverfasser", "Name und Anschrift")):
        e = QLineEdit(str(kopf.get(feld, ""))); e.setPlaceholderText(hilfe); e.setObjectName(feld); f.addRow(name, e); felder[feld] = e
    art = QComboBox()
    for i, x in kern.ruf("ausgabe", "BLATTARTEN").items():
        art.addItem(x["name"], i)
    art.setCurrentIndex(max(0, art.findData(gemerkt.get("blattart", "alles")))); f.addRow("Aufteilung", art)
    m = QComboBox()
    for x in sorted({*MASSSTAEBE, s.projekt["massstab"]}):
        m.addItem(f"1:{x}", x)
    m.setCurrentIndex(m.findData(s.projekt["massstab"])); f.addRow("Maßstab", m)
    p = QComboBox(); p.addItem("automatisch (kleinstes passendes)", "auto")
    for x, (b, h) in kern.ruf("ausgabe", "FORMATE").items():
        p.addItem(f"{x} ({b} × {h} mm)", x)
    p.setCurrentIndex(max(0, p.findData(gemerkt.get("format", "auto")))); f.addRow("Blatt", p)
    g = _haken(l, "Geschosse, je eine Seite", _geschosse(s), {x["id"] for x in s.projekt["geschosse"]})
    _pflicht(ok, g); l.addWidget(k)
    if d.exec() != QDialog.DialogCode.Accepted:
        return None
    gemerkt.update(blattart=art.currentData(), format=p.currentData())
    reihe = [x["id"] for x in sorted(s.projekt["geschosse"], key=lambda x: x["z"])]
    return {"geschosse": [x for x in reihe if x in _gewaehlt(g)], "blattart": art.currentData(), "format": p.currentData(), "massstab": m.currentData(), "plankopf": {i: e.text().strip() for i, e in felder.items()}}


def uebertragen(s):
    """→ {nach, was, ersetzen}"""
    hier = next(g for g in s.projekt["geschosse"] if g["id"] == s.geschoss)
    d, l, k, ok = _rahmen("Geschoss übertragen", "Übertragen")
    t = QLabel(f"Alles, was in „{hier['name']}“ geplant ist, an dieselbe Stelle in andere Geschosse setzen. Wände und Räume dort bleiben, wie sie sind."); t.setWordWrap(True); l.addWidget(t)
    nach = _haken(l, "In diese Geschosse", [x for x in _geschosse(s) if x[0] != s.geschoss], set())
    namen = kern.ruf("bearbeiten", "UEBERTRAGEN")
    da = {e["typ"] for e in s.projekt["elemente"] if e["geschoss"] == s.geschoss}
    was = _haken(l, "Das übertragen", [(a, b) for a, b in namen.items() if a in da], da)
    weg = QCheckBox("Dort Vorhandenes davon vorher löschen (Steigstränge bleiben)"); l.addWidget(weg)
    _pflicht(ok, nach, was); l.addWidget(k)
    if d.exec() != QDialog.DialogCode.Accepted:
        return None
    return {"nach": _gewaehlt(nach), "was": _gewaehlt(was), "ersetzen": weg.isChecked()}
