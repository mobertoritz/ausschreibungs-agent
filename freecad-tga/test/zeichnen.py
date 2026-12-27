"""Läuft in FreeCAD mit Oberfläche: bedient die Werkzeuge mit echten Maus- und Tastenereignissen."""
import json, os, sys, traceback
sys.path[:0] = [os.environ["TGA_ORDNER"], os.environ["TGA_ORDNER"] + "/test"]
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtGui, QtWidgets
from PySide6.QtCore import Qt
from maus import Maus, ruhe
LOG = open("/tmp/tga-" + {None: "zeichnen", "1": "hilfen"}.get(os.environ.get("TGA_NUR_MAUS"), os.environ.get("TGA_NUR_MAUS")) + ".txt", "w", buffering=1)  # hilfen.py und ifc.py benutzen die Maus mit
fehler = 0


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def foto(name):
    ruhe(250); os.makedirs("/tmp/tga-bilder", exist_ok=True); Gui.getMainWindow().grab().save(f"/tmp/tga-bilder/{name}.png")


def los():
    try:
        Gui.activateWorkbench("TGA"); ruhe(300)
        from tga import ansicht, bruecke, kern, start, tafel, werkzeuge
        p = kern.ruf("modell", "neuesProjekt", "Probehaus")
        g = {"name": "Erdgeschoss", "z": 0, "hoehe": 2.75, "waende": [{"id": "w1", "a": [0, 0], "b": [8, 0], "dicke": 0.3}, {"id": "w2", "a": [8, 0], "b": [8, 6], "dicke": 0.3}, {"id": "w3", "a": [8, 6], "b": [0, 6], "dicke": 0.3}, {"id": "w4", "a": [0, 6], "b": [0, 0], "dicke": 0.3}],
             "oeffnungen": [{"id": "f", "wand": "w1", "art": "fenster", "abstand": 4, "breite": 1.2, "hoehe": 1.3, "bruestung": 0.9}], "raeume": [{"name": "Bad", "umriss": [[0.15, 0.15], [7.85, 0.15], [7.85, 5.85], [0.15, 5.85]]}]}
        p, _ = kern.aendern(p, "modell", "geschossUebernehmen", g, {"geschoss": "eg"})
        p["geschosse"].append({"id": "og", "name": "Obergeschoss", "kurz": "OG", "z": 2.75, "hoehe": 2.75})
        s = start.neues_projekt(p); ruhe(500)
        m = Maus(s); el = lambda t: [e for e in s.projekt["elemente"] if e["typ"] == t]
        # Gegenstand an die Wand
        werkzeuge.starten("gegenstand", {"art": "wc"}); m.klick(2, 5.7); m.klick(5, 5.7); m.rechts(3, 3)
        wc = el("gegenstand")
        pruefe("WC rastet an der Wand ein und zeigt in den Raum", len(wc) == 2 and abs(wc[0]["p"][1] - 5.85) < 0.002 and abs(wc[0]["drehung"] - 180) < 0.01, wc)
        # Vorschau und gesetztes Teil liegen an derselben Stelle (sonst springt es beim Klick um die Vorwand)
        werkzeuge.starten("gegenstand", {"art": "waschtisch"}); W = werkzeuge.aktiv; gezeigt = []; zeige = W.zeige; W.zeige = lambda teile, *r: (gezeigt.append(teile), zeige(teile, *r)); n0 = len(el("gegenstand"))
        m.hin(3.4, 5.7); vorher = [x["p"] for x in gezeigt[-1]]; m.klick(3.4, 5.7); m.rechts(3, 3); neu = el("gegenstand")[-1]
        nachher = [x["p"] for x in kern.ruf("szene", "einzelTeile", {"massstab": s.projekt["massstab"], "layer": s.projekt["layer"], "elemente": []}, neu) if x.get("p")]
        pruefe("Vorschau zeigt den Gegenstand genau dort, wo er nach dem Klick steht", len(el("gegenstand")) == n0 + 1 and neu.get("vorwand") and vorher == nachher, (neu.get("einbau"), neu.get("vorwand"), vorher[:1], nachher[:1]))
        s.doc.undo(); s.doc.recompute(); ruhe(200)
        werkzeuge.starten("gegenstand", {"art": "heizkoerper"}); m.klick(3.9, 0.3); m.rechts(3, 3)
        pruefe("Heizkörper setzt sich mittig unters Fenster", abs(el("gegenstand")[-1]["p"][0] - 4) < 0.002, el("gegenstand")[-1])
        # Leitungen von Hand an die beiden runden Anschlüsse
        hk = el("gegenstand")[-1]; hv, hr = [next(x for x in kern.anschluesse(s.projekt, "eg") if x["el"] == hk["id"] and x["medium"] == n)["p"] for n in ("hvl", "hrl")]
        for n, q, y in (("hvl", hv, 1.6), ("hrl", hr, 1.75)):
            tafel._tafel._leitung(n); m.klick(q[0], y); m.klick(q[0] + 0.02, q[1] + 0.02); m.rechts(3, 3); m.taste("Escape")
        h = [e for e in el("leitung") if e["medium"] in ("hvl", "hrl")]
        pruefe("Vorlauf und Rücklauf enden getrennt am runden Anschluss", [e["punkte"][-1][:2] for e in h] == [hv[:2], hr[:2]], (h, hv, hr))
        pruefe("Leitungen laufen nicht durch den Heizkörper", kern.ruf("modell", "durchGeraete", s.projekt, "eg") == [], h); foto("heizkoerper")
        ids = [e["id"] for e in h] + [e["id"] for e in el("text")]; s.aendern("weg", lambda p: p.update(elemente=[e for e in p["elemente"] if e["id"] not in ids])); ruhe(200)
        # In der Ecke kommen die Anschlüsse auf die freie Seite
        werkzeuge.starten("gegenstand", {"art": "heizkoerper"}); m.klick(7.3, 0.3); m.rechts(3, 3); hk = el("gegenstand")[-1]
        pruefe("Heizkörper neben der Wand: Anschlüsse auf der freien Seite", hk["spiegel"] and all(x["p"][0] < hk["p"][0] for x in kern.anschluesse(s.projekt, "eg") if x["el"] == hk["id"]), hk)
        Gui.runCommand("Std_Undo"); ruhe(200)
        # Leitung vom Anschluss zum Strang
        a = [next(x for x in kern.anschluesse(s.projekt, "eg") if x["el"] == w["id"] and x["medium"] == "sw")["p"] for w in wc]
        tafel._tafel._leitung("sw"); m.klick(a[0][0] + 0.02, a[0][1] + 0.02); m.klick(a[0][0], 4.9); m.hin(6.5, 4.88); foto("leitung"); m.klick(7, 4.9); m.rechts(6, 3)
        l = el("leitung")
        pruefe("Leitung beginnt genau am Anschluss", len(l) == 1 and l[0]["punkte"][0][:2] == a[0][:2], l)
        pruefe("Leitung ist gerade und beschriftet", len(l[0]["punkte"]) == 3 and abs(l[0]["punkte"][1][1] - l[0]["punkte"][2][1]) < 1e-6 and len(el("text")) == 1, (l, el("text")))
        m.klick(a[1][0], a[1][1]); m.klick(a[1][0] + 0.03, 4.88)  # Abzweig: endet von selbst auf der Leitung
        pruefe("Abzweig rastet auf der Hauptleitung ein", len(el("leitung")) == 2 and werkzeuge.aktiv and not werkzeuge.aktiv.punkte, el("leitung"))
        n = kern.ruf("modell", "netz", s.projekt, {"medien": ["sw"]})
        pruefe("beide WCs hängen an einem Netz", len(n["netze"]) == 1 and len(n["offen"]) == 1, n["netze"])
        m.taste("Escape")
        # genaue Länge tippen
        tafel._tafel._leitung("twk"); m.klick(1, 1); m.hin(3, 1.05); m.taste("2", ",", "5", "Return"); m.rechts(3, 1); m.taste("Escape")
        q = el("leitung")[-1]["punkte"]
        pruefe("getippte Länge 2,5 m", abs(q[-1][0] - q[0][0] - 2.5) < 1e-6 and abs(q[-1][1] - q[0][1]) < 1e-6, q)
        pruefe("Werkzeug ist beendet", werkzeuge.aktiv is None)
        # Steigstrang mit Dialog
        def dialog():
            d = QtWidgets.QApplication.activeModalWidget(); foto("strang"); d.accept()
        werkzeuge.optionen.update(medium="sw", pfeil="ab_lueftung"); QtCore.QTimer.singleShot(400, dialog)
        werkzeuge.starten("strang"); m.klick(7.01, 4.9); m.taste("Escape")
        st = el("strang")
        pruefe("Strang steht in beiden Geschossen", len(st) == 2 and {x["geschoss"] for x in st} == {"eg", "og"} and st[0]["strang"] == st[1]["strang"], st)
        n = kern.ruf("modell", "netz", s.projekt, {"medien": ["sw", "lu"]})
        pruefe("Leitung ist mit dem Strang verbunden", not n["offen"], n["offen"])
        # Verschieben nimmt Leitungen mit
        Gui.Selection.addSelection(s.nachId[wc[0]["id"]]); ruhe(100); Gui.runCommand("TGA_Verschieben"); m.klick(2, 5.85); m.klick(3, 5.85)
        e = next(e for e in s.projekt["elemente"] if e["id"] == wc[0]["id"]); r = next(e for e in s.projekt["elemente"] if e["id"] == l[0]["id"])
        pruefe("verschobenes WC nimmt seine Leitung mit", abs(e["p"][0] - wc[0]["p"][0] - 1) < 0.05 and abs(r["punkte"][0][0] - e["p"][0]) < 0.002, (e["p"], r["punkte"]))
        # Bezugspunkt am Anschluss, Ziel auf der Wandkante neben der eigenen Ecke (18 cm): bündig vor der Wand, eigene Ecke fängt nicht
        an = next(x for x in kern.anschluesse(s.projekt, "eg") if x["el"] == e["id"] and x["medium"] == "sw")["p"]; x0 = e["p"][0]
        Gui.Selection.clearSelection(); Gui.Selection.addSelection(s.nachId[e["id"]]); ruhe(100); Gui.runCommand("TGA_Verschieben"); m.klick(*an[:2]); m.klick(an[0] - 0.21, 5.85)
        e = next(e for e in s.projekt["elemente"] if e["id"] == wc[0]["id"]); pruefe("WC kurz verschoben: bleibt vor der Wand, rastet nicht an sich selbst ein", abs(e["p"][1] - 5.85) < 0.002 and abs(e["p"][0] - x0 + 0.21) < 0.02, (e["p"], x0, an))
        s.doc.undo(); s.doc.recompute(); ruhe(200)
        # Griffe
        w = el("leitung")[2]; werkzeuge.starten("griffe", {"id": w["id"]}); b = w["punkte"][-1]
        ruhe(400)  # direkt nach einem Klick (unter 0,1 s) verschluckt FreeCAD den nächsten Tastendruck der Maus
        m.ziehe(b[:2], (b[0], 2)); m.taste("Escape")
        pruefe("Leitungsende mit der Maus gezogen", abs(next(e for e in s.projekt["elemente"] if e["id"] == w["id"])["punkte"][-1][1] - 2) < 0.03, (w, next(e for e in s.projekt["elemente"] if e["id"] == w["id"])))
        # Objektfang: Lage und Art unter dem Zeiger
        s0 = s.projekt; leer = lambda: s.aendern("leer", lambda p: p.update(elemente=[e for e in p["elemente"] if e["typ"] in ("wand", "oeffnung", "raum")]))
        leer(); ruhe(300); werkzeuge.starten("mass"); w = werkzeuge.aktiv
        def fang(x, y): m.hin(x, y); q, art, _ = w.fang(w.roh); return [round(q[0], 3), round(q[1], 3)], art
        r = w.r(); rund = lambda q, z: abs(q[0] - z[0]) < 0.003 and abs(q[1] - z[1]) < 0.003
        for name, ort, soll, art in (("Innenecke", (0.15 + r / 3, 0.15 + r / 3), (0.15, 0.15), "ecke"), ("Wandmitte", (0.15 + r / 4, 3 + r / 4), (0.15, 3), "mitte"), ("Wandkante", (0.15 + r / 4, 4.4), (0.15, 4.4), "kante")):
            q, da = fang(*ort); pruefe("fängt " + name, da == art and (rund(q, soll) if art != "kante" else abs(q[0] - soll[0]) < 0.003), (q, da))
        foto("fang"); m.klick(3, 3); q, da = fang(3 + r / 4, 5.85 + r / 4); pruefe("fängt das Lot vom letzten Punkt auf die Wand", da == "lot" and abs(q[0] - 3) < 0.02 and abs(q[1] - 5.85) < 0.003, (q, da)); foto("fang_lot")
        w.punkte = []; fang(0.15 + r / 4, 0.15 + r / 4); ruhe(650); fang(1.5, 1.2); pruefe("eine halbe Sekunde stehen bleiben merkt den Punkt", w.spuren and rund(w.spuren[0], (0.15, 0.15)), w.spuren); w.spuren = [(2.0, 2.0)]; q, da = fang(4.5, 2.0 + r / 3)
        pruefe("Flucht zu einem gemerkten Punkt", da == "flucht" and abs(q[1] - 2) < 0.003, (q, da, w.spuren)); foto("fang_flucht")
        w.spuren = []; m.taste("F3"); an = werkzeuge.optionen["fang_an"]; q, da = fang(0.15 + r / 4, 3 + r / 4); knopf = tafel._tafel.b_fang.isChecked(); m.taste("F3")
        pruefe("F3 schaltet den Objektfang aus und wieder an, der Knopf zieht nach", not an and da == "frei" and not knopf and werkzeuge.optionen["fang_an"] and tafel._tafel.b_fang.isChecked(), (an, da, knopf))
        werkzeuge.beenden()
        # Strecke ziehen: Abzweig, Anschluss
        def rohr(i, *pk): return kern.ruf("modell", "neuesElement", "leitung", {"id": i, "geschoss": "eg", "medium": "twk", "dn": 20, "punkte": [list(q) for q in pk]})
        st = kern.ruf("modell", "neuesElement", "strang", {"id": "st", "geschoss": "eg", "medium": "twk", "strang": "TWK 1", "p": [1, 3]})
        s.aendern("Rohre", lambda p: p["elemente"].extend([st, rohr("h", (1, 3), (6, 3), (6, 5)), rohr("z", (3, 5), (3, 3))])); ruhe(400)
        P = lambda i: next(e for e in s.projekt["elemente"] if e["id"] == i)["punkte"]; naeh = lambda a, b: len(a) == len(b) and all(abs(x - y) < 0.03 for q, k in zip(a, b) for x, y in zip(q, k))
        werkzeuge.starten("griffe", {"id": "h"}); foto("griffe"); m.ziehe((4.2, 3), (4.4, 2))
        pruefe("Strecke gezogen: Bogen am Strang, Abzweig kommt mit", naeh(P("h"), [[1, 3], [1, 2], [6, 2], [6, 5]]) and naeh(P("z"), [[3, 5], [3, 2]]), (P("h"), P("z")))
        ruhe(400); m.klick(4.2, 2); m.hin(4.2, 1.6); foto("griffe_vorschau"); m.taste("0", ",", "5", "Return"); ruhe(400)
        pruefe("Strecke anklicken und Abstand tippen", naeh(P("h"), [[1, 3], [1, 1.5], [6, 1.5], [6, 5]]), P("h"))
        ruhe(400); m.klick(4.2, 1.5); m.hin(4.2, 2.6); m.taste("Escape"); pruefe("Esc bricht nur das Ziehen ab", werkzeuge.aktiv is not None and naeh(P("h"), [[1, 3], [1, 1.5], [6, 1.5], [6, 5]]), P("h")); m.taste("Escape")
        pruefe("zweites Esc beendet", werkzeuge.aktiv is None)
        ruhe(400); Gui.Selection.addSelection(s.nachId["z"]); Gui.runCommand("TGA_Verschieben"); m.klick(3, 4); m.klick(4, 4)
        pruefe("Abzweig verschoben: rutscht auf der Hauptleitung entlang", naeh(P("z"), [[4, 5], [4, 1.5]]), P("z"))
        s.aendern("zurück", {**s0}); ruhe(400)
        # Tab wechselt den Knick, statt in ein anderes Fenster zu springen
        werkzeuge.starten("leitung", {"medium": "twk"}); m.klick(1, 1); v = werkzeuge.aktiv.variante; m.taste("Tab")
        pruefe("Tab kommt beim Leitungswerkzeug an", werkzeuge.aktiv.variante != v, v)
        werkzeuge.beenden()
        # Vorschläge durchschalten: nichts landet im Projekt, alte Leitungen sind solange ausgeblendet
        ruhe(300); from tga import vorschau
        n, l0, aus, gezeigt = s.nr, el("leitung")[0], [], []
        opt = lambda: {"titel": "Entwässerung", "weg": [l0["id"]], "liste": [{"name": f"V{i}", "text": f"{i} m", "teile": [{"p": [[1, 1, 0], [2 + i, 1, 0], [2 + i, 2, 0]], "raum": True, "farbe": "#8b4513"}]} for i in range(3)], "meldung": gezeigt.append}
        werkzeuge.starten("vorschau", opt(), aus.append)
        pruefe("alte Leitung ausgeblendet", not s.nachId[l0["id"]].ViewObject.Visibility)
        m.taste("Tab", "Shift"); foto("vorschlaege"); m.taste("Backtab", "Shift", "Shift")
        pruefe("Tab und Umschalt vor, Umschalt+Tab zurück", gezeigt == [0, 1, 2, 1, 2, 0], gezeigt)
        m.taste("Tab"); m.rechts(3, 3); pruefe("Rechtsklick beendet die Vorschau nicht", werkzeuge.aktiv is not None)
        m.taste("Return"); pruefe("Eingabetaste übernimmt, Projekt unverändert", aus == [{"i": 1}] and s.nr == n and werkzeuge.aktiv is None, (aus, s.nr, n))
        pruefe("alte Leitung wieder da", s.nachId[l0["id"]].ViewObject.Visibility)
        werkzeuge.starten("vorschau", opt(), aus.append); m.taste("Escape"); pruefe("Esc bricht ab", aus[-1] is None and s.nr == n, aus)
        # Bereich, Text, Maß
        aus = []; werkzeuge.starten("bereich", {"art": "trasse", "medien": ["twk"]}, aus.append); m.klick(1, 2.5); m.klick(6, 3.5); m.rechts(6, 3.5)
        pruefe("Bereich als Rechteck, Id kommt zurück", el("bereich") and aus == [el("bereich")[0]["id"]] and len(el("bereich")[0]["umriss"]) == 4, aus)
        werkzeuge.starten("mass"); m.klick(0.15, 5.85); m.klick(7.85, 5.85); m.rechts(7, 5); m.klick(4, 5.4); m.rechts(4, 5)
        pruefe("Maßkette", len(el("mass")) == 1 and el("mass")[0]["winkel"] == 0 and el("mass")[0]["punkte"] == [[0.15, 5.85], [7.85, 5.85]], el("mass"))
        pruefe("nach dem Werkzeug ist nichts versehentlich ausgewählt", not Gui.Selection.getSelection(), Gui.Selection.getSelection())
        ruhe(400); m.klick(1.5, 5.85); w = [json.loads(o.Daten)["typ"] for o in Gui.Selection.getSelection()]
        pruefe("ohne Werkzeug wählt ein Klick wieder aus", w == ["wand"], w); Gui.Selection.clearSelection()
        Gui.runCommand("TGA_Massketten"); ruhe(100); Gui.SendMsgToActiveView("ViewFit"); foto("plan")
        # Rückgängig über FreeCAD
        n = len(s.projekt["elemente"]); Gui.runCommand("Std_Undo"); ruhe(200)
        pruefe("Rückgängig über FreeCAD", len(s.projekt["elemente"]) < n, n)
        # Löschen über FreeCAD: Beschriftung geht mit, Rückgängig holt beides
        n = len(s.projekt["elemente"]); Gui.Selection.clearSelection(); Gui.Selection.addSelection(s.nachId[l[0]["id"]]); Gui.runCommand("Std_Delete"); ruhe(300)
        pruefe("Löschen nimmt die Beschriftung mit", len(s.projekt["elemente"]) == n - 2, len(s.projekt["elemente"]) - n)
        Gui.runCommand("Std_Undo"); ruhe(300); pruefe("Rückgängig holt beides zurück", len(s.projekt["elemente"]) == n, len(s.projekt["elemente"]) - n)
        # Layer nach vorn und hinten: Abwasser unter einen Warmwasserspeicher legen
        s1 = s.projekt; sp = kern.ruf("modell", "neuesElement", "gegenstand", {"id": "sp", "geschoss": "eg", "art": "speicher", "p": [4.2, 1.4]}); ab = kern.ruf("modell", "neuesElement", "leitung", {"id": "ab", "geschoss": "eg", "medium": "sw", "dn": 100, "punkte": [[3, 1.7], [6, 1.7]]})
        s.aendern("Speicher", lambda p: p["elemente"].extend([sp, ab])); ta = tafel._tafel; ta.reiter.setCurrentIndex(3); ruhe(300); foto("reihe_vorher")
        oben = lambda i: max(q[2] for n in range(s.nachId[i].ViewObject.Proxy.linien.getNumChildren()) for k in [s.nachId[i].ViewObject.Proxy.linien.getChild(n)] if hasattr(k, "getNumChildren") for j in range(k.getNumChildren()) if hasattr(k.getChild(j), "point") for q in k.getChild(j).point.getValues())
        Gui.Selection.clearSelection(); Gui.Selection.addSelection(s.nachId["ab"]); ruhe(300); pruefe("angeklicktes Teil wählt seinen Layer", ta._layer_wahl == "sw" and "ABW Schmutzwasser" in ta.l_reihe.text(), ta.l_reihe.text()); pruefe("ohne Einstellung liegt die Leitung oben", oben("ab") > oben("sp"))
        ta.b_reihe["zurueck"].click(); ta.b_reihe["zurueck"].click(); ruhe(300); Gui.Selection.clearSelection(); ruhe(200); foto("reihe_nachher")
        pruefe("Abwasser liegt unter dem Speicher", oben("ab") < oben("sp") and "unter" in ta.l_reihe.text(), (oben("ab"), oben("sp"), ta.l_reihe.text())); ta.layer_waehlen("twk"); ta.b_reihe["ganz_vor"].click(); pruefe("ganz nach vorne: steht oben in der Liste", ta._layer_id(0) == "twk" and ta._layer_wahl == "twk")
        ta.b_reihe["standard"].click(); ta.layer_waehlen("sw"); ta.b_reihe["standard"].click(); pruefe("übliche Reihenfolge ist zurück", oben("ab") > oben("sp") and not any("reihe" in l for l in s.projekt["layer"]) and not ta.b_reihe["standard"].isEnabled())
        ta.layer_waehlen("plan"); pruefe("hinterlegter Grundriss lässt sich nicht nach vorn legen", not ta.b_reihe["vor"].isEnabled() and "ganz hinten" in ta.l_reihe.text()); s.aendern("Speicher weg", lambda p: p.update(elemente=[e for e in p["elemente"] if e["id"] not in ("sp", "ab")])); ruhe(300)
        tafel._tafel.reiter.setCurrentIndex(1); foto("gegenstaende"); tafel._tafel.reiter.setCurrentIndex(3); foto("layer"); tafel._tafel.reiter.setCurrentIndex(4); foto("geschosse")
        ansicht.ansicht_wechseln(s, True); foto("dreid")
    except Exception:
        traceback.print_exc(file=LOG); pruefe("Ablauf", False)
    print("FERTIG" if not fehler else f"{fehler} FEHLER", file=LOG); LOG.flush(); os._exit(1 if fehler else 0)


if not os.environ.get("TGA_NUR_MAUS"):
    QtCore.QTimer.singleShot(1500, los)
