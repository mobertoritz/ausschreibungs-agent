"""Läuft in FreeCAD mit Oberfläche: Leitungspaket, Teilen, Kreuzen, Durchbruch, Schnitt, Gleiche, Einfärben, IFC, Raumbuch, auch mit leeren Eingaben."""
import json, os, sys, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ["TGA_NUR_MAUS"] = "1"
import zeichnen as Z
from zeichnen import Gui, App, Maus, QtCore, QtWidgets, foto, pruefe, ruhe


def dialog(fn, ms=350, rest=60):
    """Bedient den nächsten Dialog, sobald er offen ist (wartet auf langsamen Rechnern bis zu 20 Sekunden)."""
    def los():
        d = QtWidgets.QApplication.activeModalWidget()
        fn(d) if d else dialog(fn, ms, rest - 1) if rest else pruefe("Dialog ist aufgegangen", False)
    QtCore.QTimer.singleShot(ms, los)


def los():
    try:
        Gui.activateWorkbench("TGA"); ruhe(300)
        from tga import ansicht, befehle, bruecke, hilfen, kern, start, tafel, werkzeuge
        hinweise, ort = [], {"datei": ""}; befehle.fehler = lambda t: hinweise.append(t); befehle._speicherort = lambda s, endung, art: ort["datei"]
        # leeres Projekt: verständliche Hinweise statt leerer Dateien
        s = start.neues_projekt(name="Leer"); ruhe(300)
        for b, wort in (("Raumbuch", "Räume"), ("IFC", "leer"), ("Gleiche", "anklicken")):
            hinweise.clear(); Gui.runCommand("TGA_" + b); pruefe(f"{b} ohne Inhalt erklärt, was fehlt", len(hinweise) == 1 and wort in hinweise[0], hinweise)
        t = tafel._tafel; t.reiter.setCurrentIndex(2); t.f_farbe.setCurrentIndex(t.f_farbe.findData("dn")); ruhe(100)
        pruefe("Einfärben ohne Leitungen sagt es", "keine Leitungen" in t.legende.text(), t.legende.text())
        start.neues_projekt(kern.ruf("beispiel", "beispielProjekt")); s = start.aktuell(); ruhe(600); Gui.SendMsgToActiveView("ViewFit"); ruhe(200)
        m = Maus(s); el = lambda t: [e for e in s.projekt["elemente"] if e["typ"] == t]; nach = lambda i: next(e for e in s.projekt["elemente"] if e["id"] == i)
        # Leitungspaket
        n0 = len(el("leitung")); t.reiter.setCurrentIndex(0); t.f_paket.setCurrentIndex(t.f_paket.findData("wasser3"))
        k = t.findChild(QtWidgets.QPushButton, "werkzeug_paket"); k.click(); pruefe("Paket-Knopf ist gedrückt", werkzeuge.aktiv and werkzeuge.aktiv.name == "paket" and k.isChecked())
        m.klick(1.2, 1.2); m.klick(3.7, 1.2); m.hin(3.7, 3); foto("h_paket"); m.klick(3.7, 3); m.rechts(3, 3); neu = el("leitung")[n0:]
        pruefe("drei Leitungen mit gleichem Abstand", [e["medium"] for e in neu] == ["twk", "tww", "twz"] and all(len(e["punkte"]) == 3 for e in neu) and abs(abs(neu[0]["punkte"][0][1] - neu[1]["punkte"][0][1]) - 0.1) < 1e-6, neu)
        n = s.nr; k = t.findChild(QtWidgets.QPushButton, "werkzeug_paket"); m.rechts(3, 3); pruefe("Rechtsklick ohne Punkte beendet, nichts angelegt", werkzeuge.aktiv is None and s.nr == n)
        Gui.runCommand("Std_Undo"); ruhe(200); pruefe("Paket ist ein Schritt in Rückgängig", len(el("leitung")) == n0, len(el("leitung"))); Gui.runCommand("Std_Redo"); ruhe(200); neu = el("leitung")[-3:]
        # Teilen
        e = next(x for x in neu if x["medium"] == "twk"); q = e["punkte"]; mitte = ((q[0][0] + q[1][0]) / 2, q[0][1]); Gui.runCommand("TGA_Teilen"); n = len(el("leitung"))
        m.klick(-3, -3); pruefe("Klick ins Leere ändert nichts und sagt warum", len(el("leitung")) == n and "keine Leitung" in t.hinweis.text(), t.hinweis.text())
        m.klick(*q[0][:2]); pruefe("am Ende teilen geht nicht", len(el("leitung")) == n and "endet" in t.hinweis.text(), t.hinweis.text())
        m.klick(*mitte); m.rechts(3, 3); pruefe("Leitung geteilt", len(el("leitung")) == n + 1, len(el("leitung")))
        netze = kern.ruf("modell", "netz", s.projekt, {"medien": ["twk"]}); pruefe("beide Teile hängen noch zusammen", any({e["id"], el("leitung")[-1]["id"]} <= {k["el"] for k in netze["kanten"] if k["id"] in x["kanten"]} for x in netze["netze"]), netze["netze"])
        # Kreuzen
        e = next(x for x in el("leitung") if x["medium"] == "tww" and x["id"] in [y["id"] for y in neu]); Gui.runCommand("TGA_Umgehen"); a, b = e["punkte"][0], e["punkte"][1]
        m.klick(a[0] + 0.8, a[1]); m.hin(a[0] + 1.6, a[1]); foto("h_umgehen"); dialog(lambda d: d.reject()); m.klick(a[0] + 1.6, a[1]); pruefe("Kreuzen abgebrochen", len(nach(e["id"])["punkte"]) == 3)
        dialog(lambda d: (d.setDoubleValue(-15), d.accept())); m.klick(a[0] + 0.8, a[1]); m.klick(a[0] + 1.6, a[1]); m.rechts(3, 3); z = [q[2] for q in nach(e["id"])["punkte"]]
        pruefe("Leitung taucht 15 cm ab", len(z) == 7 and abs(min(z) - max(z) + 0.15) < 1e-6, z)
        sw = next(x for x in el("leitung") if x["medium"] == "sw" and x["geschoss"] == s.geschoss); Gui.runCommand("TGA_Umgehen"); m.klick(*[(sw["punkte"][0][i] + sw["punkte"][1][i]) / 2 for i in (0, 1)]); pruefe("Abwasser springt nicht", "Gefälle" in t.hinweis.text(), t.hinweis.text()); m.taste("Escape")
        # Gleiche auswählen
        Gui.Selection.clearSelection(); Gui.Selection.addSelection(s.nachId[e["id"]])
        def g(d): foto_d(d, "h_gleiche"); [c.setChecked(c.text() == "gleiches Medium") for c in d.findChildren(QtWidgets.QCheckBox)]; d.accept()
        def foto_d(d, name): d.grab().save(f"/tmp/tga-bilder/{name}.png")
        dialog(g); Gui.runCommand("TGA_Gleiche"); ruhe(200); w = [json.loads(o.Daten) for o in Gui.Selection.getSelection()]
        pruefe("alle Warmwasserleitungen im Haus gewählt", len(w) == len([x for x in el("leitung") if x["medium"] == "tww"]) and all(x["medium"] == "tww" for x in w), len(w)); Gui.Selection.clearSelection()
        # Durchbruch von Hand
        w = next(x for x in el("wand") if x["geschoss"] == s.geschoss); werkzeuge.starten("durchbruch", {"breite": 0.3, "hoehe": 0.2, "uk": 0.4, "form": "eckig"}); mi = [(w["a"][i] * 0.8 + w["b"][i] * 0.2) for i in (0, 1)]
        m.hin(*mi); foto("h_durchbruch"); m.klick(*mi); m.klick(2.5, 2.5); m.rechts(3, 3); d = el("durchbruch")
        pruefe("Wand- und Deckendurchbruch gesetzt", [x["art"] for x in d] == ["wand", "decke"] and abs(d[0]["z"] - 0.5) < 1e-6 and s.nachId[d[0]["id"]].Label.startswith("WD-"), d)
        pruefe("Durchbrüche haben einen 3D-Körper", all(s.nachId[x["id"]].Shape.Volume > 0 and s.nachId[x["id"]].Placement.isIdentity() and abs(s.nachId[x["id"]].Shape.BoundBox.Center.x / 1000 - x["p"][0]) < 0.001 for x in d)); o = s.nachId[d[0]["id"]]; o.Breite = 0.45; ruhe(300); pruefe("Breite im Eigenschaften-Fenster gilt als von Hand", nach(d[0]["id"])["breite"] == 0.45 and nach(d[0]["id"])["fest"])
        # Schlitz von Hand, daneben geklickt und zu tief
        n = (w["b"][1] - w["a"][1], w["a"][0] - w["b"][0]); lg = (n[0] ** 2 + n[1] ** 2) ** 0.5; ms = [w["a"][i] * 0.55 + w["b"][i] * 0.45 + n[i] / lg * 0.05 for i in (0, 1)]; sl = {"schlitz": "waagerecht", "breite": 1.2, "hoehe": 0.1, "uk": 0.5, "tiefe": 0.08}
        werkzeuge.starten("durchbruch", sl); m.klick(2.5, 2.5); pruefe("Schlitz ohne Wand wird abgelehnt", "braucht eine Wand" in t.hinweis.text() and len(el("durchbruch")) == 2, t.hinweis.text())
        m.hin(*ms); foto("h_schlitz"); m.klick(*ms); m.rechts(3, 3); k = [x for x in el("durchbruch") if x["art"] == "waagerecht"]
        pruefe("Schlitz liegt auf der angeklickten Seite der Wand", len(k) == 1 and abs(sum((k[0]["p"][i] - w["a"][i]) * n[i] / lg for i in (0, 1)) - (w["dicke"] / 2 - 0.04)) < 1e-3 and s.nachId[k[0]["id"]].Label.startswith("SL-") and s.nachId[k[0]["id"]].Shape.Volume > 0, k)
        werkzeuge.starten("durchbruch", {**sl, "tiefe": 0.9}); m.klick(*ms); pruefe("zu tiefer Schlitz wird abgelehnt", "cm dick" in t.hinweis.text(), t.hinweis.text()); m.rechts(3, 3)
        # Schacht: Leitungen wählen, Größe ergibt sich, ein Klick setzt alles
        gs = [g["id"] for g in s.projekt["geschosse"]]; vorher = {e["id"] for e in s.projekt["elemente"]}; gesehen = {}
        def waehlen(d):
            z = lambda n: d.findChild(QtWidgets.QWidget, n); eins = z("groesse").text(); ok = d.findChild(QtWidgets.QDialogButtonBox).button(QtWidgets.QDialogButtonBox.StandardButton.Ok)
            for m in ("sw", "twk", "tww"): z("anzahl_" + m).setValue(0)
            gesehen["leer"] = (ok.isEnabled(), z("groesse").text()); z("anzahl_sw").setValue(1); z("anzahl_twk").setValue(1); z("anzahl_hvl").setValue(1); z("anzahl_hrl").setValue(1); drei = z("groesse").text()
            z("reihen").setCurrentIndex(1); gesehen["texte"] = (eins, drei, z("groesse").text()); ruhe(200); d.grab().save("/tmp/tga-bilder/h_schacht_dialog.png"); ok.click()
        dialog(waehlen); werkzeuge.starten("schacht"); ruhe(1500); W = werkzeuge.aktiv; pruefe("ohne Leitung kein Schacht", not gesehen["leer"][0] and "mindestens eine" in gesehen["leer"][1], gesehen); pruefe("Schachtgröße rechnet mit", len(set(gesehen["texte"])) == 3 and "cm groß" in gesehen["texte"][2], gesehen)
        w = next(e for e in el("wand") if abs(e["a"][1] - e["b"][1]) < 0.01 and abs(e["a"][0] - e["b"][0]) > 3 and e["geschoss"] == s.geschoss); f1 = w["a"][1] + w["dicke"] / 2; mx = (w["a"][0] + w["b"][0]) / 2; g0 = dict(W.g)  # steht noch frei, an der Wand dreht er sich
        m.hin(mx, f1 + g0["tiefe"] / 2 + 0.03); foto("h_schacht"); q = W._lage()[0]; g0 = dict(W.g); pruefe("Schacht legt sich mit der langen Seite an die Wand", g0["breite"] > g0["tiefe"], g0); pruefe("Schacht rastet bündig an der Wand ein", abs(q[1] - g0["tiefe"] / 2 - f1) < 0.003, (q, f1, g0))
        m.taste("Space"); pruefe("Leertaste dreht den Schacht", W.g["breite"] == g0["tiefe"]); m.taste("Space"); m.klick(mx, f1 + g0["tiefe"] / 2 + 0.03); m.rechts(3, 3); neu = [e for e in s.projekt["elemente"] if e["id"] not in vorher]
        pruefe("Schacht, Stränge und Deckendurchbrüche in allen Geschossen", len([e for e in neu if e["typ"] == "bereich"]) == len(gs) and len([e for e in neu if e["typ"] == "strang"]) == 4 * len(gs) and any(e["typ"] == "durchbruch" and [e["breite"], e["hoehe"]] == [g0["breite"], g0["tiefe"]] for e in neu), [e["typ"] for e in neu]); foto("h_schacht_fertig")
        s.doc.undo(); s.doc.recompute(); ruhe(300); pruefe("Schacht mit einem Schritt rückgängig", not [e for e in s.projekt["elemente"] if e["id"] not in vorher], len(s.projekt["elemente"]))
        # Taste lange gedrückt: weder Dialog noch FreeCADs eigenes Auswahlmenü dürfen dazwischenkommen
        offen = lambda: QtWidgets.QApplication.activeModalWidget() or QtWidgets.QApplication.activePopupWidget()
        sw = next(x for x in el("leitung") if x["medium"] == "sw" and x["geschoss"] == s.geschoss); q = sw["punkte"][-1][:2]; n = len(el("strang")); da = []
        while offen(): offen().close(); ruhe(50)  # Kontextmenü vom Rechtsklick davor
        werkzeuge.starten("strang", {"medium": "sw"}); QtCore.QTimer.singleShot(1300, lambda: (da.append(offen() and type(offen()).__name__), offen() and offen().close())); m.halte(*q, 1500)
        pruefe("Steigstrang fragt erst nach dem Loslassen", da == [None] and len(el("strang")) == n and werkzeuge.aktiv, da)
        dialog(lambda d: d.accept()); m.lass(*q); ruhe(600); m.taste("Escape"); pruefe("Steigstrang auf dem Leitungsende gesetzt, Werkzeug beendet", len(neu := el("strang")[n:]) > 0 and all(abs(x["p"][0] - q[0]) + abs(x["p"][1] - q[1]) < 0.002 for x in neu) and werkzeuge.aktiv is None, (n, [x["p"] for x in el("strang")], q, werkzeuge.aktiv))
        da.clear(); n = len(el("leitung")); t._leitung("sw"); QtCore.QTimer.singleShot(1300, lambda: (da.append(offen() and type(offen()).__name__), offen() and offen().close())); m.halte(*q, 1500); m.lass(*q); m.klick(q[0] + 0.5, q[1] + 0.5); m.taste("Escape", "Escape")
        pruefe("Leitung: lange gedrückt öffnet kein Auswahlmenü", da == [None] and App.ParamGet("User parameter:BaseApp/Preferences/View").GetBool("EnableLongPressClarifySelection", True), da)
        hinweise.clear(); werkzeuge.starten("teilen"); werkzeuge.aktiv.klick = lambda: 1 / 0; m.halte(*q, 200); vor = len(hinweise); m.lass(*q); pruefe("Fehlermeldung kommt erst nach dem Loslassen", vor == 0 and len(hinweise) == 1, (vor, hinweise)); m.taste("Escape")
        # Schnitt
        Gui.SendMsgToActiveView("ViewFit"); ruhe(200); x = [q for w in el("wand") for q in (w["a"], w["b"])]; x0, x1, y0, y1 = min(q[0] for q in x), max(q[0] for q in x), min(q[1] for q in x), max(q[1] for q in x); erg = []
        werkzeuge.starten("schnitt", {}, erg.append); m.klick(x0 - 0.5, 3); m.klick(x0 - 0.5, 3.05); pruefe("zu kurze Schnittlinie wird abgelehnt", "30 cm" in t.hinweis.text(), t.hinweis.text())
        m.klick(x1 + 0.5, 3); m.hin(4, y1 + 0.5); foto("h_schnitt"); m.klick(4, y1 + 0.5); sch = el("schnitt"); pruefe("Schnittlinie gespeichert", len(sch) == 1 and erg == [sch[0]["id"]] and sch[0]["seite"] == 1 and sch[0]["name"] == "A", (sch, erg))
        # die abgelehnte Eingabe darf nichts zurücklassen
        werkzeuge.starten("schnitt", {}, erg.append); m.klick(1, 1); m.taste("Escape"); pruefe("Schnitt abgebrochen", erg[-1] is None and len(el("schnitt")) == 1)
        # Einfärben: nur Anzeige
        t.reiter.setCurrentIndex(2); n, vor = s.nr, json.dumps(s.projekt, sort_keys=True)
        for i in range(t.f_farbe.count()):
            t.f_farbe.setCurrentIndex(i); ruhe(60); pruefe("Einfärben: " + t.f_farbe.currentText(), bool(t.legende.text()) == (i > 0), t.legende.text())
        t.f_farbe.setCurrentIndex(t.f_farbe.findData("dn")); ruhe(100); foto("h_farben"); pruefe("Projekt bleibt beim Einfärben unverändert", s.nr == n and json.dumps(s.projekt, sort_keys=True) == vor)
        ansicht.ansicht_wechseln(s, True); foto("h_farben_3d"); ansicht.ansicht_wechseln(s, False); t.f_farbe.setCurrentIndex(0)
        # Ausgaben
        os.makedirs("/tmp/tga-ausgabe", exist_ok=True)
        for b, datei in (("IFC", "haus.ifc"), ("Raumbuch", "raumbuch.xlsx")):
            ort["datei"] = ""; Gui.runCommand("TGA_" + b); ort["datei"] = "/tmp/tga-ausgabe/" + datei; hinweise.clear(); Gui.runCommand("TGA_" + b); pruefe(b + " gespeichert", os.path.getsize(ort["datei"]) > 3000 and not hinweise, hinweise)
            ort["datei"] = "/tmp/gibt-es-nicht/" + datei; Gui.runCommand("TGA_" + b); pruefe(b + ": Ordner fehlt, verständlicher Hinweis", len(hinweise) == 1 and "gespeichert" in hinweise[0], hinweise)
        # Speichern und wieder öffnen
        vor = json.dumps(s.projekt, sort_keys=True); datei = "/tmp/tga-ausgabe/hilfen.FCStd"; s.doc.saveAs(datei); App.closeDocument(s.doc.Name); ruhe(200); App.openDocument(datei); ruhe(600); s = start.aktuell()
        pruefe("Schnitt und Durchbrüche nach dem Öffnen gleich", json.dumps(s.projekt, sort_keys=True) == vor); foto("h_geoeffnet")
    except Exception:
        traceback.print_exc(file=Z.LOG); pruefe("Ablauf", False)
    print("FERTIG" if not Z.fehler else f"{Z.fehler} FEHLER", file=Z.LOG); Z.LOG.flush(); os._exit(1 if Z.fehler else 0)


QtCore.QTimer.singleShot(1500, los)
