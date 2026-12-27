"""Tafel „TGA zeichnen“ rechts in FreeCAD: Leitungen, Gegenstände, Layer, Geschosse. Dazu der Dialog für Steigstränge."""
import json

import FreeCADGui as Gui
from PySide6.QtCore import QEvent, QObject, QPointF, QRectF, QSize, Qt, QTimer
from PySide6.QtGui import QColor, QIcon, QPainter, QPen, QPixmap, QPolygonF, QRegion
from PySide6.QtWidgets import (QApplication, QCheckBox, QColorDialog, QComboBox, QDialog, QDialogButtonBox, QDockWidget, QDoubleSpinBox, QFormLayout, QFrame, QGridLayout, QHBoxLayout, QHeaderView, QLabel,
                               QLineEdit, QListView, QListWidget, QListWidgetItem, QMenu, QPushButton, QScrollArea, QSpinBox, QTableWidget, QTableWidgetItem, QTabWidget, QToolButton, QVBoxLayout, QWidget)

from . import ansicht, eigenschaften, fangen, hilfen, kern, rohrtafel, schacht, start, stil, werkzeuge
from .dokument import Sitzung
from .stil import QInputDialog, QMessageBox

_tafel = None
GRUPPE = {"abwasser": "Entwässerung", "trinkwasser": "Trinkwasser", "heizung": "Heizung"}


def farbfeld(farbe, linie="voll", breite=26, hoehe=16):
    p = QPixmap(breite * 2, hoehe * 2); p.setDevicePixelRatio(2); p.fill(Qt.GlobalColor.transparent)
    m = QPainter(p); m.setRenderHint(QPainter.RenderHint.Antialiasing)
    s = QPen(stil.lesbar(farbe), 3.4)
    s.setStyle({"strich": Qt.PenStyle.DashLine, "strichpunkt": Qt.PenStyle.DashDotLine, "punkt": Qt.PenStyle.DotLine}.get(linie, Qt.PenStyle.SolidLine))
    m.setPen(s); m.drawLine(QPointF(2, hoehe / 2), QPointF(breite - 2, hoehe / 2)); m.end()
    return QIcon(p)


def symbolbild(teile, groesse=64, farbe=""):
    """Zeichnet ein Katalog-Symbol (Formen aus szene.js) als Bild."""
    farbe, papier = farbe or stil.farbe("text"), QColor(stil.farbe("weiss"))
    p = QPixmap(groesse * 2, groesse * 2); p.setDevicePixelRatio(2); p.fill(Qt.GlobalColor.transparent)
    q = [k for t in teile for k in (t.get("p") or [[t["x"], t["y"]]])]
    if not q:
        return QIcon(p)
    x0, x1, y0, y1 = min(k[0] for k in q), max(k[0] for k in q), min(k[1] for k in q), max(k[1] for k in q)
    f = (groesse - 10) / max(x1 - x0, y1 - y0, 1e-6)
    ort = lambda k: QPointF(groesse / 2 + (k[0] - (x0 + x1) / 2) * f, groesse / 2 - (k[1] - (y0 + y1) / 2) * f)
    m = QPainter(p); m.setRenderHint(QPainter.RenderHint.Antialiasing); m.setPen(QPen(QColor(farbe), 1.4))
    for t in teile:
        if t.get("p"):
            m.setBrush(QColor(farbe) if t.get("voll") else papier if t.get("zu") else Qt.BrushStyle.NoBrush)
            z = QPolygonF([ort(k) for k in t["p"]])
            m.drawPolygon(z) if t.get("zu") else m.drawPolyline(z)
        else:
            s = m.font(); s.setPixelSize(max(6, int(t["h"] * f))); m.setFont(s)
            o = ort((t["x"], t["y"])); m.drawText(QRectF(o.x() - 40, o.y() - 20, 80, 40), Qt.AlignmentFlag.AlignCenter, t["t"])
    m.end()
    return QIcon(p)


class _Rollbar(QScrollArea):
    """Nie schmaler als der Inhalt, auch wenn Schrift und Aussehen erst später dazukommen. Sonst sind rechts die Knöpfe abgeschnitten."""
    def minimumSizeHint(self):
        g = super().minimumSizeHint()
        return QSize(max(g.width(), self.widget().minimumSizeHint().width() + 16), g.height()) if self.widget() else g

    def eventFilter(self, o, e):
        if o is self.widget() and e.type() == e.Type.LayoutRequest:
            self.updateGeometry()
        return super().eventFilter(o, e)


def _rollbar(w):
    """Auf kleinen Bildschirmen lässt sich der Reiter rollen, statt das Fenster höher zu machen."""
    r = _Rollbar(); r.setWidgetResizable(True); r.setFrameShape(r.Shape.NoFrame); r.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff); r.setWidget(w)
    return r


class Tafel(QDockWidget):
    def __init__(self, fenster):
        super().__init__("TGA zeichnen", fenster)
        self.setObjectName("TGA_Tafel")
        self.stand = None
        w = QWidget(); w.setObjectName("tga"); l = QVBoxLayout(w); l.setContentsMargins(8, 8, 8, 8); l.setSpacing(7)
        l.addWidget(self._schriftfeld())
        self.hinweis = QLabel(); self.hinweis.setObjectName("hinweis"); self.hinweis.setWordWrap(True); self.hinweis.setMinimumHeight(48); self.hinweis.setAlignment(Qt.AlignmentFlag.AlignTop)
        l.addWidget(self.hinweis)
        self.auto = QPushButton("Automatisch verbinden"); self.auto.setObjectName("haupt"); self.auto.setMinimumHeight(32)
        self.auto.setToolTip("Gegenstand, Raum oder ganze Etage anklicken, den Rest macht das Programm"); self.auto.clicked.connect(lambda: Gui.runCommand("TGA_AutoVerbinden")); l.addWidget(self.auto)
        self.reiter = QTabWidget(); l.addWidget(self.reiter, 1)
        self.reiter.addTab(_rollbar(self._zeichnen()), "Zeichnen")
        self.reiter.addTab(self._katalog(), "Gegenstände")
        self.rohre = rohrtafel.Rohre(); self.reiter.addTab(self.rohre, "Rohre")
        self.reiter.currentChanged.connect(lambda _: QTimer.singleShot(0, self._katalog_platz))
        self.reiter.addTab(_rollbar(self._layer()), "Layer")
        self.reiter.addTab(self._geschosse(), "Geschosse")
        self.start = QWidget(); r = QHBoxLayout(self.start); r.setContentsMargins(0, 0, 0, 0)
        for t, b in (("Neues Projekt", "TGA_Neu"), ("Beispielhaus öffnen", "TGA_Beispiel")):
            k = QPushButton(t); k.setObjectName("haupt" if b == "TGA_Neu" else ""); k.clicked.connect(lambda _=0, b=b: Gui.runCommand(b)); r.addWidget(k)
        l.addWidget(self.start); self.rest = QWidget(); l.addWidget(self.rest, 1)
        self.setWidget(w); self.setMinimumWidth(318); stil.anziehen(self); stil.nacharbeiten(self)
        werkzeuge.hoerer.append(self._vom_werkzeug)
        ansicht.wechsel.append(self.auffrischen)
        self._vom_werkzeug(None, "")

    def _schriftfeld(self):
        """Kopf der Tafel, aufgeteilt wie das Schriftfeld eines Plans: Projekt, Geschoss, Maßstab"""
        self.kopf = QFrame(); self.kopf.setObjectName("schriftfeld"); g = QGridLayout(self.kopf); g.setContentsMargins(0, 0, 0, 0); g.setSpacing(0)
        self.massstab = QComboBox(); self.massstab.setObjectName("massstab"); self.massstab.setToolTip("Beschriftung und Maßketten passen sich an. Welcher Stil für welchen Maßstab gilt, steht unter „Pläne“ → „Beschriftungsstile“.")
        self.massstab.activated.connect(self._massstab_gewaehlt)
        self.k_projekt, self.k_geschoss = QLabel(), QLabel()
        for x in (self.k_projekt, self.k_geschoss):
            x.setObjectName("wert"); x.setTextFormat(Qt.TextFormat.PlainText); x.setMinimumWidth(20); x.setSizePolicy(x.sizePolicy().Policy.Ignored, x.sizePolicy().Policy.Preferred)
        for n, w, z, s, b in (("Projekt", self.k_projekt, 0, 0, 3), ("Geschoss", self.k_geschoss, 2, 0, 1), ("Zeichnung im Maßstab", self.massstab, 2, 2, 1)):
            f = QWidget(); l = QVBoxLayout(f); l.setContentsMargins(8, 3, 6, 4); l.setSpacing(0); t = QLabel(n); t.setObjectName("feld"); l.addWidget(t); l.addWidget(w); g.addWidget(f, z, s, 1, b)
        for z, s, h, b in ((1, 0, 1, 3), (2, 1, 1, 1)):
            f = QFrame(); f.setObjectName("strich"); f.setFixedHeight(1) if h == 1 and b == 3 else f.setFixedWidth(1); g.addWidget(f, z, s, h, b)
        g.setColumnStretch(0, 3); g.setColumnStretch(2, 2)
        return self.kopf

    def _kopf_fuellen(self, s):
        for x, t in ((self.k_projekt, s.projekt["name"] if s else ""), (self.k_geschoss, next((g["name"] for g in s.projekt["geschosse"] if g["id"] == s.geschoss), "") if s else "")):
            x.setText(t); x.setToolTip(t)

    def _vom_werkzeug(self, werkzeug, text):
        s = Sitzung.von()
        self.reiter.setVisible(bool(s)); self.kopf.setVisible(bool(s)); self.auto.setVisible(bool(s)); self.start.setVisible(not s); self.rest.setVisible(not s)
        self.hinweis.setText(text or not s and "Noch kein TGA-Projekt offen. Neu anfangen, das Beispielhaus ausprobieren oder oben über „Öffnen“ eine Datei laden." or "Medium wählen und losklicken, oder unter „Gegenstände“ etwas in den Plan setzen.")
        an = werkzeug.name if werkzeug and text else ""
        for (n, m), b in self.knoepfe.items():
            b.setChecked(n == an and (m is None or m == (werkzeug.opt.get("medium") or werkzeuge.optionen["medium"])))
        if werkzeug and an == "leitung":
            self._medium(werkzeuge.optionen["medium"])
        self._kachel(werkzeug if an == "gegenstand" else None)

    def _massstab_gewaehlt(self, i):
        s, m = Sitzung.von(), self.massstab.itemData(i)
        if s and m != s.projekt["massstab"]:
            QApplication.setOverrideCursor(Qt.CursorShape.WaitCursor)  # große Häuser brauchen ein paar Sekunden
            try:
                s.kern_aendern(f"Maßstab 1:{m:g}", "massstab", "massstabWechseln", m)
            finally:
                QApplication.restoreOverrideCursor()

    # --- Zeichnen
    def _zeichnen(self):
        w = QWidget(); l = QVBoxLayout(w); l.setContentsMargins(0, 2, 4, 4); l.setSpacing(4); self.knoepfe = {}
        farbe = {x["id"]: x for x in kern.ruf("modell", "STANDARD_LAYER")}
        for g, name in GRUPPE.items():
            l.addWidget(stil.Kopf(name))
            r = QGridLayout(); r.setSpacing(4); l.addLayout(r)
            for i, (m, x) in enumerate([(m, x) for m, x in kern.medien().items() if x["gewerk"] == g]):
                b = QToolButton(); b.setText(x["name"].replace("Trinkwasser ", "").replace("Heizung ", "").capitalize()); b.setToolTip(x["name"] + " zeichnen"); b.setCheckable(True); b.setObjectName("medium_" + m)
                b.setIcon(farbfeld(farbe[m]["farbe"], farbe[m]["linie"])); b.setIconSize(QSize(26, 16)); b.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonTextBesideIcon)
                b.setSizePolicy(b.sizePolicy().Policy.Expanding, b.sizePolicy().Policy.Fixed); b.setMinimumHeight(28)
                b.clicked.connect(lambda _=0, m=m: self._leitung(m))
                r.addWidget(b, i // 2, i % 2); self.knoepfe[("leitung", m)] = b
        l.addWidget(stil.Kopf("Mehrere nebeneinander"))
        r = QHBoxLayout(); l.addLayout(r); self.f_paket = QComboBox(); self.f_paket.setObjectName("paket")
        for k, x in kern.ruf("hilfen", "PAKETE").items():
            self.f_paket.addItem(x["name"], k)
        b = QPushButton("Zeichnen"); b.setCheckable(True); b.setObjectName("werkzeug_paket"); b.clicked.connect(lambda _=0: self._los("paket", paket=self.f_paket.currentData())); self.knoepfe[("paket", None)] = b
        a = self._zahl(2, 100, 1, " cm"); a.setDecimals(0); a.setValue(werkzeuge.optionen["abstand"] * 100); a.setToolTip("Abstand der Leitungen von Mitte zu Mitte"); a.setObjectName("paket_abstand"); a.valueChanged.connect(lambda v: werkzeuge.optionen.update(abstand=v / 100))
        r.addWidget(self.f_paket, 1); r.addWidget(a); r.addWidget(b)
        f = QFormLayout(); l.addLayout(f)
        self.f_rohr = QComboBox(); self.f_rohr.setObjectName("rohrart"); self.f_rohr.setSizeAdjustPolicy(self.f_rohr.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon); self.f_rohr.setMinimumContentsLength(14)
        self.f_rohr.currentIndexChanged.connect(self._rohrart); f.addRow("Rohrart", self.f_rohr)
        self.f_dn = QComboBox(); self.f_dn.setEditable(True); self.f_dn.currentTextChanged.connect(self._dn); f.addRow("Nennweite DN", self.f_dn)
        self.f_mass = QLabel(); self.f_mass.setWordWrap(True); self.f_mass.setObjectName("rohrmass"); f.addRow("", self.f_mass)
        self.f_z = self._zahl(-10, 20, 0.05, " m"); self.f_z.valueChanged.connect(lambda v: self._merke("z", v)); f.addRow("Höhe über Boden", self.f_z)
        self.f_gef = self._zahl(0, 20, 0.5, " %"); self.f_gef.valueChanged.connect(lambda v: werkzeuge.optionen.update(gefaelle=v)); f.addRow("Gefälle Abwasser", self.f_gef)
        self.f_gef.setValue(werkzeuge.optionen["gefaelle"])
        for t, k in (("Nur 45°- und 90°-Bögen", "winkel"), ("Neue Leitungen beschriften", "beschriften")):
            c = QCheckBox(t); c.setChecked(werkzeuge.optionen[k]); c.toggled.connect(lambda v, k=k: werkzeuge.optionen.update({k: v})); l.addWidget(c)
        self.b_fang = QToolButton(); self.b_fang.setObjectName("objektfang"); self.b_fang.setText("Objektfang (F3)"); self.b_fang.setCheckable(True); self.b_fang.setMinimumHeight(30); self.b_fang.setPopupMode(QToolButton.ToolButtonPopupMode.MenuButtonPopup)
        self.b_fang.setSizePolicy(self.b_fang.sizePolicy().Policy.Expanding, self.b_fang.sizePolicy().Policy.Fixed); self.b_fang.setToolTip("Beim Zeichnen an Ecken, Mitten, Kanten … einrasten. Über den Pfeil einzeln wählen. Anschlüsse und Leitungen rasten immer ein.")
        self.b_fang.clicked.connect(lambda an: werkzeuge.fang_setzen(an=an)); m = QMenu(self.b_fang); self.b_fang.setMenu(m); self.fangarten = {}
        for k, n in fangen.ARTEN.items():
            a = m.addAction(n); a.setCheckable(True); a.toggled.connect(lambda v, k=k: werkzeuge.optionen["fang"][k] == v or werkzeuge.fang_setzen(**{k: v})); self.fangarten[k] = a
        l.addWidget(self.b_fang); werkzeuge.fang_hoerer.append(self._fang); self._fang()
        l.addWidget(stil.Kopf("Steigstrang"))
        self.f_pfeil = QComboBox()
        for k, x in kern.pfeile().items():
            self.f_pfeil.addItem(_pfeilbild(k), x["name"], k)
        self.f_pfeil.setIconSize(QSize(30, 30))
        self.f_pfeil.setCurrentIndex(self.f_pfeil.findData(werkzeuge.optionen["pfeil"]))
        self.f_pfeil.currentIndexChanged.connect(lambda _: werkzeuge.optionen.update(pfeil=self.f_pfeil.currentData()))
        l.addWidget(self.f_pfeil)
        r = QGridLayout(); l.addLayout(r)
        for i, (n, text) in enumerate((("strang", "Steigstrang setzen"), ("text", "Beschriftung"), ("mass", "Maßkette"), ("raum", "Raum"), ("schacht", "Schacht setzen …"))):
            b = QPushButton(text); b.setCheckable(True); b.setObjectName("werkzeug_" + n); b.clicked.connect(lambda _=0, n=n: self._los(n)); r.addWidget(b, i // 2, i % 2); self.knoepfe[(n, None)] = b
        b.setToolTip("Leitungen und Nennweiten wählen: Schachtgröße, Steigstränge und Deckendurchbrüche entstehen in einem Schritt")
        l.addStretch(1)
        self._medium(werkzeuge.optionen["medium"])
        return w

    def _fang(self):
        self.b_fang.setChecked(werkzeuge.optionen["fang_an"])
        for k, a in self.fangarten.items():
            a.setChecked(werkzeuge.optionen["fang"][k])

    @staticmethod
    def _zahl(von, bis, schritt, einheit):
        s = QDoubleSpinBox(); s.setRange(von, bis); s.setSingleStep(schritt); s.setDecimals(2); s.setSuffix(einheit); s.setKeyboardTracking(False)
        return s

    def _merke(self, was, v):
        werkzeuge.optionen[was][werkzeuge.optionen["medium"]] = v

    def _dn(self, t):
        if t.strip().isdigit() and 5 <= int(t) <= 1000 and not getattr(self, "_still", False):
            self._merke("dn", int(t))
        self._mass()

    def _rohrart(self, _=0):
        """Andere Rohrart für neue Leitungen: es gibt nur noch deren Nennweiten"""
        if not getattr(self, "_still", False):
            self._merke("rohrart", self.f_rohr.currentData() or "")
            self._weiten()

    def _reihe(self):
        s, g = Sitzung.von(), kern.medien()[werkzeuge.optionen["medium"]]["gewerk"]
        art = self.f_rohr.currentData() or rohrtafel.vorgabe(s, g)
        return next(r for r in kern.rohrarten(g) if r["id"] == art)

    def _weiten(self):
        r, self._still = self._reihe(), True
        self.f_dn.clear(); self.f_dn.addItems([str(x) for x in dict.fromkeys(x["dn"] for x in r["reihe"])]); self.f_dn.setCurrentText(str(werkzeuge.dn_vorgabe(werkzeuge.optionen["medium"])))
        self._still = False
        self._mass()

    def _mass(self):
        """Unter der Nennweite: echtes Maß, oder dass es diese Weite nicht gibt"""
        if getattr(self, "_still", False):
            return
        r, t = self._reihe(), self.f_dn.currentText().strip()
        z = lambda x: f"{x:g}".replace(".", ",")
        x = next((x for x in r["reihe"] if str(x["dn"]) == t), None)
        if x:
            self.f_mass.setText(f"außen {z(x['da'])} mm" + (f", innen {z(x['di'])} mm" if x["di"] else ""))
        elif t.isdigit() and 5 <= int(t) <= 1000:
            self.f_mass.setText(f"DN {t} gibt es als {r['name']} nicht. Gezeichnet wird DN {kern.ruf('rohre', 'dnPassend', r['id'], int(t))}.")
        else:
            self.f_mass.setText("Bitte eine Nennweite als Zahl eingeben, z. B. " + str(r["reihe"][0]["dn"]) + ".")

    def _medium(self, m):
        werkzeuge.optionen["medium"] = m
        self._still = True
        rohrtafel.rohrart_fuellen(self.f_rohr, Sitzung.von(), kern.medien()[m]["gewerk"], werkzeuge.optionen["rohrart"].get(m, ""))
        self._weiten()
        self.f_z.blockSignals(True); self.f_z.setValue(werkzeuge.z_vorgabe(m)); self.f_z.blockSignals(False)

    def _los(self, name, **opt):
        try:
            if start.aktuell() is None:
                raise ValueError("Es ist noch kein TGA-Projekt offen. Rechts „Neues Projekt“ oder „Beispielhaus öffnen“ anklicken.")
            werkzeuge.starten(name, opt)
        except Exception as x:
            for b in self.knoepfe.values():
                b.setChecked(False)
            QMessageBox.information(self, "TGA", str(x))

    def _leitung(self, m):
        self._medium(m)
        self._los("leitung", medium=m)

    # --- Gegenstände
    def _katalog(self):
        w = QWidget(); l = QVBoxLayout(w); l.setContentsMargins(0, 8, 0, 0)
        self.suche = QLineEdit(); self.suche.setPlaceholderText("Suchen, z. B. Waschtisch"); self.suche.setClearButtonEnabled(True); self.suche.textChanged.connect(self._filtern)
        self.gruppe = QComboBox(); self.gruppe.addItem("Alle", "")
        for k, n in kern.ruf("katalog", "KATALOG_GRUPPEN").items():
            self.gruppe.addItem(n, k)
        self.gruppe.currentIndexChanged.connect(self._filtern)
        r = QHBoxLayout(); r.addWidget(self.suche, 2); r.addWidget(self.gruppe, 1); l.addLayout(r)
        self.liste = QListWidget(); self.liste.setViewMode(QListView.ViewMode.IconMode); self.liste.setIconSize(QSize(64, 64)); self.liste.setGridSize(QSize(134, 124)); self.liste.setWordWrap(True); self.liste.setObjectName("katalog")
        self.liste.setResizeMode(QListView.ResizeMode.Adjust); self.liste.setMovement(QListView.Movement.Static)
        oft, self._worte = kern.ruf("katalog", "HAEUFIG"), kern.ruf("katalog", "SUCHWORTE")
        for k, x in sorted(kern.katalog().items(), key=lambda q: oft.index(q[0]) if q[0] in oft else len(oft)):
            if k == "eigenes":  # dafür gibt es den Knopf unter der Liste
                continue
            i = QListWidgetItem(symbolbild(kern.ruf("szene", "zeichenFormen", x.get("zeichen"))), x["name"]); i.setData(Qt.ItemDataRole.UserRole, k); i.setToolTip(x["name"]); i.setTextAlignment(Qt.AlignmentFlag.AlignHCenter | Qt.AlignmentFlag.AlignTop)
            self.liste.addItem(i)
        self.liste.itemClicked.connect(self._kachel_los)
        self.leer = QLabel("Nichts gefunden. Anderes Wort oder „Alle“ versuchen. Was es im Katalog nicht gibt, kannst du unten selbst anlegen."); self.leer.setWordWrap(True); self.leer.setAlignment(Qt.AlignmentFlag.AlignTop); self.leer.hide(); l.addWidget(self.leer, 1)
        l.addWidget(self.liste, 1)
        b = QPushButton("Eigenes Bauteil anlegen …"); b.setObjectName("bauteil_neu"); b.setToolTip("Gerät mit eigenen Maßen und Anschlüssen, z. B. Enthärtungsanlage oder Frischwasserstation"); b.clicked.connect(self._bauteil_neu); l.addWidget(b)
        self._typstand = None; self._typen_zeigen()
        return w

    def _katalog_platz(self):
        """Steht der Chat darunter, bleibt vom Katalog sonst nur eine Reihe: beim Öffnen des Reiters Platz für zwei schaffen"""
        fehlt = 230 - self.liste.height()
        if self.liste.isVisible() and fehlt > 0 and not self.isFloating():
            Gui.getMainWindow().resizeDocks([self], [self.height() + fehlt], Qt.Orientation.Vertical)

    def _bauteil_neu(self):
        try:
            eigenschaften.anlegen(self)
        except ValueError as x:
            QMessageBox.information(self, "TGA", str(x))

    def _typen_zeigen(self):
        """Eigene Typen stehen als Kacheln vorn im Katalog"""
        l = [t for t, _ in eigenschaften.eigene_typen(Sitzung.von())]
        if l == self._typstand:
            return
        self._typstand = l
        for i in reversed(range(self.liste.count())):
            if self.liste.item(i).data(Qt.ItemDataRole.UserRole + 1):
                self.liste.takeItem(i)
        for n, t in enumerate(l):
            f = kern.ruf("eigenschaften", "typVorlage", t)
            i = QListWidgetItem(eigenschaften.bild(f), t["name"]); i.setData(Qt.ItemDataRole.UserRole, t["art"]); i.setData(Qt.ItemDataRole.UserRole + 1, t["name"]); i.setTextAlignment(Qt.AlignmentFlag.AlignHCenter | Qt.AlignmentFlag.AlignTop)
            i.setToolTip(f"Eigener Typ: {kern.ruf('bauteile', 'bauteilText', {**f, 'typ': 'gegenstand'})}"); self.liste.insertItem(n, i)
        self._filtern()

    def _kachel_los(self, i):
        name = i.data(Qt.ItemDataRole.UserRole + 1)
        if not name:
            return self._los("gegenstand", art=i.data(Qt.ItemDataRole.UserRole))
        s = Sitzung.von()
        if not s:
            return self._los("gegenstand")
        self._los("gegenstand", typ=eigenschaften.ins_projekt(s, next(t for t in self._typstand if t["name"] == name))["id"])

    def _kachel(self, werkzeug):
        """Markiert, was gerade an der Maus hängt"""
        if not werkzeug:
            return self.liste.clearSelection()
        eigen = werkzeug.e.get("typName") if werkzeug.e.get("bauteil") else None
        for i in range(self.liste.count()):
            x = self.liste.item(i)
            if x.data(Qt.ItemDataRole.UserRole + 1) == eigen and (eigen or x.data(Qt.ItemDataRole.UserRole) == werkzeug.opt["art"]):
                self.liste.setCurrentItem(x)
                return

    def _filtern(self, *_):
        t, g, n = self.suche.text().strip().lower(), self.gruppe.currentData(), 0
        for i in range(self.liste.count()):
            x = self.liste.item(i); k = kern.katalog()[x.data(Qt.ItemDataRole.UserRole)]
            eigen = x.data(Qt.ItemDataRole.UserRole + 1); worte = f"{x.text()} {'' if eigen else self._worte.get(k['art'], '')} {k['name'] if eigen else ''}".lower()
            weg = bool((t and not all(y in worte for y in t.split())) or (g and k["gruppe"] != g and not (g == "eigene" and eigen))); x.setHidden(weg); n += not weg
        self.leer.setVisible(not n); self.liste.setVisible(bool(n))

    # --- Layer
    def _layer(self):
        w = QWidget(); l = QVBoxLayout(w); l.setContentsMargins(0, 6, 4, 4)
        self.t_layer = QTableWidget(0, 4); self.t_layer.setHorizontalHeaderLabels(["Layer", "Farbe", "mm", "Druck"]); self.t_layer.verticalHeader().hide(); self.t_layer.setObjectName("layer"); self.t_layer.setMinimumHeight(260); self.t_layer.setSelectionBehavior(QTableWidget.SelectionBehavior.SelectRows); self.t_layer.setSelectionMode(QTableWidget.SelectionMode.SingleSelection)
        self.t_layer.horizontalHeader().setSectionResizeMode(0, QHeaderView.ResizeMode.Stretch)
        for i, b in ((1, 50), (2, 50), (3, 50)):
            self.t_layer.setColumnWidth(i, b)
        self.t_layer.itemChanged.connect(self._layer_geaendert); self.t_layer.cellClicked.connect(self._layer_farbe)
        l.addWidget(QLabel("Oben in der Liste liegt vorn und verdeckt, was weiter unten steht. Haken = sichtbar, Farbe anklicken zum Ändern, Linienstärke in mm auf dem Plan.")); l.itemAt(0).widget().setWordWrap(True)
        l.addWidget(self.t_layer)
        self.l_reihe = QLabel(); self.l_reihe.setWordWrap(True); self.l_reihe.setObjectName("reihe"); l.addWidget(self.l_reihe)
        r = QGridLayout(); l.addLayout(r); self.b_reihe = {}
        for i, (k, t, tip) in enumerate((("ganz_vor", "Ganz nach vorne", "Dieser Layer verdeckt alles andere"), ("vor", "Weiter vor", "Eine Lage nach vorn"), ("ganz_zurueck", "Ganz nach hinten", "Alles andere verdeckt diesen Layer"), ("zurueck", "Weiter hinten", "Eine Lage nach hinten"))):
            b = QPushButton(t); b.setToolTip(tip); b.setObjectName("reihe_" + k); b.clicked.connect(lambda _=False, k=k: self._layer_schieben(k)); r.addWidget(b, i // 2, i % 2); self.b_reihe[k] = b
        b = QPushButton("Übliche Reihenfolge für diesen Layer"); b.setObjectName("reihe_standard"); b.clicked.connect(lambda: self._layer_schieben("standard")); r.addWidget(b, 2, 0, 1, 2); self.b_reihe["standard"] = b
        self.t_layer.itemSelectionChanged.connect(self._reihe_zeigen); self._layer_wahl = None
        l.addWidget(stil.Kopf("Leitungen oder Räume einfärben"))
        self.f_farbe = QComboBox(); self.f_farbe.setObjectName("einfaerben")
        for k, n in kern.ruf("faerbung", "NACH").items():
            self.f_farbe.addItem(n, k)
        self.f_farbe.currentIndexChanged.connect(self._einfaerben); l.addWidget(self.f_farbe)
        self.legende = QLabel(); self.legende.setWordWrap(True); self.legende.setObjectName("legende"); l.addWidget(self.legende)
        return w

    def _farbe_zeigen(self, s):
        self.f_farbe.setCurrentIndex(max(0, self.f_farbe.findData(getattr(s, "faerben", ""))))
        self.legende.setText(hilfen.legende_html(s))

    def _einfaerben(self, *_):
        s = Sitzung.von()
        if s and not getattr(self, "_fuellt", False):
            hilfen.einfaerben(s, self.f_farbe.currentData())
            self.legende.setText(hilfen.legende_html(s))

    def _layer_geaendert(self, i):
        s = Sitzung.von()
        if not s or getattr(self, "_fuellt", False):
            return
        k = self._layer_id(i.row())
        neu = {}
        if i.column() == 0:
            neu = {"sichtbar": i.checkState() == Qt.CheckState.Checked}
        elif i.column() == 3:
            neu = {"drucken": i.checkState() == Qt.CheckState.Checked}
        elif i.column() == 2:
            try:
                neu = {"staerke": min(2.0, max(0.05, float(i.text().replace(",", "."))))}
            except ValueError:
                return self.auffrischen()
        self._setze_layer(s, k, neu)

    def _layer_id(self, zeile):
        return self.t_layer.item(zeile, 0).data(Qt.ItemDataRole.UserRole)

    def layer_waehlen(self, k):
        """Zeile des Layers markieren, z. B. für das in der Zeichnung angeklickte Teil."""
        for i in range(self.t_layer.rowCount()):
            if self._layer_id(i) == k:
                self.t_layer.selectRow(i)

    def _reihe_zeigen(self):
        s = Sitzung.von()
        if getattr(self, "_fuellt", False):
            return
        z = self.t_layer.selectionModel().selectedRows()
        k = self._layer_wahl = self._layer_id(z[0].row()) if s and z else None
        l = next((x for x in s.projekt["layer"] if x["id"] == k), None) if k else None
        for n, b in self.b_reihe.items():
            b.setEnabled(bool(l) and k != "plan" and (n != "standard" or l.get("reihe") is not None))
        if not l:
            return self.l_reihe.setText("Layer in der Liste oder ein Teil in der Zeichnung anklicken, dann nach vorn oder hinten legen.")
        if k == "plan":
            return self.l_reihe.setText("Der hinterlegte Grundriss liegt immer ganz hinten.")
        n = kern.ruf("reihenfolge", "nachbarn", s.projekt, k)
        name, liste = lambda t: t.replace("_", " "), lambda x: ", ".join(name(t) for t in x[:3]) + (f" und {len(x) - 3} weiteren" if len(x) > 3 else "")
        self.l_reihe.setText(stil.fett(name(l['name'])) + " liegt " + (" und ".join(x for x in (n["ueber"] and "über " + liste(n["ueber"]), n["unter"] and "unter " + liste(n["unter"])) if x) or "auf einer Höhe mit den anderen Layern") + ".")

    def _layer_schieben(self, wohin):
        s = Sitzung.von()
        if s and self._layer_wahl:
            s.kern_aendern("Layer nach vorn oder hinten", "reihenfolge", "layerSchieben", self._layer_wahl, wohin)
            self._reihe_zeigen()

    def _setze_layer(self, s, k, neu):
        def f(p):
            next(l for l in p["layer"] if l["id"] == k).update(neu)
        s.aendern("Layer ändern", f)

    def _layer_farbe(self, zeile, spalte):
        s = Sitzung.von()
        if s and spalte == 1:
            l = next(x for x in s.projekt["layer"] if x["id"] == self._layer_id(zeile))
            f = QColorDialog.getColor(QColor(l["farbe"]), self, "Farbe für " + l["name"])
            if f.isValid():
                self._setze_layer(s, l["id"], {"farbe": f.name()})

    # --- Geschosse
    def _geschosse(self):
        w = QWidget(); l = QVBoxLayout(w); l.setContentsMargins(0, 8, 0, 0)
        self.t_g = QTableWidget(0, 3); self.t_g.setHorizontalHeaderLabels(["Geschoss", "Boden (m)", "Höhe (m)"]); self.t_g.verticalHeader().hide(); self.t_g.setSelectionBehavior(QTableWidget.SelectionBehavior.SelectRows); self.t_g.setObjectName("geschosse")
        self.t_g.horizontalHeader().setSectionResizeMode(0, QHeaderView.ResizeMode.Stretch)
        self.t_g.cellClicked.connect(self._g_wahl); self.t_g.itemChanged.connect(self._g_geaendert)
        l.addWidget(QLabel("Anklicken zeigt das Geschoss, Doppelklick ändert den Wert.")); l.addWidget(self.t_g)
        r = QHBoxLayout(); l.addLayout(r)
        for t, f in (("Darüber anlegen", lambda: self._g_neu(1)), ("Darunter anlegen", lambda: self._g_neu(-1)), ("Löschen", self._g_weg)):
            b = QPushButton(t); b.clicked.connect(f); r.addWidget(b)
        b = QPushButton("Planung in andere Geschosse übertragen …"); b.clicked.connect(lambda: Gui.runCommand("TGA_Uebertragen")); l.addWidget(b)
        return w

    def _reihen(self, s):
        return sorted(s.projekt["geschosse"], key=lambda g: -g["z"])

    def _g_wahl(self, zeile, _):
        s = Sitzung.von()
        if s:
            from . import bruecke
            bruecke._geschoss(self._reihen(s)[zeile]["id"])

    def _g_geaendert(self, i):
        s = Sitzung.von()
        if not s or getattr(self, "_fuellt", False):
            return
        gid, feld = self._reihen(s)[i.row()]["id"], ("name", "z", "hoehe")[i.column()]
        try:
            v = i.text().strip() if feld == "name" else float(i.text().replace(",", "."))
            if feld == "hoehe" and not 1 <= v <= 30 or feld == "name" and not v:
                raise ValueError
        except ValueError:
            return self.auffrischen()
        def f(p):
            next(g for g in p["geschosse"] if g["id"] == gid)[feld] = v
        s.aendern("Geschoss ändern", f)

    def _g_neu(self, wohin):
        s = Sitzung.von()
        if not s:
            return self._los("")
        l = sorted(s.projekt["geschosse"], key=lambda g: g["z"])
        g = l[-1] if wohin > 0 else l[0]
        name, ok = QInputDialog.getText(self, "Neues Geschoss", "Name:", QLineEdit.EchoMode.Normal, "Obergeschoss" if wohin > 0 else "Kellergeschoss")
        if not ok or not name.strip():
            return
        mit = any(e["geschoss"] == g["id"] and e["typ"] in ("wand", "oeffnung", "raum") for e in s.projekt["elemente"]) and QMessageBox.question(self, "Neues Geschoss", f"Wände, Fenster und Türen aus „{g['name']}“ übernehmen?") == QMessageBox.StandardButton.Yes
        h = g["hoehe"] if wohin > 0 else 2.5
        felder = {"id": kern.ruf("modell", "neueId", "g"), "name": name.strip(), "kurz": "".join(w[0] for w in name.split("geschoss")[0].split())[:2].upper() + "G" if "geschoss" in name else name.strip()[:3].upper(), "z": round(g["z"] + h if wohin > 0 else g["z"] - h, 3), "hoehe": h}
        def f(p):
            p["geschosse"].append(felder)
            if mit:
                bau = [e for e in p["elemente"] if e["geschoss"] == g["id"] and e["typ"] in ("wand", "oeffnung", "raum")]
                p["elemente"] = kern.aendern(p, "bearbeiten", "kopieren", bau, 0, 0, felder["id"])[0]["elemente"]
        s.aendern("Geschoss anlegen", f)
        from . import bruecke
        bruecke._geschoss(felder["id"])

    def _g_weg(self):
        s = Sitzung.von()
        if not s:
            return
        g = next(g for g in s.projekt["geschosse"] if g["id"] == s.geschoss)
        n = sum(e["geschoss"] == g["id"] for e in s.projekt["elemente"])
        if len(s.projekt["geschosse"]) < 2:
            return QMessageBox.information(self, "TGA", "Das letzte Geschoss kann nicht gelöscht werden.") and None
        if QMessageBox.question(self, "Geschoss löschen", f"„{g['name']}“ mit {n} Elementen löschen? Rückgängig ist möglich.") == QMessageBox.StandardButton.Yes:
            s.kern_aendern("Geschoss löschen", "bearbeiten", "geschossLoeschen", g["id"])
            ansicht.geschoss_zeigen(s)

    # --- Anzeige nachführen
    def auffrischen(self, *_):
        s = Sitzung.von()
        self._fuellt = True
        try:
            if s:
                self.massstab.clear()
                for m in sorted({*kern.ruf("stile", "MASSSTAEBE"), s.projekt["massstab"]}):
                    self.massstab.addItem(f"1:{m:g}", m)
                self.massstab.setCurrentIndex(self.massstab.findData(s.projekt["massstab"]))
            nach = {l["id"]: l for l in s.projekt["layer"]} if s else {}
            layer = [nach[k] for k in kern.ruf("reihenfolge", "layerListe", s.projekt)] if s else []
            self.t_layer.setRowCount(len(layer))
            for i, l in enumerate(layer):
                a = QTableWidgetItem(l["name"].replace("_", " ")); a.setData(Qt.ItemDataRole.UserRole, l["id"]); a.setFlags(Qt.ItemFlag.ItemIsEnabled | Qt.ItemFlag.ItemIsSelectable | Qt.ItemFlag.ItemIsUserCheckable); a.setCheckState(Qt.CheckState.Checked if l.get("sichtbar", True) else Qt.CheckState.Unchecked)
                b = QTableWidgetItem(farbfeld(l["farbe"], l["linie"]), ""); b.setFlags(Qt.ItemFlag.ItemIsEnabled | Qt.ItemFlag.ItemIsSelectable)
                c = QTableWidgetItem(str(l["staerke"]).replace(".", ","))
                d = QTableWidgetItem(); d.setFlags(Qt.ItemFlag.ItemIsEnabled | Qt.ItemFlag.ItemIsSelectable | Qt.ItemFlag.ItemIsUserCheckable); d.setCheckState(Qt.CheckState.Checked if l.get("drucken", True) else Qt.CheckState.Unchecked)
                for j, x in enumerate((a, b, c, d)):
                    self.t_layer.setItem(i, j, x)
            self._farbe_zeigen(s)
            self._kopf_fuellen(s)
            g = self._reihen(s) if s else []
            self.t_g.setRowCount(len(g))
            for i, x in enumerate(g):
                for j, t in enumerate((x["name"], f"{x['z']:.2f}".replace(".", ","), f"{x['hoehe']:.2f}".replace(".", ","))):
                    k = QTableWidgetItem(t); f = k.font(); f.setBold(x["id"] == s.geschoss); f.setPixelSize(int(stil.werte()["fett" if f.bold() else "klein"][:-2])); k.setFont(f); self.t_g.setItem(i, j, k)
            self.t_layer.clearSelection(); self.layer_waehlen(self._layer_wahl)
        finally:
            self._fuellt = False
        self._reihe_zeigen(); self._typen_zeigen()
        self.rohre.auffrischen()
        if s and self.rohre._stand != getattr(self, "_rohrstand", None):  # andere Vorgabe oder anderes Projekt
            self._rohrstand = self.rohre._stand
            self._medium(werkzeuge.optionen["medium"])
        if not s or self.start.isVisibleTo(self):
            self._vom_werkzeug(None, "")


def _layerfarbe(k):
    return next(x["farbe"] for x in kern.ruf("modell", "STANDARD_LAYER") if x["id"] == k)


def _pfeilbild(pfeil):
    e = {"id": "x", "typ": "strang", "layer": "sw", "geschoss": "", "medium": "sw", "dn": 100, "pfeil": pfeil, "p": [0, 0]}
    t = kern.ruf("szene", "einzelTeile", {"massstab": 50, "layer": kern.ruf("modell", "STANDARD_LAYER"), "elemente": []}, e)
    return symbolbild([{"p": x["p"], "zu": x.get("zu"), "voll": x.get("fuell") == "layer"} for x in t], 30, stil.lesbar(_layerfarbe("sw")).name())


def strang_dialog(s, e):
    """Fragt Nummer und Verlauf durch die Geschosse ab: (Nummer, Pfeil, [{geschoss, pfeil}]) oder None."""
    d = stil.Dialog(Gui.getMainWindow()); d.setWindowTitle("Steigstrang " + kern.medien()[e["medium"]]["name"]); l = QVBoxLayout(d)
    f = QFormLayout(); l.addLayout(f)
    nr = QLineEdit(e["strang"]); f.addRow("Nummer", nr)
    vor = {}
    def vorschlagen(pfeil):
        vor.clear(); vor.update({x["geschoss"]: x["pfeil"] for x in kern.ruf("bearbeiten", "strangVorschlaege", s.projekt, {**e, "pfeil": pfeil})})
    vorschlagen(e["pfeil"])
    felder, art = {}, lambda gid, p: gid in vor
    for g in sorted(s.projekt["geschosse"], key=lambda g: -g["z"]):
        c = QComboBox(); c.setIconSize(QSize(30, 30))
        if g["id"] != s.geschoss:
            c.addItem("hier nicht", "")
        for k, x in kern.pfeile().items():
            c.addItem(_pfeilbild(k), x["name"], k)
        felder[g["id"]] = c
        f.addRow(("▶ " if g["id"] == s.geschoss else "") + g["name"], c)
    mitte, reihe = felder[s.geschoss], [g["id"] for g in sorted(s.projekt["geschosse"], key=lambda g: g["z"])]
    def setzen(*_):
        p = mitte.currentData(); vorschlagen(p); x, i = kern.pfeile()[p], reihe.index(s.geschoss)
        for j, gid in enumerate(reihe):
            if gid != s.geschoss:  # nur dorthin weiterführen, wohin der Pfeil zeigt
                felder[gid].setCurrentIndex(felder[gid].findData(vor.get(gid, "") if (x["oben"] if j > i else x["unten"]) else ""))
    mitte.setCurrentIndex(mitte.findData(e["pfeil"])); setzen(); mitte.currentIndexChanged.connect(setzen)
    k = QDialogButtonBox(QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel); k.button(QDialogButtonBox.StandardButton.Ok).setText("Setzen"); k.button(QDialogButtonBox.StandardButton.Cancel).setText("Abbrechen")
    k.accepted.connect(d.accept); k.rejected.connect(d.reject); l.addWidget(k)
    if d.exec() != QDialog.DialogCode.Accepted:
        return None
    return nr.text().strip() or e["strang"], mitte.currentData(), [{"geschoss": g, "pfeil": c.currentData()} for g, c in felder.items() if g != s.geschoss and c.currentData()]


def zeigen(an=True):
    global _tafel
    eigenschaften.zeigen(an)
    if _tafel is None:
        if not an:
            return
        _tafel = Tafel(Gui.getMainWindow())
        Gui.getMainWindow().addDockWidget(Qt.DockWidgetArea.RightDockWidgetArea, _tafel)
        _aufgaben_andocken()
    _tafel.setVisible(an)
    if an:
        verbinden()


class LeereHuelle(QObject):
    """FreeCAD zeigt die Hülle für schwebende Fenster immer wieder an, auch wenn nichts darin ist. Leer wird sie weggeschnitten."""
    def eventFilter(self, w, e):
        if e.type() in (QEvent.Type.Show, QEvent.Type.Resize, QEvent.Type.LayoutRequest):
            self.pruefen(w)
        return False

    @staticmethod
    def pruefen(w):
        w.clearMask() if w.findChild(QDockWidget) else w.setMask(QRegion(0, 0, 1, 1))


def einfaerbung_zeigen(s):
    """Auswahl und Legende nachführen, wenn ein Fenster eingefärbt hat."""
    if _tafel is not None:
        _tafel.f_farbe.blockSignals(True)
        _tafel._farbe_zeigen(s)
        _tafel.f_farbe.blockSignals(False)


def _aufgaben_andocken():
    """FreeCAD legt sein Aufgaben-Fenster sonst über die Zeichnung, sobald etwas ausgewählt ist: links neben den Projektbaum damit."""
    mw = Gui.getMainWindow()
    if not mw.isVisible():  # beim Start direkt in TGA gibt es die Hüllen von FreeCAD noch nicht
        return QTimer.singleShot(200, _aufgaben_andocken)
    aufgaben, baum = mw.findChild(QDockWidget, "Tasks"), mw.findChild(QDockWidget, "Model")
    if aufgaben and baum and mw.dockWidgetArea(aufgaben) == Qt.DockWidgetArea.NoDockWidgetArea:
        mw.addDockWidget(Qt.DockWidgetArea.LeftDockWidgetArea, aufgaben)
        mw.tabifyDockWidget(baum, aufgaben)
        baum.raise_()
    leer = mw.findChild(QTabWidget, "OverlayRight")  # die leere Hülle läge sonst unsichtbar über dem Plan und finge Klicks ab
    if leer:
        leer.installEventFilter(LeereHuelle(leer))
        LeereHuelle.pruefen(leer)


def auswahl():
    """Im Plan wurde etwas an- oder abgewählt"""
    eigenschaften.auswahl()
    if _tafel and _tafel.isVisible():
        _tafel.rohre.auswahl()
        g = [o for o in Gui.Selection.getSelection() if getattr(o, "TgaArt", "") == "element"]
        if g:
            _tafel.layer_waehlen(json.loads(g[-1].Daten).get("layer"))


def verbinden():
    """Tafel an das offene Projekt hängen, damit Layer und Geschosse immer stimmen."""
    s = Sitzung.von()
    if _tafel:
        if s and _tafel.auffrischen not in s.hoerer:
            s.hoerer.append(_tafel.auffrischen)
        _tafel.auffrischen()
