"""Verbindung nach außen: der eigene Auftragsmanager und der KI-Zugang für Büros.

Auftragsmanager: Gespeichert wird nur der Zugang (Token) im FreeCAD-Benutzerprofil, nie das Passwort.
KI-Zugang: ein Code je Büro (web-app/src/cad-zugang.js). Er gilt nur für die KI-Aufrufe in KI. In der Erweiterung
steckt weder ein Code noch ein Claude-Schlüssel.
"""
import base64
import http.client
import json
import re
import urllib.error
import urllib.request

import FreeCAD as App

from . import BUERO
from .server import ApiFehler

KI = ("/cad-ki", "/cad-ki/lesen", "/cad/routing-ki", "/cad/chat-ki", "/cad/skizze-ki")  # die einzigen Wege, die über den Büro-Code laufen
WEITER = "Zeichnen und Rechnen gehen ohne KI weiter."
P = lambda: App.ParamGet("User parameter:BaseApp/Preferences/Mod/TGA")
adresse = lambda: P().GetString("Adresse", "").rstrip("/")


def _senden(url, methode, daten, token, frist, wer):
    """→ Antwort (JSON). wer: Texte für „nicht erreichbar“ und „falsche Antwort“."""
    if not re.match(r"https://|http://127\.0\.0\.1(:\d+)?/", url):
        raise ApiFehler("Die Adresse muss mit https:// beginnen.")
    r = urllib.request.Request(url, method=methode, data=None if daten is None else json.dumps(daten).encode(), headers={"Content-Type": "application/json", "User-Agent": "TGA-CAD"})
    if token:
        r.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(r, timeout=frist) as a:
            return json.loads(a.read() or b"{}")
    except urllib.error.HTTPError:
        raise
    except (urllib.error.URLError, TimeoutError, OSError, http.client.HTTPException):
        raise ApiFehler(wer[0], 424)
    except ValueError:  # eine andere Seite antwortet, zum Beispiel die Anmeldeseite eines Gäste-WLANs
        raise ApiFehler(wer[1], 424)


def _fehlertext(x):
    try:
        return str(json.loads(x.read())["fehler"])
    except Exception:
        return None


# --- Auftragsmanager ---------------------------------------------------------------------
def _ruf(pfad, methode="GET", daten=None, token=None):
    if not adresse():
        raise ApiFehler("Der Auftragsmanager ist noch nicht verbunden. In FreeCAD im Menü „TGA“ auf „Auftragsmanager“ klicken.", 424)
    try:
        return _senden(adresse() + "/api" + pfad, methode, daten, token, 240,
                       ("Der Auftragsmanager ist nicht erreichbar. Besteht eine Internetverbindung?", "Unter dieser Adresse antwortet kein Auftragsmanager."))
    except urllib.error.HTTPError as x:
        text = _fehlertext(x)
        if x.code == 401 and token:
            abmelden()
            text = "Die Anmeldung beim Auftragsmanager ist abgelaufen. In FreeCAD im Menü „TGA“ auf „Auftragsmanager“ klicken."
        raise ApiFehler(text or f"Der Auftragsmanager meldet Fehler {x.code}.", 424 if x.code == 401 else x.code)


def anmelden(adr, passwort):
    adr = adr.strip().rstrip("/")
    if adr and "://" not in adr:
        adr = "https://" + adr
    P().SetString("Adresse", adr)
    P().SetString("Zugang", _ruf("/login", "POST", {"passwort": passwort})["token"])


def abmelden():
    P().RemString("Zugang")


def verbunden():
    return bool(adresse() and P().GetString("Zugang", ""))


# --- KI-Zugang für Büros -------------------------------------------------------------------
def _code_lesen(text):
    """Zugangscode → (Adresse, Schlüssel, Code). Text drumherum oder Zeilenumbrüche aus einer Mail stören nicht."""
    m = next((m for t in (text or "", re.sub(r"\s+", "", text or "")) if (m := re.search(r"tga1\.([\w-]+)\.([\w-]{43})(?![\w-])", t, re.ASCII))), None)
    try:
        adr = base64.urlsafe_b64decode(m[1] + "=" * (-len(m[1]) % 4)).decode("ascii")
    except (TypeError, ValueError):
        raise ApiFehler("Das ist kein vollständiger Zugangscode. Er beginnt mit „tga1.“. Bitte den ganzen Code kopieren und einfügen.")
    return adr, m[2], m[0]


def ki_code():
    return P().GetString("KiCode", "")


def _ki_ruf(pfad, methode="GET", daten=None, code=None, frist=240):
    adr, schluessel, _ = _code_lesen(code or ki_code())
    try:
        return _senden(adr + "/api/cad-buero" + pfad, methode, daten, schluessel, frist,
                       (f"Die KI ist nicht erreichbar. Besteht eine Internetverbindung? {WEITER}", f"Die KI ist nicht erreichbar, es antwortet eine andere Seite. Ist das Internet erst nach einer Anmeldung frei? {WEITER}"))
    except urllib.error.HTTPError as x:
        # 401 gehört in den Fenstern zum Schlüssel dieses PCs, deshalb kommt es als 424 an
        raise ApiFehler(_fehlertext(x) or f"Die KI ist gerade nicht erreichbar (Fehler {x.code}). {WEITER}", 424 if x.code == 401 else x.code)


def ki_stand(code=None):
    """Fragt den Server → {name, bereit, prozent, bis}. Wirft ApiFehler mit verständlichem Text."""
    return _ki_ruf("/stand", code=code, frist=20)


def ki_eintragen(text):
    """Prüft den Code beim Server und speichert ihn erst dann."""
    stand = ki_stand(text)
    P().SetString("KiCode", _code_lesen(text)[2])
    App.saveParameter()
    return stand


def ki_entfernen():
    P().RemString("KiCode")
    App.saveParameter()


# --- Aufrufe aus den Fenstern -----------------------------------------------------------------
def holen(pfad, methode="GET", daten=None):
    if pfad in KI and ki_code():
        return _ki_ruf(pfad, methode, daten)
    if BUERO:
        return _ohne_auftragsmanager(pfad, methode, daten)
    if not verbunden():
        if pfad in KI:
            raise ApiFehler(f"Die KI ist noch nicht verbunden. In FreeCAD im Menü „TGA“ auf „Auftragsmanager“ oder „KI-Zugang“ klicken. {WEITER}", 424)
        raise ApiFehler("Der Auftragsmanager ist noch nicht verbunden. In FreeCAD im Menü „TGA“ auf „Auftragsmanager“ klicken.", 424)
    return _ruf(pfad, methode, daten, P().GetString("Zugang", ""))


def _ohne_auftragsmanager(pfad, methode, daten):
    """Fassung für Büros: eigene Rechenwerte liegen im FreeCAD-Benutzerprofil auf diesem PC."""
    if pfad in KI:
        raise ApiFehler(f"Es ist noch kein KI-Zugang eingetragen. In FreeCAD im Menü „TGA“ auf „KI-Zugang“ klicken. {WEITER}", 424)
    if pfad == "/alles" and methode == "GET":
        return {"einstellungen": {"cad_werte": P().GetString("Rechenwerte", "")}}
    if pfad == "/einstellungen" and methode == "PUT" and set(daten or {}) == {"cad_werte"}:
        P().SetString("Rechenwerte", str(daten["cad_werte"] or ""))
        App.saveParameter()
        return {"ok": True}
    raise ApiFehler("Das gibt es in dieser Fassung nicht.", 404)
