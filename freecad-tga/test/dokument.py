"""Läuft in freecadcmd: Projekt → FreeCAD-Dokument → Projekt, Rückgängig, Speichern und Laden."""
import json, math, os, sys, tempfile, time, traceback
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import FreeCAD as App
from tga import kern
from tga.dokument import Sitzung

fehler = 0


def pruefe(was, ok):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was, flush=True)


try:
    p = kern.ruf("beispiel", "beispielProjekt")
    p["elemente"][0]["auto"] = {"von": "test"}
    t = time.time()
    s = Sitzung.neu(p)
    print(f"        {len(s.projekt['elemente'])} Elemente angelegt in {time.time() - t:.2f} s")
    sortiert = lambda q: sorted(q["elemente"], key=lambda e: e["id"])
    pruefe("Elemente kommen unverändert zurück, auch Zusatzfelder", sortiert(s.lesen()) == sortiert(kern.pruefen(p)[0]))
    ohne = [o.Label for o in s.nachId.values() if o.Typ in ("wand", "leitung", "strang", "gegenstand", "raum", "oeffnung") and o.Shape.isNull()]
    pruefe("alle Bauteile haben einen 3D-Körper " + str(ohne), not ohne)
    n = len(s.projekt["elemente"])
    ids = s.kern_aendern("Maßketten", "bearbeiten", "autoMasse", "eg")
    pruefe("Kern-Funktion ändert das Dokument", len(ids) > 0 and all(i in s.nachId for i in ids))
    s.doc.undo(); s.rueckgaengig()
    pruefe("ein Schritt Rückgängig stellt alles her", len(s.projekt["elemente"]) == n and sortiert(s.projekt) == sortiert(kern.pruefen(p)[0]))
    s.doc.redo(); s.rueckgaengig()
    pruefe("Wiederholen", all(i in s.nachId for i in ids))
    l = next(e for e in s.projekt["elemente"] if e["typ"] == "leitung")
    o = s.nachId[l["id"]]
    o.Nennweite = 125; s.nachziehen()
    e = next(e for e in s.projekt["elemente"] if e["id"] == l["id"])
    pruefe("Nennweite im Eigenschaften-Fenster ändert die Daten und gilt als fest", e["dn"] == 125 and e["dnFest"] and "125" in o.Label)
    pruefe("Rohrart steht im Eigenschaften-Fenster auf Vorgabe", o.Rohrart == "Vorgabe" and "HT-Rohr" in o.getEnumerationsOfProperty("Rohrart"))
    o.Rohrart = "KG-Rohr"; s.nachziehen(); e = next(e for e in s.projekt["elemente"] if e["id"] == l["id"])
    pruefe("Rohrart im Eigenschaften-Fenster landet in den Daten", e["rohrart"] == "kg" and o.Rohrart == "KG-Rohr")
    o.removeProperty("Rohrart"); o.addProperty("App::PropertyString", "Material"); s.lesen()
    pruefe("Datei aus der Zeit vor den Rohrarten bekommt das Feld nach", o.Rohrart == "KG-Rohr" and not hasattr(o, "Material"))
    # An der Außenwand steht von selbst eine Vorwand. Hier zählen die Scheiben allein, darum zuerst „in der Wand“.
    d = next(e for e in s.projekt["elemente"] if e.get("art") == "wanne"); s.nachId[d["id"]].Einbau = "in der Wand (Schlitz)"; s.nachziehen(); o2 = s.nachId[d["id"]]; hoch = o2.Shape.BoundBox.ZMax
    wc = next((s.nachId[e["id"]] for e in s.projekt["elemente"] if e.get("art") == "wc"), None)
    pruefe("Wanne hat zwei Wandscheiben auf 0,70 m, das WC keine Einstellung dafür", len(o2.Shape.Solids) == 5 and abs(hoch - o2.Shape.BoundBox.ZMin - 726) < 1 and not hasattr(wc, "OhneWandscheiben"))
    o2.OhneWandscheiben = True; s.nachziehen(); weg = len(o2.Shape.Solids) == 1 and next(e for e in s.lesen()["elemente"] if e["id"] == d["id"])["ohneScheiben"]
    o2 = s.nachId[d["id"]]; o2.OhneWandscheiben = False; s.nachziehen()
    pruefe("Wandscheiben lassen sich je Gegenstand abschalten und wieder einschalten", weg and len(s.nachId[d["id"]].Shape.Solids) == 5)
    wt = next(e for e in s.projekt["elemente"] if e.get("art") == "waschtisch"); el = lambda: next(e for e in s.projekt["elemente"] if e["id"] == wt["id"]); auto = len(s.nachId[wt["id"]].Shape.Solids); s.nachId[wt["id"]].Einbau = "in der Wand (Schlitz)"; s.nachziehen(); koerper = len(s.nachId[wt["id"]].Shape.Solids)
    s.nachId[wt["id"]].Einbau = "in der Vorwand"; s.nachziehen(); vw = el(); oV = s.nachId[wt["id"]]
    pruefe("Eigenschaft Einbau: Vorwand als Körper, Gegenstand rückt vor", vw.get("einbau") == "vorwand" and vw["vorwand"] >= 0.12 and oV.Einbau == "in der Vorwand" and len(oV.Shape.Solids) == koerper + 1)
    oV.Einbau = "automatisch"; s.nachziehen(); pruefe("Einbau automatisch: Das Programm entscheidet wieder", "einbauWahl" not in el() and el().get("einbau") == wt.get("einbau") and len(s.nachId[wt["id"]].Shape.Solids) == auto)
    vor = next(e for e in s.projekt["elemente"] if e["id"] == l["id"])["punkte"]
    o.Placement = App.Placement(App.Vector(500, 0, 0), App.Rotation()); s.nachziehen()
    e = next(e for e in s.projekt["elemente"] if e["id"] == l["id"])
    q = e["punkte"]
    pruefe("Verschieben in FreeCAD landet in den Daten, angeschlossene Enden bleiben dran", any(abs(k[0] - vor[1][0] - 0.5) < 1e-6 and abs(k[1] - vor[1][1]) < 1e-6 for k in q) and q[0][:2] == vor[0][:2] and q[-1][:2] == vor[-1][:2] and o.Placement.isIdentity())
    # Leitung mit echten Höhen (in 3D verlegt): Hoehe hebt sie, das senkrechte Stück behält seinen Anschluss
    neu3 = json.loads(json.dumps(s.projekt)); e3 = next(e for e in neu3["elemente"] if e["id"] == l["id"])
    e3.update({"punkte": [[1, 1, 0.5], [1, 1, -0.08], [3, 1, -0.08]], "z": -0.08}); e3.pop("abschnitte", None); s.aendern("3D", neu3)
    o = s.nachId[l["id"]]; b = o.Shape.BoundBox; pruefe("senkrechtes Stück ist als Körper da", b.ZLength > 550)
    o.Hoehe = -0.03; s.nachziehen(); e = next(e for e in s.projekt["elemente"] if e["id"] == l["id"])
    pruefe("Hoehe hebt eine Leitung mit echten Höhen", [q[2] for q in e["punkte"]] == [0.5, -0.03, -0.03] and e["z"] == -0.03)
    w = next(e for e in s.projekt["elemente"] if e["typ"] == "oeffnung")["wand"]
    s.doc.removeObject(s.nachId[w].Name); s.lesen()
    pruefe("mit der Wand verschwinden ihre Fenster und Türen", not any(e.get("wand") == w for e in s.projekt["elemente"]))
    from tga import fangen
    R = fangen.Raster(); R.strecke((0, 0), (4, 0), "a"); R.strecke((1, -1), (1, 2), "b"); R.zug([(6 + math.cos(i * math.pi / 8), 1 + math.sin(i * math.pi / 8)) for i in range(16)], True, "k"); alles = set(fangen.ARTEN)
    f = lambda x, y, **o: (fangen.suche([R], (x, y), 0.1, o.pop("an", alles), **o) or [None, None])[:2]; gleich = lambda e, q, art: e[1] == art and fangen.a(e[0], q) < 1e-6
    pruefe("Objektfang: Ecke, Schnittpunkt, Mitte, Mittelpunkt, Kante", gleich(f(0.05, 0.05), (0, 0), "ecke") and gleich(f(1.04, 0.04), (1, 0), "schnitt") and gleich(f(2.03, 0.04), (2, 0), "mitte") and gleich(f(6.05, 1.02), (6, 1), "zentrum") and gleich(f(3.3, 0.05), (3.3, 0), "kante"))
    pruefe("Objektfang: ausgeschaltete Arten und eigene Teile zählen nicht", f(3.3, 0.05, ohne={"a"})[0] is None and f(0.05, 0.05, an=set())[0] is None)
    datei = os.path.join(tempfile.mkdtemp(), "haus.FCStd")
    vorher = sortiert(s.projekt); s.doc.saveAs(datei); App.closeDocument(s.doc.Name); Sitzung.offen.clear()
    t = time.time(); d = App.openDocument(datei); s = Sitzung.von(d)
    pruefe(f"Speichern und Laden ({time.time() - t:.2f} s)", sortiert(s.projekt) == vorher)
except Exception:
    traceback.print_exc(); fehler += 1
print("FERTIG" if not fehler else f"{fehler} FEHLER", flush=True)
os._exit(1 if fehler else 0)
