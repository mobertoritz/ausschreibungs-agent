"""Fenster „Eigenschaften“ links unter dem Projektbaum: zeigt, was zum angeklickten Teil gehört, und ändert es.

Was angezeigt wird, entscheidet der Rechenkern (web-app/public/cad/eigenschaften.js). Hier entstehen daraus nur die Felder.
Hängt gerade ein Gegenstand an der Maus, gelten die Felder für das nächste Setzen, wie die Typauswahl in Revit.
"""
import json

import FreeCAD as App
import FreeCADGui as Gui
from PySide6.QtCore import QSize, Qt, QTimer
from PySide6.QtWidgets import QCheckBox, QComboBox, QDialog, QDialogButtonBox, QDockWidget, QFormLayout, QFrame, QGridLayout, QHBoxLayout, QLabel, QLineEdit, QPushButton, QScrollArea, QSizePolicy, QToolButton, QVBoxLayout, QWidget

from . import ansicht, kern, stil, werkzeuge
from .dokument import Sitzung
from .stil import QMessageBox

MERKEN = "User parameter:BaseApp/Preferences/Mod/TGA"
VERSCHIEDEN = "verschieden"
_fenster = None


# --- Zahlen und Texte -------------------------------------------------------------------
def zeig(f, v):
    """Wert des Feldes so, wie ihn der Nutzer liest: Maße in mm, Komma statt Punkt"""
    if v is None:
        return ""
    if f["art"] == "text" or isinstance(v, str):
        return str(v)
    return f"{v * f.get('faktor', 1):.{0 if f.get('faktor') else f.get('stellen', 2)}f}".replace(".", ",")


def lies(f, text):
    """Eingabe → Wert in Modell-Einheiten. Unlesbares geht als Text an den Kern, der die passende Meldung kennt."""
    t = text.strip()
    if f["art"] == "text":
        return t
    t = t.replace(f.get("einheit") or "\0", "").replace("DN", "").strip().replace(",", ".")
    if not t:
        return None
    try:
        return round(float(t) / f.get("faktor", 1), 6)
    except ValueError:
        return text


class _Wahl(QComboBox):
    """Mausrad über dem Feld rollt das Fenster und verstellt nicht den Wert"""
    def wheelEvent(self, e):
        e.ignore()

    def initStyleOption(self, o):
        """Im schmalen Fenster endet ein langer Name mit … statt mittendrin"""
        super().initStyleOption(o)
        o.currentText = self.fontMetrics().elidedText(o.currentText, Qt.TextElideMode.ElideRight, max(20, self.width() - 50))


# --- Felder -------------------------------------------------------------------------------
class Formular(QWidget):
    """Gruppen und Felder aus eigenschaften.js als Eingabefelder. aendern(key, wert) wird nach jeder fertigen Eingabe gerufen."""

    def __init__(self, aendern, namen_breite=108):
        super().__init__()
        self._aendern, self._breite = aendern, namen_breite
        self.l = QVBoxLayout(self); self.l.setContentsMargins(0, 0, 0, 0); self.l.setSpacing(4)
        self.felder, self._bau, self._still = {}, None, False

    def zeigen(self, gruppen):
        bau = json.dumps([[g["name"], [[f["key"], f["name"], f["art"], f.get("frei"), f.get("einheit"), bool(f.get("url")), f.get("optionen")] for f in g["felder"]]] for g in gruppen])
        if bau != self._bau:
            self._bau = bau
            self._aufbauen(gruppen)
        self._still = True
        try:
            for g in gruppen:
                for f in g["felder"]:
                    self._setzen(f)
        finally:
            self._still = False

    def _aufbauen(self, gruppen):
        fokus = next((k for k, (_, w) in self.felder.items() if w.hasFocus() or w.isAncestorOf(self.focusWidget() or w)), None) if self.isVisible() else None
        while self.l.count():
            x = self.l.takeAt(0).widget()
            if x:
                x.hide(); x.setParent(None); x.deleteLater()
        self.felder = {}
        for g in gruppen:
            self.l.addWidget(stil.Kopf(g["name"]))
            t = QWidget(); r = QGridLayout(t); r.setContentsMargins(0, 0, 0, 0); r.setHorizontalSpacing(6); r.setVerticalSpacing(3); r.setColumnStretch(1, 1); r.setColumnMinimumWidth(0, self._breite); r.setColumnMinimumWidth(2, 22)
            for i, f in enumerate(g["felder"]):
                w = self._feld(f); w.setObjectName("e_" + f["key"]); self.felder[f["key"]] = (f, w)
                if f.get("breit"):
                    r.addWidget(w, i, 0, 1, 3)
                    continue
                n = QLabel(f["name"]); n.setWordWrap(True); n.setTextFormat(Qt.TextFormat.PlainText); n.setFixedWidth(self._breite); r.addWidget(n, i, 0)
                r.addWidget(w, i, 1, 1, 1 if f.get("einheit") else 2)
                if f.get("einheit"):
                    r.addWidget(QLabel(f["einheit"]), i, 2)
            self.l.addWidget(t)
        self.l.addStretch(1)
        if fokus in self.felder:
            self.felder[fokus][1].setFocus()

    def _feld(self, f):
        k = f["key"]
        if f["art"] == "info":
            w = QLabel(); w.setWordWrap(True); w.setOpenExternalLinks(True); w.setTextFormat(Qt.TextFormat.RichText if f.get("url") else Qt.TextFormat.PlainText); w.setMinimumHeight(20)
            return w
        if f["art"] == "wahl":
            w = _Wahl(); w.setSizeAdjustPolicy(w.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon); w.setMinimumContentsLength(8); w.setFocusPolicy(Qt.FocusPolicy.StrongFocus)
            for v, t in f["optionen"]:
                w.addItem(t, json.dumps(v))
            for i in range(w.count()):
                w.setItemData(i, w.itemText(i), Qt.ItemDataRole.ToolTipRole)
            w.view().setMinimumWidth(min(420, max([w.view().sizeHintForColumn(0) + 24, 60])))
            w.activated.connect(lambda i: self._fertig(k, json.loads(w.itemData(i))))
            if f.get("frei"):
                w.setEditable(True); w.setInsertPolicy(w.InsertPolicy.NoInsert); w.setCompleter(None); w.lineEdit().editingFinished.connect(lambda: self._getippt(k, w.lineEdit()))
            return w
        w = QLineEdit(); w.setMaxLength(300); w.editingFinished.connect(lambda: self._getippt(k, w))
        return w

    def _setzen(self, f):
        w = self.felder[f["key"]][1]; self.felder[f["key"]] = (f, w)
        w.setToolTip(f.get("hinweis") or "")
        if f["art"] == "info":
            t = str(f["wert"] or "")
            w.setText(f'<a href="{f["url"]}" style="color:{stil.farbe("text")}">{t}</a>' if f.get("url") and f["url"].startswith("http") else t)
            if f.get("url"):
                w.setToolTip(((f.get("hinweis") or "") + "\n" if f.get("hinweis") else "") + "Unterlage im Browser öffnen: " + f["url"])
            w.setStyleSheet(f"color:{stil.farbe('gruen' if f['stand'] == 'gut' else 'rot')};font-weight:600" if f.get("stand") else "")
            return
        e = w.lineEdit() if isinstance(w, QComboBox) and w.isEditable() else w if isinstance(w, QLineEdit) else None
        if isinstance(w, QComboBox):
            i = -1 if f.get("verschieden") else next((i for i in range(w.count()) if self._gleich(json.loads(w.itemData(i)), f["wert"])), -1)
            w.setCurrentIndex(i); w.setToolTip("\n".join(x for x in (w.currentText() if len(w.currentText()) > 16 else "", f.get("hinweis")) if x)); w.setPlaceholderText(VERSCHIEDEN if f.get("verschieden") else "")
        if e is not None:
            # Was nur aus der Tabelle oder vom Typ kommt, steht grau da und lässt sich überschreiben
            vorgabe = bool(f.get("leer")) and not f.get("verschieden")
            text = "" if f.get("verschieden") or vorgabe else zeig(f, f["wert"])
            e.setPlaceholderText(VERSCHIEDEN if f.get("verschieden") else zeig(f, f["wert"]) if vorgabe else "")
            if e.text() != text:
                e.setText(text)
            e.setProperty("vorher", text); e.setCursorPosition(0)

    @staticmethod
    def _gleich(a, b):
        return abs(a - b) < 1e-6 if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool) and not isinstance(b, bool) else a == b

    def _getippt(self, k, e):
        if self._still or k not in self.felder or e.text() == (e.property("vorher") or ""):
            return
        e.setProperty("vorher", e.text())
        self._fertig(k, lies(self.felder[k][0], e.text()))

    def _fertig(self, k, wert):
        if not self._still:
            self._aendern(k, wert)


def _rollbar(w):
    r = QScrollArea(); r.setWidgetResizable(True); r.setFrameShape(r.Shape.NoFrame); r.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff); r.setWidget(w)
    return r


def _sagen(w, text, art="fehler", breite=0):
    """Meldung zeigen und dem Fenster den Platz dafür geben, sonst wird umgebrochener Text abgeschnitten"""
    stil.art(w, art); w.setText(text); w.show()
    f = w.window(); breite = breite or max(200, f.width() - 24)
    w.setMinimumHeight(w.heightForWidth(breite))
    if isinstance(f, QDialog):
        f.layout().activate(); f.resize(f.width(), max(f.height(), f.layout().totalHeightForWidth(f.width()) if f.layout().hasHeightForWidth() else f.sizeHint().height()))


def _meldung(eltern=None):
    w = QLabel(eltern); w.setWordWrap(True); w.setTextFormat(Qt.TextFormat.PlainText); w.hide()
    return w


def bild(e, groesse=64):
    """Symbol genau dieses Teils, mit seinen Maßen und Anschlüssen"""
    from . import tafel
    e = {"id": "bild", "typ": "gegenstand", "p": [0, 0], "drehung": 0, "geschoss": "eg", **e}
    return tafel.symbolbild([t for t in kern.ruf("szene", "einzelTeile", {"massstab": 50, "layer": kern.ruf("modell", "STANDARD_LAYER"), "elemente": []}, e) if t.get("p") or t.get("t")], groesse)


# --- Eigene Typen ---------------------------------------------------------------------------
def gemerkte():
    """Eigene Typen aus früheren Projekten, im FreeCAD-Profil dieses Benutzers"""
    try:
        l = json.loads(App.ParamGet(MERKEN).GetString("Bauteile") or "[]")
        return [t for t in l if isinstance(t, dict) and t.get("name") and t.get("art") in kern.katalog()]
    except ValueError:
        return []


def merken(t, alt=""):
    """Typ für andere Projekte merken. alt = bisheriger Name, wenn er umbenannt wurde"""
    l = [x for x in gemerkte() if x["name"].lower() not in (t["name"].lower(), alt.lower())]
    App.ParamGet(MERKEN).SetString("Bauteile", json.dumps(l + [{**t, "id": t.get("id", "")}])); App.saveParameter()


def vergessen(name):
    App.ParamGet(MERKEN).SetString("Bauteile", json.dumps([x for x in gemerkte() if x["name"].lower() != name.lower()])); App.saveParameter()


def eigene_typen(s):
    """Typen des Projekts und die gemerkten aus anderen Projekten: [(Typ, im Projekt?)]"""
    hier = ((s.projekt.get("einstellungen") or {}).get("bauteile") or []) if s else []
    namen = {t["name"].lower() for t in hier}
    return [(t, True) for t in hier] + [(t, False) for t in gemerkte() if t["name"].lower() not in namen]


def ins_projekt(s, t):
    """Gemerkten Typ ins Projekt holen, falls er dort noch fehlt. Liefert den Typ mit der Id dieses Projekts."""
    da = lambda: next((x for x, hier in eigene_typen(s) if hier and x["name"].lower() == t["name"].lower()), None)
    if not da():
        s.kern_aendern("Eigenen Typ übernehmen", "eigenschaften", "typenUebernehmen", [t])
    return da()


class TypFenster(stil.Dialog):
    """Eigenen Typ anlegen oder bearbeiten: Name, Maße, Werte, Angaben. Beim eigenen Bauteil auch die Anschlüsse."""

    def __init__(self, s, t=None, art="eigenes", eltern=None):
        super().__init__(eltern or Gui.getMainWindow())
        self.s, self.alt = s, t
        neu = t is None
        t = t or {"name": "", "art": art, "breite": 0.6, "tiefe": 0.4, "hoehe": 0.8, "werte": {"form": "eckig", "anschluesse": []}, "merkmale": []}
        self.setWindowTitle("Eigenes Bauteil anlegen" if neu else "Typ bearbeiten"); self.setMinimumWidth(560); self.resize(600, 700)
        self.e = kern.ruf("modell", "neuesElement", "gegenstand", {**{k: v for k, v in t.items() if k in ("art", "breite", "tiefe", "hoehe", "werte", "merkmale")}, "id": "typ", "geschoss": s.geschoss, "p": [0, 0]})
        self.eigen = t["art"] == "eigenes"
        l = QVBoxLayout(self); l.setSpacing(6)
        o = QHBoxLayout(); l.addLayout(o); f = QFormLayout(); o.addLayout(f, 1)
        self.f_name = QLineEdit(t["name"]); self.f_name.setObjectName("typname"); self.f_name.setPlaceholderText("z. B. Enthärtungsanlage" if self.eigen else "z. B. Büro Typ 22"); self.f_name.setMaxLength(80); f.addRow("Name", self.f_name)
        self.art = QLabel(kern.katalog()[t["art"]]["name"]); f.addRow("Art", self.art)
        n = 0 if neu else sum(e.get("bauteil") == t.get("id") for e in s.projekt["elemente"])
        if not neu:
            g = QLabel(f"{n} Teile in der Zeichnung ändern sich mit." if n > 1 else "Ein Teil in der Zeichnung ändert sich mit." if n else "Noch nicht in der Zeichnung."); f.addRow("", g)
        self.bild = QLabel(); self.bild.setFixedSize(110, 84); self.bild.setAlignment(Qt.AlignmentFlag.AlignCenter); o.addWidget(self.bild)
        innen = QWidget(); i = QVBoxLayout(innen); i.setContentsMargins(0, 0, 6, 0); self.form = Formular(self._setze, 150); i.addWidget(self.form)
        if self.eigen:
            self._anschluesse(i)
        i.addStretch(1); l.addWidget(_rollbar(innen), 1)
        self.f_merken = QCheckBox("Auch in anderen Projekten anbieten"); self.f_merken.setChecked(neu or any(x["name"].lower() == t["name"].lower() for x in gemerkte())); l.addWidget(self.f_merken)
        self.fehler = stil.art(_meldung(), "fehler"); self.fehler.setObjectName("typfehler"); l.addWidget(self.fehler)
        k = QDialogButtonBox(QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel); k.button(k.StandardButton.Ok).setText("Anlegen und setzen" if neu else "Speichern"); k.button(k.StandardButton.Cancel).setText("Abbrechen")
        k.accepted.connect(self.speichern); k.rejected.connect(self.reject); l.addWidget(k); self.knoepfe = k
        self._neu_zeigen(); self.f_name.setFocus()
        self.id = None

    def _projekt(self):
        return {**{k: self.s.projekt[k] for k in ("massstab", "layer", "geschosse")}, "einstellungen": {}, "elemente": [self.e]}

    def _neu_zeigen(self):
        self.form.zeigen(kern.ruf("eigenschaften", "eigenschaften", self._projekt(), ["typ"], {"fuer": "typ"})["gruppen"])
        self.bild.setPixmap(bild(self.e, 80).pixmap(QSize(80, 80)))

    def _setze(self, k, wert):
        try:
            p, _ = kern.aendern(self._projekt(), "eigenschaften", "setzen", ["typ"], k, wert)
            self.e = p["elemente"][0]; self.fehler.hide()
        except kern.KernFehler as x:
            _sagen(self.fehler, str(x))
        self._neu_zeigen()

    # --- Anschlüsse
    def _anschluesse(self, l):
        l.addWidget(stil.Kopf("Anschlüsse"))
        self.t_leer = QLabel("Noch kein Anschluss. Ohne Anschluss lassen sich keine Rohre anschließen."); self.t_leer.setWordWrap(True); l.addWidget(self.t_leer)
        t = QWidget(); self.gitter = QGridLayout(t); self.gitter.setContentsMargins(0, 0, 0, 0); self.gitter.setHorizontalSpacing(4); self.gitter.setVerticalSpacing(3); self.gitter.setColumnStretch(0, 1); l.addWidget(t)
        self.koepfe = []
        for i, n in enumerate(("Medium", "DN", "Seite", "Höhe cm", "seitlich cm")):
            k = QLabel(n); self.gitter.addWidget(k, 0, i); self.koepfe.append(k)
        self.koepfe[4].setToolTip("Abstand von der Mitte der Seite. Minus geht nach links oder hinten.")
        self.zeilen = []
        b = QPushButton("Anschluss hinzufügen"); b.setObjectName("anschluss_neu"); b.clicked.connect(lambda: self._zeile({"medium": "twk", "dn": 15, "seite": "hinten", "hoehe": 0.5, "lage": 0})); b.setSizePolicy(QSizePolicy.Policy.Fixed, QSizePolicy.Policy.Fixed); l.addWidget(b)
        for a in (self.e.get("werte") or {}).get("anschluesse") or []:
            self._zeile(a, False)
        self._zeilen_zeigen()

    def _zeile(self, a, melden=True):
        cm = lambda v: f"{(v or 0) * 100:g}".replace(".", ",")
        m, s = _Wahl(), _Wahl()
        for k, x in kern.medien().items():
            m.addItem(x["name"], k)
        m.setCurrentIndex(m.findData(a["medium"]))
        for k, n in kern.ruf("bauteile", "SEITEN").items():
            s.addItem(n, k)
        s.setCurrentIndex(s.findData(a.get("seite") or "hinten"))
        dn, h, q = QLineEdit(str(a["dn"])), QLineEdit(cm(a.get("hoehe"))), QLineEdit(cm(a.get("lage")))
        for w in (dn, h, q):
            w.setFixedWidth(58); w.editingFinished.connect(self._anschluesse_lesen)
        x = QToolButton(); x.setText("✕"); x.setToolTip("Anschluss entfernen"); z = [m, dn, s, h, q, x]
        def weg():
            self.zeilen.remove(z)
            for w in z:
                w.hide(); w.setParent(None); w.deleteLater()
            self._zeilen_zeigen(); self._anschluesse_lesen()
        x.clicked.connect(weg)
        def medium_neu(_):
            dn.setText(str(kern.medien()[m.currentData()]["dn"])); self._anschluesse_lesen()
        m.activated.connect(medium_neu); s.activated.connect(lambda _: self._anschluesse_lesen())
        self.zeilen.append(z); self._zeilen_zeigen()
        if melden:
            self._anschluesse_lesen()

    def _zeilen_zeigen(self):
        for i, z in enumerate(self.zeilen):
            for j, w in enumerate(z):
                self.gitter.addWidget(w, i + 1, j)
        self.t_leer.setVisible(not self.zeilen)
        for k in self.koepfe:
            k.setVisible(bool(self.zeilen))

    def _anschluesse_lesen(self):
        aus = []
        for i, (m, dn, s, h, q, _) in enumerate(self.zeilen):
            try:
                z = lambda w: float(w.text().strip().replace(",", ".") or 0)
                aus.append({"medium": m.currentData(), "dn": int(z(dn)), "seite": s.currentData(), "hoehe": round(z(h) / 100, 4), "lage": round(z(q) / 100, 4)})
            except ValueError:
                _sagen(self.fehler, f"Anschluss {i + 1}: Bitte nur Zahlen eintragen.")
                return False
        self.fehler.hide()
        self.e = {**self.e, "werte": {**self.e["werte"], "anschluesse": aus}}
        self._neu_zeigen()
        return True

    def speichern(self):
        if self.eigen and not self._anschluesse_lesen():
            return
        daten = {**kern.ruf("eigenschaften", "typAus", self.e), "name": self.f_name.text().strip()}
        try:
            if self.alt:
                self.s.kern_aendern("Typ bearbeiten", "eigenschaften", "typAendern", self.alt["id"], {"breite": None, "tiefe": None, "hoehe": None, **daten}); self.id = self.alt["id"]
            else:
                self.id = self.s.kern_aendern("Eigenes Bauteil anlegen", "eigenschaften", "typAnlegen", {"name": daten["name"], "daten": daten})
        except kern.KernFehler as x:
            _sagen(self.fehler, str(x))
            if "Name" in str(x):
                self.f_name.setFocus()
            return
        t = next(x for x, hier in eigene_typen(self.s) if hier and x["id"] == self.id)
        if self.f_merken.isChecked():
            merken(t, self.alt["name"] if self.alt else "")
        elif self.alt:
            vergessen(self.alt["name"])
        self.accept()


def _namensfrage(eltern, titel, text, knopf, vorgabe="", zweites=None, haken=None):
    """Kleines Fenster mit einem oder zwei Textfeldern. pruefen über rueck(name, wert, haken) → Fehlertext oder None"""
    d = stil.Dialog(eltern); d.setWindowTitle(titel); d.setMinimumWidth(380); l = QVBoxLayout(d)
    if text:
        t = QLabel(text); t.setWordWrap(True); l.addWidget(t)
    f = QFormLayout(); l.addLayout(f); d.name = QLineEdit(vorgabe); d.name.setObjectName("name"); d.name.setMaxLength(80); f.addRow("Name", d.name); d.wert = None
    if zweites:
        d.wert = QLineEdit(); d.wert.setObjectName("wert"); d.wert.setMaxLength(300); f.addRow(zweites, d.wert)
    d.haken = QCheckBox(haken) if haken else None
    if haken:
        d.haken.setChecked(True); l.addWidget(d.haken)
    d.fehler = stil.art(_meldung(), "fehler"); l.addWidget(d.fehler)
    k = QDialogButtonBox(QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel); k.button(k.StandardButton.Ok).setText(knopf); k.button(k.StandardButton.Cancel).setText("Abbrechen"); l.addWidget(k); k.rejected.connect(d.reject); d.knoepfe = k
    return d


# --- Das Fenster selbst ------------------------------------------------------------------------
class Fenster(QDockWidget):
    def __init__(self, haupt):
        super().__init__("Eigenschaften", haupt)
        self.setObjectName("TGA_Eigenschaften")
        w = QWidget(); w.setObjectName("tga"); l = QVBoxLayout(w); l.setContentsMargins(8, 8, 8, 8); l.setSpacing(5)
        self.titel, self.unter = QLabel(), QLabel(); self.titel.setTextFormat(Qt.TextFormat.PlainText); self.titel.setWordWrap(True); self.titel.setStyleSheet(f"font-size:{stil.werte()['groesse']};font-weight:600"); self.unter.setObjectName("leise"); self.unter.setWordWrap(True); self.unter.setTextFormat(Qt.TextFormat.PlainText)
        l.addWidget(self.titel); l.addWidget(self.unter)
        self.typzeile = QWidget(); r = QGridLayout(self.typzeile); r.setContentsMargins(0, 0, 0, 0); r.setSpacing(4); r.setColumnStretch(1, 1)
        self.f_typ = _Wahl(); self.f_typ.setObjectName("eigener_typ"); self.f_typ.setSizeAdjustPolicy(self.f_typ.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon); self.f_typ.setMinimumContentsLength(8); self.f_typ.activated.connect(self._typ_gewaehlt)
        self.t_typ = QLabel("Eigener Typ"); r.addWidget(self.t_typ, 0, 0); r.addWidget(self.f_typ, 0, 1, 1, 2)
        self.b_typ_neu = QPushButton("Als eigenen Typ speichern …"); self.b_typ_neu.setObjectName("typ_neu"); self.b_typ_neu.clicked.connect(self._typ_speichern)
        self.b_typ = QPushButton("Typ bearbeiten …"); self.b_typ.setObjectName("typ_bearbeiten"); self.b_typ.clicked.connect(self._typ_bearbeiten)
        self.b_typ_weg = QPushButton("Löschen"); self.b_typ_weg.setObjectName("typ_loeschen"); self.b_typ_weg.setToolTip("Eigenen Typ löschen. Teile in der Zeichnung bleiben."); self.b_typ_weg.clicked.connect(self._typ_loeschen)
        k = QHBoxLayout(); k.setSpacing(4); k.addWidget(self.b_typ, 1); k.addWidget(self.b_typ_weg); r.addWidget(self.b_typ_neu, 1, 0, 1, 3); r.addLayout(k, 2, 0, 1, 3)
        l.addWidget(self.typzeile)
        self.meldung = _meldung(); self.meldung.setObjectName("meldung_e"); l.addWidget(self.meldung)
        self.b_vorschlag = QPushButton(); self.b_vorschlag.setObjectName("vorschlag"); self.b_vorschlag.clicked.connect(self._vorschlag); self.b_vorschlag.hide(); l.addWidget(self.b_vorschlag)
        innen = QWidget(); i = QVBoxLayout(innen); i.setContentsMargins(0, 0, 4, 0); i.setSpacing(4); self.form = Formular(self._setze); i.addWidget(self.form)
        self.b_merkmal = QPushButton("Eigenschaft hinzufügen …"); self.b_merkmal.setObjectName("merkmal_neu"); self.b_merkmal.setToolTip("Eigene Angabe wie Farbe, Preis oder Wartung. Sie steht auch in der IFC-Datei."); self.b_merkmal.clicked.connect(self._merkmal); i.addWidget(self.b_merkmal); i.addStretch(1)
        self.rolle = _rollbar(innen); l.addWidget(self.rolle, 1); self.rest = QWidget(); l.addWidget(self.rest, 1)
        for x in (self.titel, self.unter, self.typzeile, self.meldung, self.b_vorschlag, self.rolle):  # die Breite richtet sich nie nach dem Inhalt, sonst rutscht der Plan bei jedem Anklicken zur Seite
            x.setSizePolicy(QSizePolicy.Policy.Ignored, x.sizePolicy().verticalPolicy())
        self.setWidget(w); self.setMinimumWidth(250); stil.anziehen(self); stil.nacharbeiten(self)
        self.ids, self.stand, self._nr, self._gerufen = [], None, None, False
        self._text = None  # Meldung nach einer Eingabe, bleibt bis zur nächsten Auswahl stehen
        werkzeuge.hoerer.append(self.bald); ansicht.wechsel.append(self.bald)
        self.auffrischen()

    # --- Was ist gewählt?
    def bald(self, *_):
        """Viele Meldungen kurz nacheinander, einmal zeichnen"""
        if not self._gerufen:
            self._gerufen = True; QTimer.singleShot(0, self._los)

    def _los(self):
        self._gerufen = False
        if werkzeuge.aktiv and werkzeuge.aktiv.name == "ziehen":
            return  # erst nach dem Loslassen: sonst wird das Fenster breiter und die Zeichnung rutscht unter der Maus weg
        if self.isVisible():
            self.auffrischen()

    def werkzeug(self):
        """Gegenstand, der gerade an der Maus hängt"""
        a = werkzeuge.aktiv
        return a if a and a.name == "gegenstand" and not a.beendet and not a.opt.get("fest") else None

    @staticmethod
    def _gewaehlt(s):
        return [json.loads(o.Daten)["id"] for o in Gui.Selection.getSelection() if getattr(o, "TgaArt", "") == "element" and o.Document.Name == s.doc.Name]

    def auffrischen(self):
        s, w = Sitzung.von(), self.werkzeug()
        if s and self.bald not in s.hoerer:
            s.hoerer.append(self.bald)
        ids = [] if not s else ["neu"] if w else self._gewaehlt(s)
        if ids != self.ids:
            self.ids, self._text = ids, None
        x = None
        if w:
            x = kern.ruf("eigenschaften", "eigenschaften", self._einzeln(s, w.e), [w.e["id"]], {"fuer": "setzen"}); x["unter"] = "Gilt für alle, die du jetzt setzt"
        elif ids:
            x = kern.ruf("eigenschaften", "eigenschaften", s.projekt, ids[:500])
        self.stand = x
        for y in (self.rolle, self.typzeile):
            y.setVisible(bool(x))
        self.rest.setVisible(not x)
        if not x:
            self.titel.setText("Nichts ausgewählt" if s else "Kein Projekt offen")
            self.unter.setText("Heizkörper, Rohr, Raum oder Wand in der Zeichnung anklicken. Hier stehen dann Größe, Werte und eigene Angaben, und du kannst sie ändern." if s else "Zuerst ein Projekt anlegen oder das Beispielhaus öffnen.")
            self._melden([]); return
        self.titel.setText(x["titel"]); self.unter.setText(x["unter"])
        self._typzeile(s, x); self._melden(x["hinweise"])
        self.b_merkmal.setVisible(any(g.get("frei") for g in x["gruppen"]))
        self.form.zeigen(x["gruppen"])

    @staticmethod
    def _einzeln(s, e):
        return {**{k: s.projekt[k] for k in ("massstab", "layer", "geschosse")}, "einstellungen": s.projekt.get("einstellungen") or {}, "elemente": [{**e, "geschoss": s.geschoss}]}

    def _melden(self, hinweise):
        l = ([{"art": self._text[0], "text": self._text[1]}] if self._text else []) + hinweise
        self.meldung.setVisible(bool(l)); v = next((h["vorschlag"] for h in l if h.get("vorschlag")), None)
        if l:
            _sagen(self.meldung, "\n".join(h["text"] for h in l), "fehler" if any(h["art"] == "fehler" for h in l) else "meldung", max(200, self.widget().width() - 16))
        self.b_vorschlag.setVisible(bool(v))
        if v:
            self.b_vorschlag.setText(f"Ändern auf {v['text']}")

    def _typzeile(self, s, x):
        typ = x["bauteil"]; self.typzeile.setVisible(typ is not None)
        if typ is None:
            return
        erlaubt = {i for i, _ in x["typen"]}; familie = lambda a: "hk" if a.endswith("heizkoerper") else a
        self._typen = [(t, hier) for t, hier in eigene_typen(s) if (t["id"] in erlaubt if hier else familie(t["art"]) == familie(x["art"]))]
        self.f_typ.clear(); self.f_typ.addItem("keiner", "")
        for t, hier in self._typen:
            self.f_typ.addItem(t["name"], t["id"] if hier else "gemerkt:" + t["name"])
        self.f_typ.setCurrentIndex(max(0, self.f_typ.findData(typ))); da = bool(self._typen)
        self.f_typ.setVisible(da); self.t_typ.setVisible(da)
        self.b_typ_neu.setVisible(not typ and (x["eigenerTyp"] or bool(self.werkzeug()))); self.b_typ.setVisible(bool(typ)); self.b_typ_weg.setVisible(bool(typ))

    # --- Ändern
    def _tun(self, titel, name, *argumente):
        """Rechenkern ändert das Projekt (ein Schritt in „Rückgängig“) oder den Gegenstand an der Maus. False = ging nicht"""
        s, w = Sitzung.von(), self.werkzeug()
        try:
            if w:
                p, r = kern.aendern(self._einzeln(s, w.e), "eigenschaften", name, *argumente); w.vorlage_setzen(p["elemente"][0])
            else:
                r = s.kern_aendern(titel, "eigenschaften", name, *argumente)
        except kern.KernFehler as x:
            self._text = ("fehler", str(x)); self.auffrischen()
            return False
        t = " ".join((r or {}).get("hinweise") or []) if isinstance(r, dict) else ""
        self._text = ("meldung", t) if t else None
        self.auffrischen()
        return True if r is None else r

    def _teile(self):
        w = self.werkzeug()
        return [w.e["id"]] if w else self.ids

    def _setze(self, k, wert):
        if self.stand:
            self._tun("Eigenschaft ändern", "setzen", self._teile(), k, wert)

    def _vorschlag(self):
        self._tun("Heizkörper größer wählen", "vorschlagUebernehmen", self.ids[0])

    def _merkmal(self):
        d = _namensfrage(self, "Eigenschaft hinzufügen", "", "Hinzufügen", zweites="Wert")
        d.name.setPlaceholderText("z. B. Farbe"); d.wert.setPlaceholderText("z. B. RAL 9016")
        def ok():
            n, v = d.name.text().strip(), d.wert.text().strip()
            if not n or not v:
                _sagen(d.fehler, "Bitte Namen und Wert eintragen."); return
            if self._tun("Eigenschaft hinzufügen", "setzen", self._teile(), "merkmal:" + n, v) is not False:
                d.accept()
        d.knoepfe.accepted.connect(ok); d.exec()

    # --- Eigene Typen
    def _typ_gewaehlt(self, i):
        s, t = Sitzung.von(), self.f_typ.itemData(i)
        if t.startswith("gemerkt:"):
            t = ins_projekt(s, next(x for x, _ in self._typen if x["name"] == t[8:]))["id"]
        self._tun("Eigenen Typ zuweisen", "typAnwenden", self._teile(), t)

    def _typ_speichern(self):
        s, w = Sitzung.von(), self.werkzeug()
        d = _namensfrage(self, "Als eigenen Typ speichern", "Größe, Werte und Angaben werden gemerkt. Der Typ steht danach unter „Gegenstände“ und lässt sich überall einsetzen.", "Speichern", haken="Auch in anderen Projekten anbieten")
        d.name.setPlaceholderText("z. B. Wohnzimmer Typ 22")
        def ok():
            n = d.name.text().strip()
            try:
                if w:
                    i = s.kern_aendern("Eigenen Typ speichern", "eigenschaften", "typAnlegen", {"name": n, "daten": kern.ruf("eigenschaften", "typAus", w.e)})
                    self._tun("", "typAnwenden", [w.e["id"]], i)
                else:
                    i = s.kern_aendern("Eigenen Typ speichern", "eigenschaften", "typAnlegen", {"name": n, "von": self.ids[0]})
            except kern.KernFehler as x:
                _sagen(d.fehler, str(x)); return
            if d.haken.isChecked():
                merken(next(t for t, hier in eigene_typen(s) if hier and t["id"] == i))
            d.accept()
        d.knoepfe.accepted.connect(ok); d.exec(); self.bald()

    def _typ(self):
        return next((t for t, hier in eigene_typen(Sitzung.von()) if hier and t["id"] == self.stand["bauteil"]), None)

    def _typ_bearbeiten(self):
        s, t, w = Sitzung.von(), self._typ(), self.werkzeug()
        if t and TypFenster(s, t, eltern=self).exec() == QDialog.DialogCode.Accepted and w:
            self._tun("", "typAnwenden", [w.e["id"]], t["id"])
        self.bald()

    def _typ_loeschen(self):
        s, t = Sitzung.von(), self._typ()
        if not t:
            return
        n = sum(e.get("bauteil") == t["id"] for e in s.projekt["elemente"])
        if QMessageBox.question(self, "Typ löschen", f"„{t['name']}“ löschen?" + (f" {n} {'Teile bleiben' if n > 1 else 'Teil bleibt'} in der Zeichnung, wie {'sie sind' if n > 1 else 'es ist'}." if n else "")) != QMessageBox.StandardButton.Yes:
            return
        if self.werkzeug():
            self._tun("", "typAnwenden", self._teile(), "")
        s.kern_aendern("Typ löschen", "eigenschaften", "typLoeschen", t["id"]); vergessen(t["name"]); self.bald()


def anlegen(eltern=None):
    """„Eigenes Bauteil anlegen …“: danach hängt es zum Setzen an der Maus"""
    s = Sitzung.von()
    if not s:
        raise ValueError("Es ist noch kein TGA-Projekt offen. Oben links „Neues Projekt“ oder „Beispielhaus öffnen“ anklicken.")
    d = TypFenster(s, eltern=eltern)
    if d.exec() == QDialog.DialogCode.Accepted:
        werkzeuge.starten("gegenstand", {"typ": d.id})
    return d.id


def zeigen(an=True):
    global _fenster
    if _fenster is None:
        if not an:
            return
        mw = Gui.getMainWindow(); _fenster = Fenster(mw); baum = mw.findChild(QDockWidget, "Model")
        mw.addDockWidget(Qt.DockWidgetArea.LeftDockWidgetArea, _fenster)
        if baum and mw.dockWidgetArea(baum) == Qt.DockWidgetArea.LeftDockWidgetArea:
            mw.splitDockWidget(baum, _fenster, Qt.Orientation.Vertical)
            QTimer.singleShot(0, lambda: mw.resizeDocks([baum, _fenster], [260, 560], Qt.Orientation.Vertical))
    _fenster.setVisible(an)
    if an:
        _fenster.auffrischen()


def auswahl():
    if _fenster:
        _fenster.bald()
