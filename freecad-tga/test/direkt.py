"""Läuft in FreeCAD mit Oberfläche: Beispielhaus öffnen und Teile direkt mit der Maus anfassen, wie jemand, der aus AutoCAD kommt."""
import json, os, sys, traceback
sys.path[:0] = [os.environ["TGA_ORDNER"], os.environ["TGA_ORDNER"] + "/test"]
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtGui, QtTest, QtWidgets
from PySide6.QtCore import Qt
from maus import Maus, ruhe
TEIL = os.environ.get("TGA_TEIL", "")  # „grundriss“ oder „dreid“: nur diese Hälfte, dann gehen beide nebeneinander
LOG = open(f"/tmp/tga-direkt{TEIL}.txt", "w", buffering=1)
fehler = 0


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def foto(name):
    ruhe(250); os.makedirs("/tmp/tga-bilder", exist_ok=True); Gui.getMainWindow().grab().save(f"/tmp/tga-bilder/direkt-{name}.png")


def los():
    try:
        Gui.activateWorkbench("TGA"); ruhe(400)
        from tga import ansicht, bruecke, direkt, kern, start, stil, tafel, werkzeuge
        Gui.runCommand("TGA_Beispiel"); ruhe(1200)
        s = start.aktuell(); m = Maus(s); L, D = Qt.MouseButton.LeftButton, lambda: direkt._da[s.doc.Name]
        el = lambda i: next((e for e in s.projekt["elemente"] if e["id"] == i), None)
        wahl = lambda: [json.loads(o.Daten)["id"] for o in Gui.Selection.getSelection()]
        zeig = lambda: tafel._tafel.hinweis.text()
        finde = lambda medium, *q: next(e["id"] for e in s.projekt["elemente"] if e["typ"] == "leitung" and e["geschoss"] == s.geschoss and e["medium"] == medium and any(werkzeuge._a(q, k) < 0.02 for k in e["punkte"]))
        def lose():
            n = kern.ruf("modell", "netz", s.projekt, {}); return sorted([k["geschoss"], *(round(x, 2) for x in k["p"][:2])] for k in n["knoten"] if k["id"] in n["offen"])
        sys.excepthook = lambda *a: (traceback.print_exception(*a, file=LOG), pruefe("kein Fehler im Hintergrund", False))
        def zurueck(): Gui.runCommand("Std_Undo"); ruhe(250)
        def zug(a, b, tasten=Qt.KeyboardModifier.NoModifier, vor_dem_loslassen=None):
            m.hin(*a); m._e(QtCore.QEvent.Type.MouseButtonPress, m.ort(*a), L, L, tasten); ruhe()
            for i in (0.1, 0.4, 0.8, 1):
                m._e(QtCore.QEvent.Type.MouseMove, m.ort(a[0] + (b[0] - a[0]) * i, a[1] + (b[1] - a[1]) * i), Qt.MouseButton.NoButton, L, tasten); ruhe(25)
            if vor_dem_loslassen: vor_dem_loslassen()
            m._e(QtCore.QEvent.Type.MouseButtonRelease, m.ort(*b), L, Qt.MouseButton.NoButton, tasten); ruhe(250)

        s0 = json.dumps(s.projekt["elemente"], sort_keys=True); offen0 = lose()
        gleich = lambda: json.dumps(s.projekt["elemente"], sort_keys=True) == s0
        v = finde("hvl", 3.7, 0.9); h = finde("hvl", 8.78, 0.9)
        hk = next(e for e in s.projekt["elemente"] if e.get("art") == "heizkoerper" and e["geschoss"] == s.geschoss and e["p"][0] > 7)
        x0, y0 = hk["p"][:2]
        if TEIL != "dreid":
            # --- allererster Griff nach dem Öffnen: Fenster „Eigenschaften“ darf die Zeichnung nicht unter der Maus wegschieben
            b0, b1 = m.w.width(), []; zug((3.7, 3.0), (4.6, 3.1), vor_dem_loslassen=lambda: (ruhe(300), b1.append(m.w.width())))
            pruefe("erster Zug ohne Klick davor: Zeichnung bleibt stehen, Leitung landet an der Maus", b1 == [b0] and abs(max(q[0] for q in el(v)["punkte"]) - 4.6) < 0.03, (b0, b1, el(v)["punkte"]))
            from tga import eigenschaften; ruhe(300); pruefe("danach zeigt „Eigenschaften“ die Leitung", eigenschaften._fenster and eigenschaften._fenster.ids == [v], eigenschaften._fenster and eigenschaften._fenster.ids); zurueck(); Gui.Selection.clearSelection(); ruhe(300)
            # --- Leitung anklicken: gewählt, Griffe da, Hinweis da
            m.klick(3.7, 3.9); ruhe(300); foto("1-leitung-angeklickt")
            pruefe("Klick wählt die Leitung, Griffe und Hinweis erscheinen", v in wahl() and D().hand and D().hand.griffe() and "verschiebt die Strecke" in zeig(), (wahl(), zeig()))
            pruefe("Anklicken ändert nichts", gleich())
            # --- Doppelklick: Griffe bleiben, bis man fertig ist (in der Zeichnung kam er früher nie an)
            def doppel(*q): o = m.ort(*q); m.klick(*q); m._e(QtCore.QEvent.Type.MouseButtonDblClick, o, L, L); ruhe(40); m._e(QtCore.QEvent.Type.MouseButtonRelease, o, L, Qt.MouseButton.NoButton); ruhe(300)
            for was, q in (("Leitung", (3.7, 3.9)), ("Wand", (0.7, 0.18))):
                Gui.Selection.clearSelection(); ruhe(500); doppel(*q); pruefe(f"Doppelklick auf {was} zeigt die Griffe zum Ziehen", werkzeuge.aktiv is not None and werkzeuge.aktiv.name == "griffe", werkzeuge.aktiv); werkzeuge.beenden(); ruhe(200)
            # --- Strecke ziehen, ohne vorher auszuwählen
            Gui.Selection.clearSelection(); ruhe(200)
            zug((3.7, 3.0), (4.6, 3.1), vor_dem_loslassen=lambda: foto("2-strecke-ziehen"))
            x = [q[0] for q in el(v)["punkte"]]
            pruefe("Drücken und Ziehen verschiebt die Strecke parallel", abs(sorted(x)[-1] - 4.6) < 0.03 and wahl() == [v], (el(v)["punkte"], wahl()))
            pruefe("Abzweige hängen noch dran, nichts ist lose geworden", lose() == offen0 and werkzeuge.aktiv is None, (offen0, lose()))
            foto("3-strecke-verschoben")
            zurueck(); pruefe("ein Rückgängig stellt alles wieder her", gleich(), "")
            Gui.runCommand("Std_Redo"); ruhe(250); pruefe("Wiederholen", abs(max(q[0] for q in el(v)["punkte"]) - 4.6) < 0.03); zurueck()
            # --- Ecke am Punkt ziehen
            Gui.Selection.clearSelection(); m.klick(6, 0.9); ruhe(300)
            pruefe("waagerechte Strecke gewählt", wahl() == [h], wahl())
            zug((8.78, 0.9), (8.78, 1.6), vor_dem_loslassen=lambda: foto("4-ecke-ziehen"))
            pruefe("Ecke gezogen", abs(max(q[1] for q in el(h)["punkte"]) - 1.6) < 0.05, el(h)["punkte"]); zurueck()
            # --- Griff anklicken, Abstand tippen
            ruhe(500); m.klick(8.78, 0.9); pruefe("angeklickter Griff hängt am Zeiger", werkzeuge.aktiv and werkzeuge.aktiv.klebt); m.hin(8.78, 1.5); m.taste("0", ",", "5", "Return"); ruhe(300)
            pruefe("Abstand getippt", abs(max(q[1] for q in el(h)["punkte"]) - 1.4) < 0.01 and werkzeuge.aktiv is None, el(h)["punkte"]); zurueck()
            # --- Esc mitten im Ziehen
            zug((6, 0.9), (6, 2), vor_dem_loslassen=lambda: m.taste("Escape")); pruefe("Esc beim Ziehen lässt alles, wie es war", gleich() and werkzeuge.aktiv is None)
            zug((6, 0.9), (6, 0.9 + 1e-3)); pruefe("ein Zittern beim Klick verschiebt nichts", gleich())
            # --- Heizkörper
            Gui.Selection.clearSelection(); m.klick(x0, y0 + 0.12); ruhe(300); foto("5-heizkoerper-angeklickt")
            pruefe("Heizkörper gewählt, runder Griff da", wahl() == [hk["id"]] and D().hand.dreher() and "Leertaste" in zeig(), (wahl(), zeig()))
            zug((x0, y0 + 0.12), (x0 - 0.75, y0 + 0.3), vor_dem_loslassen=lambda: foto("6-heizkoerper-ziehen"))
            pruefe("Heizkörper rutscht an der Wand entlang, Leitungen kommen mit", abs(el(hk["id"])["p"][0] - x0 + 0.75) < 0.03 and abs(el(hk["id"])["p"][1] - y0) < 0.002 and lose() == offen0, (el(hk["id"])["p"], (offen0, lose()))); foto("7-heizkoerper-verschoben"); zurueck()
            zug((x0, y0 + 0.12), (9.85, 2.0), vor_dem_loslassen=lambda: foto("8-andere-wand")); e = el(hk["id"])
            pruefe("Heizkörper an die Nachbarwand: dreht sich mit dem Rücken zur Wand", abs((e["drehung"] - hk["drehung"]) % 360 - 90) < 0.1 and lose() == offen0, (e, (offen0, lose()))); foto("9-an-anderer-wand"); zurueck()
            # --- Drehen: Leertaste, Griff
            m.w.setFocus(); m.taste(" "); ruhe(300); pruefe("Leertaste dreht um 90°", abs((el(hk["id"])["drehung"] - hk["drehung"]) % 360 - 90) < 0.1, el(hk["id"])); foto("10-leertaste"); zurueck()
            g = D().hand.dreher()[1]; zug(g, (x0 + 0.6, y0 + 0.62), vor_dem_loslassen=lambda: foto("11-drehen")); pruefe("runder Griff dreht in 15°-Schritten", el(hk["id"])["drehung"] % 15 == 0 and el(hk["id"])["drehung"] != hk["drehung"], el(hk["id"])["drehung"]); zurueck()
            # --- Strg löst von den Leitungen, danach steht eine Warnung da
            zug((x0, y0 + 0.12), (x0, y0 + 2), Qt.KeyboardModifier.ControlModifier); pruefe("mit Strg bleiben die Leitungen liegen, mit Warnung", len(lose()) > len(offen0) and "nicht mehr angeschlossen" in zeig(), ((offen0, lose()), zeig())); foto("12-warnung"); zurueck()
            # --- Ungünstig: Leitung durch den Speicher, Heizkörper hinaus
            sp = next(e for e in s.projekt["elemente"] if e.get("art") == "speicher"); k = finde("twk", 0.85, 7.05)
            zug((2.0, 7.05), (2.0, sp["p"][1] - 0.3), vor_dem_loslassen=lambda: foto("13-durch-speicher")); pruefe("Leitung durch den Speicher: Warnung, Rückgängig genügt", "läuft durch" in zeig(), (zeig(), el(k)["punkte"])); zurueck()
            zug((x0, y0 + 0.12), (x0 + 0.3, -1.5)); pruefe("Heizkörper nach draußen: Warnung", "außerhalb" in zeig(), (zeig(), el(hk["id"]))); zurueck(); pruefe("wieder wie am Anfang", gleich())
            # --- Teile übereinander: Tab nimmt das nächste
            wasch = next((e, k) for e in s.projekt["elemente"] if e["typ"] == "gegenstand" and e["geschoss"] == s.geschoss for l in s.projekt["elemente"] if l["typ"] == "leitung" and l["geschoss"] == s.geschoss for k in l["punkte"] if {e["id"], l["id"]} <= set(D().alle_treffer(k)) and not any(i == x["id"] for x in s.projekt["elemente"] if x["typ"] == "strang" for i in D().alle_treffer(k)))
            Gui.Selection.clearSelection(); m.klick(*wasch[1][:2]); ruhe(300); eins = wahl(); pruefe("übereinander: der Gegenstand geht vor seiner eigenen Leitung, Hinweis auf Tab", eins == [wasch[0]["id"]] and "Tab" in zeig(), (eins, zeig()))
            gesehen = list(eins)
            for _ in D().stapel[1:]: m.taste("Tab"); ruhe(200); gesehen += wahl()
            pruefe("Tab geht alle Teile an der Stelle durch", wasch[0]["id"] in gesehen and set(gesehen) == set(D().stapel), gesehen)
            r = next(i for i in gesehen if el(i)["typ"] == "leitung"); vor = el(r)["punkte"], el(wasch[0]["id"])["p"]; D()._waehlen(s.nachId[r]); ruhe(300)
            q = wasch[1]; zug(q[:2], (q[0] + 0.3, q[1] + 0.3)); pruefe("mit Tab gewählte Leitung lässt sich auch auf dem Gegenstand ziehen", el(r)["punkte"] != vor[0] and el(wasch[0]["id"])["p"] == vor[1], (vor, el(r)["punkte"])); zurueck()
            # --- Beschriftung, Strang
            t = next(e for e in s.projekt["elemente"] if e["typ"] == "text" and e["geschoss"] == s.geschoss and D().treffer(e["p"]) == e["id"]); zug(t["p"][:2], (t["p"][0] + 0.4, t["p"][1] + 0.3))
            pruefe("Beschriftung ziehen", abs(el(t["id"])["p"][0] - t["p"][0] - 0.4) < 0.03, (t["p"], el(t["id"])["p"])); zurueck()
            st = next(e for e in s.projekt["elemente"] if e["typ"] == "strang" and e["medium"] == "hvl" and e["geschoss"] == s.geschoss); zug(st["p"][:2], (st["p"][0] + 0.5, st["p"][1] - 0.4)); alle = [e["p"][:2] for e in s.projekt["elemente"] if e["typ"] == "strang" and e["strang"] == st["strang"]]
            pruefe("Steigstrang zieht in beiden Geschossen um", len(alle) == 2 and alle[0] == alle[1] != st["p"][:2] and lose() == offen0, (alle, (offen0, lose()))); zurueck()
            # --- Mehrere, Strg-Klick, freie Fläche, Wand
            Gui.Selection.clearSelection(); m.klick(6, 0.9); o = m.ort(6, 0.7)
            for a, k in ((QtCore.QEvent.Type.MouseButtonPress, L), (QtCore.QEvent.Type.MouseButtonRelease, Qt.MouseButton.NoButton)): m._e(a, o, L, k, Qt.KeyboardModifier.ControlModifier)
            ruhe(300); pruefe("Strg-Klick nimmt eine zweite Leitung dazu", len(wahl()) == 2, wahl()); beide = wahl(); vor = [el(i)["punkte"] for i in beide]
            zug((6, 0.9), (6, 1.5)); pruefe("beide zusammen verschoben", all(el(i)["punkte"] != p for i, p in zip(beide, vor)) and lose() == offen0, (offen0, lose())); foto("14-zwei-zusammen"); zurueck()
            ruhe(400); m.taste("Escape"); ruhe(300); pruefe("Esc hebt die Auswahl auf", not wahl() and not D().hand and "Medium wählen" in zeig(), (wahl(), zeig()))
            m.klick(0.7, 0.18); ruhe(300); pruefe("Wand lässt sich weiter anklicken, hat aber keine Ziehgriffe", [el(i)["typ"] for i in wahl()] == ["wand"] and not D().hand.griffe(), wahl())
            zug((0.7, 0.18), (0.7, 1)); pruefe("Wände verrutschen nicht aus Versehen", gleich())
            # --- Festgehalten und automatisch verlegt
            Gui.Selection.clearSelection(); s.nachId[h].Festgehalten = True; ruhe(400); zug((6, 0.9), (6, 1.4)); pruefe("festgehaltene Leitung: von Hand ziehen geht, sie bleibt festgehalten", abs(max(q[1] for q in el(h)["punkte"]) - 1.4) < 0.03 and el(h)["fest"], el(h)); zurueck(); zurueck()
            r = finde("hrl", 8.86, 0.7); s.aendern("Automatisch verlegt", lambda p: next(e for e in p["elemente"] if e["id"] == r).update(auto={"lauf": "x", "spur": kern.ruf("routing", "spur", el(r)["punkte"])})); vorher = kern.ruf("routing", "vonHandGeaendert", el(r)); zug((6, 0.7), (6, 1.3))
            pruefe("automatisch verlegte Leitung: ziehen geht, gilt danach als von Hand geändert", not vorher and abs(max(q[1] for q in el(r)["punkte"]) - 1.3) < 0.03 and kern.ruf("routing", "vonHandGeaendert", el(r)) and lose() == offen0, (el(r), (offen0, lose()))); zurueck(); zurueck(); pruefe("nach Rückgängig wieder wie am Anfang", gleich())
            # --- Einbauteil bleibt auf der Leitung
            s.aendern("Ventil", lambda p: p["elemente"].append(kern.ruf("modell", "neuesElement", "gegenstand", {"id": "ven", "geschoss": s.geschoss, "art": "tw_absperr", "p": [2.0, 7.05]}))); ruhe(300)
            zug((2.0, 7.05), (1.4, 6.7)); pruefe("Ventil lässt sich nur entlang seiner Leitung schieben", abs(el("ven")["p"][0] - 1.4) < 0.03 and abs(el("ven")["p"][1] - 7.05) < 0.002, el("ven")["p"]); zurueck(); zurueck()
            # --- Zoomen: Griffe bleiben gleich groß; Löschen mit Entf; anderes Geschoss; anderes Werkzeug
            m.klick(6, 0.9); ruhe(300); d0 = D().mass; k = m.v.getCameraNode(); k.height = k.height.getValue() / 3; m.hin(4, 4); ruhe(200); pruefe("nach dem Zoomen passen die Griffe", abs(D().mass - d0 / 3) < 1e-6 * d0 + 0.01, (d0, D().mass)); Gui.SendMsgToActiveView("ViewFit"); ruhe(200)
            n = len(s.projekt["elemente"]); Gui.getMainWindow().activateWindow(); m.w.setFocus(); QtTest.QTest.keyClick(Gui.getMainWindow().windowHandle(), Qt.Key.Key_Delete); ruhe(400); pruefe("Entf löscht die gewählte Leitung samt Beschriftung", el(h) is None and not D().hand and len(s.projekt["elemente"]) < n, len(s.projekt["elemente"]) - n)
            if el(h) is None: zurueck()
            Gui.Selection.clearSelection(); m.klick(6, 0.9); werkzeuge.starten("leitung", {"medium": "twk"}); ruhe(200); pruefe("Zeichenwerkzeug: Griffe verschwinden, Klick zeichnet", D().hand is None); m.klick(4, 4); m.klick(5, 4); m.rechts(5, 4); m.taste("Escape"); ruhe(200); pruefe("gezeichnet wird wie bisher", len(s.projekt["elemente"]) > n - 1 and not gleich()); zurueck()
            Gui.Selection.clearSelection(); m.klick(6, 0.9); ruhe(200); Gui.runCommand("TGA_Hoeher"); ruhe(300); foto("17-obergeschoss"); pruefe("anderes Geschoss: keine Griffe von unten", D().wurzel.getNumChildren() == 1); Gui.runCommand("TGA_Tiefer"); ruhe(300)
        if TEIL != "grundriss":
            # --- 3D
            Gui.Selection.clearSelection(); Gui.runCommand("TGA_DreiD"); ruhe(900); s3 = json.dumps(s.projekt["elemente"], sort_keys=True); w = m.w
            def px(q):  # Punkt im Raum (m) → Stelle im Fenster
                x, y = m.v.getPointOnViewport(App.Vector(*(k * 1000 for k in q))); b, h = m.v.getSize(); k = min(1, b / h)  # rechnet falsch, wenn die Zeichenfläche höher als breit ist
                return QtCore.QPointF((b / 2 + (x - b / 2) * k) / m.f, w.height() - 1 - (h / 2 + (y - h / 2) * k) / m.f)
            def maus3(art, o, k, kk): m._e(art, o, k, kk); ruhe(60)
            T, N = QtCore.QEvent.Type, Qt.MouseButton.NoButton
            def klick3(o): maus3(T.MouseMove, o, N, N); maus3(T.MouseButtonPress, o, L, L); maus3(T.MouseButtonRelease, o, L, N); ruhe(300)
            def zug3(a, b, vor=None):
                maus3(T.MouseButtonPress, a, L, L)
                for i in (0.2, 0.6, 1): maus3(T.MouseMove, a + (b - a) * i, N, L)
                if vor: vor()
                maus3(T.MouseButtonRelease, b, L, N); ruhe(500)
            def frei3():  # Stelle, an der von der langen Vorlaufleitung wirklich etwas zu sehen ist
                for y in (3.0, 2.0, 4.0, 1.5, 4.5, 3.5):
                    for dz in (0, 0.01, 0.02):
                        q = (3.7, y, (el(v)["z"] or 0) + dz); o = px(q); x, yy = D().ort(QtGui.QMouseEvent(T.MouseMove, o, o, N, N, Qt.KeyboardModifier.NoModifier))
                        if D().treffer3d(x, yy)[0] == v: return q
            q = frei3(); foto("18-3d"); pruefe("Leitung ist in 3D zu treffen, auch hinter durchscheinenden Wänden", q is not None, el(v))
            if q:
                zug3(px(q), px((q[0] + 0.8, q[1], q[2]))); pruefe("3D: nicht Gewähltes verrutscht nicht", json.dumps(s.projekt["elemente"], sort_keys=True) == s3)
                klick3(px(q)); pruefe("3D: Klick wählt die Leitung", wahl() == [v] and "waagerecht" in zeig(), (wahl(), zeig()))
                zug3(px(q), px((q[0] + 0.8, q[1], q[2])), lambda: foto("19-3d-ziehen")); pruefe("3D: Strecke waagerecht verschoben, Anschlüsse bleiben", abs(max(k[0] for k in el(v)["punkte"]) - 4.5) < 0.05 and lose() == offen0, (el(v)["punkte"], (offen0, lose()))); foto("20-3d-verschoben")
                zurueck(); pruefe("3D: Rückgängig", json.dumps(s.projekt["elemente"], sort_keys=True) == s3)
            kasten = s.nachId[hk["id"]].Shape.BoundBox; mitte = tuple(k / 1000 for k in kasten.Center); o = px(mitte); klick3(o); pruefe("3D: Heizkörper gewählt", wahl() == [hk["id"]], [el(i) for i in wahl()])
            if wahl() == [hk["id"]]:
                zug3(o, px((mitte[0] - 0.7, *mitte[1:])), lambda: foto("21-3d-heizkoerper")); pruefe("3D: Heizkörper an der Wand entlang", abs(el(hk["id"])["p"][0] - x0 + 0.7) < 0.08 and abs(el(hk["id"])["p"][1] - y0) < 0.002, el(hk["id"])["p"]); zurueck()
            Gui.runCommand("TGA_Plan"); ruhe(500)
            # --- Speichern, Öffnen; anderer Arbeitsbereich
            Gui.Selection.clearSelection(); zug((3.7, 3.0), (4.6, 3.1)); soll = el(v)["punkte"]; datei = "/tmp/tga-direkt-probe.FCStd"; s.doc.saveAs(datei); App.closeDocument(s.doc.Name); ruhe(500); App.openDocument(datei); ruhe(1200)
            s = start.aktuell(); m = Maus(s); pruefe("gespeichert und wieder geöffnet: Lage stimmt", el(v)["punkte"] == soll, el(v)["punkte"]); s0 = json.dumps(s.projekt["elemente"], sort_keys=True)
            zug((4.6, 3.0), (4.2, 3.0)); pruefe("in der geöffneten Datei geht das Ziehen auch", el(v)["punkte"] != soll, el(v)["punkte"]); zurueck()
            Gui.activateWorkbench("PartWorkbench"); ruhe(500); zug((4.6, 3.0), (4.2, 3.0)); pruefe("in anderen Arbeitsbereichen fasst TGA nichts an", gleich()); Gui.activateWorkbench("TGA"); ruhe(400)
    except Exception:
        traceback.print_exc(file=LOG); pruefe("Ablauf", False)
    print("FERTIG" if not fehler else f"{fehler} FEHLER", file=LOG); LOG.flush(); os._exit(1 if fehler else 0)


QtCore.QTimer.singleShot(1500, los)
