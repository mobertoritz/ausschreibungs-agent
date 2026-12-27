"""Verbindet Dokumente, Ansicht und Fenster: Beobachter für Öffnen, Rückgängig, Löschen und Auswahl."""
import FreeCAD as App
import FreeCADGui as Gui
from PySide6.QtCore import QTimer

from . import ansicht, bruecke, direkt, gedaechtnis, kern
from .dokument import Sitzung

_faellig = set()


def bereit(s):
    """Sitzung an die Oberfläche anschließen (einmal je Dokument)."""
    if ansicht.darstellen not in s.hoerer:
        s.hoerer.append(ansicht.darstellen)
        s.hoerer.append(gedaechtnis.beobachten)
        s.hoerer.append(_chat)
        gedaechtnis.beobachten(s)
        s.hoerer.append(bruecke._hoerer) if bruecke._hoerer not in s.hoerer else None
        s.hoerer.append(direkt.auffrischen)
        try:
            ansicht.darstellen(s)
        except Exception:  # nicht gezeichnet = nicht angeschlossen: Der nächste Aufruf versucht es wieder, sonst bliebe der Plan leer
            for h in (ansicht.darstellen, gedaechtnis.beobachten, _chat, bruecke._hoerer, direkt.auffrischen):
                if h in s.hoerer:
                    s.hoerer.remove(h)
            raise
        direkt.auffrischen()
    return s


def aktuell():
    s = Sitzung.von()
    return bereit(s) if s else None


def geoeffnet(doc):
    """Gespeichertes Projekt wurde geladen (Aufruf aus InitGui.py): Grundriss von oben zeigen"""
    if doc is App.ActiveDocument or doc.Name == App.ActiveDocument.Name:
        s = aktuell()
        if s:
            ansicht.ansicht_wechseln(s, False)
            bruecke._hoerer(s)  # offene Fenster: Beim Aktivieren war das Projekt noch nicht gelesen
            _tafel()


def _spaeter(doc):
    if doc.Name in _faellig:
        return
    _faellig.add(doc.Name)

    def los():
        _faellig.discard(doc.Name)
        s = Sitzung.offen.get(doc.Name) if doc.Name in App.listDocuments() else None
        if s:
            try:
                s.lesen()
            except StopIteration:  # Projektordner selbst gelöscht: Dokument ist kein TGA-Projekt mehr
                Sitzung.offen.pop(doc.Name, None)
    QTimer.singleShot(0, los)


def _tafel():
    from . import eigenschaften, tafel
    tafel.verbinden(); eigenschaften.auswahl()
    _chat()


def _chat(_=None):
    from . import chat
    chat.lage_pruefen()


class Dokumente:
    def slotUndoDocument(self, doc): self._wenn(doc)
    def slotRedoDocument(self, doc): self._wenn(doc)

    def slotDeletedObject(self, o):
        if getattr(o, "TgaArt", ""): self._wenn(o.Document)

    def slotCreatedObject(self, o): self._wenn(o.Document)

    def slotStartSaveDocument(self, doc, _datei):
        s = Sitzung.offen.get(doc.Name)
        if s:
            s.nachziehen()  # Strg+S, während im Eigenschaften-Fenster noch ein Wert getippt wird

    def slotDeletedDocument(self, doc):
        Sitzung.offen.pop(doc.Name, None)
        QTimer.singleShot(0, _tafel)

    def slotActivateDocument(self, doc):
        s = Sitzung.offen.get(doc.Name)
        if s:
            bruecke._hoerer(s)
        direkt.auffrischen()
        QTimer.singleShot(0, _tafel)

    @staticmethod
    def _wenn(doc):
        s = Sitzung.offen.get(doc.Name)
        if s and not s.beschaeftigt:
            _spaeter(doc)


class Auswahl:
    """Färbt gewählte Elemente im Plan und meldet die Auswahl an offene Fenster."""
    def __init__(self):
        self.an = set()

    def _neu(self, *_):
        QTimer.singleShot(0, self.zeigen) if not getattr(self, "_w", False) else None
        self._w = True

    addSelection = removeSelection = setSelection = clearSelection = _neu

    def zeigen(self):
        self._w = False
        jetzt = {(o.Document.Name, o.Name) for o in Gui.Selection.getSelection() if getattr(o, "TgaArt", "") == "element"}
        for d, n in self.an ^ jetzt:
            o = d in App.listDocuments() and App.getDocument(d).getObject(n)
            if o:
                o.ViewObject.Proxy.markieren((d, n) in jetzt)
        self.an = jetzt
        bruecke.auswahl_melden()
        direkt.auffrischen()
        from . import tafel
        tafel.auswahl()


def teil_gewaehlt():
    return any(getattr(o, "TgaArt", "") == "element" for o in Gui.Selection.getSelection())


class Rechtsklick:
    """Bei einem TGA-Teil fliegt aus FreeCADs Menü, was dort nichts bringt oder den Plan kaputt macht (Farbe, Material, Positionierung).
    Sonst stehen 18 fremde Einträge über „Verschieben“. Eigene Einträge: ContextMenu in InitGui.py."""
    WEG = ("Part_ColorPerFace", "Std_ClarifySelection", "Std_LinkSelectActions", "Std_LinkActions", "Std_AlignToSelection", "Std_DrawStyle", "Std_ToggleVisibility",
           "Std_ToggleSelectability", "Std_TreeSelection", "Std_SetMaterial", "Std_SetAppearance", "Std_RandomColor", "Std_ToggleTransparency", "Std_SendToPythonConsole", "Std_TransformManip", "Std_Placement")

    def modifyContextMenu(self, wo):
        if Gui.activeWorkbench().__class__.__name__ != "TGA" or not teil_gewaehlt():
            return []
        return [{"remove": x} for x in self.WEG]


_da = []


def _voreinstellen():
    """Beim allerersten Start: Deutsch und glatte Linien. Eigene Einstellungen in FreeCAD bleiben danach unangetastet. Gilt ab dem nächsten Start."""
    P = lambda g: App.ParamGet("User parameter:BaseApp/Preferences/" + g)
    if P("Mod/TGA").GetBool("Voreingestellt"):
        return
    if not P("General").GetString("Language"):
        P("General").SetString("Language", "German")
    if not P("View").GetInt("AntiAliasing"):
        P("View").SetInt("AntiAliasing", 3)
    P("Mod/TGA").SetBool("Voreingestellt", True)
    App.saveParameter()


def anmelden():
    if _da:
        return
    _da.extend([Dokumente(), Auswahl(), Rechtsklick()])
    _voreinstellen()
    App.ParamGet("User parameter:BaseApp/Preferences/Document").SetBool("DuplicateLabels", True)  # mehrere „SW DN 100“ sind normal
    App.addDocumentObserver(_da[0])
    Gui.Selection.addObserver(_da[1])
    Gui.addWorkbenchManipulator(_da[2])


def neues_projekt(projekt=None, name="TGA-Projekt"):
    anmelden()
    if projekt is None:
        projekt = {**kern.ruf("modell", "neuesProjekt", name), **bruecke.vorgaben()}
        projekt, _ = kern.aendern(projekt, "gedaechtnis", "projektVorbelegen", gedaechtnis.gueltig())
    s = bereit(Sitzung.neu(projekt, name))
    from . import rohrtafel, tafel
    rohrtafel.gemerkte_stile(s)
    tafel.verbinden()
    ansicht.ansicht_wechseln(s, False)
    _chat()
    return s
