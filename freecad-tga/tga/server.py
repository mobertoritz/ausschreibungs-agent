"""Kleiner Server nur auf dem eigenen PC (127.0.0.1): liefert die Fenster aus und verbindet sie mit FreeCAD.

Schutz: Der Server hört nur auf 127.0.0.1, nimmt nur Aufrufe mit seinem eigenen Namen im Kopf an
(gegen fremde Webseiten im Browser) und verlangt für alles unter /api/ den Schlüssel aus der Fenster-Adresse.
FreeCAD darf nur im Hauptfaden angefasst werden, deshalb laufen alle Zugriffe über gui().
"""
import base64
import json
import mimetypes
import os
import posixpath
import secrets
import signal
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlsplit

import FreeCAD as App
from PySide6.QtCore import QObject, Qt, Signal

from . import ORDNER, WEB, revit, stil

# Adresse → Ordner. Nur diese Dateien sind erreichbar.
ORTE = [("/seiten/", os.path.join(ORDNER, "seiten")), ("/bilder/", os.path.join(ORDNER, "bilder")), ("/cad/", os.path.join(WEB, "public", "cad")), ("/public/cad/", os.path.join(WEB, "public", "cad")),
        ("/cad-bausteine/", os.path.join(ORDNER, "cad-bausteine")), ("/heizlast-kern/", os.path.join(WEB, "src", "heizlast")), ("/cad-kern/", os.path.join(WEB, "src")), ("/ifc/", os.path.join(WEB, "public", "ifc")), ("/public/ifc/", os.path.join(WEB, "public", "ifc"))]
NUR = {"/heizlast-kern/": {"heizflaechen.js"}, "/cad-kern/": {"pdf.js"}, "/ifc/": {"ifc-lesen.js"}, "/public/ifc/": {"ifc-lesen.js"}}
LANG_WARTEN = 3  # so viele Fenster dürfen gleichzeitig auf Neues warten
mimetypes.add_type("text/javascript", ".js"); mimetypes.add_type("text/javascript", ".mjs"); mimetypes.add_type("application/wasm", ".wasm")


class _Bote(QObject):
    """Führt eine Funktion im Hauptfaden von FreeCAD aus."""
    ruf = Signal(object)

    def __init__(self):
        super().__init__()
        self.ruf.connect(lambda fn: fn(), Qt.ConnectionType.QueuedConnection)


class ApiFehler(Exception):
    def __init__(self, text, status=400):
        super().__init__(text)
        self.status = status


class Server:
    def __init__(self, bruecke):
        if hasattr(signal, "SIGPIPE"):  # Linux: ein geschlossenes Fenster darf FreeCAD nicht beenden
            signal.signal(signal.SIGPIPE, signal.SIG_IGN)
        self.b = bruecke            # Objekt mit den Funktionen api_… (bruecke.py)
        self.schluessel = secrets.token_urlsafe(24)
        self.bote = _Bote()
        self.neu = threading.Condition()
        self.zaehler = 0
        self.ereignisse = []       # [(nr, fenster oder "", {…})]
        self.lebt = {}             # Fenster → Zeit der letzten Nachfrage
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), self._behandler())
        self.http.daemon_threads = True
        self.port = self.http.server_address[1]
        threading.Thread(target=self.http.serve_forever, daemon=True).start()

    def adresse(self, fenster):
        return f"http://127.0.0.1:{self.port}/seiten/fenster.html?fenster={fenster}{"&thema=dunkel" if stil.dunkel() else ""}#{self.schluessel}"

    def ende(self):
        self.http.shutdown()

    def melden(self, art, fenster="", **mehr):
        """Nachricht an alle offenen Fenster oder nur an eines."""
        with self.neu:
            self.zaehler += 1
            self.ereignisse = [*self.ereignisse[-199:], (self.zaehler, fenster, {"art": art, **mehr})]
            self.neu.notify_all()

    def ist_offen(self, fenster):
        return time.time() - self.lebt.get(fenster, 0) < 4 or fenster in self._wartend

    _wartend = {}

    def gui(self, fn, frist=120):
        fertig, aus = threading.Event(), {}
        def los():
            try:
                aus["ok"] = fn()
            except Exception as x:
                aus["fehler"] = x
            fertig.set()
        self.bote.ruf.emit(los)
        if not fertig.wait(frist):
            raise ApiFehler("FreeCAD antwortet gerade nicht. Ist dort noch ein Fenster offen?", 503)
        if "fehler" in aus:
            raise aus["fehler"]
        return aus["ok"]

    def _behandler(self):
        s = self

        class H(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *a):
                pass

            def _antwort(self, status, inhalt, typ="application/json; charset=utf-8"):
                self.send_response(status)
                for k, v in (("Content-Type", typ), ("Content-Length", str(len(inhalt))), ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer")):
                    self.send_header(k, v)
                self.end_headers()
                if self.command != "HEAD":
                    self.wfile.write(inhalt)

            def _json(self, x, status=200):
                self._antwort(status, json.dumps(x, ensure_ascii=False).encode())

            def _alles(self):
                try:
                    if self.headers.get("Host") != f"127.0.0.1:{s.port}":
                        return self._json({"fehler": "Nicht erlaubt."}, 403)
                    u = urlsplit(self.path)
                    n = int(self.headers.get("Content-Length") or 0)
                    if u.path == "/api/tga/revit" and self.command == "POST":
                        return self._revit(n)
                    if n > 80_000_000:
                        self.close_connection = True
                        return self._json({"fehler": "Die Datei ist zu groß (höchstens 80 MB)."}, 413)
                    koerper = self.rfile.read(n) if n else b""
                    if u.path.startswith("/api/"):
                        if not secrets.compare_digest(self.headers.get("X-TGA") or "", s.schluessel):
                            return self._json({"fehler": "Dieses Fenster gehört zu einer beendeten FreeCAD-Sitzung. Bitte schließen und in FreeCAD neu öffnen."}, 401)
                        frage = {k: v[0] for k, v in parse_qs(u.query).items()}
                        daten = json.loads(koerper) if koerper else {}
                        if u.path == "/api/tga/warten":
                            return self._json(self._warten(frage))
                        a = s.b.api(self.command, u.path[4:], frage, daten, s)
                        return self._antwort(200, *a) if isinstance(a, tuple) else self._json(a if a is not None else {"ok": True})
                    if self.command not in ("GET", "HEAD"):
                        return self._json({"fehler": "Nicht erlaubt."}, 405)
                    d = _datei(unquote(u.path))
                    if not d:
                        return self._antwort(404, "Nicht gefunden".encode(), "text/plain; charset=utf-8")
                    typ = mimetypes.guess_type(d)[0] or "application/octet-stream"
                    with open(d, "rb") as f:
                        self._antwort(200, f.read(), typ + ("; charset=utf-8" if typ.startswith("text/") else ""))
                except (BrokenPipeError, ConnectionError):
                    pass
                except ApiFehler as x:
                    self._json({"fehler": str(x)}, x.status)
                except Exception as x:
                    App.Console.PrintError(f"TGA-Fenster: {type(x).__name__}: {x}\n")
                    self._json({"fehler": str(x) or type(x).__name__}, 500)

            def _revit(self, n):
                """Revit-Dateien sind oft größer als 80 MB: Sie gehen stückweise auf die Festplatte, nicht in den Speicher."""
                if not secrets.compare_digest(self.headers.get("X-TGA") or "", s.schluessel):
                    self.close_connection = True
                    return self._json({"fehler": "Dieses Fenster gehört zu einer beendeten FreeCAD-Sitzung. Bitte schließen und in FreeCAD neu öffnen."}, 401)
                rest = [n]
                def lies(m):
                    b = self.rfile.read(m)
                    rest[0] -= len(b)
                    return b
                try:
                    return self._json(revit.annehmen(lies, n, self.connection))
                except revit.RevitFehler as x:
                    # Erst zu Ende annehmen, sonst sieht das Fenster nur eine abgerissene Verbindung statt der Meldung
                    while rest[0] > 0 and lies(min(1 << 20, rest[0])):
                        pass
                    return self._json({"fehler": str(x)}, x.status)

            do_GET = do_POST = do_PUT = do_DELETE = do_HEAD = _alles

            def _warten(self, frage):
                ab, f = int(frage.get("ab", 0)), frage.get("fenster", "")
                if ab < 0:
                    return {"nr": s.zaehler, "ereignisse": []}
                # Der Browser hält höchstens 6 Verbindungen zu einer Adresse offen. Würden alle Fenster lange warten, bliebe
                # ab dem sechsten jedes neue Fenster auf „Wird geladen …“ stehen. Ab dem vierten fragt ein Fenster deshalb kurz und öfter nach.
                viele = sum(s._wartend.values()) >= LANG_WARTEN
                s._wartend[f] = s._wartend.get(f, 0) + 1
                try:
                    with s.neu:
                        if ab > s.zaehler:
                            ab = 0
                        s.neu.wait_for(lambda: any(n > ab and z in ("", f) for n, z, _ in s.ereignisse), 0 if viele else 20)
                        return {"nr": s.zaehler, "ereignisse": [e for n, z, e in s.ereignisse if n > ab and z in ("", f)], "pause": 1000 if viele else 0}
                finally:
                    s.lebt[f] = time.time()
                    s._wartend[f] -= 1
                    if not s._wartend[f]:
                        del s._wartend[f]

        return H


def _datei(pfad):
    pfad = posixpath.normpath(pfad)
    for vorn, ordner in ORTE:
        if pfad.startswith(vorn):
            rest = pfad[len(vorn):]
            if vorn in NUR and rest not in NUR[vorn]:
                return None
            d = os.path.realpath(os.path.join(ordner, rest))
            return d if d.startswith(os.path.realpath(ordner) + os.sep) and os.path.isfile(d) else None
    return None


def b64(x):
    return base64.b64decode(x)
