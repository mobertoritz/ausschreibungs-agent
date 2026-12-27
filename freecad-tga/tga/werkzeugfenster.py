"""Fenster „TGA Werkzeuge“: alle Knöpfe der TGA-Leisten mit Text, nach Gruppen. Lässt sich andocken oder frei hinschieben.

Die Gruppen kommen aus InitGui.py und heißen wie die Leisten. Zurück zu den Leisten: Knopf unten im Fenster, das Kreuz
oder Menü „TGA“ → „Werkzeuge als Fenster“. Die Wahl wird gemerkt.
"""
import FreeCAD as App
import FreeCADGui as Gui
from PySide6.QtCore import QRect, QSize, Qt, QTimer
from PySide6.QtGui import QColor, QGuiApplication, QKeySequence, QPainter
from PySide6.QtWidgets import QDockWidget, QGridLayout, QPushButton, QScrollArea, QToolBar, QToolButton, QVBoxLayout, QWidget

from . import stil

gruppen = []  # [(Name, [Befehle])], gefüllt in InitGui.py
_fenster = None
SPALTE = 270  # so breit muss ein Knopf für Name und Tasten sein


def _einstellung():
    return App.ParamGet("User parameter:BaseApp/Preferences/Mod/TGA")


def an():
    return _einstellung().GetBool("WerkzeugeFenster", True)


def tasten(aktion):
    """Tastenkombination, wie sie auf einer deutschen Tastatur steht"""
    t = aktion.shortcut().toString(QKeySequence.SequenceFormat.PortableText)
    for a, b in (("Ctrl", "Strg"), ("Shift", "Umschalt"), ("PgUp", "Bild auf"), ("PgDown", "Bild ab")):
        t = t.replace(a, b)
    return t


class Knopf(QToolButton):
    """Symbol und Name links, Tastenkombination klein rechts"""
    def __init__(self, befehl):
        super().__init__()
        self.setObjectName("wz_" + befehl); self.setDefaultAction(Gui.Command.get(befehl).getAction()[0])
        self.setToolButtonStyle(Qt.ToolButtonStyle.ToolButtonTextBesideIcon); self.setIconSize(QSize(18, 18)); self.setMinimumHeight(28)
        self.setSizePolicy(self.sizePolicy().Policy.Ignored, self.sizePolicy().Policy.Fixed); self.setFocusPolicy(Qt.FocusPolicy.NoFocus)  # Tasten gehören weiter der Zeichnung

    def paintEvent(self, e):
        super().paintEvent(e)
        t = tasten(self.defaultAction())
        if t:
            m = QPainter(self); s = self.font(); s.setPixelSize(11); m.setFont(s); m.setPen(QColor(stil.farbe("text2")))
            m.drawText(self.rect().adjusted(0, 0, -8, 0), Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter, t); m.end()


class Ueberschrift(stil.Kopf):
    """Klick klappt die Gruppe zu oder auf, das wird gemerkt."""
    def __init__(self, name, gruppe):
        super().__init__(name)
        self.name, self.gruppe = name, gruppe
        self.setCursor(Qt.CursorShape.PointingHandCursor); self.setToolTip("Klicken: Gruppe auf- oder zuklappen"); self.zeigen(name not in zugeklappt())

    def zeigen(self, offen):
        self.setText(("▾ " if offen else "▸ ") + self.name); self.gruppe.setVisible(offen)

    def mouseReleaseEvent(self, e):  # nicht beim Drücken: ein zweiter schneller Klick käme sonst als Doppelklick und ginge verloren
        z = zugeklappt(); z ^= {self.name}
        _einstellung().SetString("WerkzeugeZu", ",".join(sorted(z))); self.zeigen(self.name not in z)


def zugeklappt():
    return set(filter(None, _einstellung().GetString("WerkzeugeZu").split(",")))


class Gruppe(QWidget):
    """Knöpfe nebeneinander, so viele Spalten, wie in die Breite passen."""
    def __init__(self, namen):
        super().__init__()
        self.g, self.spalten, self.k = QGridLayout(self), 0, []
        self.g.setContentsMargins(0, 0, 0, 0); self.g.setSpacing(4)
        for n in namen:
            self.k.append(Knopf(n))
        self.ordnen(300)

    def ordnen(self, breite):
        n = max(1, breite // SPALTE)
        if n == self.spalten:
            return
        for i in range(self.spalten):
            self.g.setColumnStretch(i, 0)
        self.spalten = n
        for i, b in enumerate(self.k):
            self.g.addWidget(b, i // n, i % n)
        for i in range(n):
            self.g.setColumnStretch(i, 1)

    def resizeEvent(self, e):
        self.ordnen(e.size().width())


class Werkzeuge(QDockWidget):
    def __init__(self, fenster):
        super().__init__("TGA Werkzeuge", fenster)
        self.setObjectName("TGA_Werkzeuge")
        w = QWidget(); w.setObjectName("tga"); stil.anziehen(w)
        l = QVBoxLayout(w); l.setContentsMargins(8, 4, 4, 8); l.setSpacing(6)
        innen = QWidget(); s = QVBoxLayout(innen); s.setContentsMargins(0, 0, 6, 0); s.setSpacing(4)
        for name, befehle in gruppen:
            g = Gruppe(befehle); s.addWidget(Ueberschrift(name, g)); s.addWidget(g)
        s.addStretch(1)
        r = QScrollArea(); r.setWidgetResizable(True); r.setFrameShape(r.Shape.NoFrame); r.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff); r.setWidget(innen); l.addWidget(r, 1)
        k = QPushButton("Wieder als Leiste oben"); k.setObjectName("als_leiste"); k.setToolTip("Zurück zum Fenster: Menü „TGA“ → „Werkzeuge als Fenster“"); k.setFocusPolicy(Qt.FocusPolicy.NoFocus)
        k.clicked.connect(lambda: umschalten(False)); l.addWidget(k)
        self.setWidget(w); self.setMinimumWidth(320)

    def closeEvent(self, e):
        super().closeEvent(e)
        # mit dem Kreuz geschlossen: die Knöpfe dürfen nicht verschwinden. Schließt sich ganz FreeCAD, kommt es dazu nicht mehr.
        QTimer.singleShot(300, lambda: Gui.getMainWindow().isVisible() and umschalten(False))

    def _lage_merken(self):
        if self.isVisible():
            _einstellung().SetString("WerkzeugeLage", ",".join(map(str, self.geometry().getRect())) if self.isFloating() else "")

    def moveEvent(self, e):
        super().moveEvent(e); self._lage_merken()

    def resizeEvent(self, e):
        super().resizeEvent(e); self._lage_merken()

    def wie_zuletzt(self):
        """Lag es zuletzt frei, wieder dorthin, wenn dieser Bildschirm noch da ist"""
        l = _einstellung().GetString("WerkzeugeLage")
        r = QRect(*map(int, l.split(","))) if l else None
        if r and QGuiApplication.screenAt(r.topLeft()):
            self.setFloating(True); self.setGeometry(r)


def _leisten(sichtbar):
    namen = {"TGA " + n for n, _ in gruppen}
    for t in Gui.getMainWindow().findChildren(QToolBar):
        if t.objectName() in namen:
            t.setVisible(sichtbar)


def umschalten(fenster):
    _einstellung().SetBool("WerkzeugeFenster", fenster)
    zeigen()


def zeigen():
    """Fenster oder Leisten, so wie zuletzt gewählt. Aufgerufen beim Wechsel in den Bereich „TGA“."""
    global _fenster
    mw = Gui.getMainWindow()
    if an():
        if _fenster is None:
            _fenster = Werkzeuge(mw)
            mw.addDockWidget(Qt.DockWidgetArea.LeftDockWidgetArea, _fenster)
            baum = mw.findChild(QDockWidget, "Model")
            if baum and mw.dockWidgetArea(baum) == Qt.DockWidgetArea.LeftDockWidgetArea:
                mw.tabifyDockWidget(baum, _fenster)
            _fenster.wie_zuletzt()
        _fenster.show()
    elif _fenster:
        _fenster.hide()
    _leisten(not an())
    _nachziehen()


def _nachziehen(versuche=50):
    """FreeCAD stellt Leisten und Fenster nach dem Wechsel selbst noch einmal ein, beim Start erst mit dem fertigen Hauptfenster. Danach gilt die eigene Wahl."""
    if not Gui.getMainWindow().isVisible():
        return versuche and QTimer.singleShot(200, lambda: _nachziehen(versuche - 1))

    def los():
        if Gui.activeWorkbench().name() == "TGA":
            _leisten(not an())
            if an() and _fenster:
                _fenster.raise_()
    QTimer.singleShot(0, los); QTimer.singleShot(400, los)


def verlassen():
    """Anderer Arbeitsbereich: Fenster zu, Leisten für FreeCADs eigene Verwaltung wieder an."""
    if _fenster:
        _fenster.hide()
