# TGA-CAD: Arbeitsbereich „TGA“ in FreeCAD. FreeCAD führt diese Datei beim Start aus.
import FreeCADGui as Gui


class TGA(Gui.Workbench):
    MenuText = "TGA"
    ToolTip = "Entwässerung, Trinkwasser und Heizung zeichnen, berechnen und ausgeben"

    def __init__(self):
        import tga, os
        self.__class__.Icon = os.path.join(tga.ORDNER, "bilder", "projekt.svg")

    def Initialize(self):
        from tga import befehle, start
        start.anmelden()
        t = lambda *n: ["TGA_" + x for x in n]
        x = befehle.erweiterungen()
        self.appendToolbar("TGA Projekt", t("Neu", "Beispiel", "Verbinden"))
        self.appendToolbar("TGA Ansicht", t("Plan", "DreiD", "Tiefer", "Hoeher"))
        self.appendToolbar("TGA Beschriftung", t("Beschriften", "Massketten"))
        if x:
            self.appendToolbar("TGA Berechnung", x)
        self.appendToolbar("TGA Ausgabe", t("DXF", "PDF"))
        self.appendMenu("TGA", t("Neu", "Beispiel", "Verbinden") + ["Separator"] + t("Plan", "DreiD", "Tiefer", "Hoeher") + ["Separator"] + t("Beschriften", "Massketten") + ["Separator"] + x + ["Separator"] + t("DXF", "PDF"))

    def Activated(self):
        from tga import start
        start.aktuell()

    def GetClassName(self):
        return "Gui::PythonWorkbench"


Gui.addWorkbench(TGA())
