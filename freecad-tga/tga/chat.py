"""Chat: Anweisungen eintippen oder sprechen, Vorschau ansehen, übernehmen. Dazu das Gedächtnis als zweiter Reiter.

Ablauf: Satz → chat-verstehen.js (feste Regeln) → sonst KI (chat-ki.js) → chat-befehle.js rechnet auf einer Kopie →
Vorschau in der Zeichnung → ein Schritt in „Rückgängig“. Die KI wählt nur Befehle aus, gezeichnet wird immer vom eigenen Code.
"""
import re
import threading

import FreeCAD as App
import FreeCADGui as Gui
from PySide6.QtCore import QEvent, Qt, QTimer
from PySide6.QtGui import QIcon
from PySide6.QtWidgets import (QCheckBox, QDockWidget, QFrame, QGridLayout, QHBoxLayout, QLabel, QLineEdit, QProgressBar, QPushButton, QScrollArea, QSizePolicy, QTabWidget, QToolButton, QVBoxLayout, QWidget)

from . import bruecke, gedaechtnis, kern, rechnen, sprache, start, stil, verbindung, vorschau, werkzeuge
from .stil import QInputDialog, QMessageBox

_fenster = None
JA = re.compile(r"^(?:ja|jo|jep|ok|okay|passt|genau|gut|super|perfekt|übernehmen|übernimm|mach (?:das|es)|so lassen|einverstanden)(?: (?:so|bitte|danke|übernehmen|passt|das|gut|genau))*$")
NEIN = re.compile(r"^(?:nein|nee|ne|nicht|verwerfen|verwirf|abbrechen|abbruch|stopp?|zurück|falsch|doch nicht|lass(?: (?:das|es|mal))*)(?: (?:so|bitte|danke|nicht|das|es))*$")


def _knopf(text, fn, haupt=False, hilfe=""):
    k = QPushButton(text); k.setAutoDefault(False); k.clicked.connect(lambda: fn())
    if haupt:
        k.setObjectName("haupt")
    if hilfe:
        k.setToolTip(hilfe)
    return k


def _leeren(l):
    while l.count():
        x = l.takeAt(0)
        if x.widget():
            x.widget().hide(); x.widget().deleteLater()
        elif x.layout():
            _leeren(x.layout())


class Fluss(QWidget):
    """Knöpfe nebeneinander, bei schmalem Fenster untereinander."""
    def __init__(self, knoepfe):
        super().__init__()
        self.k, self.l, self.stand = knoepfe, QGridLayout(self), None
        self.l.setContentsMargins(0, 4, 0, 2); self.l.setSpacing(5)
        self.ordnen(300)

    def ordnen(self, breite):
        reihen, x = [[]], 0
        for k in self.k:
            b = k.sizeHint().width() + 5
            if reihen[-1] and x + b > breite:
                reihen.append([]); x = 0
            reihen[-1].append(k); x += b
        stand = [len(r) for r in reihen]
        if stand == self.stand:
            return
        self.stand = stand
        while self.l.count():
            self.l.takeAt(0)
        for i, r in enumerate(reihen):
            h = QHBoxLayout(); h.setSpacing(5)
            for k in r:
                h.addWidget(k)
            h.addStretch(1); self.l.addLayout(h, i, 0)

    def resizeEvent(self, e):
        self.ordnen(e.size().width())


class Chat(QDockWidget):
    def __init__(self, fenster):
        super().__init__("TGA Chat", fenster)
        self.setObjectName("TGA_Chat")
        self.offen = self.letzter = self.auftrag = self.vorschau = self.einrichten = None  # Rückfrage, letzter Befehl, laufende Rechnung, gezeigte Vorschau
        self.verlauf, self.eingaben, self.blatt, self.hoert, self.nr_knopf, self.ki_lauf = [], [], 0, "", None, 0
        w = QWidget(); w.setObjectName("tga"); w.setMinimumWidth(290); stil.anziehen(w)
        l = QVBoxLayout(w); l.setContentsMargins(6, 6, 6, 6); l.setSpacing(6)
        self.reiter = QTabWidget(); l.addWidget(self.reiter)
        self.reiter.addTab(self._seite_chat(), "Chat"); self.reiter.addTab(self._seite_gedaechtnis(), "Gedächtnis")
        self.reiter.currentChanged.connect(lambda i: i and self.merkliste())
        self.setWidget(w)
        gedaechtnis.hoerer[:] = [self._gelernt]
        self.ki_bote = sprache._Melder(self._ki_da)
        self.lage, self.lage_zeile = "", None  # ohne Projekt, leeres Projekt oder Haus: danach richten sich Hinweis und Knöpfe
        self.begruessen()

    # --- Aufbau ------------------------------------------------------------------------------
    def _seite_chat(self):
        s = QWidget(); l = QVBoxLayout(s); l.setContentsMargins(0, 6, 0, 0); l.setSpacing(6)
        self.rolle = QScrollArea(); self.rolle.setWidgetResizable(True); self.rolle.setFrameShape(QFrame.Shape.NoFrame); self.rolle.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        innen = QWidget(); self.liste = QVBoxLayout(innen); self.liste.setContentsMargins(2, 0, 8, 4); self.liste.setSpacing(3); self.liste.addStretch(1)
        self.rolle.setWidget(innen); l.addWidget(self.rolle, 1)
        self.rolle.verticalScrollBar().rangeChanged.connect(lambda _, m: self.rolle.verticalScrollBar().setValue(m))
        self.lauf = QWidget(); h = QHBoxLayout(self.lauf); h.setContentsMargins(0, 0, 0, 0)
        self.lauf_text = QLabel(); self.lauf_text.setWordWrap(True); h.addWidget(self.lauf_text, 1); h.addWidget(_knopf("Abbrechen", self.abbrechen)); self.lauf.hide(); l.addWidget(self.lauf)
        self.pegel = QProgressBar(); self.pegel.setRange(0, 100); self.pegel.setTextVisible(False); self.pegel.setFixedHeight(6); self.pegel.hide(); l.addWidget(self.pegel)
        self.pegel.setStyleSheet(f"QProgressBar {{ background: {stil.farbe('flaeche2')}; border: none; }} QProgressBar::chunk {{ background: {stil.farbe('text')}; }}")
        z = QHBoxLayout(); z.setSpacing(5)
        self.feld = QLineEdit(); self.feld.setPlaceholderText("Was soll ich zeichnen?"); self.feld.setObjectName("satz"); self.feld.setMaxLength(1000); self.feld.returnPressed.connect(self.senden); self.feld.installEventFilter(self)
        self.mikro = QToolButton(); self.mikro.setObjectName("mikro"); self.mikro.setIcon(QIcon(stil.bild("mikro"))); self.mikro.setCheckable(True); self.mikro.setToolTip("Sprechen. Eine kurze Pause beendet den Satz."); self.mikro.clicked.connect(lambda: self.sprechen())
        self.los = _knopf("Senden", self.senden)
        z.addWidget(self.feld, 1); z.addWidget(self.mikro); z.addWidget(self.los); l.addLayout(z)
        return s

    def _seite_gedaechtnis(self):
        s = QWidget(); l = QVBoxLayout(s); l.setContentsMargins(0, 6, 0, 0); l.setSpacing(6)
        self.g_an = QCheckBox("Merken, wie ich arbeite, und danach zeichnen"); self.g_an.toggled.connect(lambda ja: ja != gedaechtnis.an() and (gedaechtnis.einschalten(ja), self.merkliste())); l.addWidget(self.g_an)
        r = QScrollArea(); r.setWidgetResizable(True); r.setFrameShape(QFrame.Shape.NoFrame); r.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        innen = QWidget(); self.g_liste = QVBoxLayout(innen); self.g_liste.setContentsMargins(2, 0, 8, 4); self.g_liste.setSpacing(4); r.setWidget(innen); l.addWidget(r, 1)
        z = QHBoxLayout(); z.setSpacing(5)
        self.g_neu = QLineEdit(); self.g_neu.setObjectName("regel"); self.g_neu.setPlaceholderText("Neue Regel, z. B. Heizung immer 5 cm von der Wand"); self.g_neu.setMaxLength(200); self.g_neu.returnPressed.connect(self.regel_dazu)
        z.addWidget(self.g_neu, 1); z.addWidget(_knopf("Merken", self.regel_dazu, haupt=True)); l.addLayout(z)
        self.g_weg = _knopf("Alles vergessen", self.alles_weg); l.addWidget(self.g_weg, 0, Qt.AlignmentFlag.AlignLeft)
        return s

    # --- Verlauf -------------------------------------------------------------------------------
    def _zeile(self, w):
        self.liste.addWidget(w)
        if self.liste.count() > 200:
            alt = self.liste.takeAt(1)
            alt.widget() and alt.widget().deleteLater()
        return w

    def _text(self, t, art=""):
        x = QLabel(t); x.setIndent(0); x.setWordWrap(True); x.setTextFormat(Qt.TextFormat.PlainText); x.setTextInteractionFlags(Qt.TextInteractionFlag.TextSelectableByMouse); x.setSizePolicy(QSizePolicy.Policy.Preferred, QSizePolicy.Policy.Minimum)
        if art == "ich":
            x.setStyleSheet(f"font-size: {stil.werte()['fett']}; font-weight: 600; border-top: 1px solid {stil.farbe('linie')}; padding-top: 7px; margin-top: 5px")
        elif art in ("hinweis", "leise"):
            x.setObjectName("leise")
        elif art:
            stil.art(x, art)
        return self._zeile(x)

    def sagen(self, zeilen):
        for z in zeilen:
            self._text(z["text"], z.get("art") or "")
        t = " ".join(z["text"] for z in zeilen)
        if t:
            self.verlauf = [*self.verlauf, {"wer": "du", "text": t}][-12:]

    def knoepfe(self, liste):
        """liste: [(Text, Funktion, haupt)]. Gilt nur, bis der nächste Satz kommt."""
        self._knoepfe_weg()
        if liste:
            self.nr_knopf = self._zeile(Fluss([_knopf(t, fn, h) for t, fn, h in liste]))

    def _knoepfe_weg(self):
        if self.nr_knopf:
            self.liste.removeWidget(self.nr_knopf); self.nr_knopf.hide(); self.nr_knopf.deleteLater()
            self.nr_knopf = None

    def begruessen(self):
        self._text("Schreib oder sag, was du brauchst. Du siehst jede Änderung erst als Vorschau.", "leise")
        self.lage_pruefen()

    def beispiele(self):
        self.knoepfe([(b, lambda b=b: self.senden(b), False) for b in kern.ruf("chat", "BEISPIELE")])

    # --- Womit geht es los? ---------------------------------------------------------------------
    @staticmethod
    def _lage():
        s = start.aktuell()
        return "ohne" if not s else "haus" if s.projekt["elemente"] else "leer"

    def lage_pruefen(self):
        """Projekt geöffnet, gewechselt oder Gebäude geladen: der Chat sagt, was jetzt geht."""
        neu = self._lage()
        if neu == self.lage or self.auftrag or self.ki_lauf or self.vorschau or self.hoert or self.einrichten:
            return
        self.lage, self.offen = neu, None
        if self.lage_zeile:
            self.liste.removeWidget(self.lage_zeile); self.lage_zeile.hide(); self.lage_zeile.deleteLater()
        self._knoepfe_weg()
        self.lage_zeile = self._text({"ohne": "Womit fangen wir an?", "leer": "Das Projekt ist noch leer. Lade zuerst das Gebäude, dann kann ich darin zeichnen.", "haus": "Was soll ich zeichnen? Zum Beispiel:"}[neu])
        self.beispiele() if neu == "haus" else self.ladeknoepfe()

    def ladeknoepfe(self):
        self.knoepfe([("Grundriss laden", lambda: self.laden("einlesen"), True), ("IFC-Gebäude laden", lambda: self.laden("ifc_einlesen"), False), ("Beispielhaus öffnen", lambda: Gui.runCommand("TGA_Beispiel"), False)])

    def laden(self, fenster):
        """Fenster zum Einlesen öffnen. Ohne Projekt wird vorher nach dem Namen gefragt."""
        if not start.aktuell():
            Gui.runCommand("TGA_Neu")
            if not start.aktuell():
                return self.lage == "ohne" and self.ladeknoepfe()
        self._aktionen(start.aktuell(), [{"art": "fenster", "id": fenster}])
        self._text("Das Fenster zum Laden geht auf. Wähle dort die Datei.", "leise")
        self._lage() == "leer" and self.ladeknoepfe()

    def _erst_gebaeude(self, befehle):
        """In einem leeren Projekt nicht mit „Raum nicht gefunden“ antworten, sondern sagen, was fehlt."""
        if self._lage() == "haus" or not kern.ruf("chat", "brauchtGebaeude", befehle):
            return False
        self.offen = None
        self.sagen([{"text": "Dafür brauche ich zuerst das Gebäude. Lade einen Grundriss oder eine IFC-Datei."}])
        self.ladeknoepfe()
        return True

    # --- Satz verarbeiten -----------------------------------------------------------------------
    def _beschaeftigt(self, text=""):
        self.lauf_text.setText(text); self.lauf.setVisible(bool(text))
        self.feld.setEnabled(not text); self.los.setEnabled(not text); self.mikro.setEnabled(not text or bool(self.hoert))

    def _ctx(self, s):
        return {"geschoss": s.geschoss, "auswahl": self.auswahl(s), "vorlieben": gedaechtnis.liste(), "tag": gedaechtnis.heute(), "offen": self.offen, "letzter": self.letzter, "verlauf": self.verlauf[:-1], "ki": bool(verbindung.ki_code() or verbindung.verbunden())}

    def auswahl(self, s):
        return bruecke.auswahl(s)

    def senden(self, text=None):
        t = (self.feld.text() if text is None else text).strip()
        if not t or self.auftrag or self.ki_lauf:
            return
        self.feld.clear(); self.eingaben = [*[e for e in self.eingaben if e != t], t][-50:]; self.blatt = len(self.eingaben)
        self._knoepfe_weg(); self._text(t, "ich"); self.verlauf = [*self.verlauf, {"wer": "ich", "text": t}][-12:]
        self.reiter.setCurrentIndex(0)
        kurz = re.sub(r"[^\wäöüß ]", "", t.lower()).strip()
        if self.vorschau:
            if JA.match(kurz):
                return self.uebernehmen()
            if NEIN.match(kurz):
                return self.verwerfen()
            self.verwerfen("Die vorige Vorschau ist verworfen.")
        elif self.offen and NEIN.match(kurz):
            self.offen = None
            return self.sagen([{"text": "Gut, dann nicht."}])
        s = start.aktuell()
        if not s:
            wunsch = kern.ruf("chat", "ladeWunsch", t)
            if wunsch in ("einlesen", "ifc_einlesen"):
                return self.laden(wunsch)
            self.sagen([{"text": "Es ist noch kein Projekt offen. Lade zuerst das Gebäude oder probier es am Beispielhaus aus."}])
            return self.ladeknoepfe()
        try:
            r = kern.ruf("chat", "verstehen", t, s.projekt, self._ctx(s))
        except kern.KernFehler as x:
            App.Console.PrintError(f"TGA-Chat: {x}\n"); r = None
        self._antwort(s, t, r)

    def _antwort(self, s, t, r):
        if r is None:
            return self._ki(s, t)
        if r.get("frage"):
            self.offen = r.get("offen")
            if self.offen and self._erst_gebaeude(self.offen["befehle"]):
                return
            self.sagen([{"text": r["frage"]}])
            return self.knoepfe([(o, lambda o=o: self.senden(o), False) for o in r.get("optionen") or []])
        self.offen = None
        if r.get("antwort"):
            return self.sagen([{"text": r["antwort"]}])
        self.tun(s, r["befehle"])

    def tun(self, s, befehle):
        self._knoepfe_weg()
        if self._erst_gebaeude(befehle):
            return
        werte, nr, auswahl = [s.projekt, befehle, self._ctx(s)], s.nr, self.auswahl(s)
        weiter = lambda r, f=None: self._fertig(s, nr, befehle, auswahl, r, f)
        if not kern.ruf("chat", "sofort", befehle):
            n = rechnen.auftrag("rechnen", werte, weiter)
            if n:
                self.auftrag = n
                return self._beschaeftigt("Rechnet …")
            self._text("Ohne Edge oder Chrome rechnet FreeCAD selbst. Das kann eine Minute dauern, so lange steht das Programm.", "hinweis")
            from PySide6.QtWidgets import QApplication
            QApplication.setOverrideCursor(Qt.CursorShape.WaitCursor); QApplication.processEvents()
            try:
                r, f = kern.ruf("chat", "rechnen", *werte), None
            except kern.KernFehler as x:
                r, f = None, str(x)
            finally:
                QApplication.restoreOverrideCursor()
            return weiter(r, f)
        try:
            weiter(kern.ruf("chat", "rechnen", *werte))
        except kern.KernFehler as x:
            weiter(None, str(x))

    def _fertig(self, s, nr, befehle, auswahl, r, fehler):
        self.auftrag = None; self._beschaeftigt()
        QTimer.singleShot(0, self.lage_pruefen)
        try:
            self._auswerten(s, nr, befehle, auswahl, r, fehler)
        except Exception as x:  # nie stumm hängen bleiben
            import traceback
            App.Console.PrintError(traceback.format_exc())
            self.vorschau = None; werkzeuge.beenden(); self._knoepfe_weg()
            self.sagen([{"text": f"Das hat nicht geklappt: {x}", "art": "fehler"}])

    def _auswerten(self, s, nr, befehle, auswahl, r, fehler):
        if fehler or not r:
            return self.sagen([{"text": f"Das hat nicht geklappt. {fehler or ''}".strip(), "art": "fehler"}])
        if s is not start.aktuell() or s.nr != nr:
            self.sagen([{"text": "Die Zeichnung hat sich inzwischen geändert. Bitte noch einmal.", "art": "fehler"}])
            return self.knoepfe([("Noch einmal", lambda: self.tun(start.aktuell(), befehle), False)] if start.aktuell() else [])
        if r.get("frage"):
            return self._antwort(s, "", r)
        if r.get("vorlieben") is not None:
            gedaechtnis.setzen(r["vorlieben"], r.get("verworfen") or ())
        self.sagen(r["zeilen"])
        if len(befehle) == 1 and befehle[0]["tun"] in ("verschieben", "drehen", "hoehe", "verlegen"):
            self.letzter = befehle[0]
        weiter = [(n["name"], (lambda n=n: self.senden(n["satz"])) if n.get("satz") else (lambda n=n: self._naechstes(n)), False) for n in r.get("naechstes") or []]
        neu, bild = r.get("projekt"), r.get("bild")
        if neu and bild:
            self._vorschau_zeigen(s, r, auswahl, weiter)
        elif neu:
            self.geschoss_vor = s.geschoss; s.aendern(r["titel"], neu); self._danach(s, r, auswahl, weiter)
        else:
            self.knoepfe(weiter)
        self._aktionen(s, r.get("aktionen") or [])

    def _naechstes(self, n):
        s = start.aktuell()
        if s:
            self._knoepfe_weg(); self._text(n["name"], "ich"); self.tun(s, n["befehle"])

    def _aktionen(self, s, liste):
        for a in liste:
            art = a["art"]
            try:
                if art == "zeigen":
                    bruecke._zeigen(a["ids"])
                elif art == "geschoss":
                    bruecke._geschoss(a["id"])
                elif art == "ansicht":
                    bruecke._ansicht(a["dreid"])
                elif art == "fenster":
                    bruecke._fenster(a["id"])
                elif art == "einfaerben":
                    bruecke._einfaerben(a["nach"])
                elif art == "knopf":  # Knopf mit eigenem Fenster: erst wenn der Chat fertig ist
                    QTimer.singleShot(0, lambda n=a["id"]: Gui.runCommand("TGA_" + n))
                elif art == "zeichnen":
                    if a.get("medium"):
                        werkzeuge.optionen["medium"] = a["medium"]
                    werkzeuge.starten(a["werkzeug"])
                elif art == "gedaechtnis":
                    self.reiter.setCurrentIndex(1)
                elif art in ("rueckgaengig", "wiederholen"):
                    self._zurueck(s, art == "wiederholen")
            except bruecke.ApiFehler as x:
                self.sagen([{"text": str(x), "art": "fehler"}])

    def _zurueck(self, s, vor=False):
        namen = s.doc.RedoNames if vor else s.doc.UndoNames
        if not namen:
            return self.sagen([{"text": "Es gibt nichts zum Wiederholen." if vor else "Es gibt nichts zum Zurücknehmen."}])
        s.doc.redo() if vor else s.doc.undo()
        self.sagen([{"text": ("Wiederholt: " if vor else "Zurückgenommen: ") + namen[0].removeprefix("Chat: ")}])

    # --- Vorschau in der Zeichnung ------------------------------------------------------------------
    def _vorschau_zeigen(self, s, r, auswahl, weiter):
        b = r["bild"]
        if b["geschoss"] != s.geschoss:
            bruecke._geschoss(b["geschoss"])
        teile = [{**t, "farbe": stil.farbe("rot")} if t.get("farbe") == "rot" else t for t in b["teile"]]
        self.vorschau = v = {"s": s, "nr": s.nr, "r": r, "auswahl": auswahl, "weiter": weiter}
        werkzeuge.starten("vorschau", {"titel": "Vorschau", "liste": [{"name": "", "text": r["zeilen"][0]["text"].rstrip(".:") if r["zeilen"] else "", "teile": teile}], "weg": b["weg"], "haus": len(b["geschosse"]) > 1, "auftrag": 0}, lambda e: self._vorschau_ende(v, e))
        anders = [("Anderer Weg", lambda: self._anders(r["anders"]), False)] if r.get("anders") else []
        self.knoepfe([("Übernehmen", self.uebernehmen, True), *anders, ("Verwerfen", self.verwerfen, False)])

    def _anders(self, befehl):
        """Denselben Auftrag mit einem anderen Weg rechnen, die Vorschau davor verschwindet."""
        self.verwerfen("Ich suche einen anderen Weg.")
        self._naechstes({"name": "Anderer Weg", "befehle": [befehl]})

    def uebernehmen(self):
        self._schliessen(True)

    def verwerfen(self, text=""):
        if self.vorschau:
            self.vorschau["text"] = text
        self._schliessen(False)

    def _schliessen(self, ja):
        w = werkzeuge.aktiv
        if self.vorschau and isinstance(w, vorschau.Vorschau) and not w.beendet:
            w.ende(ja)
        else:
            self.vorschau = None; self._knoepfe_weg()

    def _vorschau_ende(self, v, ergebnis):
        if self.vorschau is not v:
            return
        self.vorschau = None; self._knoepfe_weg(); s = v["s"]
        if ergebnis and "i" in ergebnis and s.nr == v["nr"]:
            QTimer.singleShot(0, lambda: self._einsetzen(v))  # erst, wenn das Werkzeug ganz beendet ist
        else:
            self.sagen([{"text": (ergebnis or {}).get("grund") or v.get("text") or "Verworfen, es bleibt alles, wie es war.", "art": "hinweis"}])
            QTimer.singleShot(0, lambda: self._markieren(s, v["auswahl"]))

    def _einsetzen(self, v):
        s = v["s"]
        self.geschoss_vor = s.geschoss
        try:
            s.aendern(v["r"]["titel"], v["r"]["projekt"])
        except Exception as x:
            return self.sagen([{"text": f"Das ließ sich nicht übernehmen: {x}", "art": "fehler"}])
        self.sagen([{"text": "Übernommen.", "art": "leise"}])
        self._danach(s, v["r"], v["auswahl"], v["weiter"])

    def _danach(self, s, r, auswahl, weiter):
        """Rückgängig anbieten und die Auswahl wiederherstellen, damit „noch 5 cm“ weiter dasselbe meint."""
        if self.geschoss_vor not in (None, s.geschoss):  # das offene Geschoss wurde gelöscht
            bruecke._geschoss(s.geschoss)
        self._markieren(s, auswahl)
        nr = s.nr
        def zurueck():
            self._knoepfe_weg()
            if s.nr == nr:
                self._zurueck(s)
            else:
                self.sagen([{"text": "Seitdem wurde weitergezeichnet. Bitte „Rückgängig“ in FreeCAD benutzen.", "art": "hinweis"}])
        self.knoepfe([*weiter, ("Rückgängig", zurueck, False)])

    @staticmethod
    def _markieren(s, ids):
        o = [s.nachId[i] for i in ids if i in s.nachId]
        if o and not werkzeuge.aktiv:
            Gui.Selection.clearSelection()
            for x in o:
                Gui.Selection.addSelection(x)

    # --- KI für freie Sätze ---------------------------------------------------------------------------
    def _ki(self, s, t):
        if not (verbindung.ki_code() or verbindung.verbunden()):
            self.sagen([{"text": "Das habe ich ohne KI nicht verstanden. " + ("Mit KI-Zugang verstehe ich auch freie Sätze." if verbindung.BUERO else "Verbinde mich mit deinem Auftragsmanager, dann verstehe ich auch freie Sätze. Einen Zugangscode brauchst du dafür nicht.") + " Oder sag es einfacher, zum Beispiel so:"}])
            return self.knoepfe([self._ki_knopf(t), *self._einfach()])
        frage, self.ki_lauf = kern.ruf("chat", "kiAnfrage", s.projekt, t, {**self._ctx(s), "vorlieben": gedaechtnis.gueltig()}), self.ki_lauf_neu()
        self._beschaeftigt("Die KI liest den Satz …")
        lauf, nr = self.ki_lauf, s.nr

        def fragen():
            try:
                self.ki_bote.da.emit({"lauf": lauf, "s": s, "nr": nr, "t": t, "a": verbindung.holen("/cad/chat-ki", "POST", {"text": frage})})
            except Exception as x:
                self.ki_bote.da.emit({"lauf": lauf, "s": s, "nr": nr, "t": t, "fehler": str(x)})
        threading.Thread(target=fragen, daemon=True).start()

    def _einfach(self):
        return [(x, lambda x=x: self.senden(x), False) for x in kern.ruf("chat", "BEISPIELE")[:3]]

    def _ki_knopf(self, satz):
        """KI einrichten: eigene Fassung über den Auftragsmanager, andere Büros über ihren Code. Danach wird der Satz gleich noch einmal gelesen."""
        name, befehl = ("KI-Zugang eintragen", "TGA_KiZugang") if verbindung.BUERO else ("Mit dem Auftragsmanager verbinden", "TGA_Verbinden")
        def los():
            Gui.runCommand(befehl)
            if verbindung.ki_code() or not verbindung.BUERO and verbindung.verbunden():
                self.senden(satz)
        return (name, los, True)

    _lauf = 0

    def ki_lauf_neu(self):
        self._lauf += 1
        return self._lauf

    def _ki_da(self, d):
        if d["lauf"] != self.ki_lauf:
            return  # abgebrochen
        self.ki_lauf = 0; self._beschaeftigt()
        s = d["s"]
        if d.get("fehler"):
            self.sagen([{"text": d["fehler"], "art": "fehler"}, {"text": "Einfache Sätze gehen auch ohne KI, zum Beispiel:", "art": ""}])
            weg = not verbindung.ki_code() and not verbindung.verbunden()  # Anmeldung abgelaufen
            return self.knoepfe([*([self._ki_knopf(d["t"])] if weg else []), *self._einfach()])
        if s is not start.aktuell():
            return
        r = kern.ruf("chat", "kiAntwort", d["a"].get("antwort"), s.projekt, self._ctx(s))
        if not r:
            return self.sagen([{"text": "Das habe ich leider nicht verstanden. Kannst du es anders sagen, mit Raum und Leitung?"}])
        self._antwort(s, d["t"], r)

    def abbrechen(self):
        if self.hoert:
            sprache.sende("weg"); self._stumm()
        if self.auftrag:
            rechnen.abbrechen(self.auftrag); self.auftrag = None
        self.ki_lauf = 0; self._beschaeftigt()
        self.sagen([{"text": "Abgebrochen.", "art": "hinweis"}])

    # --- Sprache ------------------------------------------------------------------------------------------
    def sprechen(self):
        self.mikro.setChecked(bool(self.hoert)); self.reiter.setCurrentIndex(0)
        if self.hoert:  # zweiter Klick: fertig gesprochen
            return sprache.sende("fertig")
        if self.auftrag or self.ki_lauf or self.einrichten:
            return
        if not sprache.eingerichtet():
            self._knoepfe_weg()
            if not sprache.geht_hier():
                return self._text("Die Spracheingabe gibt es bisher nur für FreeCAD 26 unter Windows. Tippen geht immer.", "hinweis")
            self._text(f"Zum Sprechen braucht das Programm einmal eine Spracherkennung ({round(sprache.GROESSE / 1e6)} MB). Danach läuft sie ohne Internet, und kein Ton verlässt deinen PC. Modell: Parakeet von NVIDIA (CC BY 4.0).", "")
            return self.knoepfe([("Herunterladen", self.sprache_laden, True), ("Jetzt nicht", self._knoepfe_weg, False)])
        if not sprache.starten(self._ton):
            return self._text("Die Spracheingabe lässt sich nicht starten.", "fehler")
        self.hoert = "an"; self.mikro.setChecked(True)
        self._beschaeftigt("Mikrofon startet …"); sprache.sende("an")

    def _stumm(self):
        self.hoert = ""; self.mikro.setChecked(False); self.pegel.hide(); self._beschaeftigt()

    def _ton(self, d):
        if not self.hoert:
            return
        if d["art"] == "hoert":
            self.pegel.setValue(0); self.pegel.show(); self._beschaeftigt("Ich höre zu …")
        elif d["art"] == "pegel":
            self.pegel.setValue(int(d["wert"] * 100))
        elif d["art"] == "rechnet":
            self.pegel.hide(); self._beschaeftigt("Schreibt mit …")
        elif d["art"] == "fehler":
            self._stumm(); self._text(d["text"], "fehler")
            if d.get("grund") == "laden":
                self.knoepfe([("Neu einrichten", lambda: (sprache.entfernen(), self.sprechen()), False)])
        elif d["art"] == "text":
            self._stumm()
            if re.search(r"\w{2}", d["text"]):
                self.senden(d["text"])
            else:
                self._text("Ich habe nichts verstanden. Bitte noch einmal, etwas näher am Mikrofon.", "hinweis")

    def sprache_laden(self):
        self._knoepfe_weg(); self.lade_text = self._text("Lädt …")
        self.einrichten = sprache.Einrichten(self._lade_stand)
        self.knoepfe([("Laden abbrechen", lambda: self.einrichten and self.einrichten.abbrechen(), False)])

    def _lade_stand(self, d):
        if d["art"] == "stand":
            return self.lade_text.setText(d["text"])
        self.einrichten = None; self._knoepfe_weg()
        if d["art"] == "fertig":
            self.lade_text.setText("Fertig eingerichtet. Klick auf das Mikrofon und sprich.")
        elif d["art"] == "abbruch":
            self.lade_text.setText("Abgebrochen. Beim nächsten Mal geht es an derselben Stelle weiter.")
        else:
            stil.art(self.lade_text, "fehler").setText(d["text"])
            self.knoepfe([("Noch einmal versuchen", self.sprache_laden, False)])

    # --- Gedächtnis ------------------------------------------------------------------------------------------
    def _gelernt(self, neu):
        for v in neu:
            satz = kern.ruf("gedaechtnis", "satz", v)
            self._text(f"Gemerkt, weil du es zweimal so gemacht hast: {satz}", "gut")
            self.knoepfe([("Nicht merken", lambda i=v["id"]: self._nicht_merken(i), False), ("Alles Gemerkte ansehen", lambda: self.reiter.setCurrentIndex(1), False)])
            if not self.isVisible():
                Gui.getMainWindow().statusBar().showMessage("TGA hat sich gemerkt: " + satz + " (ansehen im Chat, Reiter „Gedächtnis“)", 9000)
        if self.reiter.currentIndex() == 1:
            QTimer.singleShot(0, self.merkliste)

    def _nicht_merken(self, i):
        gedaechtnis.loeschen(i); self._knoepfe_weg(); self._text("Gut, das merke ich mir nicht.", "hinweis")

    def merkliste(self):
        _leeren(self.g_liste)
        an = gedaechtnis.an()
        self.g_an.setChecked(an)
        s = start.aktuell()
        l = gedaechtnis.anzeige(s.projekt if s else None)
        self.g_weg.setVisible(bool(l))
        if not l:
            x = QLabel("Noch nichts gemerkt.\n\nSag im Chat „immer“, zum Beispiel „Heizungsleitungen immer mit 5 cm Abstand zur Wand“. Oder zeichne einfach: Verbesserst du automatisch verlegte Leitungen zweimal auf dieselbe Art, merkt sich das Programm die Regel von selbst." if an else "Das Gedächtnis ist aus. Das Programm merkt sich nichts und zeichnet nach den normalen Regeln.")
            x.setWordWrap(True); x.setObjectName("leise"); self.g_liste.addWidget(x)
        for v in reversed(l):
            f = QWidget(); g = QGridLayout(f); g.setContentsMargins(0, 2, 0, 6); g.setVerticalSpacing(1); g.setColumnStretch(1, 1)
            h = QCheckBox(); h.setChecked(v.get("aktiv") is not False); h.setEnabled(an); h.setToolTip("Regel benutzen"); h.setObjectName("an_" + v["id"]); h.toggled.connect(lambda ja, i=v["id"]: gedaechtnis.aktiv(i, ja))
            t = QLabel(v["satz"]); t.setWordWrap(True); t.setTextFormat(Qt.TextFormat.PlainText); t.setEnabled(an)
            tag = ".".join(reversed(v["seit"].split("-"))) if v.get("seit") else ""
            u = QLabel(" ".join(x for x in (("Von selbst gelernt" if v["quelle"] == "gelernt" else "Von dir gesagt") + (f" am {tag}." if tag else "."), v.get("hinweis")) if x)); u.setObjectName("leise"); u.setWordWrap(True)
            k = QHBoxLayout(); k.setSpacing(5); k.addWidget(_knopf("Ändern", lambda v=v: self.regel_aendern(v))); k.addWidget(_knopf("Löschen", lambda i=v["id"]: (gedaechtnis.loeschen(i), self.merkliste()))); k.addStretch(1)
            g.addWidget(h, 0, 0, Qt.AlignmentFlag.AlignTop); g.addWidget(t, 0, 1); g.addWidget(u, 1, 1); g.addLayout(k, 2, 1)
            self.g_liste.addWidget(f)
        self.g_liste.addStretch(1)

    def _regel(self, text):
        s = start.aktuell()
        l = kern.ruf("chat", "ausSatz", text, s.projekt if s else {"elemente": [], "geschosse": [], "layer": []})
        if l:
            return l
        if QMessageBox.question(self, "Gedächtnis", f"Zu „{text}“ gibt es keine feste Regel. Der Satz wirkt dann nur, wenn die KI ihn im Chat auswertet. Trotzdem merken?") == QMessageBox.StandardButton.Yes:
            return [{"art": "notiz", "text": text}]
        return None

    def regel_dazu(self):
        t = self.g_neu.text().strip()
        l = t and self._regel(t)
        if l:
            self.g_neu.clear(); gedaechtnis.setzen(kern.ruf("gedaechtnis", "merken", gedaechtnis.liste(), l, gedaechtnis.heute())); self.merkliste()

    def regel_aendern(self, v):
        t, ok = QInputDialog.getText(self, "Regel ändern", "So soll es sein:", QLineEdit.EchoMode.Normal, v["satz"])
        if ok and t.strip() and t.strip() != v["satz"]:
            l = self._regel(t.strip())
            if l:
                gedaechtnis.setzen(kern.ruf("gedaechtnis", "merken", [x for x in gedaechtnis.liste() if x["id"] != v["id"]], l, gedaechtnis.heute())); self.merkliste()

    def alles_weg(self):
        if QMessageBox.question(self, "Gedächtnis", "Alles Gemerkte löschen? Das lässt sich nicht zurücknehmen.") == QMessageBox.StandardButton.Yes:
            gedaechtnis.alles_loeschen(); self.merkliste()

    # --- Tasten -----------------------------------------------------------------------------------------------
    def closeEvent(self, e):
        QTimer.singleShot(300, lambda: Gui.getMainWindow().isVisible() and merken(False))  # mit dem Kreuz geschlossen (nicht mit ganz FreeCAD): beim nächsten Start bleibt er zu
        super().closeEvent(e)

    def eventFilter(self, w, e):
        if w is self.feld and e.type() == QEvent.Type.KeyPress:
            if e.key() in (Qt.Key.Key_Up, Qt.Key.Key_Down) and self.eingaben:  # frühere Sätze zurückholen
                self.blatt = max(0, min(len(self.eingaben), self.blatt + (-1 if e.key() == Qt.Key.Key_Up else 1)))
                self.feld.setText(self.eingaben[self.blatt] if self.blatt < len(self.eingaben) else "")
                return True
            if e.key() == Qt.Key.Key_Escape and self.vorschau:
                self.verwerfen()
                return True
        return False


def fenster():
    """Das Chatfenster, beim ersten Mal unter der Tafel angelegt."""
    global _fenster
    if _fenster is None:
        mw = Gui.getMainWindow()
        _fenster = Chat(mw)
        mw.addDockWidget(Qt.DockWidgetArea.RightDockWidgetArea, _fenster)
        _fenster.hide()
    return _fenster


def zeigen(an=True):
    if not an and _fenster is None:
        return
    f = fenster()
    f.setVisible(an)
    if an:
        aufteilen()
        f.raise_(); f.feld.setFocus()
        rechnen.vorwaermen()


def aufteilen(versuche=50):
    """Tafel und Chat teilen sich die Höhe. Ohne Projekt braucht die Tafel kaum Platz. Beim Start wartet das, bis FreeCAD sein Fenster aufgebaut hat."""
    mw = Gui.getMainWindow(); t = mw.findChild(QDockWidget, "TGA_Tafel")
    if not mw.isVisible():
        return versuche and QTimer.singleShot(200, lambda: aufteilen(versuche - 1))
    if t and t.isVisible() and _fenster and _fenster.isVisible():
        QTimer.singleShot(0, lambda: mw.resizeDocks([t, _fenster], [1, 3] if _fenster.lage == "ohne" else [1, 1], Qt.Orientation.Vertical))


def _einstellung():
    return App.ParamGet("User parameter:BaseApp/Preferences/Mod/TGA")


def merken(offen):
    _einstellung().SetBool("ChatOffen", offen)


def oeffnen():
    """Beim Wechsel in den Bereich „TGA“: Chat gleich zeigen, außer er wurde zuletzt geschlossen."""
    if _einstellung().GetBool("ChatOffen", True):
        zeigen()


def lage_pruefen():
    if _fenster:
        vorher = _fenster.lage
        _fenster.lage_pruefen()
        if "ohne" in (vorher, _fenster.lage) and vorher != _fenster.lage:
            aufteilen()


def sprechen():
    zeigen()
    _fenster.sprechen()


def bereit():
    """Beim Lernen soll die Meldung ankommen, auch wenn der Chat noch nie offen war."""
    if _fenster is None and not gedaechtnis.hoerer:
        gedaechtnis.hoerer.append(_erstes)


def _erstes(neu):
    if neu:
        fenster()._gelernt(neu)
