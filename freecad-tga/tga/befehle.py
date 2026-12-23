"""Knöpfe und Menüs der TGA-Oberfläche."""
import os
import traceback

import FreeCAD as App
import FreeCADGui as Gui
from PySide6.QtWidgets import QInputDialog, QFileDialog, QMessageBox, QLineEdit

from . import ansicht, bruecke, kern, start, tafel, verbindung, werkzeuge

_liste = {}


def befehl(name, menue, hilfe, bild, braucht=True, taste="", fn=None):
    """Legt einen FreeCAD-Befehl an. braucht: nur aktiv, wenn ein TGA-Projekt offen ist."""
    def rein(f):
        class B:
            def GetResources(self):
                return {"MenuText": menue, "ToolTip": hilfe, "Pixmap": ansicht.bild(bild), **({"Accel": taste} if taste else {})}

            def IsActive(self):
                from .dokument import Sitzung
                d = App.ActiveDocument
                return not braucht or bool(d and (d.Name in Sitzung.offen or d.getObject("TGA_Projekt")))

            def Activated(self):
                try:
                    f(start.aktuell()) if braucht else f()
                except Exception as x:
                    App.Console.PrintError(traceback.format_exc())
                    fehler(str(x))
        B.__name__ = name
        Gui.addCommand("TGA_" + name, B())
        _liste["TGA_" + name] = B
        return f
    return rein(fn) if fn else rein


def fehler(text):
    QMessageBox.warning(Gui.getMainWindow(), "TGA", text)


@befehl("Neu", "Neues Projekt", "Leeres TGA-Projekt anlegen", "neu", braucht=False)
def _neu():
    name, ok = QInputDialog.getText(Gui.getMainWindow(), "Neues Projekt", "Name des Bauvorhabens:")
    if ok:
        start.neues_projekt(name=name.strip() or "Neues Projekt")


@befehl("Beispiel", "Beispielhaus öffnen", "Einfamilienhaus mit zwei Geschossen zum Ausprobieren", "beispiel", braucht=False)
def _beispiel():
    start.neues_projekt(kern.ruf("beispiel", "beispielProjekt"))


@befehl("Plan", "Grundriss", "Draufsicht als Plan: das gewählte Geschoss von oben", "plan")
def _plan(s):
    ansicht.ansicht_wechseln(s, False)


@befehl("DreiD", "3D", "Ganzes Gebäude mit allen Leitungen in 3D", "dreid")
def _dreid(s):
    ansicht.ansicht_wechseln(s, True)


def _nachbar(s, weiter):
    l = sorted(s.projekt["geschosse"], key=lambda g: g["z"])
    i = [g["id"] for g in l].index(s.geschoss) + weiter
    if 0 <= i < len(l):
        bruecke._geschoss(l[i]["id"])


befehl("Hoeher", "Geschoss höher", "Nächstes Geschoss nach oben", "hoeher", taste="PgUp", fn=lambda s: _nachbar(s, 1))
befehl("Tiefer", "Geschoss tiefer", "Nächstes Geschoss nach unten", "tiefer", taste="PgDown", fn=lambda s: _nachbar(s, -1))


def _speicherort(s, endung, art):
    ordner = os.path.dirname(s.doc.FileName) or os.path.expanduser("~")
    name = "".join(c if c.isalnum() or c in " -_" else "_" for c in s.projekt["name"]).strip() or "Plan"
    return QFileDialog.getSaveFileName(Gui.getMainWindow(), art + " speichern", os.path.join(ordner, name + endung), f"{art} (*{endung})")[0]


def _hintergruende(s, art):
    import base64
    aus = {}
    for h in s.projekt.get("hintergrund", []):
        if h["art"] == art and h.get("sichtbar", True) and h["id"] in s.hintergrund:
            aus[h["id"]] = s.hintergrund_lesen(h["id"])
    return aus


def _ausgeben(s, endung, art, inhalt):
    ziel = _speicherort(s, endung, art)
    if not ziel:
        return
    daten = inhalt()
    try:
        with open(ziel, "wb") as f:
            f.write(daten)
    except OSError:
        raise ValueError(f"„{os.path.basename(ziel)}“ konnte nicht gespeichert werden. Ist die Datei noch in einem anderen Programm offen, oder fehlt der Ordner?")
    bruecke._meldung("Gespeichert: " + ziel)


befehl("DXF", "DXF für AutoCAD", "Alle Geschosse als DXF mit Layern, Farben und Linienstärken", "dxf", fn=lambda s: _ausgeben(
    s, ".dxf", "DXF", lambda: kern.ruf("ausgabe", "dxfProjekt", s.projekt, {"plaene": _hintergruende(s, "vektor")}).encode("utf-8")))
befehl("PDF", "PDF-Plan", "Alle Geschosse als maßstäblicher Plan mit Plankopf und Legende", "pdf", fn=lambda s: _ausgeben(
    s, ".pdf", "PDF", lambda: kern.ruf("ausgabe", "pdfProjekt", s.projekt, {"plaene": _hintergruende(s, "vektor")})))


@befehl("Beschriften", "Automatisch beschriften", "Alle Leitungen und Stränge dieses Geschosses beschriften", "beschriften")
def _beschriften(s):
    n = s.kern_aendern("Automatisch beschriften", "bearbeiten", "autoBeschriften", s.geschoss)
    bruecke._meldung(f"{len(n)} Beschriftungen gesetzt." if n else "Alles ist schon beschriftet.")


@befehl("Massketten", "Automatische Maßketten", "Außenmaße mit Fenstern und Türen", "massketten")
def _massketten(s):
    n = s.kern_aendern("Maßketten", "bearbeiten", "autoMasse", s.geschoss, ["unten", "links"])
    bruecke._meldung(f"{len(n)} Maßketten gesetzt." if n else "In diesem Geschoss gibt es noch keine Wände.")


def _ids(s):
    ids = bruecke.auswahl(s)
    if not ids:
        raise ValueError("Bitte zuerst etwas im Plan anklicken. Mehrere mit gedrückter Strg-Taste.")
    return ids


befehl("Verschieben", "Verschieben", "Auswahl verschieben, angeschlossene Leitungen kommen mit", "verschieben", fn=lambda s: werkzeuge.starten("verschieben", {"ids": _ids(s)}))
befehl("Kopieren", "Kopieren", "Auswahl kopieren und absetzen", "kopieren", fn=lambda s: werkzeuge.starten("verschieben", {"ids": _ids(s), "kopieren": True}))


@befehl("Drehen", "Um 90° drehen", "Auswahl gegen den Uhrzeigersinn drehen", "drehen")
def _drehen(s):
    ids = _ids(s)
    s.kern_aendern("Drehen", "bearbeiten", "drehen", ids, 90)


@befehl("Spiegeln", "Spiegeln", "Auswahl links und rechts tauschen", "spiegeln")
def _spiegeln(s):
    ids = _ids(s)
    s.kern_aendern("Spiegeln", "bearbeiten", "spiegeln", ids)


@befehl("Griffe", "Punkte ziehen", "Punkte des gewählten Elements mit der Maus ziehen (auch per Doppelklick)", "griffe")
def _griffe(s):
    werkzeuge.starten("griffe", {"id": _ids(s)[0]})


@befehl("MassWand", "Maß zur Wand", "Abstände der gewählten Gegenstände und Stränge zu den nächsten Wänden bemaßen", "masswand")
def _mass_wand(s):
    ids = _ids(s)
    n = s.kern_aendern("Maß zur Wand", "bearbeiten", "masseZuWand", ids, next(e["geschoss"] for e in s.projekt["elemente"] if e["id"] == ids[0]))
    if not n:
        raise ValueError("Dafür bitte Gegenstände oder Steigstränge wählen, die in einem Raum mit Wänden stehen.")


@befehl("Tafel", "Zeichentafel", "Tafel mit Leitungen, Gegenständen, Layern und Geschossen ein- oder ausblenden", "tafel", braucht=False)
def _tafel_():
    tafel.zeigen(not (tafel._tafel and tafel._tafel.isVisible()))


@befehl("Verbinden", "Auftragsmanager", "Mit dem Auftragsmanager verbinden (Räume, Heizlasten, eigene Rechenwerte)", "verbinden", braucht=False)
def _verbinden():
    w = Gui.getMainWindow()
    adr, ok = QInputDialog.getText(w, "Auftragsmanager verbinden", "Adresse (so wie im Browser):", QLineEdit.EchoMode.Normal, verbindung.adresse())
    if not ok or not adr.strip():
        return
    pw, ok = QInputDialog.getText(w, "Auftragsmanager verbinden", "Passwort (wird nicht gespeichert):", QLineEdit.EchoMode.Password)
    if ok:
        verbindung.anmelden(adr, pw)
        QMessageBox.information(w, "Auftragsmanager", "Verbunden.")


def erweiterungen():
    """Ein Knopf je Eintrag in web-app/public/cad/erweiterungen.js."""
    namen = []
    for e in kern.erweiterungen():
        b = e.get("bild") if e.get("bild") and os.path.exists(ansicht.bild(e["bild"])) else "x_" + e["id"] if os.path.exists(ansicht.bild("x_" + e["id"])) else "x_"
        g = e.get("groesse") or [560, 860]
        befehl("X_" + e["id"], e["name"], e.get("titel") or e["name"], b, fn=lambda s, i=e["id"], g=g: bruecke.fenster(i, *g))
        namen.append("TGA_X_" + e["id"])
    return namen
