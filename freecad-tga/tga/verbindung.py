"""Verbindung zum Auftragsmanager. Gespeichert wird nur der Zugang (Token) im FreeCAD-Benutzerprofil, nie das Passwort."""
import json
import urllib.error
import urllib.request

import FreeCAD as App

from .server import ApiFehler

P = lambda: App.ParamGet("User parameter:BaseApp/Preferences/Mod/TGA")
adresse = lambda: P().GetString("Adresse", "").rstrip("/")


def _ruf(pfad, methode="GET", daten=None, token=None):
    if not adresse():
        raise ApiFehler("Der Auftragsmanager ist noch nicht verbunden. In FreeCAD oben auf „Auftragsmanager“ klicken.", 424)
    if not (adresse().startswith("https://") or adresse().startswith("http://127.0.0.1")):
        raise ApiFehler("Die Adresse des Auftragsmanagers muss mit https:// beginnen.")
    r = urllib.request.Request(adresse() + "/api" + pfad, method=methode, data=None if daten is None else json.dumps(daten).encode(), headers={"Content-Type": "application/json", "User-Agent": "TGA-CAD"})
    if token:
        r.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(r, timeout=240) as a:
            return json.loads(a.read() or b"{}")
    except urllib.error.HTTPError as x:
        try:
            text = json.loads(x.read()).get("fehler")
        except Exception:
            text = None
        if x.code == 401 and token:
            text = "Die Anmeldung beim Auftragsmanager ist abgelaufen. In FreeCAD oben auf „Auftragsmanager“ klicken."
        raise ApiFehler(text or f"Der Auftragsmanager meldet Fehler {x.code}.", 424 if x.code == 401 else x.code)
    except (urllib.error.URLError, TimeoutError, OSError):
        raise ApiFehler("Der Auftragsmanager ist nicht erreichbar. Besteht eine Internetverbindung?", 424)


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


def holen(pfad, methode="GET", daten=None):
    if not verbunden():
        raise ApiFehler("Der Auftragsmanager ist noch nicht verbunden. In FreeCAD oben auf „Auftragsmanager“ klicken.", 424)
    return _ruf(pfad, methode, daten, P().GetString("Zugang", ""))
