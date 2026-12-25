"""Läuft in FreeCAD mit Oberfläche: Haus als IFC ausgeben, in ein leeres Projekt laden, Rückgängig, neue Fassung, Speichern, Öffnen, wieder ausgeben."""
import json, os, subprocess, sys, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ["TGA_NUR_MAUS"] = "ifc"
import zeichnen as Z
from zeichnen import Gui, App, QtCore, foto, pruefe, ruhe

HIER, AUS = os.path.dirname(os.path.abspath(__file__)), "/tmp/tga-ausgabe"


def los():
    try:
        Gui.activateWorkbench("TGA"); ruhe(300); os.makedirs(AUS, exist_ok=True)
        from tga import befehle, bruecke, kern, start
        hinweise = []; befehle.fehler = lambda t: hinweise.append(t); befehle._speicherort = lambda s, endung, art: ort
        el = lambda t: [e for e in s.projekt["elemente"] if e["typ"] == t]
        def laden(datei):
            with open(AUS + "/stand.json", "w") as f:
                json.dump(s.projekt, f)
            d = json.loads(subprocess.run(["node", HIER + "/ifc-haus.mjs", datei, AUS + "/stand.json"], capture_output=True, check=True).stdout)
            bruecke._aendern({"doc": s.doc.Name, "nr": s.nr, "titel": "IFC-Gebäude laden", "projekt": d["projekt"], "hintergrund": d["hintergrund"]}); ruhe(500)
            return d["lage"]
        inhalt = lambda: json.dumps({**s.projekt, "elemente": sorted(s.projekt["elemente"], key=lambda e: e["id"])}, sort_keys=True)
        # Vorlage: Beispielhaus mit einem Giebel, gedreht und in Landeskoordinaten
        p = kern.ruf("beispiel", "beispielProjekt"); p["elemente"] = [e for e in p["elemente"] if not e.get("vorwand")]; lage = {"x": 367412.5, "y": 5662190.25, "z": 141.3, "drehung": 33.7}
        oben = max(p["geschosse"], key=lambda g: g["z"]); w = max((e for e in p["elemente"] if e["typ"] == "wand" and e["geschoss"] == oben["id"]), key=lambda e: abs(e["a"][0] - e["b"][0]) + abs(e["a"][1] - e["b"][1]))
        l = ((w["a"][0] - w["b"][0]) ** 2 + (w["a"][1] - w["b"][1]) ** 2) ** 0.5; w["oben"] = [[0, 1.0], [l / 2, 2.4], [l, 1.0]]
        p["einstellungen"] = {**(p.get("einstellungen") or {}), "ifc": {"lage": lage, "datei": "haus.ifc", "nord": 0}}
        s = start.neues_projekt(p) or start.aktuell(); s = start.aktuell(); ruhe(500); soll = {t: len(el(t)) for t in ("wand", "raum", "oeffnung")}; ort = AUS + "/haus.ifc"; Gui.runCommand("TGA_IFC")
        pruefe("Vorlage als IFC gespeichert", os.path.getsize(ort) > 3000 and not hinweise, hinweise)
        # in ein leeres Projekt
        start.neues_projekt(name="Aus IFC"); s = start.aktuell(); ruhe(300); leer = json.dumps(s.projekt, sort_keys=True); n = s.doc.UndoCount; x = laden(ort)
        pruefe("Lage beim Architekten erkannt", all(abs(x[k] - lage[k]) < 0.5 for k in lage) and abs(x["drehung"] - 33.7) < 0.001, x); lage = x  # Außenecke statt Nullpunkt des Beispiels
        pruefe("Geschosse, Wände, Räume, Öffnungen sind da", len(s.projekt["geschosse"]) == len(p["geschosse"]) and all(len(el(t)) == soll[t] for t in soll), (soll, {t: len(el(t)) for t in soll}))
        eg = min(s.projekt["geschosse"], key=lambda g: abs(g["z"])); pruefe("Erdgeschoss ist vorn", s.geschoss == eg["id"], s.geschoss)
        pruefe("Grundriss des Architekten ist hinterlegt", len(s.hintergrund) == len(p["geschosse"]) and all(s.hintergrund_lesen(i) for i in s.hintergrund)); foto("ifc_geladen")
        k = [s.nachId[e["id"]].Shape for e in el("wand")]; pruefe("jede Wand hat einen Körper", all(q.Volume > 0 and q.isValid() for q in k))
        g = [e for e in el("wand") if e.get("oben")]; pruefe("Giebelwand erkannt", len(g) == 1, g); q = s.nachId[g[0]["id"]].Shape; z0 = next(y["z"] for y in s.projekt["geschosse"] if y["id"] == g[0]["geschoss"])
        pruefe("Giebel ist in 3D schräg", abs(q.BoundBox.ZMax / 1000 - z0 - 2.4) < 0.03 and q.Volume / 1e9 < 0.85 * l * 2.4 * g[0]["dicke"], (q.BoundBox.ZMax, q.Volume))
        pruefe("Laden ist ein Schritt", s.doc.UndoCount == n + 1, s.doc.UndoCount - n)
        voll = json.dumps(s.projekt, sort_keys=True); Gui.runCommand("Std_Undo"); ruhe(300); pruefe("Rückgängig nimmt alles zurück", json.dumps(s.projekt, sort_keys=True) == leer and not s.hintergrund, len(s.projekt["elemente"]))
        Gui.runCommand("Std_Redo"); ruhe(300); pruefe("Wiederholen bringt alles zurück", json.dumps(s.projekt, sort_keys=True) == voll)
        # Leitung zeichnen, dann neue Fassung des Architekten laden
        r = next(e for e in el("raum") if e["geschoss"] == eg["id"]); a = r["umriss"][0]; b = r["umriss"][2]; r = r["id"]
        def dazu(p):
            next(e for e in p["elemente"] if e["id"] == r)["temperatur"] = 23
            p["elemente"].append(kern.ruf("modell", "neuesElement", "leitung", {"medium": "twk", "geschoss": eg["id"], "punkte": [a, b]}))
        s.aendern("Leitung", dazu); name = next(e for e in el("raum") if e["id"] == r)["name"]; laden(ort)
        pruefe("Neue Fassung: Leitung bleibt, nichts doppelt", len(el("leitung")) == 1 and all(len(el(t)) == soll[t] for t in soll) and len(s.hintergrund) == len(p["geschosse"]), {t: len(el(t)) for t in soll})
        pruefe("Neue Fassung: Raumtemperatur bleibt", any(e.get("temperatur") == 23 and e["name"] == name for e in el("raum")))
        # Speichern, öffnen, ausgeben
        vor = inhalt(); datei = AUS + "/ifc.FCStd"; s.doc.saveAs(datei); App.closeDocument(s.doc.Name); ruhe(200); App.openDocument(datei); ruhe(600); s = start.aktuell()
        pruefe("nach dem Öffnen gleich, Hintergrund lesbar", inhalt() == vor and all(s.hintergrund_lesen(i) for i in s.hintergrund)); foto("ifc_geoeffnet")
        ort = AUS + "/zurueck.ifc"; Gui.runCommand("TGA_IFC"); start.neues_projekt(name="Zurück"); s = start.aktuell(); x = laden(ort)
        pruefe("Ausgabe liegt wieder beim Architekten", all(abs(x[k] - lage[k]) < 0.02 for k in lage) and len(el("wand")) == soll["wand"], x)
    except subprocess.CalledProcessError as f:
        print(f.stderr.decode()[-1500:], file=Z.LOG); pruefe("Ablauf", False)
    except Exception:
        traceback.print_exc(file=Z.LOG); pruefe("Ablauf", False)
    print("FERTIG" if not Z.fehler else f"{Z.fehler} FEHLER", file=Z.LOG); Z.LOG.flush(); os._exit(1 if Z.fehler else 0)


QtCore.QTimer.singleShot(1500, los)
