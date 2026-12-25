"""Echte Maus- und Tastenereignisse in der Zeichnung, für die Prüfungen mit Oberfläche."""
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtGui, QtWidgets
from PySide6.QtCore import Qt


def ruhe(ms=60):
    l = QtCore.QEventLoop(); QtCore.QTimer.singleShot(ms, l.quit); l.exec()


class Maus:
    def __init__(self, s):
        self.s, self.v = s, Gui.activeDocument().activeView()
        self.w = self.v.graphicsView().viewport()
        self.f = self.w.devicePixelRatio()

    def ort(self, x, y):
        # umgekehrt aus getPoint: getPointOnViewport rechnet falsch, wenn die Zeichenfläche höher als breit ist
        o, r = self.v.getPoint(0, 0), self.v.getPoint(1000, 1000)
        q = ((x * 1000 - o.x) / (r.x - o.x) * 1000, (y * 1000 - o.y) / (r.y - o.y) * 1000)
        return QtCore.QPointF(q[0] / self.f, self.w.height() - 1 - q[1] / self.f)

    def _e(self, art, o, knopf, knoepfe, tasten=Qt.KeyboardModifier.NoModifier):
        QtWidgets.QApplication.sendEvent(self.w, QtGui.QMouseEvent(art, o, QtCore.QPointF(self.w.mapToGlobal(o.toPoint())), knopf, knoepfe, tasten))

    def hin(self, x, y):
        self._e(QtCore.QEvent.Type.MouseMove, self.ort(x, y), Qt.MouseButton.NoButton, Qt.MouseButton.NoButton); ruhe(15)

    def klick(self, x, y, knopf=Qt.MouseButton.LeftButton):
        self.hin(x, y); o = self.ort(x, y)
        self._e(QtCore.QEvent.Type.MouseButtonPress, o, knopf, knopf); self._e(QtCore.QEvent.Type.MouseButtonRelease, o, knopf, Qt.MouseButton.NoButton); ruhe()

    def halte(self, x, y, ms):
        """Taste gedrückt lassen, wie bei einem langsamen Klick. Loslassen mit lass()."""
        self.hin(x, y); L = Qt.MouseButton.LeftButton; self._e(QtCore.QEvent.Type.MouseButtonPress, self.ort(x, y), L, L); ruhe(ms)

    def lass(self, x, y):
        self._e(QtCore.QEvent.Type.MouseButtonRelease, self.ort(x, y), Qt.MouseButton.LeftButton, Qt.MouseButton.NoButton); ruhe()

    def rechts(self, x, y): self.klick(x, y, Qt.MouseButton.RightButton)

    def ziehe(self, a, b):
        self.hin(*a); L = Qt.MouseButton.LeftButton
        self._e(QtCore.QEvent.Type.MouseButtonPress, self.ort(*a), L, L); ruhe()
        for i in (0.3, 0.7, 1): self._e(QtCore.QEvent.Type.MouseMove, self.ort(a[0] + (b[0] - a[0]) * i, a[1] + (b[1] - a[1]) * i), Qt.MouseButton.NoButton, L); ruhe(15)
        self._e(QtCore.QEvent.Type.MouseButtonRelease, self.ort(*b), L, Qt.MouseButton.NoButton); ruhe()

    def taste(self, *t):
        for x in t:
            k, z = (getattr(Qt.Key, "Key_" + x), "\r" if x == "Return" else "") if len(x) > 1 else (Qt.Key(ord(x.upper())), x)
            for art in (QtCore.QEvent.Type.KeyPress, QtCore.QEvent.Type.KeyRelease):
                QtWidgets.QApplication.sendEvent(self.w, QtGui.QKeyEvent(art, k, Qt.KeyboardModifier.NoModifier, z))
            ruhe(20)
