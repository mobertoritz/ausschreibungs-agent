"""Spracheingabe: einmal einrichten (herunterladen), dann läuft sie ohne Internet auf diesem PC.

Bausteine: sherpa-onnx (Apache 2.0), sounddevice mit PortAudio (MIT), cffi (MIT), pycparser (BSD),
Sprachmodell „Parakeet TDT 0.6B v3“ von NVIDIA (CC BY 4.0). Nichts davon steckt im Paket, geladen wird erst, wenn der
Anwender es will. Jede Datei wird gegen ihre Prüfsumme geprüft. Aufnahme und Erkennung macht hoeren.py in einem eigenen Prozess.
"""
import atexit
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tarfile
import threading
import time
import urllib.error
import urllib.request
import zipfile

import FreeCAD as App
from PySide6.QtCore import QObject, Qt, QTimer, Signal

from . import ORDNER

PIP = "https://files.pythonhosted.org/packages/"
PAKETE = [  # (Adresse, Größe, SHA-256) für das Python 3.13 in FreeCAD unter Windows
    (PIP + "2a/75/c07ceae87b318f2dd462fb43914a4311ec2b050897a3708b603a390b724e/sherpa_onnx-2.0.4-cp313-cp313-win_amd64.whl", 2837009, "b2ebde323122c5fc999fc12c86c928366345821b919055b6b46e5d172fea17c8"),
    (PIP + "17/1c/c257f40d17c228c627961f7d65fbb2aa4397c7393cb6779b99eeb32f9947/sherpa_onnx_core-2.0.4-py3-none-win_amd64.whl", 18346926, "c4ae7a06bedc35b52f1278c2dbddd5d33758ae0573a11357bcf87577c8502574"),
    (PIP + "8d/3e/cbc593c31a5f0d817b3fe97e64aa8461bd0f55cb07b67ce1b776296ae336/sounddevice-0.5.6-py3-none-win_amd64.whl", 1009630, "7f4162f514f007b0bf25a3ccfed3f1705bc2ec311888a90232729eec4f57a4f4"),
    (PIP + "60/a6/8b149b2c3f2e11aaa1618ef64500b45f50f22c57a977a4dff1aff1f91042/cffi-2.1.1-cp313-cp313-win_amd64.whl", 185688, "1aa5645c30469b09530c4ebca77ebf8f17618293c58f8549cb1a543a50236e7d"),
    (PIP + "b6/ae/315bbeee126a769cbde43cf4908acb4b40408d8bf8bbf334dd7368d8dadf/pycparser-3.12-py3-none-any.whl", 62600, "a076f3f489b39b43ed13563a1dafe42447445bec2e294154ec5c57fcdda4c85e"),
]
MODELL = ("https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2", 488343609, "daf34ca320386195087cf4a8fe1080b50cc3da2a5648a6a06291f69be5ca18e8")
DATEIEN = ("encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx", "tokens.txt")
GROESSE = sum(p[1] for p in PAKETE) + MODELL[1]
PLATZ = 1_700_000_000  # Archiv und Ausgepacktes zusammen
RUHE = 900  # Sekunden ohne Benutzung, dann wird der Arbeitsspeicher wieder frei


def ordner():
    if os.environ.get("TGA_SPRACHE"):  # zum Testen: fertig eingerichteter Ordner
        return os.environ["TGA_SPRACHE"]
    return os.path.join(os.environ.get("LOCALAPPDATA") or App.getUserAppDataDir(), "TGA-Sprache")


def geht_hier():
    """Eingerichtet wird nur unter Windows mit dem Python, zu dem die Pakete passen."""
    return bool(os.environ.get("TGA_SPRACHE")) or (os.name == "nt" and sys.version_info[:2] == (3, 13) and sys.maxsize > 2 ** 32)


def eingerichtet():
    return os.path.exists(os.path.join(ordner(), "fertig.txt"))


def entfernen():
    beenden()
    shutil.rmtree(ordner(), ignore_errors=True)


class Abbruch(Exception):
    pass


class _Melder(QObject):
    """Bringt Meldungen aus Nebenfäden in den Hauptfaden."""
    da = Signal(object)

    def __init__(self, fn):
        super().__init__()
        self.da.connect(fn, Qt.ConnectionType.QueuedConnection)


class Einrichten:
    """Lädt und entpackt im Nebenfaden. melden({"art": "stand", anteil, text} | {"art": "fertig"} | {"art": "fehler", text} | {"art": "abbruch"})"""

    def __init__(self, melden, pakete=None, modell=None):
        self.pakete, self.modell = pakete or PAKETE, modell or MODELL
        self.melder, self.stopp, self.geladen, self.gesamt = _Melder(melden), False, 0, sum(p[1] for p in self.pakete) + self.modell[1]
        threading.Thread(target=self._los, daemon=True).start()

    def abbrechen(self):
        self.stopp = True

    def _sag(self, **x):
        self.melder.da.emit(x)

    def _los(self):
        ziel = ordner()
        neu = ziel + ".neu"
        try:
            os.makedirs(neu, exist_ok=True)
            if shutil.disk_usage(neu).free < PLATZ:
                raise ValueError("Auf der Festplatte ist zu wenig Platz. Gebraucht werden rund 1,7 GB, danach bleiben 0,7 GB belegt.")
            for ort in ("pakete", "modell"):
                shutil.rmtree(os.path.join(neu, ort), ignore_errors=True)
            os.makedirs(os.path.join(neu, "modell"))
            for p in self.pakete:
                d = self._laden(neu, *p)
                with zipfile.ZipFile(d) as z:
                    z.extractall(os.path.join(neu, "pakete"))
                os.remove(d)
            d = self._laden(neu, *self.modell)
            self._sag(art="stand", anteil=1.0, text="Wird ausgepackt, das dauert etwa eine Minute …")
            da = set()
            with tarfile.open(d, "r|bz2") as t:
                for m in t:
                    if self.stopp:
                        raise Abbruch
                    n = os.path.basename(m.name)
                    if m.isfile() and n in DATEIEN:  # nur diese vier, alles andere bleibt im Archiv
                        with t.extractfile(m) as q, open(os.path.join(neu, "modell", n), "wb") as f:
                            shutil.copyfileobj(q, f, 1 << 20)
                        da.add(n)
            if da != set(DATEIEN):
                raise ValueError("Im Sprachmodell fehlen Dateien.")
            os.remove(d)
            with open(os.path.join(neu, "fertig.txt"), "w", encoding="utf-8") as f:
                f.write("Spracheingabe für TGA-CAD. Dieser Ordner darf gelöscht werden, dann lässt sie sich neu einrichten.\n\n"
                        "sherpa-onnx 2.0.4, Apache License 2.0, https://github.com/k2-fsa/sherpa-onnx\nsounddevice 0.5.6 mit PortAudio, MIT\ncffi 2.1.1, MIT\npycparser 3.12, BSD\n"
                        "Sprachmodell Parakeet TDT 0.6B v3, © NVIDIA, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3, umgewandelt nach ONNX (int8) durch k2-fsa\n")
            shutil.rmtree(ziel, ignore_errors=True)
            os.replace(neu, ziel)
            self._sag(art="fertig")
        except Abbruch:
            self._sag(art="abbruch")  # Geladenes bleibt liegen, der nächste Versuch macht dort weiter
        except (urllib.error.URLError, ConnectionError, TimeoutError) as x:
            App.Console.PrintError(f"Spracheingabe: {x}\n")
            self._sag(art="fehler", text="Das Herunterladen wurde unterbrochen. Beim nächsten Versuch geht es an derselben Stelle weiter.")
        except Exception as x:
            App.Console.PrintError(f"Spracheingabe: {type(x).__name__}: {x}\n")
            self._sag(art="fehler", text=str(x) or type(x).__name__)

    def _laden(self, wo, adresse, groesse, summe):
        d = os.path.join(wo, adresse.rsplit("/", 1)[1])
        teil = os.path.getsize(d) if os.path.exists(d) else 0
        if teil > groesse:
            os.remove(d); teil = 0
        zuletzt = 0.0
        if teil < groesse:
            q = urllib.request.Request(adresse, headers={"User-Agent": "TGA-CAD", **({"Range": f"bytes={teil}-"} if teil else {})})
            with urllib.request.urlopen(q, timeout=30) as a:
                if teil and a.status != 206:
                    teil = 0
                with open(d, "ab" if teil else "wb") as f:
                    while True:
                        if self.stopp:
                            raise Abbruch
                        b = a.read(1 << 18)
                        if not b:
                            break
                        f.write(b); teil += len(b)
                        if time.time() - zuletzt > 0.2:
                            zuletzt, da = time.time(), self.geladen + teil
                            self._sag(art="stand", anteil=min(1.0, da / self.gesamt), text=f"{da // 1_000_000} von {self.gesamt // 1_000_000} MB geladen")
        if teil < groesse:
            raise ConnectionError("unvollständig")
        h = hashlib.sha256()
        with open(d, "rb") as f:
            for b in iter(lambda: f.read(1 << 20), b""):
                h.update(b)
        if h.hexdigest() != summe:
            os.remove(d)
            raise ValueError("Eine geladene Datei ist beschädigt und wurde verworfen. Bitte noch einmal versuchen.")
        self.geladen += groesse
        return d


# --- Aufnehmen und mitschreiben ------------------------------------------------------------
_prozess = _melder = _uhr = None
_hoerer = None  # bekommt die Meldungen aus hoeren.py
_zuletzt = 0.0


def _python():
    for p in (os.path.join(App.getHomePath(), "bin", "python.exe"), os.path.join(sys.exec_prefix, "python.exe"), os.path.join(sys.exec_prefix, "bin", "python"), sys.executable):
        if os.path.exists(p) and "python" in os.path.basename(p).lower():
            return p
    return None


def _an(d):
    if d["art"] == "ende":
        if d["prozess"] is _prozess and _hoerer:  # von selbst gestorben
            _hoerer({"art": "fehler", "grund": "ende", "text": "Die Spracheingabe wurde unerwartet beendet. Bitte noch einmal versuchen."})
        return
    if _hoerer:
        _hoerer(d)


def starten(hoerer):
    """Prozess bereithalten. hoerer(meldung) läuft im Hauptfaden."""
    global _prozess, _melder, _hoerer, _zuletzt, _uhr
    _hoerer, _zuletzt = hoerer, time.time()
    if _prozess and _prozess.poll() is None:
        return True
    p = _python()
    if not p:
        return False
    if _melder is None:
        _melder = _Melder(_an)
        _uhr = QTimer(); _uhr.timeout.connect(lambda: time.time() - _zuletzt > RUHE and beenden()); _uhr.start(60_000)
        atexit.register(beenden)
    umgebung = {k: v for k, v in os.environ.items() if not k.startswith("PYTHON") or k == "PYTHONHOME" and os.name != "nt"}
    try:
        _prozess = q = subprocess.Popen([p, "-X", "utf8", os.path.join(ORDNER, "tga", "hoeren.py"), ordner()], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8", env=umgebung,
                                        creationflags=0x08000000 if os.name == "nt" else 0)
    except OSError:
        return False

    def lesen():
        for z in q.stdout:
            try:
                _melder.da.emit(json.loads(z))
            except ValueError:
                pass
        _melder.da.emit({"art": "ende", "prozess": q})
    threading.Thread(target=lesen, daemon=True).start()
    return True


def sende(tun, **mehr):
    global _zuletzt
    _zuletzt = time.time()
    if _prozess and _prozess.poll() is None:
        try:
            _prozess.stdin.write(json.dumps({"tun": tun, **mehr}) + "\n"); _prozess.stdin.flush()
        except OSError:
            pass


def beenden():
    global _prozess
    q, _prozess = _prozess, None
    if q and q.poll() is None:
        q.kill()
