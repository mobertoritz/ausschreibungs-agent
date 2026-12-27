"""Verbindet ein FreeCAD-Dokument mit dem Projekt im Format von web-app/public/cad/modell.js.

Aufbau im FreeCAD-Baum:
    TGA-Projekt (Gruppe, trägt Name, Maßstab, Layer, Einstellungen als JSON)
      └ Geschoss (Gruppe)
          └ Gebäude / Entwässerung / Trinkwasser / Heizung / Beschriftung (Gruppen)
              └ Elemente (Wand, Leitung, WC …)

Jedes Element ist ein FreeCAD-Objekt. Maßgebend ist sein Feld „Daten“ (das Element als JSON, in Metern).
Form (3D-Körper in mm) und Planbild werden daraus abgeleitet. Weil „Daten“ im Dokument liegt, gelten
Speichern, Laden und Rückgängig von FreeCAD ohne eigenes Zutun.
"""
import json

import FreeCAD as App

from . import form, koerper, kern

M = 1000.0  # Projekt rechnet in Metern, FreeCAD in Millimetern
GRUPPEN = {"bau": "Gebäude", "abwasser": "Entwässerung", "trinkwasser": "Trinkwasser", "heizung": "Heizung", "allgemein": "Beschriftung"}
TYPNAMEN = {"wand": "Wand", "oeffnung": "Öffnung", "raum": "Raum", "leitung": "Leitung", "strang": "Steigstrang", "heizkreis": "Heizkreis", "text": "Beschriftung", "mass": "Maßkette", "linie": "Linie", "bereich": "Bereich", "durchbruch": "Durchbruch", "schnitt": "Schnittlinie"}

VORGABE = "Vorgabe"  # erster Eintrag bei „Rohrart“: gilt, was in der Tafel „Rohre“ für das Gewerk eingestellt ist
SELBST = "automatisch"  # erster Eintrag bei „Einbau“
ROHRART_HILFE = "Woraus das Rohr ist. „Vorgabe“ = Einstellung aus der Tafel „Rohre“. Beim Strang gilt es in allen Geschossen."

# Felder, die im Eigenschaften-Fenster von FreeCAD änderbar sind: Typ → [(Eigenschaft, FreeCAD-Typ, Feld, Hilfe)]
FELDER = {
    "leitung": [("Nennweite", "App::PropertyInteger", "dn", "DN der Leitung. Von Hand geändert bleibt sie beim Berechnen stehen."), ("Hoehe", "App::PropertyFloat", "z", "Höhe über dem Fußboden in m"), ("Gefaelle", "App::PropertyFloat", "gefaelle", "Gefälle in %"), ("Rohrart", "App::PropertyEnumeration", "rohrart", ROHRART_HILFE), ("Festgehalten", "App::PropertyBool", "fest", "Bleibt liegen, wenn Leitungen automatisch neu verlegt werden")],
    "strang": [("Strang", "App::PropertyString", "strang", "Gleicher Name in allen Geschossen = ein Strang"), ("Nennweite", "App::PropertyInteger", "dn", "DN des Strangs"), ("Rohrart", "App::PropertyEnumeration", "rohrart", ROHRART_HILFE), ("Pfeil", "App::PropertyEnumeration", "pfeil", "Woher der Strang kommt und wohin er geht")],
    "gegenstand": [("Drehung", "App::PropertyFloat", "drehung", "Grad gegen den Uhrzeigersinn"), ("Gespiegelt", "App::PropertyBool", "spiegel", ""), ("OhneWandscheiben", "App::PropertyBool", "ohneScheiben", "Trinkwasseranschlüsse ohne Wandscheiben zeichnen und nicht in die Mengen aufnehmen"),
                   ("Einbau", "App::PropertyEnumeration", "einbauWahl", "Wo Wandscheiben und Rohre sitzen. „automatisch“: an Außenwänden, dünnen Wänden und beim WC in der Vorwand, in dicken Innenwänden im Schlitz, im Keller sichtbar vor der Wand.")],
    "raum": [("Raumname", "App::PropertyString", "name", ""), ("Raumnummer", "App::PropertyString", "nr", ""), ("Temperatur", "App::PropertyFloat", "temperatur", "°C"), ("Heizlast", "App::PropertyFloat", "heizlast", "W")],
    "wand": [("Dicke", "App::PropertyFloat", "dicke", "m")],
    "oeffnung": [("Breite", "App::PropertyFloat", "breite", "m"), ("Hoehe", "App::PropertyFloat", "hoehe", "m"), ("Bruestung", "App::PropertyFloat", "bruestung", "m")],
    "text": [("Text", "App::PropertyString", "text", ""), ("Vorlage", "App::PropertyString", "vorlage", "Platzhalter wie {dn} oder {strang}"), ("Schrifthoehe", "App::PropertyFloat", "hoehe", "mm auf dem Plan"), ("Drehung", "App::PropertyFloat", "drehung", "Grad")],
    "durchbruch": [("Nummer", "App::PropertyString", "nr", ""), ("Breite", "App::PropertyFloat", "breite", "m, bei runden der Durchmesser. Von Hand geändert bleibt sie beim Abgleichen stehen."), ("Hoehe", "App::PropertyFloat", "hoehe", "m"), ("Bemerkung", "App::PropertyString", "notiz", "")],
    "schnitt": [("Schnittname", "App::PropertyString", "name", ""), ("Blicktiefe", "App::PropertyFloat", "tiefe", "m")],
}
_wert = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))


class Element:
    """FreeCAD-Objekt eines Elements. Merkt Änderungen im Eigenschaften-Fenster und verschobene Lagen."""

    def __init__(self, obj):
        obj.Proxy = self

    def execute(self, obj):
        pass  # die Form setzt die Sitzung, sie braucht die Nachbarn (Wandecken, Öffnungen)

    def onChanged(self, obj, feld):
        s = Sitzung.offen.get(obj.Document.Name)
        if s and obj.Document.Transacting:  # Rückgängig/Wiederholen läuft: nichts nachrechnen, nur später abgleichen
            s._zurueck.add(obj.Name)
        elif s and not s.beschaeftigt and "Restore" not in obj.State:
            if feld == "Placement" or any(f[0] == feld for f in FELDER.get(getattr(obj, "Typ", ""), [])):
                s.vormerken(obj, feld)

    def dumps(self):
        return None

    def loads(self, _):
        return None


class Gruppe:
    def __init__(self, obj):
        obj.Proxy = self

    def dumps(self):
        return None

    def loads(self, _):
        return None


class Sitzung:
    """Eine Sitzung je Dokument: hält das Projekt im Speicher und schreibt Änderungen ins Dokument."""

    offen = {}

    @classmethod
    def von(cls, doc=None):
        doc = doc or App.ActiveDocument
        if doc is None:
            return None
        s = cls.offen.get(doc.Name)
        if s is None and App.isRestoring():  # FreeCAD lädt noch: Teile und Darstellung fehlen, start.geoeffnet holt es nach
            return None
        if s is None and any(getattr(o, "TgaArt", "") == "projekt" for o in doc.Objects):
            s = cls.offen[doc.Name] = cls(doc)
            s.lesen()
        return s

    @classmethod
    def neu(cls, projekt=None, name="TGA-Projekt"):
        projekt, _ = kern.pruefen(projekt or kern.ruf("modell", "neuesProjekt", name))
        doc = App.newDocument(projekt["name"])
        doc.Label = projekt["name"]
        doc.UndoMode = 0
        s = cls.offen[doc.Name] = cls(doc)
        try:
            w = doc.addObject("App::DocumentObjectGroupPython", "TGA_Projekt")
            Gruppe(w)
            s._ansicht_gruppe(w)
            s._feld(w, "TgaArt", "App::PropertyString", "projekt", versteckt=True)
            s._feld(w, "Kopf", "App::PropertyString", "", versteckt=True)
            s.schreiben(projekt)
        finally:
            doc.UndoMode = 1
        doc.clearUndos()
        s.geschoss = projekt["geschosse"][0]["id"]
        return s

    def __init__(self, doc):
        self.doc = doc
        self.projekt = None
        self.nr = 0            # zählt jede Änderung am Projekt
        self.geschoss = None   # sichtbares Geschoss
        self.beschaeftigt = 0  # > 0: die Sitzung selbst ändert gerade das Dokument
        self.nachId = {}       # Element-Id → FreeCAD-Objekt
        self.hintergrund = {}  # Hintergrund-Id → FreeCAD-Objekt mit eingebetteter Datei
        self.planbild = {}     # Element-Id → Teile (szene.js)
        self.rohre = {}        # Leitung/Strang-Id → 3D-Körper in echten Maßen (rohre.js)
        self.hoerer = []       # Funktionen, die nach jeder Änderung laufen
        self._warten = {}
        self._schritt = None    # Name des FreeCAD-Schritts, in dem eine Eigenschaft geändert wurde
        self._zurueck = set()   # Objekte, die Rückgängig/Wiederholen angefasst hat

    # --- Lesen --------------------------------------------------------------------
    def wurzel(self):
        return next(o for o in self.doc.Objects if getattr(o, "TgaArt", "") == "projekt")

    def lesen(self):
        """Projekt aus dem Dokument aufbauen (nach dem Öffnen, nach Rückgängig, nach dem Löschen)."""
        kopf = json.loads(self.wurzel().Kopf)
        zurueck, self._zurueck = self._zurueck, set()
        self.nachId, elemente = {}, []
        self.hintergrund = {o.TgaId: o for o in self.doc.Objects if getattr(o, "TgaArt", "") == "hintergrund"}
        kopf["hintergrund"] = [h for h in kopf.get("hintergrund", []) if h["id"] in self.hintergrund]
        for o in self.doc.Objects:
            if getattr(o, "TgaArt", "") == "element":
                e = json.loads(o.Daten)
                if e["id"] in self.nachId:  # in FreeCAD kopiertes Objekt: eigene Id vergeben
                    e["id"] = kern.ruf("modell", "neueId")
                    self._selbst(lambda o=o, e=e: setattr(o, "Daten", _wert(e)))
                self.nachId[e["id"]] = o
                elemente.append(e)
                if o.Name in zurueck:  # die Daten gelten, das Eigenschaften-Fenster zieht nach
                    self._selbst(lambda o=o, e=e: self._fuellen(o, e))
                if e["typ"] in ("leitung", "strang") and not hasattr(o, "Rohrart"):  # Datei aus der Zeit vor den Rohrarten
                    self._selbst(lambda o=o, e=e: self._fuellen(o, e))
        self.projekt = {**kopf, "elemente": elemente}
        # Fehlt der Bezug (gelöschte Wand, gelöschte Leitung), verschwinden Fenster und Beschriftung mit
        ids = set(self.nachId)
        weg = [e["id"] for e in elemente if (e.get("wand") and e["wand"] not in ids) or (e.get("bezug") and e["bezug"] not in ids)]
        if weg:
            self._selbst(lambda: [self.doc.removeObject(self.nachId[i].Name) for i in weg if i in self.nachId])
            self.projekt["elemente"] = [e for e in elemente if e["id"] not in weg]
            for i in weg:
                self.nachId.pop(i, None)
        if not any(g["id"] == self.geschoss for g in kopf["geschosse"]):
            self.geschoss = kopf["geschosse"][0]["id"]
        self._ableiten()
        self._melden()
        return self.projekt

    # --- Ändern ---------------------------------------------------------------------
    def aendern(self, titel, neu, hintergrund=()):
        """neu = geändertes Projekt oder Funktion(projekt), die es ändert. Ein Schritt in „Rückgängig“. hintergrund: [(h, Inhalt)], kommt im selben Schritt dazu."""
        ergebnis = None
        if callable(neu):
            self.nachziehen()  # eben getippte, noch nicht übernommene Werte gehen vor
            p = json.loads(_wert(self.projekt))
            ergebnis = neu(p)
            neu = p
        neu, _ = kern.pruefen(neu)
        self.doc.openTransaction(titel)
        try:
            self.schreiben(neu)
            for h, inhalt in hintergrund:
                self._hintergrund_dazu(h, inhalt)
        except Exception:
            self.doc.abortTransaction()
            self.lesen()
            raise
        self.doc.commitTransaction()
        return ergebnis

    def kern_aendern(self, titel, modul, name, *argumente):
        self.nachziehen()
        p, ergebnis = kern.aendern(self.projekt, modul, name, *argumente)
        self.aendern(titel, p)
        return ergebnis

    def schreiben(self, neu):
        """Unterschied zwischen altem und neuem Stand ins Dokument übertragen."""
        self.beschaeftigt += 1
        try:
            alt = {e["id"]: e for e in (self.projekt or {}).get("elemente", [])}
            kopf = {k: v for k, v in neu.items() if k != "elemente"}
            w = self.wurzel()
            if w.Kopf != _wert(kopf):
                w.Kopf = _wert(kopf)
                w.Label = neu["name"]
            gruppen = self._gruppen(neu)
            da = set()
            for e in neu["elemente"]:
                da.add(e["id"])
                o = self.nachId.get(e["id"])
                if o is None:
                    o = self._anlegen(e)
                elif alt.get(e["id"]) == e:
                    continue
                self._fuellen(o, e)
                g = gruppen[(e["geschoss"], self._gewerk(neu, e))]
                if g not in o.InList:
                    for x in o.InList:
                        if getattr(x, "TgaArt", "") == "gewerk":
                            x.removeObject(o)
                    g.addObject(o)
            for i in [i for i in self.nachId if i not in da]:
                self.doc.removeObject(self.nachId.pop(i).Name)
            hier = {h["id"] for h in neu.get("hintergrund", [])}
            for i in [i for i in self.hintergrund if i not in hier]:
                self.doc.removeObject(self.hintergrund.pop(i).Name)
            self.projekt = neu
            if not any(g["id"] == self.geschoss for g in neu["geschosse"]):
                self.geschoss = neu["geschosse"][0]["id"]
            self._ableiten()
        finally:
            self.beschaeftigt -= 1
        self._melden()

    def rueckgaengig(self):
        """Nach Rückgängig/Wiederholen: Dokument gilt, Speicher zieht nach."""
        self.lesen()

    # --- Hinterlegter Grundriss -------------------------------------------------------------
    def hintergrund_setzen(self, h, inhalt, art=""):
        """h wie in CAD.md. Die Datei wird in die FreeCAD-Datei eingebettet."""
        self.doc.openTransaction("Grundriss hinterlegen")
        i = self._hintergrund_dazu(h, inhalt)
        self.doc.commitTransaction()
        return i

    def _hintergrund_dazu(self, h, inhalt):
        import os, tempfile
        endung = ".json" if h.get("art") == "vektor" else ".png" if inhalt[:4] == b"\x89PNG" else ".jpg"
        h = {"drehung": 0, "deckkraft": 1, "sichtbar": True, "geschoss": self.geschoss, **h, "id": h.get("id") or kern.ruf("modell", "neueId", "h")}
        h["datei"] = h["id"]
        ordner = tempfile.mkdtemp(prefix="tga")
        datei = os.path.join(ordner, "grundriss_" + h["id"] + endung)
        with open(datei, "wb") as f:
            f.write(inhalt)
        self.beschaeftigt += 1
        try:
            o = self.hintergrund.get(h["id"])
            if o is None:
                o = self.doc.addObject("App::FeaturePython", "TGA_Hintergrund")
                Gruppe(o)
                self._feld(o, "TgaArt", "App::PropertyString", "hintergrund", versteckt=True)
                self._feld(o, "TgaId", "App::PropertyString", h["id"], versteckt=True)
                o.addProperty("App::PropertyFileIncluded", "Datei", "TGA", "Eingebettete Datei")
                if App.GuiUp:
                    from . import ansicht
                    ansicht.HintergrundAnsicht(o.ViewObject)
                self.hintergrund[h["id"]] = o
            o.Label = "Grundriss " + str(h.get("name") or "")
            o.Datei = datei
            gruppe = next(g for g in self.doc.Objects if getattr(g, "TgaArt", "") == "geschoss" and g.TgaId == h["geschoss"])
            if gruppe not in o.InList:
                gruppe.addObject(o)
            self.schreiben({**self.projekt, "hintergrund": [x for x in self.projekt.get("hintergrund", []) if x["id"] != h["id"]] + [h]})
        finally:
            self.beschaeftigt -= 1
        return h["id"]

    def hintergrund_lesen(self, i):
        import base64
        o = self.hintergrund.get(i)
        if o is None:
            raise ValueError("Diesen Hintergrund gibt es nicht mehr.")
        with open(o.Datei, "rb") as f:
            roh = f.read()
        return json.loads(roh) if o.Datei.endswith(".json") else {"base64": base64.b64encode(roh).decode(), "typ": "image/png" if o.Datei.endswith(".png") else "image/jpeg"}

    # --- Änderungen aus FreeCAD selbst (Eigenschaften-Fenster, Verschieben) -------------------
    def vormerken(self, obj, feld):
        self._warten.setdefault(obj.Name, set()).add(feld)
        self._schritt = App.getActiveTransaction() or self._schritt
        if App.GuiUp:
            from PySide6.QtCore import QTimer
            if len(self._warten) == 1 and len(self._warten[obj.Name]) == 1:
                QTimer.singleShot(0, self._nach_dem_tippen)

    @staticmethod
    def _tippt_noch():
        """Steht der Zeiger noch in einem Zahlen- oder Textfeld des Eigenschaften-Fensters? FreeCAD meldet jede einzelne Ziffer.
        Würden wir sofort übernehmen, baut sich das Fenster neu auf, das Feld ist weg und die restlichen Ziffern landen in der Zeichnung."""
        from PySide6.QtWidgets import QAbstractSpinBox, QApplication, QComboBox, QLineEdit
        w = QApplication.focusWidget()
        if not isinstance(w, (QAbstractSpinBox, QLineEdit)) or isinstance(w.parent(), QComboBox):
            return False
        while w := w.parentWidget():
            if w.metaObject().className() == "Gui::PropertyEditor::PropertyEditor":
                return True
        return False

    def _nach_dem_tippen(self):
        if not self._warten or self.doc.Name not in App.listDocuments():
            return
        if self._tippt_noch():
            from PySide6.QtCore import QTimer
            QTimer.singleShot(80, self._nach_dem_tippen)
        else:
            self.nachziehen()

    def nachziehen(self):
        warten, self._warten = self._warten, {}
        schritt, self._schritt = self._schritt, None
        if not warten:
            return
        neu, titel = json.loads(_wert(self.projekt)), "Eigenschaft ändern"
        nach = {e["id"]: e for e in neu["elemente"]}
        lagen, heben, arten, einbau = {}, [], {}, {}
        self.beschaeftigt += 1
        try:
            for name, felder in warten.items():
                o = self.doc.getObject(name)
                e = o and nach.get(json.loads(o.Daten)["id"])
                if not e:
                    continue
                for p, _, feld, _h in FELDER.get(o.Typ, []):
                    if p in felder:
                        v = getattr(o, p)
                        if feld == "rohrart":
                            arten.setdefault(next((r["id"] for r in self._rohrarten(e) if r["name"] == v), ""), []).append(e["id"])
                            continue
                        if feld == "einbauWahl":
                            einbau.setdefault(next((k for k, n in kern.einbau().items() if n == v), ""), []).append(e["id"])
                            continue
                        if feld == "z" and any(len(q) > 2 and q[2] is not None for q in e.get("punkte", [])):  # Höhen stehen an den Punkten
                            heben.append((e["id"], v - (e.get("z") or 0)))
                        e[feld] = round(v, 4) if isinstance(v, float) else v
                        if feld in ("temperatur", "heizlast") and not v:
                            e[feld] = None
                        if feld == "dn":
                            e["dnFest"] = True
                        if e["typ"] == "durchbruch" and feld in ("breite", "hoehe"):
                            e["fest"] = True
                            if e["form"] == "rund":
                                e["breite"] = e["hoehe"] = e[feld]
                if "Placement" in felder and not o.Placement.isIdentity():
                    l, titel = o.Placement, "Verschieben"
                    if l.Rotation.Angle < 1e-9 and abs(l.Base.z) < 1e-6:
                        lagen.setdefault((round(l.Base.x / M, 5), round(l.Base.y / M, 5)), []).append(e["id"])
                    else:
                        form.versetzen(e, l)
                        e.pop("abschnitte", None)
                    o.Placement = App.Placement()
        finally:
            self.beschaeftigt -= 1
        for i, dz in heben:
            neu, _ = kern.aendern(neu, "bearbeiten", "hoeheAendern", i, dz)
        for (dx, dy), ids in lagen.items():  # angeschlossene Leitungen kommen mit
            neu, _ = kern.aendern(neu, "bearbeiten", "verschieben", ids, dx, dy)
        for wahl, ids in einbau.items():
            neu, _ = kern.aendern(neu, "einbau", "einbauWaehlen", ids, wahl)
            titel = "Einbau ändern"
        for art, ids in arten.items():
            neu, _ = kern.aendern(neu, "rohre", "rohrartSetzen", ids, art)
            titel = "Rohrart ändern"
        self._zusammenfassen(schritt)
        self.aendern(titel, neu)

    def _zusammenfassen(self, schritt):
        """FreeCAD hat die Eigenschaft schon als eigenen Schritt gemerkt. Den nehmen wir zurück, aendern() trägt alles in einem Schritt ein."""
        if not schritt:
            return
        if App.getActiveTransaction() == schritt:
            App.closeActiveTransaction()
        if self.doc.UndoCount and self.doc.UndoNames[0] == schritt[0]:
            vorher = [o.Name for o in self.doc.Objects]
            self._selbst(self.doc.undo)
            if [o.Name for o in self.doc.Objects] != vorher:  # der Schritt hat mehr getan als eine Eigenschaft zu ändern
                self._selbst(self.doc.redo)

    # --- intern -------------------------------------------------------------------------
    def _selbst(self, fn):
        self.beschaeftigt += 1
        try:
            return fn()
        finally:
            self.beschaeftigt -= 1

    @staticmethod
    def _feld(o, name, art, wert, gruppe="TGA", hilfe="", versteckt=False):
        if not hasattr(o, name):
            o.addProperty(art, name, gruppe, hilfe)
            if versteckt:
                o.setEditorMode(name, 2)
        if getattr(o, name) != wert:
            setattr(o, name, wert)

    @staticmethod
    def _gewerk(p, e):
        if e["typ"] in ("text", "mass"):
            return "allgemein"
        return next((l["gewerk"] for l in p["layer"] if l["id"] == e.get("layer")), "allgemein")

    def _ansicht_gruppe(self, o):
        if App.GuiUp:
            from . import ansicht
            ansicht.GruppeAnsicht(o.ViewObject)

    def _gruppen(self, p):
        aus, w = {}, self.wurzel()
        da = {(o.TgaId, getattr(o, "Gewerk", "")): o for o in self.doc.Objects if getattr(o, "TgaArt", "") in ("geschoss", "gewerk")}
        def gruppe(art, gid, gewerk, name, eltern):
            o = da.pop((gid, gewerk), None)
            if o is None:
                o = self.doc.addObject("App::DocumentObjectGroupPython", "TGA_" + art.capitalize())
                Gruppe(o)
                self._ansicht_gruppe(o)
                self._feld(o, "TgaArt", "App::PropertyString", art, versteckt=True)
                self._feld(o, "TgaId", "App::PropertyString", gid, versteckt=True)
                self._feld(o, "Gewerk", "App::PropertyString", gewerk, versteckt=True)
                eltern.addObject(o)
            if o.Label != name:
                o.Label = name
            return o
        for g in sorted(p["geschosse"], key=lambda g: g["z"]):
            go = gruppe("geschoss", g["id"], "", g["name"], w)
            for gewerk, name in GRUPPEN.items():
                aus[(g["id"], gewerk)] = gruppe("gewerk", g["id"], gewerk, f"{name} {g.get('kurz', '')}".strip(), go)
        for o in da.values():
            self.doc.removeObject(o.Name)
        return aus

    def _anlegen(self, e):
        o = self.doc.addObject("Part::FeaturePython", "TGA_" + e["typ"].capitalize())
        Element(o)
        self._feld(o, "TgaArt", "App::PropertyString", "element", versteckt=True)
        self._feld(o, "Typ", "App::PropertyString", e["typ"], versteckt=True)
        self._feld(o, "Daten", "App::PropertyString", "", versteckt=True)
        self._feld(o, "FormStand", "App::PropertyString", "", versteckt=True)
        if App.GuiUp:
            from . import ansicht
            ansicht.ElementAnsicht(o.ViewObject)
        self.nachId[e["id"]] = o
        return o

    def _fuellen(self, o, e):
        o.Daten = _wert(e)
        name = self._name(e)
        if o.Label != name:
            o.Label = name
        for p, art, feld, hilfe in FELDER.get(e["typ"], []):
            if feld == "ohneScheiben" and not any(a.get("scheibe") for a in kern.katalog().get(e["art"], {}).get("anschluesse") or []):
                continue
            if feld == "einbauWahl" and not kern.katalog().get(e["art"], {}).get("anDerWand"):
                continue
            v = e.get(feld)
            if art == "App::PropertyEnumeration":
                liste = [VORGABE, *(r["name"] for r in self._rohrarten(e))] if feld == "rohrart" else [SELBST, *kern.einbau().values()] if feld == "einbauWahl" else list(kern.pfeile())
                if not hasattr(o, p):
                    self._feld(o, p, art, liste, hilfe=hilfe)
                if feld == "rohrart":
                    v = next((r["name"] for r in self._rohrarten(e) if r["id"] == v), VORGABE)
                if feld == "einbauWahl":
                    v = kern.einbau().get(v, SELBST)
            else:
                v = {"App::PropertyInteger": lambda: int(v or 0), "App::PropertyFloat": lambda: float(v or 0), "App::PropertyBool": lambda: bool(v), "App::PropertyString": lambda: str(v or "")}[art]()
            self._feld(o, p, art, v, hilfe=hilfe)

        if e["typ"] == "leitung" and hasattr(o, "Material"):  # früheres Freitextfeld, ersetzt durch „Rohrart“
            o.removeProperty("Material")

    @staticmethod
    def _rohrarten(e):
        return kern.rohrarten(kern.medien()[e["medium"]]["gewerk"])

    @staticmethod
    def _name(e):
        t = e["typ"]
        if t == "leitung":
            return f"{kern.medien()[e['medium']]['kurz']} DN {e.get('dn', '')}"
        if t == "strang":
            return f"Strang {e.get('strang') or kern.medien()[e['medium']]['kurz']}"
        if t == "heizkreis":
            return f"Heizkreis {e.get('nr', '')} Fußbodenheizung"
        if t == "gegenstand":
            return e.get("name") or kern.katalog().get(e["art"], {}).get("name", "Gegenstand")
        if t == "raum":
            return " ".join(x for x in (e.get("nr"), e.get("name")) if x) or "Raum"
        if t == "oeffnung":
            return "Tür" if e.get("art") == "tuer" else "Fenster"
        if t == "durchbruch":
            return e.get("nr") or "Durchbruch"
        if t == "schnitt":
            return f"Schnitt {e['name']}–{e['name']}"
        return TYPNAMEN.get(t, t)

    def _ableiten(self):
        """Planbild und 3D-Form dort neu machen, wo sich etwas geändert hat."""
        self.nr += 1
        form.bau = kern.ruf("hoehen", "bauAus", (self.projekt.get("einstellungen") or {}).get("routing"))
        neu = kern.plan(self.projekt)
        nach = {e["id"]: e for e in self.projekt["elemente"]}
        oeffn = {}
        for e in nach.values():
            if e["typ"] == "oeffnung":
                oeffn.setdefault(e["wand"], []).append(e)
        lot, rohre = kern.senkrechte(self.projekt), kern.ruf("rohre", "rohrkoerper", self.projekt)
        leitungen = [e for e in nach.values() if e["typ"] == "leitung"]
        geschosse = {g["id"]: g for g in self.projekt["geschosse"]}
        self.beschaeftigt += 1
        try:
            for i, e in nach.items():
                o = self.nachId[i]
                g = geschosse[e["geschoss"]]
                if e["typ"] == "gegenstand" and kern.katalog().get(e["art"], {}).get("einbau"):  # Einbauteile liegen auf der Höhe ihrer Leitung
                    auf = koerper.rohrhoehe(e, leitungen)
                    if auf:
                        e = {**e, "z": auf[0]}
                        if kern.katalog()[e["art"]].get("papier"):
                            e["breite"] = 2 * rohre[auf[1]]["r"]
                angaben = (e, g, neu.get(i, []), oeffn.get(i, []), nach.get(e.get("wand")), lot.get(i, []), rohre.get(i))
                stand = form.stand(*angaben)
                if o.FormStand != stand:
                    o.Shape = form.form(*angaben)
                    o.FormStand = stand
                o.purgeTouched()
        finally:
            self.beschaeftigt -= 1
        self.planbild, self.rohre = neu, rohre

    def _melden(self):
        for h in list(self.hoerer):
            h(self)
