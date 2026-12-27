# TGA-CAD: Arbeitsbereich „TGA“ in FreeCAD. FreeCAD führt diese Datei beim Start aus.
import FreeCADGui as Gui


class TGA(Gui.Workbench):
    MenuText = "TGA"
    ToolTip = "Entwässerung, Trinkwasser und Heizung zeichnen, berechnen und ausgeben"

    def __init__(self):
        import tga, os
        self.__class__.Icon = os.path.join(tga.ORDNER, "bilder", "projekt.svg")

    def Initialize(self):
        import tga
        from tga import befehle, start, werkzeugfenster
        start.anmelden()
        t = lambda *n: ["TGA_" + x for x in n]
        x = befehle.erweiterungen()
        anfang = t("Neu", "Beispiel", *([] if tga.BUERO else ["Verbinden"]), "KiZugang")
        werkzeugfenster.gruppen[:] = [(n, l) for n, l in (
            ("Projekt", anfang),
            ("Ansicht", t("Plan", "DreiD", "Tiefer", "Hoeher", "Chat", "Sprechen")),
            ("Verbinden", t("AutoVerbinden")),
            ("Bearbeiten", t("Tafel", "Verschieben", "Kopieren", "Drehen", "Spiegeln", "Griffe", "Teilen", "Umgehen", "Gleiche", "Uebertragen")),
            ("Beschriftung", t("Beschriften", "Massketten", "MassWand")),
            ("Berechnung", x),
            ("Ausgabe", t("PDF", "DXF", "IFC", "Material", "Raumbuch"))) if l]
        for n, l in werkzeugfenster.gruppen:
            self.appendToolbar("TGA " + n, l)
        self.appendMenu("TGA", anfang + ["Separator"] + t("Plan", "DreiD", "Tiefer", "Hoeher", "Chat", "Sprechen") + ["Separator"] + t("AutoVerbinden", "Tafel", "Verschieben", "Kopieren", "Drehen", "Spiegeln", "Griffe", "Teilen", "Umgehen", "Gleiche", "Uebertragen") + ["Separator"] + t("Beschriften", "Massketten", "MassWand") + ["Separator"] + x + ["Separator"] + t("PDF", "DXF", "IFC", "Material", "Raumbuch") + ["Separator"] + t("Werkzeuge"))

    def ContextMenu(self, wo):
        """Rechtsklick: was man mit dem gewählten Teil machen kann. FreeCADs eigene Einträge bleiben darunter."""
        from tga import start
        if start.teil_gewaehlt():
            self.appendContextMenu("", ["Separator"] + ["TGA_" + x for x in ("Verschieben", "Kopieren", "Drehen", "Spiegeln", "Griffe", "Gleiche", "MassWand")] + ["Std_Delete"])

    def Activated(self):
        from tga import chat, direkt, start, tafel, werkzeugfenster
        direkt.einschalten(True)
        start.aktuell()
        chat.bereit()
        tafel.zeigen()
        chat.oeffnen()
        werkzeugfenster.zeigen()

    def Deactivated(self):
        from tga import chat, direkt, tafel, werkzeuge, werkzeugfenster
        werkzeuge.beenden()
        direkt.einschalten(False)
        chat.zeigen(False)
        werkzeugfenster.verlassen()
        tafel.zeigen(False)

    def GetClassName(self):
        return "Gui::PythonWorkbench"


def _direkt_starten():
    """FreeCAD öffnet gleich „TGA“ statt „Part Design“. Nur einmal umgestellt: wer in den Einstellungen etwas anderes wählt, behält es."""
    import FreeCAD as App
    P = lambda g: App.ParamGet("User parameter:BaseApp/Preferences/" + g)
    if not P("Mod/TGA").GetBool("Direktstart"):
        if P("General").GetString("AutoloadModule") in ("", "PartDesignWorkbench", "StartWorkbench"):
            P("General").SetString("AutoloadModule", "TGA")
        P("Mod/TGA").SetBool("Direktstart", True)
        App.saveParameter()


class _TgaDateien:
    """Eine Datei mit TGA-Projekt wird geöffnet: in den Bereich „TGA“ wechseln, sonst bliebe die Zeichenfläche leer."""
    def slotCreatedDocument(self, doc):  # ein Ereignis „fertig geladen“ gibt es in FreeCAD für Python nicht
        from PySide6.QtCore import QTimer
        import FreeCAD, FreeCADGui
        name = doc.Name

        def geladen(versuche=600):
            if name not in FreeCAD.listDocuments():
                return
            if FreeCAD.isRestoring():
                return versuche and QTimer.singleShot(100, lambda: geladen(versuche - 1))
            d = FreeCAD.getDocument(name)
            if d.FileName and d.getObject("TGA_Projekt"):
                if FreeCADGui.activeWorkbench().name() != "TGA":
                    FreeCADGui.activateWorkbench("TGA")
                from tga import start
                start.geoeffnet(d)
        QTimer.singleShot(0, geladen)


Gui.addWorkbench(TGA())
import FreeCAD
FreeCAD.TgaDateien = _TgaDateien()  # muss irgendwo festgehalten werden, diese Datei selbst bleibt nicht im Speicher
FreeCAD.addDocumentObserver(FreeCAD.TgaDateien)
_direkt_starten()
