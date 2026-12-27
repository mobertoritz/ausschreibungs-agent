"""Was die Fenster (seiten/cad.js) in FreeCAD auslösen können. Gegenstück zum Objekt „cad“ in CAD.md."""
import base64
import itertools
import os
import subprocess
import sys
import webbrowser

import FreeCAD as App

from . import gedaechtnis, kern, verbindung
from .dokument import Sitzung
from .server import ApiFehler, Server

_server = None
_auftrag = itertools.count(1)


def server():
    global _server
    if _server is None:
        _server = Server(sys.modules[__name__])
    return _server


def sitzung():
    s = Sitzung.von()
    if s is None:
        raise ApiFehler("In FreeCAD ist gerade kein TGA-Projekt offen.", 409)
    if _hoerer not in s.hoerer:
        s.hoerer.append(_hoerer)
    return s


def _hoerer(s):
    if _server and s.doc is App.ActiveDocument:
        _server.melden("projekt", nr=s.nr, doc=s.doc.Name)


def auswahl_melden():
    if _server and any(_server.ist_offen(f) for f in list(_server.lebt)):  # auch zwischen zwei Anfragen eines Fensters
        s = Sitzung.von()
        if s:
            _server.melden("auswahl", auswahl=auswahl(s), geschoss=s.geschoss)


def auswahl(s):
    if not App.GuiUp:
        return []
    import FreeCADGui as Gui
    import json
    return [json.loads(o.Daten)["id"] for o in Gui.Selection.getSelection(s.doc.Name) if getattr(o, "TgaArt", "") == "element"]


# --- Schnittstelle ---------------------------------------------------------------------
def api(methode, pfad, frage, daten, srv):
    if pfad == "/tga/stand":
        return srv.gui(_stand)
    if pfad == "/tga/aendern":
        return srv.gui(lambda: _aendern(daten))
    if pfad == "/tga/zeigen":
        return srv.gui(lambda: _zeigen(daten.get("ids") or []))
    if pfad == "/tga/geschoss":
        return srv.gui(lambda: _geschoss(daten["id"]))
    if pfad == "/tga/ansicht":
        return srv.gui(lambda: _ansicht(bool(daten.get("dreid"))))
    if pfad == "/tga/meldung":
        return srv.gui(lambda: _meldung(str(daten.get("text", ""))))
    if pfad == "/tga/speichern":
        return srv.gui(_speichern, 900)
    if pfad == "/tga/datei":
        return srv.gui(lambda: _datei(daten), 900)
    if pfad == "/tga/tabelle":
        return srv.gui(lambda: _tabelle(daten), 900)
    if pfad == "/tga/fenster":
        return srv.gui(lambda: _fenster(str(daten.get("id"))))
    if pfad == "/tga/einfaerben":
        return srv.gui(lambda: _einfaerben(str(daten.get("nach") or "")))
    if pfad == "/tga/werkzeug":
        return srv.gui(lambda: _werkzeug(daten, srv))
    if pfad == "/tga/vorschau":
        return srv.gui(lambda: _vorschau(daten, srv))
    if pfad == "/tga/verbinden":
        return srv.gui(lambda: _verbinden(daten, srv))
    if pfad == "/tga/hintergrund":
        return srv.gui(lambda: _hintergrund(daten), 300) if methode == "POST" else srv.gui(lambda: _hintergrund_lesen(frage.get("id")))
    if pfad == "/tga/rechnen/holen":
        from . import rechnen
        return rechnen.holen(daten.get("lauf"))
    if pfad == "/tga/rechnen/fertig":
        from . import rechnen
        return rechnen.fertig(daten)
    if pfad == "/tga/vorgabe" and methode == "POST":
        return srv.gui(lambda: vorgabe_setzen(daten))
    # alles andere geht an den Auftragsmanager bzw. an den KI-Zugang (läuft hier im Nebenfaden, FreeCAD bleibt bedienbar)
    from urllib.parse import urlencode
    return verbindung.holen(pfad + ("?" + urlencode(frage) if frage else ""), methode, daten if methode != "GET" else None)


def _stand():
    s = sitzung()
    return {"projekt": s.projekt, "nr": s.nr, "doc": s.doc.Name, "geschoss": s.geschoss, "auswahl": auswahl(s), "vorlieben": gedaechtnis.gueltig(), "verbunden": verbindung.verbunden(), "buero": verbindung.BUERO}


def _aendern(d):
    s = sitzung()
    if d.get("doc") != s.doc.Name or d.get("nr") != s.nr:
        raise ApiFehler("Die Zeichnung wurde inzwischen geändert.", 409)
    alt = {e["id"] for e in s.projekt["elemente"] if e["typ"] == "wand"}
    s.aendern(str(d.get("titel") or "Ändern")[:80], d["projekt"], [(x["h"], base64.b64decode(x["base64"])) for x in d.get("hintergrund") or []])
    neu = {e["geschoss"] for e in s.projekt["elemente"] if e["typ"] == "wand" and e["id"] not in alt}
    if App.GuiUp and neu:  # Grundriss oder Haus eingelesen: gleich ganz ins Bild holen
        from . import ansicht
        s.geschoss = min((g for g in s.projekt["geschosse"] if g["id"] in neu), key=lambda g: abs(g["z"]))["id"]
        ansicht.geschoss_zeigen(s, einpassen=True)
    return {"nr": s.nr, "projekt": s.projekt, "geschoss": s.geschoss}


def _zeigen(ids):
    s = sitzung()
    objekte = [s.nachId[i] for i in ids if i in s.nachId]
    if objekte and App.GuiUp:
        import FreeCADGui as Gui
        e = next(e for e in s.projekt["elemente"] if e["id"] == ids[0] or e["id"] in ids)
        if e["geschoss"] != s.geschoss:
            _geschoss(e["geschoss"])
        Gui.Selection.clearSelection()
        for o in objekte:
            Gui.Selection.addSelection(o)
        from . import ansicht
        ansicht.hinfahren(s, [x for x in s.projekt["elemente"] if x["id"] in ids])
    return {"anzahl": len(objekte)}


def _einfaerben(nach):
    from . import hilfen, tafel
    s = sitzung()
    if nach and nach not in kern.ruf("faerbung", "NACH"):
        raise ApiFehler("Diese Einfärbung gibt es nicht.", 404)
    hilfen.einfaerben(s, nach)
    tafel.einfaerbung_zeigen(s)
    f = hilfen.faerbung(s)
    return {"legende": f["legende"], "hinweis": f["hinweis"]}


def _geschoss(gid):
    s = sitzung()
    if not any(g["id"] == gid for g in s.projekt["geschosse"]):
        raise ApiFehler("Dieses Geschoss gibt es nicht mehr.", 404)
    s.geschoss = gid
    if App.GuiUp:
        from . import ansicht
        ansicht.geschoss_zeigen(s)
    auswahl_melden()


def _ansicht(dreid):
    s = sitzung()
    if App.GuiUp:
        from . import ansicht
        ansicht.ansicht_wechseln(s, dreid)
    return {"dreid": dreid}


def _meldung(text):
    if App.GuiUp:
        import FreeCADGui as Gui
        Gui.getMainWindow().statusBar().showMessage(text, 6000)
    else:
        App.Console.PrintMessage(text + "\n")


def _speichern():
    s = sitzung()
    if s.doc.FileName:
        s.doc.save()
    elif App.GuiUp:
        import FreeCADGui as Gui
        Gui.SendMsgToActiveView("SaveAs")
    return {"datei": s.doc.FileName}


def _datei(d):
    """Fragt in FreeCAD nach dem Speicherort. Kein stilles Überschreiben."""
    name = os.path.basename(str(d["name"]).replace("\\", "/")) or "datei"
    inhalt = base64.b64decode(d["base64"])
    if App.GuiUp:
        from PySide6.QtWidgets import QFileDialog
        import FreeCADGui as Gui
        s = Sitzung.von()
        ordner = os.path.dirname(s.doc.FileName) if s and s.doc.FileName else App.ParamGet("User parameter:BaseApp/Preferences/General").GetString("FileOpenSavePath", os.path.expanduser("~"))
        art = os.path.splitext(name)[1]
        ziel, _ = QFileDialog.getSaveFileName(Gui.getMainWindow(), "Speichern unter", os.path.join(ordner, name), f"{art[1:].upper()} (*{art})" if art else "")
        if not ziel:
            return {"datei": None}
        with open(ziel, "wb") as f:
            f.write(inhalt)
        return {"datei": ziel}
    raise ApiFehler("Speichern geht nur mit offener FreeCAD-Oberfläche.")


def _tabelle(d):
    """Excel-Datei aus [[Blattname, [Zeile, …]], …], erste Zeile = Überschriften."""
    from . import tabelle
    return _datei({"name": d["name"], "base64": base64.b64encode(tabelle.xlsx([(str(n), z) for n, z in d["blaetter"]]))})


def _werkzeug(d, srv):
    if not App.GuiUp:
        raise ApiFehler("Zeichnen geht nur mit offener FreeCAD-Oberfläche.")
    from . import hilfen, schacht, werkzeuge  # die ersten beiden melden ihre Werkzeuge an
    nr = next(_auftrag)
    werkzeuge.starten(d["name"], d.get("opt") or {}, lambda ergebnis: srv.melden("werkzeug", fenster=d.get("fenster", ""), auftrag=nr, ergebnis=ergebnis))
    return {"auftrag": nr}


def _vorschau(d, srv):
    """Vorschläge zum Durchschalten zeigen (opt), im Fenster umgeschaltet (i) oder beendet (ende)."""
    if not App.GuiUp:
        raise ApiFehler("Die Vorschau geht nur mit offener FreeCAD-Oberfläche.")
    from . import vorschau, werkzeuge
    if "opt" in d:
        s = sitzung()
        if d.get("doc") != s.doc.Name or d.get("nr") != s.nr or d.get("geschoss") != s.geschoss:
            raise ApiFehler("Die Zeichnung wurde inzwischen geändert. Bitte noch einmal verlegen.", 409)
        nr, fenster = next(_auftrag), d.get("fenster", "")
        opt = {**d["opt"], "auftrag": nr, "meldung": lambda i: srv.melden("vorschau", fenster=fenster, auftrag=nr, i=i)}
        werkzeuge.starten("vorschau", opt, lambda ergebnis: srv.melden("werkzeug", fenster=fenster, auftrag=nr, ergebnis=ergebnis))
        return {"auftrag": nr}
    w = werkzeuge.aktiv
    if isinstance(w, vorschau.Vorschau) and w.opt["auftrag"] == d.get("auftrag"):
        if "ende" in d:
            w.i = int(d.get("i", w.i)) % len(w.opt["liste"])
            w.ende(bool(d["ende"]))
        else:
            w.schalte(int(d["i"]))
    return {}


def _verbinden(d, srv):
    """„Automatisch verbinden“ in der Zeichnung: Werkzeug starten (start), Bild zeigen (bild) oder beenden (ende)."""
    if not App.GuiUp:
        raise ApiFehler("Das geht nur mit offener FreeCAD-Oberfläche.")
    from . import verbinden, werkzeuge
    if d.get("start"):
        if d.get("doc") != sitzung().doc.Name:
            raise ApiFehler("In FreeCAD ist inzwischen ein anderes Projekt offen.", 409)
        nr, fenster_ = next(_auftrag), d.get("fenster", "")
        werkzeuge.starten("verbinden", {"auftrag": nr, "still": True, "sende": lambda **x: srv.melden("verbinden", fenster=fenster_, auftrag=nr, **x), "offen": lambda: srv.ist_offen(fenster_)},
                          lambda ergebnis: srv.melden("werkzeug", fenster=fenster_, auftrag=nr, ergebnis=ergebnis))
        return {"auftrag": nr}
    w = werkzeuge.aktiv
    if isinstance(w, verbinden.Verbinden) and w.opt["auftrag"] == d.get("auftrag"):
        w.aus() if d.get("ende") else w.bild_setzen(d["bild"])
    return {}


def automatisch_verbinden(s):
    """Knopf „Automatisch verbinden“: Fenster öffnen, es startet das Werkzeug. Ist es schon offen, reicht eine Nachricht."""
    ids, offen = auswahl(s), server().ist_offen("routing")
    e = next(e for e in kern.erweiterungen() if e["id"] == "routing")
    if offen:
        server().melden("verbinden", fenster="routing", was="start", ids=ids)
        return None
    _meldung("Automatisch verbinden wird vorbereitet …")
    return fenster("routing", *(e.get("groesse") or [560, 860]))


def _vorgabedatei():
    return os.path.join(App.getUserAppDataDir(), "TGA-Vorgaben.json")


def vorgabe_setzen(d):
    """Vorgaben für neue Projekte auf diesem PC (Beschriftungsstile)."""
    import json
    try:
        with open(_vorgabedatei(), "w", encoding="utf-8") as f:
            json.dump({"beschriftungsstile": d["beschriftungsstile"]}, f, ensure_ascii=False)
    except OSError as x:
        raise ApiFehler("Die Vorgabe konnte nicht gespeichert werden: " + str(x.strerror))
    return {}


def vorgaben():
    import json
    try:
        with open(_vorgabedatei(), encoding="utf-8") as f:
            d = json.load(f)
        return {"beschriftungsstile": d["beschriftungsstile"]} if isinstance(d.get("beschriftungsstile"), list) else {}
    except (OSError, ValueError, AttributeError, KeyError):
        return {}


def _hintergrund(d):
    return {"id": sitzung().hintergrund_setzen(d["h"], base64.b64decode(d["base64"]), d.get("art") or "")}


def _hintergrund_lesen(i):
    return sitzung().hintergrund_lesen(i)


def _fenster(i):
    e = next((e for e in kern.erweiterungen() if e["id"] == i), None)
    if not e:
        raise ApiFehler("Dieses Fenster gibt es nicht.", 404)
    fenster(i, *(e.get("groesse") or [560, 860]))
    return {}


# --- Fenster öffnen ---------------------------------------------------------------------
def fenster(name, breite=560, hoehe=860):
    """Öffnet das Fenster eines Bereichs als eigenes Programmfenster (Edge oder Chrome ohne Adressleiste)."""
    sitzung()
    srv = server()
    if srv.ist_offen(name) and _nach_vorn(name):
        return
    url = srv.adresse(name)
    if os.environ.get("TGA_KEIN_BROWSER"):
        App.Console.PrintMessage("TGA-Fenster: " + url + "\n")
        return url
    for b in _browser():
        try:
            subprocess.Popen([b, f"--app={url}", f"--window-size={breite},{hoehe}"], close_fds=True)
            return url
        except OSError:
            pass
    webbrowser.open(url)
    return url


def _browser():
    orte = [os.environ["TGA_BROWSER"]] if os.environ.get("TGA_BROWSER") else []  # zum Testen
    for v in ("ProgramFiles(x86)", "ProgramFiles", "LocalAppData"):
        if os.environ.get(v):
            orte += [os.path.join(os.environ[v], *t) for t in (("Microsoft", "Edge", "Application", "msedge.exe"), ("Google", "Chrome", "Application", "chrome.exe"))]
    return [o for o in orte if os.path.exists(o)]


def _nach_vorn(name):
    """Schon offenes Fenster nach vorn holen (Windows). Titel setzt seiten/fenster.html."""
    if os.name != "nt":
        return True
    import ctypes
    u, titel, da = ctypes.windll.user32, next((e["name"] for e in kern.erweiterungen() if e["id"] == name), name), []

    @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    def jedes(h, _):
        t = ctypes.create_unicode_buffer(300)
        u.GetWindowTextW(ctypes.c_void_p(h), t, 300)
        if t.value.startswith(f"TGA – {titel}"):
            da.append(h)
        return True
    u.EnumWindows(jedes, None)
    for h in da[:1]:
        if u.IsIconic(ctypes.c_void_p(h)):
            u.ShowWindow(ctypes.c_void_p(h), 9)
        u.SetForegroundWindow(ctypes.c_void_p(h))
    return bool(da)
