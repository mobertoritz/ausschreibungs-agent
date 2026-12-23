"""TGA-CAD: Erweiterung für FreeCAD (Entwässerung, Trinkwasser, Heizung)."""
import os

ORDNER = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Installiert liegen die Web-Teile in <Erweiterung>/web, beim Entwickeln nebenan in web-app
WEB = next((w for w in (os.path.join(ORDNER, "web"), os.path.join(os.path.dirname(ORDNER), "web-app")) if os.path.isdir(os.path.join(w, "public", "cad"))), "")
