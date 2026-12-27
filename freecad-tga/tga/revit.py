"""Revit-Projektdatei (*.rvt) in IFC umwandeln. Das Fenster „IFC-Gebäude laden“ schickt sie her und liest danach die IFC wie immer.

Die Arbeit macht ein eigenes kleines Programm (umwandler/, liest mit BIMCraft). Es läuft getrennt von FreeCAD:
Eine kaputte Datei kann so höchstens das kleine Programm beenden, nie die Zeichnung.
"""
import json
import os
import select
import shutil
import socket
import subprocess
import sys
import tempfile
import time

from . import ORDNER

GRENZE = 2_000_000_000  # so groß darf eine Datei höchstens sein (Grenze von BIMCraft)
FRIST = 600             # Sekunden, danach wird abgebrochen
STUECK = 1 << 20
OLE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"  # so beginnt jede Revit-Datei

ALS_IFC = "Bitte den Absender, das Modell als IFC auszugeben. Das geht in jeder Revit-Fassung."
TEXTE = {
    "leer": "Die Datei ist leer. Bitte noch einmal kopieren oder herunterladen.",
    "kein-revit": "Das ist keine Revit-Projektdatei, auch wenn der Name auf .rvt endet.",
    "zu-gross": f"Diese Revit-Datei ist zu groß. {ALS_IFC}",
    "beschaedigt": f"Diese Revit-Datei ist beschädigt oder nicht vollständig. Bitte noch einmal kopieren oder herunterladen. Hilft das nicht: {ALS_IFC}",
    "lesen": "Die Datei konnte nicht gelesen werden. Bitte noch einmal versuchen.",
    "schreiben": "Auf der Festplatte ist zu wenig Platz zum Umwandeln.",
    "absturz": f"Mit dieser Revit-Datei kommt der Umwandler nicht zurecht. {ALS_IFC}",
}
FEHLT = "Der Revit-Umwandler fehlt in dieser Installation. Bitte das TGA-CAD neu einrichten oder das Modell als IFC geben lassen."


class RevitFehler(Exception):
    def __init__(self, text, status=422):
        super().__init__(text)
        self.status = status


class Abgebrochen(ConnectionError):
    """Das Fenster ist zu oder dort wurde „Abbrechen“ geklickt: Es wartet niemand mehr auf eine Antwort."""


def programm():
    """Pfad des Umwandlers oder None. Die Umgebungsvariable TGA_REVIT ist für Prüfungen da."""
    p = os.environ.get("TGA_REVIT") or os.path.join(ORDNER, "umwandler", "bin", "rvt-nach-ifc" + (".exe" if sys.platform == "win32" else ""))
    return p if os.path.isfile(p) else None


def annehmen(lies, groesse, verbindung=None):
    """Nimmt die Datei stückweise mit lies(n) entgegen und liefert { ifc, revit, glas, hinweise }."""
    if not programm():
        raise RevitFehler(FEHLT, 501)
    if groesse > GRENZE:
        raise RevitFehler(TEXTE["zu-gross"], 413)
    if not groesse:
        raise RevitFehler(TEXTE["leer"])
    ordner = tempfile.mkdtemp(prefix="tga-revit-")
    try:
        ein, aus = os.path.join(ordner, "ein.rvt"), os.path.join(ordner, "aus.ifc")
        try:
            with open(ein, "wb") as f:
                rest, erstes = groesse, True
                while rest:
                    b = lies(min(STUECK, rest))
                    if not b:
                        raise Abgebrochen()
                    if erstes and not b.startswith(OLE):
                        raise RevitFehler(TEXTE["kein-revit"])
                    erstes = False
                    f.write(b)
                    rest -= len(b)
        except Abgebrochen:
            raise
        except OSError as x:
            if isinstance(x, ConnectionError):
                raise Abgebrochen() from x
            raise RevitFehler(TEXTE["schreiben"], 507) from x
        return umwandeln(ein, aus, verbindung)
    finally:
        shutil.rmtree(ordner, ignore_errors=True)


def umwandeln(ein, aus, verbindung=None):
    p = programm()
    if not p:
        raise RevitFehler(FEHLT, 501)
    protokoll = aus + ".txt"
    with open(protokoll, "wb") as f:
        try:
            lauf = subprocess.Popen([p, ein, aus], stdin=subprocess.DEVNULL, stdout=f, stderr=subprocess.DEVNULL, cwd=os.path.dirname(aus),
                                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        except OSError as x:
            raise RevitFehler("Der Revit-Umwandler lässt sich nicht starten. Wahrscheinlich hat ihn der Virenschutz gesperrt. "
                              f"Datei zum Freigeben: {p}", 500) from x
        try:
            ende = time.monotonic() + FRIST
            while True:
                try:
                    lauf.wait(0.25)
                    break
                except subprocess.TimeoutExpired:
                    pass
                if verbindung is not None and _getrennt(verbindung):
                    raise Abgebrochen()
                if time.monotonic() > ende:
                    raise RevitFehler(f"Das Umwandeln dauert länger als {FRIST // 60} Minuten und wurde abgebrochen. {ALS_IFC}", 504)
        finally:
            if lauf.poll() is None:
                lauf.kill()
                lauf.wait()
    try:
        with open(protokoll, encoding="utf-8") as f:
            a = json.loads(f.read().strip().splitlines()[-1])
    except (ValueError, IndexError):
        a = {"fehler": "absturz"}  # hart beendet, z. B. zu wenig Speicher
    if a.get("fehler") == "version":
        jahr = int(a.get("revit") or 0)
        raise RevitFehler(f"Diese Datei ist aus Revit {jahr}. Gelesen werden Revit 2015 bis 2027. "
                          + ("Bitte den Absender, das Modell als IFC auszugeben." if jahr > 2027 else "Bitte in einer neueren Fassung öffnen und speichern lassen oder als IFC ausgeben lassen."))
    if a.get("fehler") or lauf.returncode or not os.path.isfile(aus):
        raise RevitFehler(TEXTE.get(a.get("fehler"), TEXTE["absturz"]))
    with open(aus, encoding="utf-8") as f:
        return {"ifc": f.read(), "revit": a.get("revit"), "glas": a.get("glas", 0), "hinweise": a.get("hinweise", [])}


def _getrennt(s):
    try:
        return bool(select.select([s], [], [], 0)[0]) and s.recv(1, socket.MSG_PEEK) == b""
    except (OSError, ValueError):
        return True
