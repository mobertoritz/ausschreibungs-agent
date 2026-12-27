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
        from tga import befehle, start
        start.anmelden()
        t = lambda *n: ["TGA_" + x for x in n]
        x = befehle.erweiterungen()
        anfang = t("Neu", "Beispiel", *([] if tga.BUERO else ["Verbinden"]), "KiZugang")
        self.appendToolbar("TGA Projekt", anfang)
        self.appendToolbar("TGA Ansicht", t("Plan", "DreiD", "Tiefer", "Hoeher", "Chat", "Sprechen"))
        self.appendToolbar("TGA Verbinden", t("AutoVerbinden"))
        self.appendToolbar("TGA Bearbeiten", t("Tafel", "Verschieben", "Kopieren", "Drehen", "Spiegeln", "Griffe", "Teilen", "Umgehen", "Gleiche", "Uebertragen"))
        self.appendToolbar("TGA Beschriftung", t("Beschriften", "Massketten", "MassWand"))
        if x:
            self.appendToolbar("TGA Berechnung", x)
        self.appendToolbar("TGA Ausgabe", t("PDF", "DXF", "IFC", "Material", "Raumbuch"))
        self.appendMenu("TGA", anfang + ["Separator"] + t("Plan", "DreiD", "Tiefer", "Hoeher", "Chat", "Sprechen") + ["Separator"] + t("AutoVerbinden", "Tafel", "Verschieben", "Kopieren", "Drehen", "Spiegeln", "Griffe", "Teilen", "Umgehen", "Gleiche", "Uebertragen") + ["Separator"] + t("Beschriften", "Massketten", "MassWand") + ["Separator"] + x + ["Separator"] + t("PDF", "DXF", "IFC", "Material", "Raumbuch"))

    def Activated(self):
        from tga import chat, direkt, start, tafel
        direkt.einschalten(True)
        start.aktuell()
        chat.bereit()
        tafel.zeigen()

    def Deactivated(self):
        from tga import chat, direkt, tafel, werkzeuge
        werkzeuge.beenden()
        direkt.einschalten(False)
        chat.zeigen(False)
        tafel.zeigen(False)

    def GetClassName(self):
        return "Gui::PythonWorkbench"


Gui.addWorkbench(TGA())
