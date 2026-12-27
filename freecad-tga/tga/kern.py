"""Ruft die JavaScript-Kerne (Datenmodell, Katalog, Planbild, Ausgabe) direkt aus Python auf.

Beispiel:  kern.ruf("modell", "neuesElement", "leitung", {"medium": "sw", "punkte": [[0, 0], [2, 0]]})
           projekt, ergebnis = kern.aendern(projekt, "bearbeiten", "autoMasse", "eg")
"""
import json
import os

from PySide6.QtCore import QCoreApplication, QLoggingCategory
from PySide6.QtQml import QJSEngine

from . import ORDNER

_maschine = None
_app = None


class KernFehler(Exception):
    pass


def _tga():
    global _maschine, _app
    if _maschine is None:
        if QCoreApplication.instance() is None:
            _app = QCoreApplication([])
        datei = os.path.join(ORDNER, "kern", "kern.js")
        if not os.path.exists(datei):
            raise KernFehler("kern/kern.js fehlt. Bitte im Ordner freecad-tga einmal „npm ci && node bauen.mjs“ ausführen.")
        QLoggingCategory.setFilterRules("qt.qml.usedbeforedeclared=false")
        m = QJSEngine()
        with open(datei, encoding="utf-8") as f:
            r = m.evaluate(f.read(), datei)
        if r.isError():
            raise KernFehler("Rechenkern lädt nicht: " + r.toString())
        _maschine = m
    return _maschine.globalObject().property("TGA")


def _aufruf(name, *texte):
    r = _tga().property(name).call(list(texte))
    if r.isError():
        raise KernFehler(r.toString())
    a = json.loads(r.toString())
    if "fehler" in a:
        raise KernFehler(a["fehler"])
    ok = a["ok"]
    return bytes(ok["bytes"]) if isinstance(ok, dict) and list(ok) == ["bytes"] else ok


def _t(x):
    return json.dumps(x)  # nur ASCII: PySide wandelt Zeichen wie Σ sonst nicht nach Qt um


def ruf(modul, name, *argumente):
    return _aufruf("ruf", modul, name, _t(list(argumente)))


def aendern(projekt, modul, name, *argumente):
    a = _aufruf("aendern", _t(projekt), modul, name, _t(list(argumente)))
    return a["projekt"], a.get("ergebnis")


def pruefen(projekt):
    a = _aufruf("pruefen", _t(projekt))
    return a["projekt"], a["probleme"]


def plan(projekt):
    return _aufruf("plan", _t(projekt))


def anschluesse(projekt, geschoss):
    return _aufruf("anschluesse", _t(projekt), geschoss)


def senkrechte(projekt):
    return _aufruf("senkrechte", _t(projekt))


def erweiterungen():
    return _aufruf("erweiterungen")


_fest = {}


def rohrarten(gewerk):
    """[{id, name, kurz, farbe, reihe: [{dn, bez, da, di}]}]"""
    k = "rohre_" + gewerk
    if k not in _fest:
        _fest[k] = ruf("rohre", "rohrarten", gewerk)
    return _fest[k]


def katalog():
    if "katalog" not in _fest:  # die Qt-Maschine liefert große Listen ungeordnet
        gruppen = ["sanitaer", "entwaesserung", "regen", "trinkwasser", "heizung", "eigene"]
        nach = lambda x: (gruppen.index(x["gruppe"]) if x["gruppe"] in gruppen else 9, x["name"].lower().replace("ä", "a").replace("ö", "o").replace("ü", "u"))
        _fest["katalog"] = dict(sorted(ruf("katalog", "KATALOG").items(), key=lambda x: nach(x[1])))
    return _fest["katalog"]


def eintrag(e):
    """Katalog-Eintrag mit den wirklichen Maßen dieses Gegenstands (bauteile.js). Gleiche Maße werden nur einmal gefragt."""
    k = "eintrag_" + _t([e["art"], e.get("breite"), e.get("tiefe"), e.get("hoehe"), e.get("werte")])
    if k not in _fest:
        _fest[k] = ruf("bauteile", "eintrag", e)
    return _fest[k]


def medien():
    return _fest.setdefault("medien", None) or _fest.update(medien=ruf("modell", "MEDIEN")) or _fest["medien"]


def einbau():
    return _fest.setdefault("einbau", None) or _fest.update(einbau=ruf("einbau", "EINBAU")) or _fest["einbau"]


def pfeile():
    return _fest.setdefault("pfeile", None) or _fest.update(pfeile=ruf("modell", "PFEILE")) or _fest["pfeile"]
