"""Aussehen der Tafel, der Dialoge und der Zeichenhilfen in FreeCAD.

Farben, Schrift und Maße stehen in seiten/werte.css, dieselbe Datei benutzen die Fenster. Hier wird daraus das Stylesheet
für Qt. Angefasst werden nur Bedienteile des Aufsatzes, FreeCAD selbst bleibt, wie es ist. Hell oder dunkel folgt FreeCAD.
"""
import os
import re

import FreeCAD as App
import FreeCADGui as Gui
from PySide6 import QtWidgets
from PySide6.QtCore import QPointF, Qt
from PySide6.QtGui import QColor, QFont, QFontDatabase, QFontMetrics, QIcon, QPainter, QPen
from PySide6.QtWidgets import QApplication, QDialog, QDockWidget, QLabel

from . import ORDNER

SEITEN = os.path.join(ORDNER, "seiten")
_werte, _geladen = {}, []


def dunkel():
    """Ist FreeCAD gerade dunkel eingestellt?"""
    m = App.ParamGet("User parameter:BaseApp/Preferences/MainWindow")
    name = (m.GetString("Theme") + " " + m.GetString("StyleSheet")).lower()
    if "dark" in name or "dunkel" in name:
        return True
    if "light" in name or "classic" in name:
        return False
    return QApplication.instance() is not None and QApplication.palette().window().color().lightness() < 110


def werte(nacht=None):
    """{Name: Wert} aus seiten/werte.css"""
    if not _werte:
        with open(os.path.join(SEITEN, "werte.css"), encoding="utf-8") as f:
            hell, nachts = f.read().split('[data-thema="dunkel"]')
        lesen = lambda t: {n: w.strip().strip('"') for n, w in re.findall(r"^\s*--([\w-]+):\s*([^;]+);", t, re.M)}
        _werte[False] = lesen(hell); _werte[True] = {**_werte[False], **lesen(nachts)}
    return _werte[dunkel() if nacht is None else nacht]


def farbe(name):
    return werte()[name]


def lesbar(farbe):
    """Layerfarbe für einen Strich in Tafel und Dialogen: auf dunklem Grund so weit aufgehellt, dass man sie erkennt."""
    f = QColor(farbe)
    if dunkel():
        h, s, l, _ = f.getHslF()
        f = QColor.fromHslF(max(h, 0), s, max(l, 0.62))
    return f


def bild(name):
    """Pfad eines Symbols, passend zu hell oder dunkel"""
    return os.path.join(ORDNER, "bilder", *(["dunkel"] if dunkel() else []), *(name + ".svg").split("/"))


def _schrift():
    if not _geladen:
        _geladen.append(1)
        ordner = os.path.join(SEITEN, "schrift")
        for d in sorted(os.listdir(ordner)):
            if d.endswith(".ttf"):
                QFontDatabase.addApplicationFont(os.path.join(ordner, d))


VORLAGE = """
* { font-family: "$schrift"; font-size: $klein; font-weight: 500; color: $text; }
QDialog, QMessageBox, QInputDialog, QWidget#tga, QScrollArea, QScrollArea > QWidget > QWidget, QTabWidget > QStackedWidget > QWidget { background: $weiss; border: none; }
QLabel, QCheckBox, QRadioButton { background: transparent; border: none; padding: 0; }
QLabel:disabled, QCheckBox:disabled { color: $text2; }
QLabel#leise { color: $text2; }
QLabel#hinweis { background: $flaeche2; border-top: 1px solid $linie; border-bottom: 1px solid $linie; padding: 6px 8px; }
QLabel[art="meldung"] { background: $gelb-hell; color: $text; border: 1px solid $gelb; padding: 6px 8px; }
QLabel[art="fehler"] { background: $rot-hell; color: $rot; border: 1px solid $rot; padding: 6px 8px; }
QLabel[art="gut"] { background: $gruen-hell; color: $gruen; border: 1px solid $gruen; padding: 6px 8px; }
QFrame#schriftfeld { background: $weiss; border: 1px solid $text; }
QFrame#schriftfeld QLabel#feld { color: $text2; font-size: 11px; }
QFrame#schriftfeld QLabel#wert { font-size: $groesse; font-weight: 600; }
QFrame#schriftfeld QFrame#strich { background: $text; border: none; }
QFrame#schriftfeld QComboBox { border: none; font-size: $groesse; font-weight: 600; padding: 0; min-height: 20px; }

QPushButton, QToolButton { background: $weiss; color: $text; border: 1px solid $rand; border-radius: $radius; padding: 3px 9px; min-height: 18px; }
QPushButton:hover, QToolButton:hover { background: $flaeche2; border-color: $text; }
QPushButton:pressed, QToolButton:pressed { background: $marker-hell; }
QPushButton:checked, QToolButton:checked { background: $marker; color: $marker-text; border-color: $text; }
QPushButton:default, QPushButton#haupt { background: $haupt; color: $haupt-text; border-color: $haupt; font-size: $fett; font-weight: 600; }
QPushButton:default:hover, QPushButton#haupt:hover { background: $text2; border-color: $text2; }
QPushButton:disabled, QToolButton:disabled, QPushButton:default:disabled { background: $weiss; color: $text2; border: 1px dashed $linie; }
QPushButton:focus, QToolButton:focus { border: 2px solid $text; padding: 2px 8px; }
QToolButton { text-align: left; }
QToolButton#objektfang:checked { background: $marker-hell; color: $text; }
QToolButton::menu-button { border: none; border-left: 1px solid $rand; width: 20px; }
QToolButton::menu-arrow, QToolButton::menu-indicator { image: url("$teile/ab.svg"); width: 11px; height: 11px; }

QLineEdit, QComboBox, QSpinBox, QDoubleSpinBox, QTextEdit, QPlainTextEdit { background: $weiss; color: $text; border: 1px solid $rand; border-radius: $radius; padding: 3px 6px; min-height: 20px; selection-background-color: $marker; selection-color: $marker-text; }
QLineEdit:hover, QComboBox:hover, QSpinBox:hover, QDoubleSpinBox:hover { border-color: $text; }
QLineEdit:focus, QComboBox:focus, QSpinBox:focus, QDoubleSpinBox:focus, QPlainTextEdit:focus { border: 2px solid $text; padding: 2px 5px; }
QLineEdit:disabled, QComboBox:disabled, QSpinBox:disabled, QDoubleSpinBox:disabled { background: $flaeche2; color: $text2; border-color: $linie; }
QComboBox QLineEdit, QSpinBox QLineEdit, QDoubleSpinBox QLineEdit { border: none; padding: 0; min-height: 0; background: transparent; }
QComboBox::drop-down { border: none; width: 20px; }
QComboBox::down-arrow { image: url("$teile/ab.svg"); width: 11px; height: 11px; }
QComboBox QAbstractItemView, QMenu { background: $weiss; color: $text; border: 1px solid $text; outline: none; selection-background-color: $marker; selection-color: $marker-text; }
QMenu::item { padding: 5px 20px 5px 8px; } QMenu::item:selected { background: $marker; color: $marker-text; }
QMenu::indicator { width: 13px; height: 13px; border: 1px solid $rand; margin: 0 6px; }
QMenu::indicator:checked { background: $haupt; border-color: $haupt; image: url("$teile/haken.svg"); }
QSpinBox::up-button, QDoubleSpinBox::up-button { subcontrol-origin: border; subcontrol-position: top right; width: 18px; border: none; border-left: 1px solid $linie; background: transparent; }
QSpinBox::down-button, QDoubleSpinBox::down-button { subcontrol-origin: border; subcontrol-position: bottom right; width: 18px; border: none; border-left: 1px solid $linie; background: transparent; }
QSpinBox::up-arrow, QDoubleSpinBox::up-arrow { image: url("$teile/auf.svg"); width: 9px; height: 9px; }
QSpinBox::down-arrow, QDoubleSpinBox::down-arrow { image: url("$teile/ab.svg"); width: 9px; height: 9px; }

QCheckBox { spacing: 7px; min-height: 22px; }
QCheckBox::indicator, QTableView::indicator { width: 13px; height: 13px; background: $weiss; border: 1px solid $rand; border-radius: 0; }
QCheckBox::indicator:hover { border-color: $text; }
QCheckBox::indicator:checked, QTableView::indicator:checked { background: $haupt; border-color: $haupt; image: url("$teile/haken.svg"); }
QCheckBox::indicator:disabled { border-color: $linie; background: $flaeche2; }
QCheckBox:focus { text-decoration: underline; }

QTabWidget::pane { border: none; border-top: 1px solid $text; top: -1px; }
QTabWidget::tab-bar { alignment: left; left: 0; }
QTabBar { qproperty-drawBase: 0; background: transparent; }
QTabBar::tab { background: $flaeche2; color: $text; border: 1px solid $text; border-right: none; border-radius: 0; padding: 5px 7px; margin: 0; min-width: 0; font-weight: 500; }
QTabBar::tab:last { border-right: 1px solid $text; }
QTabBar::tab:hover { background: $marker-hell; }
QTabBar::tab:selected { background: $marker; color: $marker-text; }

QTableWidget, QListWidget { background: $weiss; alternate-background-color: $weiss; border: 1px solid $rand; border-radius: 0; gridline-color: $linie; outline: none; }
QTableWidget::item { border: none; padding: 1px 4px; }
QTableWidget::item:selected, QListWidget::item:selected { background: $marker; color: $marker-text; }
QListWidget::item { border: 1px solid transparent; padding: 2px; }
QListWidget::item:hover { border: 1px solid $rand; background: $flaeche2; }
QListWidget::item:selected { border: 1px solid $text; }
QListWidget::item:disabled { color: $text2; background: transparent; border-color: transparent; }
QHeaderView { background: $weiss; border: none; }
QHeaderView::section { background: $weiss; color: $text2; border: none; border-bottom: 1px solid $text; padding: 4px; font-weight: 500; }
QGroupBox { background: transparent; border: 1px solid $linie; border-radius: 0; margin: 21px 0 2px 0; padding: 5px 4px 3px 4px; font-size: $fett; font-weight: 600; }
QGroupBox::title { subcontrol-origin: margin; subcontrol-position: top left; top: 0; left: 0; padding: 0; background: transparent; color: $text; }
QScrollBar:vertical { background: $flaeche2; width: 11px; margin: 0; border: none; } QScrollBar:horizontal { background: $flaeche2; height: 11px; margin: 0; border: none; }
QScrollBar::handle { background: $rand; border: none; border-radius: 0; min-height: 26px; min-width: 26px; margin: 2px; } QScrollBar::handle:hover { background: $text2; }
QScrollBar::add-line, QScrollBar::sub-line { width: 0; height: 0; } QScrollBar::add-page, QScrollBar::sub-page { background: transparent; }
QToolTip { background: $text; color: $weiss; border: none; padding: 4px 6px; }
"""


def blatt():
    """Stylesheet für Qt"""
    w = {**werte(), "teile": os.path.join(ORDNER, "bilder", *(["dunkel"] if dunkel() else []), "teile").replace("\\", "/")}
    return re.sub(r"\$([a-z][a-z0-9-]*[a-z0-9])", lambda m: w[m.group(1)], VORLAGE)


def anziehen(w):
    """Einem eigenen Dialog oder einer Tafel das Aussehen des Aufsatzes geben"""
    _schrift()
    w.setStyleSheet(blatt())
    return w


def nacharbeiten(w):
    """Was das Stylesheet nicht kann: Knöpfe ohne die bunten Qt-Bildchen, Abstand vor den Zahlen"""
    for k in w.findChildren(QtWidgets.QDialogButtonBox):
        for b in k.buttons():
            b.setIcon(QIcon())
            # Windows rechnet die Breite mit der normalen Schrift und schneidet den fetten Hauptknopf ab
            s = QFont(b.font()); s.setPixelSize(int(werte()["fett"][:-2])); s.setWeight(QFont.Weight.DemiBold)
            b.setMinimumWidth(QFontMetrics(s).horizontalAdvance(b.text()) + 28)
    for f in w.findChildren(QtWidgets.QAbstractSpinBox):
        f.lineEdit().setTextMargins(5, 0, 0, 0)


def fett(text):
    """Fetter Text für Labels, in der Größe aus werte.css"""
    return f'<span style="font-size:{werte()["fett"]};font-weight:600">{text}</span>'


def art(label, name):
    """Label als „meldung“, „fehler“ oder „gut“ kennzeichnen"""
    label.setProperty("art", name)
    label.style().unpolish(label); label.style().polish(label)
    return label


class Kopf(QLabel):
    """Überschrift mit Maßlinie dahinter, wie an einem Plan"""
    def __init__(self, text):
        super().__init__(text)
        self.setObjectName("kopf"); self.setStyleSheet(f"font-size:{werte()['fett']};font-weight:600;padding-top:7px;padding-bottom:1px"); self.setMinimumHeight(26)

    def paintEvent(self, e):
        super().paintEvent(e)
        x, y = self.fontMetrics().horizontalAdvance(self.text()) + 13.0, self.height() / 2 + 3.5
        r = self.width() - 5.0
        if r - x < 14:
            return
        m = QPainter(self); m.setRenderHint(QPainter.RenderHint.Antialiasing)
        m.setPen(QPen(QColor(farbe("rand")), 1)); m.drawLine(QPointF(x - 4, y), QPointF(r + 4, y))
        m.setPen(QPen(QColor(farbe("text")), 1.3))
        for q in (x, r):
            m.drawLine(QPointF(q - 3, y + 3), QPointF(q + 3, y - 3))
        m.end()


# Rückfragen und Hinweise: gleiche Aufrufe wie in Qt, aber im Aussehen des Aufsatzes
class Dialog(QDialog):
    def __init__(self, eltern=None):
        super().__init__(eltern)
        anziehen(self)

    def showEvent(self, e):
        nacharbeiten(self)
        super().showEvent(e)


class QMessageBox(QtWidgets.QMessageBox):
    def showEvent(self, e):
        nacharbeiten(self)
        super().showEvent(e)

    @classmethod
    def _zeigen(cls, eltern, titel, text, knoepfe):
        d = anziehen(cls(eltern)); d.setIcon(cls.Icon.NoIcon); d.setWindowTitle(titel); d.setText(text); d.setStandardButtons(knoepfe)
        for k, t in ((cls.StandardButton.Ok, "Verstanden"), (cls.StandardButton.Yes, "Ja"), (cls.StandardButton.No, "Nein")):
            if d.button(k):
                d.button(k).setText(t)
        return cls.StandardButton(d.exec())

    @classmethod
    def warning(cls, eltern, titel, text):
        return cls._zeigen(eltern, titel, text, cls.StandardButton.Ok)

    information = warning

    @classmethod
    def question(cls, eltern, titel, text):
        return cls._zeigen(eltern, titel, text, cls.StandardButton.Yes | cls.StandardButton.No)


class QInputDialog(QtWidgets.QInputDialog):
    def showEvent(self, e):
        nacharbeiten(self)
        super().showEvent(e)

    @classmethod
    def _bauen(cls, eltern, titel, frage):
        d = anziehen(cls(eltern)); d.setWindowTitle(titel); d.setLabelText(frage); d.setOkButtonText("Weiter"); d.setCancelButtonText("Abbrechen"); d.setMinimumWidth(360)
        return d

    @classmethod
    def getText(cls, eltern, titel, frage, echo=QtWidgets.QLineEdit.EchoMode.Normal, text=""):
        d = cls._bauen(eltern, titel, frage); d.setTextEchoMode(echo); d.setTextValue(text)
        ok = d.exec() == QDialog.DialogCode.Accepted
        return (d.textValue() if ok else ""), ok

    @classmethod
    def getMultiLineText(cls, eltern, titel, frage, text=""):
        d = cls._bauen(eltern, titel, frage); d.setOption(cls.InputDialogOption.UsePlainTextEditForTextInput); d.setTextValue(text)
        ok = d.exec() == QDialog.DialogCode.Accepted
        return (d.textValue() if ok else ""), ok

    @classmethod
    def getDouble(cls, eltern, titel, frage, wert=0.0, von=-2147483647, bis=2147483647, stellen=1):
        d = cls._bauen(eltern, titel, frage); d.setInputMode(cls.InputMode.DoubleInput); d.setDoubleRange(von, bis); d.setDoubleDecimals(stellen); d.setDoubleValue(wert)
        ok = d.exec() == QDialog.DialogCode.Accepted
        return d.doubleValue(), ok
