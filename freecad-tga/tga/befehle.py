"""Knöpfe und Menüs der TGA-Oberfläche."""
import os
import traceback

import FreeCAD as App
import FreeCADGui as Gui
from PySide6.QtWidgets import QFileDialog, QLineEdit

from . import ansicht, bruecke, chat, dialoge, hilfen, kern, start, tabelle, tafel, verbindung, werkzeuge, werkzeugfenster
from .stil import QInputDialog, QMessageBox

_liste = {}
# Je Werkzeug eine Tastenkombination, auch zum Belegen von Tastenfeldern wie dem Stream Deck. Immer ein einziger Griff, ohne Strg+Alt
# (das ist auf deutschen Tastaturen AltGr) und frei von FreeCADs eigenen Kürzeln: test/werkzeuge.py prüft das.
# Umlegen kann man sie in FreeCAD unter „Werkzeuge → Anpassen → Tastatur“.
TASTEN = {
    "Neu": "Ctrl+F1", "Beispiel": "Ctrl+F2", "Verbinden": "Ctrl+F3", "KiZugang": "Ctrl+F5", "Werkzeuge": "Ctrl+F12",
    "Plan": "Ctrl+Shift+G", "DreiD": "Ctrl+Shift+D", "Hoeher": "PgUp", "Tiefer": "PgDown", "Chat": "Ctrl+Shift+C", "Sprechen": "Ctrl+Shift+M",
    "AutoVerbinden": "Ctrl+Shift+V", "Tafel": "Ctrl+Shift+T", "Verschieben": "Ctrl+Shift+B", "Kopieren": "Ctrl+Shift+K", "Drehen": "Ctrl+Shift+O", "Spiegeln": "Ctrl+Shift+E",
    "Griffe": "Ctrl+Shift+H", "Teilen": "Ctrl+Shift+Q", "Umgehen": "Ctrl+Shift+X", "Gleiche": "Ctrl+Shift+L", "Uebertragen": "Ctrl+Shift+U",
    "Beschriften": "Ctrl+Shift+N", "Massketten": "Ctrl+Shift+F", "MassWand": "Ctrl+Shift+W",
    "X_einlesen": "Ctrl+Shift+F1", "X_ifc_einlesen": "Ctrl+Shift+F2", "X_skizze": "Ctrl+Shift+J", "X_ganzes_haus": "Ctrl+Shift+F3", "X_berechnen": "Ctrl+Shift+F4", "X_routing": "Ctrl+Shift+F5", "X_schema": "Ctrl+Shift+F6",
    "X_schema_tw": "Ctrl+Shift+F7", "X_durchbrueche": "Ctrl+Shift+F8", "X_mengen": "Ctrl+Shift+F9", "X_wandansicht": "Ctrl+Shift+F10", "X_schnitt": "Ctrl+Shift+F11", "X_plaene": "Ctrl+Shift+F12",
    "X_heizlast": "Ctrl+Shift+Y", "X_heizkreise": "Ctrl+Shift+J",
    "PDF": "Ctrl+F7", "DXF": "Ctrl+F8", "IFC": "Ctrl+F9", "Material": "Ctrl+F10", "Raumbuch": "Ctrl+F11",
}


def befehl(name, menue, hilfe, bild, braucht=True, fn=None):
    """Legt einen FreeCAD-Befehl an. braucht: nur aktiv, wenn ein TGA-Projekt offen ist."""
    def rein(f):
        class B:
            def GetResources(self):
                return {"MenuText": menue, "ToolTip": hilfe, "Pixmap": ansicht.bild(bild), **({"Accel": TASTEN[name]} if name in TASTEN else {})}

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


befehl("Hoeher", "Geschoss höher", "Nächstes Geschoss nach oben", "hoeher", fn=lambda s: _nachbar(s, 1))
befehl("Tiefer", "Geschoss tiefer", "Nächstes Geschoss nach unten", "tiefer", fn=lambda s: _nachbar(s, -1))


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


def _schreiben(ziel, daten):
    try:
        with open(ziel, "wb") as f:
            f.write(daten)
    except OSError:
        raise ValueError(f"„{os.path.basename(ziel)}“ konnte nicht gespeichert werden. Ist die Datei noch in einem anderen Programm offen, oder fehlt der Ordner?")


@befehl("DXF", "DXF für AutoCAD", "Je Geschoss eine DXF mit Layern, Farben und Linienstärken", "dxf")
def _dxf(s):
    ziel = _speicherort(s, ".dxf", "DXF")
    if not ziel:
        return
    stamm, gs, plaene = os.path.splitext(ziel)[0], sorted(s.projekt["geschosse"], key=lambda g: g["z"]), _hintergruende(s, "vektor")
    for g in gs:  # ein Geschoss: genau der gewählte Name, sonst mit Kürzel dahinter
        name = ziel if len(gs) == 1 else f"{stamm}_{''.join(c for c in g['kurz'] if c.isalnum()) or g['id']}.dxf"
        _schreiben(name, kern.ruf("ausgabe", "dxfProjekt", s.projekt, {"geschosse": [g["id"]], "plaene": plaene}).encode("utf-8"))
    bruecke._meldung("Gespeichert: " + (ziel if len(gs) == 1 else f"{len(gs)} DXF-Dateien, je Geschoss eine, in {os.path.dirname(ziel)}"))


@befehl("PDF", "PDF-Plan", "Maßstäbliche Pläne mit Plankopf und Legende, auch je Gewerk getrennt", "pdf")
def _pdf(s):
    w = dialoge.plan(s)
    if not w:
        return
    if any(w["plankopf"].get(k, "") != s.projekt.get("plankopf", {}).get(k, "") for k in w["plankopf"]):
        s.aendern("Plankopf", lambda p: p.update(plankopf={**p.get("plankopf", {}), **w["plankopf"]}))
    ziel = _speicherort(s, ".pdf", "PDF")
    if ziel:
        _schreiben(ziel, kern.ruf("ausgabe", "pdfProjekt", s.projekt, {"plaene": _hintergruende(s, "vektor"), **{k: w[k] for k in ("geschosse", "blattart", "format", "massstab")}}))
        bruecke._meldung("Gespeichert: " + ziel)


@befehl("Material", "Materialliste", "Rohrmeter, Formstücke und Gegenstände je Geschoss als Excel-Datei", "material")
def _material(s):
    m = kern.ruf("material", "materialliste", s.projekt)
    if not (m["rohre"] or m["gegenstaende"]):
        raise ValueError("Es ist noch nichts geplant. Erst Gegenstände und Leitungen setzen, dann gibt es eine Materialliste.")
    ziel = _speicherort(s, " Material.xlsx", "Excel")
    if not ziel:
        return
    g = [*m["geschosse"], "Gesamt"]
    zahl = lambda x, k: [*(k(v) if v else None for v in x["je"]), k(x["gesamt"])]
    blaetter = [
        ("Rohre", [["Leitung", "Nennweite", "Rohr", "Material", *(x + " (m)" for x in g)]] + [[x["name"], "DN " + str(x["dn"]), x["rohr"].replace("x", " × "), x["material"], *zahl(x, float)] for x in m["rohre"]]),
        ("Formstücke", [["Leitung", "Nennweite", "Teil", "Material", *g]] + [[x["name"], "DN " + str(x["dn"]), x["art"], x["material"], *zahl(x, round)] for x in m["formstuecke"]]),
        ("Gegenstände", [["Gegenstand", *g]] + [[x["name"], *zahl(x, round)] for x in m["gegenstaende"]]),
        ("Rohrschellen", [["Leitung", "Nennweite", "für Rohr außen (mm)", "Material", *g]] + [[x["name"], "DN " + str(x["dn"]), x["da"], x["material"], *zahl(x, round)] for x in m["schellen"]]),
        ("Fußbodenheizung", [["Teil", "Einheit", *g]] + [[x["name"], x["einheit"], *zahl(x, float)] for x in m["fussboden"]])]
    _schreiben(ziel, tabelle.xlsx([x for x in blaetter if len(x[1]) > 1]))  # leere Blätter (keine Fußbodenheizung) weglassen
    bruecke._meldung("Gespeichert: " + ziel)


@befehl("Raumbuch", "Raumbuch", "Alle Räume mit Fläche, Temperatur, Heizlast und Ausstattung als Excel-Datei", "raumbuch")
def _raumbuch(s):
    b = kern.ruf("hilfen", "raumbuch", s.projekt)
    if not b:
        raise ValueError("Es gibt noch keine Räume. Erst einen Grundriss einlesen oder in der Zeichentafel mit „Raum“ Räume anlegen.")
    ziel = _speicherort(s, " Raumbuch.xlsx", "Excel")
    if ziel:
        _schreiben(ziel, tabelle.xlsx([(n, z) for n, z in b]))
        bruecke._meldung("Gespeichert: " + ziel)


@befehl("IFC", "IFC für Revit und Co.", "Ganzes Haus in 3D mit Wänden, Räumen, Leitungen, Gegenständen und Durchbrüchen als IFC4", "ifc")
def _ifc(s):
    if not any(e["typ"] in ("wand", "raum", "leitung", "strang", "gegenstand") for e in s.projekt["elemente"]):
        raise ValueError("Das Projekt ist noch leer. Erst einen Grundriss einlesen oder etwas zeichnen.")
    ziel = _speicherort(s, ".ifc", "IFC")
    if ziel:
        r = kern.ruf("ifc", "projektIfc", s.projekt, {"firma": (s.projekt.get("plankopf") or {}).get("firma") or ("" if verbindung.BUERO else "BIM und CAD")})
        _schreiben(ziel, r["text"].encode("utf-8"))
        z = r["zahl"]
        bruecke._meldung(f"Gespeichert mit {z['rohre']} Rohrstücken, {z['gegenstaende']} Gegenständen und {z['durchbrueche']} Durchbrüchen: {ziel}")


def _plan_ohne_masse(p, geschosse):
    """Der eingelesene Plan bringt oft eigene Maße mit. Neben unseren Maßketten stünden sie doppelt da."""
    for h in p.get("hintergrund", []):
        if h["geschoss"] in geschosse and h["art"] == "vektor":
            h["ohneMasse"] = True


@befehl("Uebertragen", "Geschoss übertragen", "Planung dieses Geschosses in andere Geschosse übernehmen", "uebertragen")
def _uebertragen(s):
    if len(s.projekt["geschosse"]) < 2:
        raise ValueError("Dafür braucht es mindestens zwei Geschosse. Rechts unter „Geschosse“ ein weiteres anlegen.")
    if not any(e["geschoss"] == s.geschoss and e["typ"] in kern.ruf("bearbeiten", "UEBERTRAGEN") for e in s.projekt["elemente"]):
        raise ValueError("In diesem Geschoss ist noch nichts geplant.")
    w = dialoge.uebertragen(s)
    if w:
        def setzen(p):
            q, n = kern.aendern(p, "bearbeiten", "geschossUebertragen", s.geschoss, w["nach"], w["was"], {"ersetzen": w["ersetzen"]})
            _plan_ohne_masse(q, {e["geschoss"] for e in q["elemente"] if e["typ"] == "mass"} & set(w["nach"]))
            p.clear(); p.update(q)
            return n
        n = s.aendern("Geschoss übertragen", setzen)
        bruecke._meldung(f"{n['neu']} Teile übertragen" + (f", {n['doppelt']} waren schon da" if n["doppelt"] else "") + ".")


@befehl("Beschriften", "Automatisch beschriften", "Alle Leitungen und Stränge dieses Geschosses beschriften", "beschriften")
def _beschriften(s):
    n = s.kern_aendern("Automatisch beschriften", "bearbeiten", "autoBeschriften", s.geschoss, {"alle": True})
    bruecke._meldung(f"{len(n)} Beschriftungen gesetzt." if n else "Alles ist schon beschriftet.")


@befehl("Massketten", "Automatische Maßketten", "Außenmaße mit Fenstern und Türen", "massketten")
def _massketten(s):
    def setzen(p):
        q, n = kern.aendern(p, "bearbeiten", "autoMasse", s.geschoss, ["unten", "links"])
        _plan_ohne_masse(q, {s.geschoss} if n else ())
        p.clear(); p.update(q)
        return n
    n = s.aendern("Maßketten", setzen)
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


befehl("Teilen", "Leitung teilen", "Leitung an einer Stelle teilen, damit beide Teile eigene Nennweite, Höhe oder Material haben können", "teilen", fn=lambda s: werkzeuge.starten("teilen"))
befehl("Umgehen", "Leitung kreuzen", "Leitung auf einem Stück höher oder tiefer legen, um eine andere zu kreuzen", "umgehen", fn=lambda s: werkzeuge.starten("umgehen"))


@befehl("Gleiche", "Gleiche auswählen", "Alles auswählen, was der Auswahl gleicht: gleiches Medium, gleiche Nennweite, gleiche Art", "gleiche")
def _gleiche(s):
    n = hilfen.gleiche(s, _ids(s))
    if n is not None:
        bruecke._meldung(f"{n} ausgewählt.")


@befehl("MassWand", "Maß zur Wand", "Abstände der gewählten Gegenstände und Stränge zu den nächsten Wänden bemaßen", "masswand")
def _mass_wand(s):
    ids = _ids(s)
    n = s.kern_aendern("Maß zur Wand", "bearbeiten", "masseZuWand", ids, next(e["geschoss"] for e in s.projekt["elemente"] if e["id"] == ids[0]))
    if not n:
        raise ValueError("Dafür bitte Gegenstände oder Steigstränge wählen, die in einem Raum mit Wänden stehen.")


@befehl("AutoVerbinden", "Automatisch verbinden", "Gegenstände, Räume oder die ganze Etage automatisch anschließen: anklicken, Vorschau ansehen, übernehmen", "auto_verbinden")
def _auto_verbinden(s):
    bruecke.automatisch_verbinden(s)


@befehl("Tafel", "Zeichentafel", "Tafel mit Leitungen, Gegenständen, Layern und Geschossen ein- oder ausblenden", "tafel", braucht=False)
def _tafel_():
    tafel.zeigen(not (tafel._tafel and tafel._tafel.isVisible()))


@befehl("Werkzeuge", "Werkzeuge als Fenster", "Die TGA-Knöpfe in einem eigenen Fenster mit Text zeigen, oder wieder als Leiste oben", "tafel", braucht=False)
def _werkzeuge():
    werkzeugfenster.umschalten(not werkzeugfenster.an())


@befehl("Chat", "Chat", "Anweisungen eintippen, zum Beispiel „Mach im Flur die Leitungen an den Rand“", "chat", braucht=False)
def _chat():
    an = not (chat._fenster and chat._fenster.isVisible())
    chat.merken(an); chat.zeigen(an)


@befehl("Sprechen", "Sprechen", "Anweisung ins Mikrofon sprechen. Eine kurze Pause beendet den Satz.", "mikro", braucht=False)
def _sprechen():
    chat.sprechen()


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


@befehl("KiZugang", "KI-Zugang", "Zugangscode für die KI-Funktionen eintragen, Verbrauch ansehen", "ki", braucht=False)
def _ki_zugang():
    dialoge.ki_zugang()


def erweiterungen():
    """Ein Knopf je Eintrag in web-app/public/cad/erweiterungen.js."""
    namen = []
    for e in kern.erweiterungen():
        b = e.get("bild") if e.get("bild") and os.path.exists(ansicht.bild(e["bild"])) else "x_" + e["id"] if os.path.exists(ansicht.bild("x_" + e["id"])) else "x_"
        g = e.get("groesse") or [560, 860]
        befehl("X_" + e["id"], e["name"], e.get("titel") or e["name"], b, fn=lambda s, i=e["id"], g=g: bruecke.fenster(i, *g))
        namen.append("TGA_X_" + e["id"])
    return namen
