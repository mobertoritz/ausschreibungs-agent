"""Reiter „Rohre“ in der Tafel (Einstrich, Mehrstrich, 3D-Rohr, Rohrarten) und das Fenster „Darstellungsstile“.

Was ein Rohr ist und wie es aussieht, steht in web-app/public/cad/rohre.js. Hier nur die Bedienung.
"""
import json

import FreeCAD as App
import FreeCADGui as Gui
from PySide6.QtCore import QPointF, QRectF, QSignalBlocker, QSize, Qt
from PySide6.QtGui import QBrush, QColor, QIcon, QPainter, QPen, QPixmap, QPolygonF
from PySide6.QtWidgets import (QCheckBox, QColorDialog, QComboBox, QDialogButtonBox, QDoubleSpinBox, QFormLayout, QGridLayout, QGroupBox, QHBoxLayout, QLabel, QLineEdit,
                               QListWidget, QListWidgetItem, QPushButton, QScrollArea, QToolButton, QVBoxLayout, QWidget)

from . import bruecke, kern, stil
from .dokument import Sitzung
from .stil import QMessageBox

GEWERKE = {"abwasser": ("Entwässerung", "#8b4a12"), "trinkwasser": ("Trinkwasser", "#15803d"), "heizung": ("Heizung", "#be123c")}
STRICHE = {"strich": [6, 3], "strichpunkt": [10, 2.5, 1.5, 2.5], "punkt": [1.5, 2.5]}
LINIEN = (("", "wie der Layer"), ("voll", "durchgezogen"), ("strich", "gestrichelt"), ("strichpunkt", "Strichpunkt"), ("punkt", "gepunktet"))
MERKEN = "User parameter:BaseApp/Preferences/Mod/TGA"


# --- Vorschaubilder ------------------------------------------------------------------------------
def malen(m, teile, ort, f):
    """Planteile (Formen aus rohre.js, in mm) mit einem QPainter zeichnen. ort = Punkt → Bildpunkt, f = Bildpunkte je mm"""
    for t in teile:
        farbe = QColor(t.get("farbe") or "#374151")
        if "t" in t:
            s = m.font(); s.setPixelSize(max(7, int(t["h"] * f * 1.35))); m.setFont(s); m.setPen(farbe)
            o = ort((t["x"], t["y"])); m.drawText(QRectF(o.x() - 60, o.y() - 20, 120, 40), Qt.AlignmentFlag.AlignCenter, t["t"])
            continue
        fuell = t.get("fuell")
        m.setBrush(QBrush(QColor("#ffffff" if fuell == "papier" else farbe if fuell == "layer" else fuell)) if fuell else Qt.BrushStyle.NoBrush)
        b = max(0.8, (t.get("staerke") or 0.25) * f)
        p = QPen(farbe, b); p.setCapStyle(Qt.PenCapStyle.FlatCap)
        if t.get("linie") in STRICHE:
            p.setDashPattern([x * f * 0.32 / b for x in STRICHE[t["linie"]]])
        m.setPen(Qt.PenStyle.NoPen if t.get("ohneRand") else p)
        q = QPolygonF([ort(k) for k in t["p"]])
        m.drawPolygon(q) if t.get("zu") else m.drawPolyline(q)


def probebild(stil, rohrart, modus, farbe, breite=60, hoehe=24, f=5.0, dicke=2.6, knick=False):
    """Musterstück eines Rohrs als Bild. f = Bildpunkte je mm"""
    b = breite / f
    teile = kern.ruf("rohre", "rohrProbe", stil, rohrart, {"modus": modus, "breite": b, "dicke": dicke, "farbe": farbe, "knick": dicke * 1.5 if knick else 0})
    p = QPixmap(breite * 2, hoehe * 2); p.setDevicePixelRatio(2); p.fill(QColor("#ffffff") if knick else Qt.GlobalColor.transparent)
    m = QPainter(p); m.setRenderHint(QPainter.RenderHint.Antialiasing)
    oben = hoehe / 2 - (dicke * 0.75 * f if knick else 0)
    malen(m, teile, lambda k: QPointF(k[0] * f, oben - k[1] * f), f)
    m.end()
    return p


def _ohne_elemente(s):
    """Nur die Einstellungen: reicht für alle Fragen nach Vorgaben und Stilen und ist schnell."""
    return {"einstellungen": (s.projekt.get("einstellungen") if s else None) or {}, "elemente": []}


def vorgabe(s, gewerk):
    return kern.ruf("rohre", "rohrVorgabe", _ohne_elemente(s), gewerk)


def _name(gewerk, art):
    return next((r["name"] for r in kern.rohrarten(gewerk) if r["id"] == art), art)


def rohrart_fuellen(feld, s, gewerk, art, mit_vorgabe=True):
    """Auswahlliste mit den Rohrarten eines Gewerks füllen, art ("" = Vorgabe) einstellen"""
    b = QSignalBlocker(feld)
    feld.clear(); feld.setIconSize(QSize(34, 16))
    if mit_vorgabe:
        feld.addItem(f"Vorgabe ({_name(gewerk, vorgabe(s, gewerk))})", "")
    for r in kern.rohrarten(gewerk):
        feld.addItem(QIcon(probebild("rohr:" + r["id"], r["id"], "dreid", "#6b7280", 34, 16, 5, 2.4)), r["name"], r["id"])
    feld.setCurrentIndex(max(0, feld.findData(art)))
    del b


def _gemeldet(r, name):
    """Was nach dem Umstellen zu sagen ist"""
    t = f"{r['geaendert']} Rohre auf {name} umgestellt." if r["geaendert"] != 1 else f"1 Rohr auf {name} umgestellt."
    if r["groesser"]:
        t += f" Bei {r['groesser']} gibt es die Nennweite nicht, dort gilt jetzt die nächste lieferbare."
    if r["rechnen"]:
        t += " Bitte neu berechnen: Die Durchmesser stammen noch von der alten Rohrart."
    return t


# --- Reiter „Rohre“ --------------------------------------------------------------------------------
class Rohre(QScrollArea):
    def __init__(self):
        super().__init__()
        self.setWidgetResizable(True); self.setFrameShape(self.Shape.NoFrame)
        w = QWidget(); l = QVBoxLayout(w); l.setContentsMargins(0, 2, 4, 4); self.setWidget(w)
        l.addWidget(stil.Kopf("So werden Leitungen gezeichnet"))
        r = QHBoxLayout(); l.addLayout(r); self.modi = {}
        for k, name in kern.ruf("rohre", "MODI").items():
            b = QToolButton(); b.setText(name); b.setCheckable(True); b.setObjectName("modus_" + k); b.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonTextUnderIcon)
            b.setIcon(QIcon(probebild("rohr:kupfer", "kupfer", k, "#15803d", 70, 34, 5, 3.4, True))); b.setIconSize(QSize(70, 34))
            b.setSizePolicy(b.sizePolicy().Policy.Expanding, b.sizePolicy().Policy.Fixed)
            b.clicked.connect(lambda _=0, k=k: self._umschalten(modus=k)); r.addWidget(b); self.modi[k] = b
        f = QFormLayout(); l.addLayout(f)
        self.farbe3d = QComboBox(); self.farbe3d.addItem("nach Medium (Layerfarbe)", "medium"); self.farbe3d.addItem("nach Rohrart (Kupfer, Edelstahl …)", "rohrart"); self.farbe3d.setObjectName("farbe3d")
        self.farbe3d.activated.connect(lambda _: self._umschalten(farbe3d=self.farbe3d.currentData())); f.addRow("Farbe in 3D", self.farbe3d)
        b = QPushButton("Darstellungsstile …"); b.setObjectName("stile"); b.setToolTip("Aussehen je Rohrart ändern, eigene Stile anlegen"); b.clicked.connect(self.stile_fenster); l.addWidget(b)
        l.addWidget(stil.Kopf("Rohrart im ganzen Projekt"))
        t = QLabel("Gilt für Zeichnung, Berechnung und Materialliste, solange an einer Leitung nichts anderes gewählt ist."); t.setWordWrap(True); l.addWidget(t)
        f = QFormLayout(); l.addLayout(f); self.vorgaben = {}
        for g, (name, _) in GEWERKE.items():
            c = QComboBox(); c.setObjectName("vorgabe_" + g); c.activated.connect(lambda _, g=g: self._vorgabe(g)); f.addRow(name, c); self.vorgaben[g] = c
            c.setSizeAdjustPolicy(c.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon); c.setMinimumContentsLength(14)
        l.addWidget(stil.Kopf("Ausgewählte Leitungen"))
        self.was = QLabel(); self.was.setWordWrap(True); l.addWidget(self.was)
        self.wahl = QWidget(); f = QFormLayout(self.wahl); f.setContentsMargins(0, 0, 0, 0); l.addWidget(self.wahl)
        self.w_art, self.w_stil = QComboBox(), QComboBox()
        for c, n, name in ((self.w_art, "wahl_rohrart", "Rohrart"), (self.w_stil, "wahl_stil", "Stil")):
            c.setObjectName(n); c.setSizeAdjustPolicy(c.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon); c.setMinimumContentsLength(14); f.addRow(name, c)
        self.w_art.activated.connect(self._rohrart); self.w_stil.activated.connect(self._stil)
        self.meldung = QLabel(); self.meldung.setWordWrap(True); self.meldung.setObjectName("meldung"); stil.art(self.meldung, "meldung"); self.meldung.hide(); l.addWidget(self.meldung)
        l.addStretch(1)
        self._stand = None

    def sagen(self, text):
        self.meldung.setText(text); self.meldung.setVisible(bool(text))

    def auffrischen(self):
        s = Sitzung.von()
        if not s:
            self._stand = None
            return self.sagen("")
        e = s.projekt.get("einstellungen") or {}
        stand = (s.doc.Name, json.dumps([e.get("rohrdarstellung"), e.get("berechnung")], sort_keys=True))
        if stand != self._stand:
            if self._stand and self._stand[0] != s.doc.Name:
                self.sagen("")
            self._stand = stand
            d = kern.ruf("rohre", "darstellung", _ohne_elemente(s))
            for k, b in self.modi.items():
                b.setChecked(k == d["modus"])
            self.farbe3d.setCurrentIndex(self.farbe3d.findData(d["farbe3d"]))
            for g, c in self.vorgaben.items():
                rohrart_fuellen(c, s, g, vorgabe(s, g), False)
        self.auswahl()

    def auswahl(self):
        """Bereich „Ausgewählte Leitungen“ an die Auswahl im Plan anpassen"""
        s = Sitzung.von()
        ids = set(bruecke.auswahl(s)) if s else set()
        self.rohre = [e for e in s.projekt["elemente"] if e["id"] in ids and e["typ"] in ("leitung", "strang")] if ids else []
        self.wahl.setVisible(bool(self.rohre))
        if not self.rohre:
            return self.was.setText("Nichts ausgewählt. Im Plan eine Leitung anklicken, mehrere mit gedrückter Strg-Taste." if not ids else "In der Auswahl ist keine Leitung.")
        gewerke = {kern.medien()[e["medium"]]["gewerk"] for e in self.rohre}
        n, st = sum(e["typ"] == "leitung" for e in self.rohre), sum(e["typ"] == "strang" for e in self.rohre)
        t = " und ".join(x for x in (n and f"{n} Leitung{'en' if n > 1 else ''}", st and f"{st} Steigstr{'änge' if st > 1 else 'ang'}") if x) + " ausgewählt."
        self.w_art.setEnabled(len(gewerke) == 1); self.w_stil.setEnabled(n > 0)
        arten = {e.get("rohrart") or "" for e in self.rohre}
        if len(gewerke) == 1:
            rohrart_fuellen(self.w_art, s, *gewerke, arten.copy().pop() if len(arten) == 1 else "")
            if len(arten) > 1:
                self.w_art.insertItem(0, "verschieden", None); self.w_art.setCurrentIndex(0)
        else:
            self.w_art.clear(); t += " Die Rohrart lässt sich nur für ein Gewerk auf einmal ändern."
        self.was.setText(t)
        stile = {e.get("stil") or "" for e in self.rohre if e["typ"] == "leitung"}
        self.w_stil.clear(); self.w_stil.addItem("wie die Rohrart", "")
        for x in kern.ruf("rohre", "stile", _ohne_elemente(s)):
            self.w_stil.addItem(x["name"], x["id"])
        if len(stile) == 1:
            self.w_stil.setCurrentIndex(max(0, self.w_stil.findData(stile.pop())))
        elif stile:
            self.w_stil.insertItem(0, "verschieden", None); self.w_stil.setCurrentIndex(0)

    def _umschalten(self, **neu):
        s = Sitzung.von()
        if s:
            s.kern_aendern("Rohrdarstellung", "rohre", "darstellungSetzen", neu)
            self.sagen("")
            self._stand = None; self.auffrischen()

    def _vorgabe(self, g):
        s, art = Sitzung.von(), self.vorgaben[g].currentData()
        if s and art != vorgabe(s, g):
            r = s.kern_aendern("Rohrart im Projekt", "rohre", "rohrVorgabeSetzen", g, art)
            self.sagen(_gemeldet(r, _name(g, art)) if r["geaendert"] else "")

    def _rohrart(self, _):
        s, art = Sitzung.von(), self.w_art.currentData()
        if not s or art is None or not self.rohre:
            return
        g = kern.medien()[self.rohre[0]["medium"]]["gewerk"]
        r = s.kern_aendern("Rohrart ändern", "rohre", "rohrartSetzen", [e["id"] for e in self.rohre], art)
        self.sagen(_gemeldet(r, _name(g, art or vorgabe(s, g))) if r["geaendert"] else "")

    def _stil(self, _):
        s, stil = Sitzung.von(), self.w_stil.currentData()
        if s and stil is not None and self.rohre:
            s.kern_aendern("Stil ändern", "rohre", "stilSetzen", [e["id"] for e in self.rohre], stil)

    def stile_fenster(self):
        s = Sitzung.von()
        if s:
            Stile(s).exec()


# --- Fenster „Darstellungsstile“ ----------------------------------------------------------------------
class Stile(stil.Dialog):
    """Alle Stile links, Einstellungen mit Vorschau rechts. Erst „Speichern“ ändert das Projekt."""

    def __init__(self, s):
        super().__init__(Gui.getMainWindow())
        self.s, self.akt, self._still = s, None, False
        self.setWindowTitle("Darstellungsstile für Rohre"); self.resize(940, 700)
        p = _ohne_elemente(s)
        self.stile = {x["id"]: x for x in kern.ruf("rohre", "stile", p)}
        self.darst = kern.ruf("rohre", "darstellung", p)
        self.zu = dict(self.darst["zuordnung"])  # Rohrart → Stil-Id
        self.namen = {r["id"]: r["name"] for g in GEWERKE for r in kern.rohrarten(g)}
        aussen = QVBoxLayout(self); oben = QHBoxLayout(); aussen.addLayout(oben)
        links = QVBoxLayout(); oben.addLayout(links, 2)
        self.liste = QListWidget(); self.liste.setObjectName("stilliste"); self.liste.setIconSize(QSize(64, 24)); self.liste.currentItemChanged.connect(self._gewechselt); links.addWidget(self.liste)
        r = QHBoxLayout(); links.addLayout(r)
        self.k_neu, self.k_kopie, self.k_weg = QPushButton("Neu"), QPushButton("Kopieren"), QPushButton("Löschen")
        for b, n, f in ((self.k_neu, "neu", lambda: self._neu()), (self.k_kopie, "kopieren", lambda: self._neu(self.stile[self.akt])), (self.k_weg, "weg", self._weg)):
            b.setObjectName(n); b.setAutoDefault(False); b.clicked.connect(f); r.addWidget(b)
        rechts = QVBoxLayout(); oben.addLayout(rechts, 3)
        self._formular(rechts)
        self.fehler = QLabel(); self.fehler.setObjectName("fehler"); self.fehler.setWordWrap(True); stil.art(self.fehler, "fehler"); self.fehler.hide(); aussen.addWidget(self.fehler)
        self.merken = QCheckBox("Auch für neue Projekte merken"); self.merken.setChecked(True); self.merken.setObjectName("merken")
        k = QDialogButtonBox(QDialogButtonBox.StandardButton.Save | QDialogButtonBox.StandardButton.Cancel); k.button(QDialogButtonBox.StandardButton.Save).setText("Speichern"); k.button(QDialogButtonBox.StandardButton.Cancel).setText("Abbrechen")
        k.accepted.connect(self.speichern); k.rejected.connect(self.reject)
        r = QHBoxLayout(); r.addWidget(self.merken); r.addStretch(1); r.addWidget(k); aussen.addLayout(r)
        self._auflisten()

    # --- Aufbau
    def _formular(self, l):
        f = QFormLayout(); l.addLayout(f)
        self.f_name = QLineEdit(); self.f_name.setMaxLength(60); self.f_name.setObjectName("name"); self.f_name.textEdited.connect(lambda t: self._setze("name", t)); f.addRow("Name", self.f_name)
        self.f_art = self._wahl("art", [("", "folgt der Einstellung im Reiter „Rohre“"), *((k, "immer " + n) for k, n in kern.ruf("rohre", "MODI").items())]); f.addRow("Zeichnen als", self.f_art)
        r = QHBoxLayout(); self.f_farbe = self._farbknopf("farbe"); r.addWidget(self.f_farbe, 1)
        self.f_layerfarbe = QPushButton("wie der Layer"); self.f_layerfarbe.setAutoDefault(False); self.f_layerfarbe.clicked.connect(lambda: self._setze("farbe", "", True)); r.addWidget(self.f_layerfarbe); f.addRow("Strichfarbe", r)
        self.f_staerke = QDoubleSpinBox(); self.f_staerke.setRange(0, 2); self.f_staerke.setSingleStep(0.05); self.f_staerke.setSuffix(" mm"); self.f_staerke.setSpecialValueText("wie der Layer"); self.f_staerke.setObjectName("staerke")
        self.f_staerke.valueChanged.connect(lambda v: self._setze("staerke", max(0.05, round(v, 2)) if v else None)); f.addRow("Strichstärke", self.f_staerke)
        self.f_linie = self._wahl("linie", LINIEN); f.addRow("Linienart", self.f_linie)
        self.b_ein = QGroupBox("Als Einstrich"); f = QFormLayout(self.b_ein); l.addWidget(self.b_ein)
        self.f_marke = self._wahl("marke", list(kern.ruf("rohre", "MARKEN").items())); f.addRow("Zeichen auf dem Strich", self.f_marke)
        self.f_abstand = self._zahl("abstand", 10, 300, 5); f.addRow("Abstand auf dem Plan", self.f_abstand)
        self.b_mehr = QGroupBox("Als Mehrstrich und 3D-Rohr"); f = QFormLayout(self.b_mehr); l.addWidget(self.b_mehr)
        r = QHBoxLayout(); self.f_fuellung = self._wahl("fuellung", [("rohrart", "Farbe der Rohrart"), ("medium", "helle Layerfarbe"), ("", "ohne"), ("eigen", "eigene Farbe")]); self.f_fuellfarbe = self._farbknopf("fuellung"); r.addWidget(self.f_fuellung, 1); r.addWidget(self.f_fuellfarbe); f.addRow("Füllung", r)
        self.f_mitte = self._haken("mittellinie", "Mittellinie (nur Mehrstrich)"); f.addRow(self.f_mitte)
        self.f_form = self._haken("formstuecke", "Muffen und Verbinder an Bögen und Abzweigen"); f.addRow(self.f_form)
        self.f_daemm = self._zahl("daemmung", 0, 200, 5); self.f_daemm.setSpecialValueText("keine"); f.addRow("Dämmung zeigen, Dicke", self.f_daemm)
        self.b_gilt = QGroupBox("Gilt von selbst für"); g = QGridLayout(self.b_gilt); l.addWidget(self.b_gilt); self.f_gilt = {}
        for i, (a, n) in enumerate(self.namen.items()):
            c = QCheckBox(n); c.setObjectName("gilt_" + a); c.toggled.connect(lambda an, a=a: self._gilt(a, an)); g.addWidget(c, i // 2, i % 2); self.f_gilt[a] = c
        self.t_gilt = QLabel(); self.t_gilt.setWordWrap(True); l.addWidget(self.t_gilt)
        b = QGroupBox("Vorschau"); r = QGridLayout(b); l.addWidget(b); self.bilder = {}
        for i, (k, n) in enumerate(kern.ruf("rohre", "MODI").items()):
            x = QLabel(); x.setObjectName("bild_" + k); r.addWidget(x, 0, i); r.addWidget(QLabel(n, alignment=Qt.AlignmentFlag.AlignHCenter), 1, i); self.bilder[k] = x
        l.addStretch(1)

    def _wahl(self, feld, eintraege):
        c = QComboBox(); c.setObjectName(feld)
        for k, n in eintraege:
            c.addItem(n, k)
        c.currentIndexChanged.connect(lambda _: self._setze(feld, c.currentData() if c.currentData() != "eigen" else "#9ca3af", feld == "fuellung"))
        return c

    def _zahl(self, feld, von, bis, schritt):
        x = QDoubleSpinBox(); x.setObjectName(feld); x.setRange(von, bis); x.setDecimals(0); x.setSingleStep(schritt); x.setSuffix(" mm"); x.valueChanged.connect(lambda v: self._setze(feld, v))
        return x

    def _haken(self, feld, text):
        c = QCheckBox(text); c.setObjectName(feld); c.toggled.connect(lambda v: self._setze(feld, v))
        return c

    def _farbknopf(self, feld):
        b = QPushButton(); b.setObjectName("farbe_" + feld); b.setAutoDefault(False)
        def los():
            f = QColorDialog.getColor(QColor(self.stile[self.akt][feld] or "#374151"), self, "Farbe wählen")
            if f.isValid():
                self._setze(feld, f.name(), True)
        b.clicked.connect(los)
        return b

    # --- Liste
    def _farbe(self, stil):
        art = stil.get("rohrart") or next((a for a, i in self.zu.items() if i == stil["id"]), "ht")
        return art, next((f for g, (_, f) in GEWERKE.items() if any(r["id"] == art for r in kern.rohrarten(g))), "#374151")

    def _zeile(self, i, x):
        i.setText((x["name"].strip() or "(ohne Namen)") + ("  · angepasst" if x.get("geaendert") else ""))
        art, farbe = self._farbe(x)
        i.setIcon(QIcon(probebild(x, art, self.darst["modus"], stil.lesbar(farbe).name(), 64, 24)))

    def _auflisten(self, wahl=None):
        wahl = wahl or self.akt or next(iter(self.stile))
        self.liste.clear(); ziel = None
        for eigen, titel in ((True, "Eigene Stile"), (False, "Mitgeliefert, je Rohrart")):
            l = [x for x in self.stile.values() if bool(x.get("eigen")) == eigen]
            if not l:
                continue
            k = QListWidgetItem(titel); k.setFlags(Qt.ItemFlag.NoItemFlags); s = k.font(); s.setBold(True); s.setPixelSize(int(stil.werte()["fett"][:-2])); k.setFont(s); self.liste.addItem(k)
            for x in l:
                i = QListWidgetItem(); i.setData(Qt.ItemDataRole.UserRole, x["id"]); self._zeile(i, x); self.liste.addItem(i)
                if x["id"] == wahl:
                    ziel = i
        self.liste.setCurrentItem(ziel)

    def waehlen(self, i):
        for n in range(self.liste.count()):
            if self.liste.item(n).data(Qt.ItemDataRole.UserRole) == i:
                self.liste.setCurrentRow(n)

    def _gewechselt(self, jetzt, _=None):
        i = jetzt and jetzt.data(Qt.ItemDataRole.UserRole)
        if i:
            self.akt = i
            self._zeigen()

    def _zeigen(self):
        """Formular nach dem gewählten Stil füllen"""
        x, self._still = self.stile[self.akt], True
        eigen = bool(x.get("eigen"))
        if self.f_name.text() != x["name"]:
            self.f_name.setText(x["name"])
        self.f_name.setEnabled(eigen); self.f_name.setToolTip("" if eigen else "Mitgelieferte Stile heißen wie ihre Rohrart.")
        for c, feld in ((self.f_art, "art"), (self.f_linie, "linie"), (self.f_marke, "marke")):
            c.setCurrentIndex(max(0, c.findData(x[feld])))
        farbig = x["fuellung"].startswith("#")
        self.f_fuellung.setCurrentIndex(self.f_fuellung.findData("eigen" if farbig else x["fuellung"])); self.f_fuellfarbe.setVisible(farbig)
        for b, f in ((self.f_farbe, x["farbe"]), (self.f_fuellfarbe, x["fuellung"] if farbig else "")):
            b.setText("" if f else "wählen …"); b.setStyleSheet(f"QPushButton{{background:{f}}}" if f else "")
        self.f_layerfarbe.setEnabled(bool(x["farbe"]))
        self.f_staerke.setValue(x["staerke"] or 0); self.f_abstand.setValue(x["abstand"]); self.f_daemm.setValue(x["daemmung"])
        self.f_abstand.setEnabled(bool(x["marke"])); self.f_mitte.setChecked(x["mittellinie"]); self.f_form.setChecked(x["formstuecke"])
        self.b_ein.setEnabled(x["art"] in ("", "einstrich")); self.b_mehr.setEnabled(x["art"] != "einstrich"); self.f_mitte.setEnabled(x["art"] != "dreid")
        self.b_gilt.setVisible(eigen); self.t_gilt.setVisible(not eigen)
        for a, c in self.f_gilt.items():
            c.setChecked(self.zu.get(a) == self.akt)
        if not eigen:
            anders = self.zu.get(x["rohrart"])
            self.t_gilt.setText(f"Gilt für alle Leitungen aus {x['name']}." if not anders or anders not in self.stile or anders == self.akt else f"Für {x['name']} gilt zurzeit dein Stil „{self.stile[anders]['name']}“.")
        self.k_weg.setText("Löschen" if eigen else "Zurücksetzen"); self.k_weg.setEnabled(eigen or bool(x.get("geaendert")))
        art, farbe = self._farbe(x)
        for k, b in self.bilder.items():
            b.setPixmap(probebild(x, art, k, farbe, 176, 56, 6, 3.2, True)); b.setVisible(True); b.setEnabled(not x["art"] or x["art"] == k)
            b.setPixmap(b.pixmap()) if b.isEnabled() else b.setText("nicht benutzt")
        self._still = False

    # --- Ändern
    def _setze(self, feld, wert, neu_zeigen=False):
        if self._still or not self.akt:
            return
        x = self.stile[self.akt]
        x[feld] = wert
        if not x.get("eigen"):
            v = kern.ruf("rohre", "stilVorgabe", x["rohrart"])
            x["geaendert"] = any(x[k] != v[k] for k in v)
        self.fehler.hide()
        self._zeile(self.liste.currentItem(), x)
        self._zeigen()

    def _gilt(self, art, an):
        if self._still:
            return
        if an:
            self.zu[art] = self.akt
        elif self.zu.get(art) == self.akt:
            del self.zu[art]
        self._zeile(self.liste.currentItem(), self.stile[self.akt]); self._zeigen()

    def _neu(self, von=None):
        basis, n = "Kopie von " + von["name"].strip() if von else "Neuer Stil", 1
        namen = {x["name"].strip().lower() for x in self.stile.values()}; name = basis = basis[:54]
        while name.lower() in namen:
            n += 1; name = f"{basis} {n}"
        i = kern.ruf("modell", "neueId", "stil")
        x = {k: v for k, v in (von or kern.ruf("rohre", "stilVorgabe", "ht")).items() if k not in ("rohrart", "geaendert")}
        self.stile[i] = {**x, "id": i, "name": name, "eigen": True}
        self._auflisten(i); self.f_name.setFocus(); self.f_name.selectAll()

    def _weg(self):
        x = self.stile[self.akt]
        if not x.get("eigen"):
            self.stile[self.akt] = {**kern.ruf("rohre", "stilVorgabe", x["rohrart"]), "geaendert": False}
            return self._auflisten()
        n = sum(e.get("stil") == self.akt for e in self.s.projekt["elemente"])
        if n and QMessageBox.question(self, "Stil löschen", f"„{x['name']}“ wird von {n} Leitung{'en' if n > 1 else ''} benutzt. Sie sehen danach wieder aus wie ihre Rohrart. Löschen?") != QMessageBox.StandardButton.Yes:
            return
        del self.stile[self.akt]
        self.zu = {a: i for a, i in self.zu.items() if i != self.akt}
        self.akt = None; self._auflisten()

    def _pruefen(self):
        da = {}
        for x in sorted(self.stile.values(), key=lambda x: bool(x.get("eigen"))):
            n = x["name"].strip()
            if not n:
                return x["id"], "Bitte dem Stil einen Namen geben."
            if n.lower() in da:
                return x["id"], f"Einen Stil „{n}“ gibt es schon. Bitte einen anderen Namen wählen."
            da[n.lower()] = 1

    def speichern(self):
        schlecht = self._pruefen()
        if schlecht:
            self.waehlen(schlecht[0]); self.fehler.setText(schlecht[1]); self.fehler.show(); self.f_name.setFocus()
            return
        def rein(p):
            q = {"einstellungen": {"rohrdarstellung": {**self.darst, "stile": {}, "zuordnung": {}}}, "elemente": []}
            for x in self.stile.values():
                if x.get("eigen") or x.get("geaendert"):
                    q, _ = kern.aendern(q, "rohre", "stilSpeichern", {k: v for k, v in x.items() if k not in ("eigen", "geaendert")})
            d = q["einstellungen"]["rohrdarstellung"]
            d["zuordnung"] = {a: i for a, i in self.zu.items() if i in self.stile}
            p["einstellungen"] = {**(p.get("einstellungen") or {}), "rohrdarstellung": d}
            for e in p["elemente"]:
                if e.get("stil") and e["stil"] not in self.stile:
                    del e["stil"]
            return d
        d = self.s.aendern("Darstellungsstile", rein)
        if self.merken.isChecked():
            App.ParamGet(MERKEN).SetString("Rohrstile", json.dumps({"stile": d["stile"], "zuordnung": d["zuordnung"]})); App.saveParameter()
        self.accept()


def gemerkte_stile(s):
    """Neues Projekt: die eigenen Stile vom letzten Mal sind gleich da."""
    try:
        g = json.loads(App.ParamGet(MERKEN).GetString("Rohrstile") or "{}")
    except ValueError:
        return
    if isinstance(g, dict) and g.get("stile"):
        s.kern_aendern("Darstellungsstile", "rohre", "stileUebernehmen", g)
        s.doc.clearUndos()
