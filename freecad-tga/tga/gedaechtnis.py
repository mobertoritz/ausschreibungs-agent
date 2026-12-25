"""Gedächtnis: merkt sich, wie der Anwender arbeitet. Was ein Eintrag bedeutet, steht in web-app/public/cad/gedaechtnis.js.

Gespeichert wird nur auf diesem PC im FreeCAD-Benutzerprofil (TGA-Gedaechtnis.json), je Windows-Benutzer. Keine Projektnamen,
keine Kundendaten. Gelernt wird, wenn der Anwender eine automatisch verlegte Leitung zweimal gleich verbessert.
"""
import datetime
import json
import os

import FreeCAD as App
from PySide6.QtCore import QTimer

from . import kern

_daten = None
_vorher = {}    # Dokument → letzter Stand des Projekts
_wartet = set()
hoerer = []     # fn(neu gelernte Einträge) nach jeder Änderung am Gedächtnis


def datei():
    return os.path.join(App.getUserAppDataDir(), "TGA-Gedaechtnis.json")


def _lesen():
    global _daten
    if _daten is None:
        try:
            with open(datei(), encoding="utf-8") as f:
                d = json.load(f)
        except FileNotFoundError:
            d = {}
        except (OSError, ValueError):  # beschädigt: zur Seite legen statt überschreiben
            d = {}
            try:
                os.replace(datei(), datei() + ".defekt")
            except OSError:
                pass
        d = d if isinstance(d, dict) else {}
        l = d.get("liste")
        _daten = {"an": d.get("an") is not False, "liste": [x for x in (kern.ruf("gedaechtnis", "vorliebePruefen", v) for v in (l if isinstance(l, list) else [])) if x],
                  "zaehler": d["zaehler"] if isinstance(d.get("zaehler"), dict) else {}, "nie": [x for x in d.get("nie") or [] if isinstance(x, str)] if isinstance(d.get("nie"), list) else []}
    return _daten


def _speichern(gelernt=()):
    d = _lesen()
    try:
        with open(datei() + ".neu", "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, indent=1)
        os.replace(datei() + ".neu", datei())
    except OSError as x:
        App.Console.PrintError(f"TGA-Gedächtnis nicht gespeichert: {x}\n")
    from . import bruecke
    if bruecke._server:
        bruecke._server.melden("vorlieben", liste=gueltig())
    for h in list(hoerer):
        h(list(gelernt))


def an():
    return _lesen()["an"]


def liste():
    return _lesen()["liste"]


def gueltig():
    """Einträge, die gerade wirken"""
    return [v for v in liste() if v.get("aktiv") is not False] if an() else []


def anzeige(projekt):
    return kern.ruf("gedaechtnis", "anzeige", {"einstellungen": (projekt or {}).get("einstellungen") or {}}, liste())


def heute():
    return datetime.date.today().isoformat()


def setzen(neu, verworfen=()):
    d = _lesen()
    d["liste"] = neu
    d["nie"] = [*{*d["nie"], *verworfen} - {kern.ruf("gedaechtnis", "schluessel", v) for v in neu}][-200:]
    _speichern()


def einschalten(ja):
    _lesen()["an"] = bool(ja)
    _speichern()


def aktiv(i, ja):
    setzen([{**v, "aktiv": bool(ja)} if v["id"] == i else v for v in liste()])


def loeschen(i):
    """Gelöscht heißt auch: nicht gleich wieder von selbst lernen."""
    setzen([v for v in liste() if v["id"] != i], [kern.ruf("gedaechtnis", "schluessel", v) for v in liste() if v["id"] == i])


def alles_loeschen():
    d = _lesen()
    d.update(liste=[], zaehler={}, nie=[])
    _speichern()


def beobachten(s):
    """Hört nach jeder Änderung am Projekt zu (start.bereit)."""
    if s.doc.Name in _wartet:
        return
    _wartet.add(s.doc.Name)
    QTimer.singleShot(0, lambda: _vergleichen(s))


def _vergleichen(s):
    _wartet.discard(s.doc.Name if s.doc in App.listDocuments().values() else "")
    try:
        name, zurueck = s.doc.Name, s.doc.RedoCount > 0
    except ReferenceError:  # Dokument geschlossen
        return
    alt, neu = _vorher.get(name), s.projekt
    _vorher[name] = neu
    if alt is None or neu is None or zurueck or not an() or alt is neu or alt.get("name") != neu.get("name"):
        return
    vor = {e["id"]: e for e in alt["elemente"] if e["typ"] == "leitung" and (e.get("auto") or {}).get("spur")}
    anders = {e["geschoss"] for e in neu["elemente"] if e["id"] in vor and e.get("auto") and vor[e["id"]]["punkte"] != e["punkte"]}
    if not anders and (alt.get("einstellungen") or {}) == (neu.get("einstellungen") or {}):
        return
    klein = lambda p: {"name": p["name"], "layer": p["layer"], "geschosse": p["geschosse"], "einstellungen": p.get("einstellungen") or {}, "elemente": [e for e in p["elemente"] if e["geschoss"] in anders and e["typ"] in ("raum", "leitung")]}
    d = _lesen()
    r = kern.ruf("gedaechtnis", "lernen", d["liste"], d["zaehler"], klein(alt), klein(neu), d["nie"])
    if r["zaehler"] == d["zaehler"] and not r["neu"]:
        return
    d["zaehler"] = r["zaehler"]
    if r["neu"]:
        d["liste"] = kern.ruf("gedaechtnis", "merken", d["liste"], r["neu"], heute())
    _speichern([v for v in d["liste"] if any(kern.ruf("gedaechtnis", "schluessel", v) == kern.ruf("gedaechtnis", "schluessel", x) for x in r["neu"])])
