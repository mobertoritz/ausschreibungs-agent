"""Lange Rechnungen (Wegsuche) neben FreeCAD laufen lassen.

Die Rechenkerne sind JavaScript. In FreeCADs eigener Maschine dauert das Verlegen eines Geschosses schnell eine Minute und
FreeCAD steht so lange. Deshalb rechnet ein unsichtbarer Edge oder Chrome (seiten/rechnen.html), der auf jedem Windows-PC
da ist. Er hat ein eigenes leeres Profil, sieht nur den kleinen Server auf diesem PC und endet nach ein paar Minuten Ruhe.
"""
import atexit
import itertools
import os
import queue
import shutil
import subprocess
import tempfile
import time

from PySide6.QtCore import QObject, Qt, QTimer, Signal

RUHE = 600  # Sekunden ohne Auftrag, dann endet die Rechenhilfe
START = 25  # so lange darf der Browser zum Starten brauchen

_nr = itertools.count(1)
_schlange = queue.Queue()
_offen = {}  # Auftrag → fertig(ergebnis, fehler)
_prozess = _profil = None
_gemeldet = 0.0  # letzte Nachfrage der Seite
_zuletzt = 0.0


class _Bote(QObject):
    da = Signal(object)

    def __init__(self):
        super().__init__()
        self.da.connect(_ankommen, Qt.ConnectionType.QueuedConnection)


def _ankommen(d):
    fertig = _offen.pop(d["nr"], None)
    if fertig:
        fertig(d.get("ok"), d.get("fehler"))


_bote = _uhr = None


def moeglich():
    from . import bruecke
    return bool(bruecke._browser())


def _starten():
    global _prozess, _profil, _bote, _gemeldet, _uhr
    if _prozess and _prozess.poll() is None:
        return True
    from . import bruecke
    if _bote is None:
        _bote = _Bote()
        _uhr = QTimer(); _uhr.timeout.connect(_aufraeumen); _uhr.start(30_000)
        atexit.register(beenden)
    beenden()
    srv, _gemeldet = bruecke.server(), 0.0
    _profil = tempfile.mkdtemp(prefix="tga-rechnen")
    url = f"http://127.0.0.1:{srv.port}/seiten/rechnen.html#{srv.schluessel}"
    for b in bruecke._browser():
        try:
            _prozess = subprocess.Popen([b, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-sync", "--disable-background-networking", "--no-proxy-server",
                                         *(["--no-sandbox"] if os.name != "nt" and os.geteuid() == 0 else []), "--user-data-dir=" + _profil, url], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True)
            return True
        except OSError:
            pass
    return False


def beenden():
    global _prozess, _profil
    if _prozess and _prozess.poll() is None:
        if os.name == "nt":  # samt Unterprozessen
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(_prozess.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=0x08000000)
        else:
            _prozess.terminate()
        try:
            _prozess.wait(5)
        except subprocess.TimeoutExpired:
            _prozess.kill()
    if _profil:
        shutil.rmtree(_profil, ignore_errors=True)
    _prozess = _profil = None


def _aufraeumen():
    if _prozess and not _offen and time.time() - _zuletzt > RUHE:
        beenden()


def vorwaermen():
    """Schon beim Öffnen des Chats starten, dann ist der erste Befehl so schnell wie die nächsten."""
    global _zuletzt
    _zuletzt = time.time()
    if moeglich():
        _starten()


def auftrag(name, werte, fertig):
    """Ruft chat.js → name(*werte) in der Rechenhilfe auf. fertig(ergebnis, fehler) läuft später im Hauptfaden. → Nummer oder None (kein Browser da)"""
    global _zuletzt
    if not moeglich() or not _starten():
        return None
    _zuletzt, nr = time.time(), next(_nr)
    _offen[nr] = fertig
    _schlange.put({"nr": nr, "name": name, "werte": werte})

    def pruefen():
        if nr in _offen and not _gemeldet:
            beenden()
            _ankommen({"nr": nr, "fehler": "Die Rechenhilfe ist nicht gestartet."})
    QTimer.singleShot(START * 1000, pruefen)

    def lebt():
        if nr not in _offen:
            return
        if not _prozess or _prozess.poll() is not None:
            _ankommen({"nr": nr, "fehler": "Die Rechenhilfe wurde beendet. Bitte noch einmal versuchen."})
        else:
            QTimer.singleShot(1000, lebt)
    QTimer.singleShot(1000, lebt)
    return nr


def abbrechen(nr):
    """Eine laufende Rechnung lässt sich nur mit dem ganzen Browser anhalten. Der nächste Auftrag startet ihn neu."""
    if _offen.pop(nr, None):
        while not _schlange.empty():
            _schlange.get_nowait()
        beenden()


# --- Seite des Browsers (läuft in Nebenfäden des Servers)
def holen():
    global _gemeldet
    _gemeldet = time.time()
    ende = time.time() + 15
    while time.time() < ende:
        try:
            a = _schlange.get(timeout=1)
        except queue.Empty:
            if _prozess is None:
                break
            continue
        if a["nr"] in _offen:
            return a
    return {"nr": 0}


def fertig(d):
    if _bote:
        _bote.da.emit(d)
    return {}
