"""Läuft in FreeCAD mit Oberfläche: Fenster „Heizlast“ und „Heizkreise“ gegen einen echten Auftragsmanager (web-app/test/hilfe/ki-server.mjs) bedienen.
Beispielhaus: Gebäude senden, Heizlast holen, Heizkörper auslegen, Änderungen in beide Richtungen, Räume einfärben, Heizkreisliste, Fehler, Rückgängig, Speichern."""
import json, os, sys, tempfile, time, traceback
sys.path[:0] = [os.environ["TGA_ORDNER"], os.path.join(os.environ["TGA_ORDNER"], "test")]
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtWidgets
from browser import Seite
from maus import ruhe
LOG = open("/tmp/tga-heizlast.txt", "w", buffering=1)
fehler, f = 0, None


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def foto(name, plan=True):
    ruhe(500); os.makedirs("/tmp/tga-bilder", exist_ok=True)
    if plan:
        w = Gui.getMainWindow(); w.screen().grabWindow(w.winId()).save(f"/tmp/tga-bilder/heizlast-{name}.png")
    if f:
        f.foto(f"/tmp/tga-bilder/heizlast-{name}-fenster.png")


def bis(fn, s=20):
    ende = time.time() + s
    while time.time() < ende:
        if fn():
            return True
        ruhe(80)
    return False


def waehle(wahl, wert):
    f.js(f"(()=>{{const e=document.querySelector({json.dumps(wahl)});e.value={json.dumps(wert)};e.dispatchEvent(new Event('change'))}})()")


def oeffnen(i):
    from tga import bruecke, kern
    e = next(e for e in kern.erweiterungen() if e["id"] == i)
    return Seite(bruecke.fenster(i, *e["groesse"]) or bruecke.server().adresse(i), *e["groesse"])  # kurz nach dem Schließen gilt das Fenster noch als offen


def los():
    global f, fehler
    try:
        Gui.activateWorkbench("TGA"); ruhe(300)
        from tga import ansicht, bruecke, kern, rechnen, start, tafel, verbindung
        os.makedirs("/tmp/tga-ausgabe", exist_ok=True); adresse = "http://127.0.0.1:" + os.environ["TGA_KI_PORT"]
        QtWidgets.QFileDialog.getSaveFileName = staticmethod(lambda *a, **k: (os.path.join("/tmp/tga-ausgabe", os.path.basename(a[2])), ""))
        verbindung.abmelden(); start.neues_projekt(None, "Leer"); ruhe(300)
        f = oeffnen("heizlast"); pruefe("ohne Verbindung und ohne Räume: beides wird erklärt", bis(lambda: "nicht verbunden" in f.text()) and "noch keine Räume" in f.text(), f.text()); foto("0-leer", False); f.zu()
        start.neues_projekt(kern.ruf("beispiel", "beispielProjekt")); ruhe(500); s = start.aktuell()
        raum = lambda n: next(x for x in s.projekt["elemente"] if x["typ"] == "raum" and x["name"] == n)
        am = lambda: next(x["id"] for x in verbindung.holen("/heizlast")["projekte"])
        # Falsche Adresse: verständlicher Fehler
        verbindung.anmelden(adresse, "test-passwort"); verbindung.P().SetString("Adresse", "http://127.0.0.1:9")
        f = oeffnen("heizlast"); pruefe("Auftragsmanager nicht erreichbar: steht da", bis(lambda: "nicht erreichbar" in f.text()), f.text()); f.zu(); verbindung.P().SetString("Adresse", adresse)

        f = oeffnen("heizlast"); pruefe("verbunden: neues Projekt vorgeschlagen", bis(lambda: "Neu anlegen" in f.text()) and "Himmelsrichtungen" in f.text(), f.text())
        waehle("#nord", "0"); pruefe("Nordrichtung gespeichert", bis(lambda: s.projekt["einstellungen"].get("heizlast", {}).get("nord") == 0), s.projekt["einstellungen"].get("heizlast")); foto("1-start", False)
        f.klick("#senden"); pruefe("Gebäude gesendet, 8 Räume", bis(lambda: "Gebäude gesendet, 8 Räume" in f.text()), f.text())
        pruefe("fehlende U-Werte werden genannt, nichts zum Übernehmen", bis(lambda: "noch nicht vollständig" in f.text()) and "U-Werte" in f.text() and not f.js("!!document.querySelector('.nimm')"), f.text()); foto("2-gesendet", False)
        q = verbindung.holen("/heizlast/" + am())
        for k, x in q["daten"]["gebaeude"]["katalog"].items():
            x["u"] = 1.3 if k == "FE" else 0.35
        q["daten"]["gebaeude"].update(theta_e=-10, theta_m_e=10, baujahr=1995); verbindung.holen("/heizlast/" + am(), "PUT", {"daten": q["daten"]})
        f.klick("#nachsehen"); pruefe("Werte für 7 Räume da", bis(lambda: "Heizlast für 7 Räume übernehmen" in f.text()), f.text()); foto("3-werte", False)
        f.klick("#nimm"); pruefe("übernommen: Heizlast steht im Raum", bis(lambda: "übernommen" in f.text() and raum("Bad").get("heizlastQuelle")) and raum("Bad")["heizlast"] > 50, raum("Bad"))
        pruefe("Fenster zeigt den Stand", f.text().count("aus dem Auftragsmanager, aktuell") == 7, f.text()); foto("4-uebernommen")

        # Heizkörper auslegen
        rohre = lambda: json.dumps([x for x in s.projekt["elemente"] if x["typ"] == "leitung"], sort_keys=True); hk = lambda: [x for x in s.projekt["elemente"] if x.get("art") == "heizkoerper"]; n = len(hk())
        f.klick("#auslegen"); pruefe("Vorschau vor dem Auslegen", bis(lambda: f.js("(document.querySelector('.dialog')||{}).innerText||''").count(" W von ") >= 6), f.js("(document.querySelector('.dialog')||{}).innerText")); foto("5-auslegen", False)
        f.klick("#ok"); pruefe("Heizkörper ausgelegt, neuer im Flur", bis(lambda: "neu gesetzt" in f.text()) and len(hk()) == n + 1 and not any((x.get("werte") or {}).get("leistung") for x in hk()), (f.text()[:900], n, len(hk()))); foto("6-ausgelegt")

        # Einfärben aus dem Fenster und aus der Tafel
        for g in s.projekt["geschosse"]:
            s.geschoss = g["id"]; ansicht.geschoss_zeigen(s, True)
            for nach in ("raum_heizlast", "raum_temperatur", "raum_heizung", "raum_stand"):
                waehle("#farbe", nach); pruefe(f"{g['name']}: {nach} mit Legende", bis(lambda: getattr(s, "faerben", "") == nach and f.js("document.querySelectorAll('.legende span').length") > 0), f.text()[-400:])
                if g is s.projekt["geschosse"][0] or nach == "raum_heizung":
                    foto(f"7-{nach}-{g['id']}")
        tafel.zeigen(); t = tafel._tafel; pruefe("Tafel zeigt dieselbe Auswahl und Legende", t.f_farbe.currentData() == "raum_stand" and "Räume" in t.legende.text(), (t.f_farbe.currentData(), t.legende.text()))

        # Im Auftragsmanager ändert sich ein Raum
        q = verbindung.holen("/heizlast/" + am()); b = next(r for r in q["daten"]["raeume"] if r["name"] == "Bad"); alt = raum("Bad")["heizlast"]
        next(x for x in b["bauteile"] if x["gegen"] == "aussen")["laenge"] += 4; verbindung.holen("/heizlast/" + am(), "PUT", {"daten": q["daten"]})
        f.klick("#nachsehen"); pruefe("Änderung wird gemeldet", bis(lambda: "für einen Raum geändert" in f.text()) and raum("Bad")["heizlast"] == alt and raum("Bad")["heizlastQuelle"].get("neu"), f.text())
        s.geschoss = raum("Bad")["geschoss"]; ansicht.geschoss_zeigen(s, True); stempel = json.dumps(s.planbild[raum("Bad")["id"]], ensure_ascii=False); pruefe("Raumstempel zeigt alten und neuen Wert", "(neu " in stempel, stempel[:400]); foto("8-geaendert")
        f.klick("#nimm"); pruefe("neuer Wert übernommen", bis(lambda: raum("Bad")["heizlast"] > alt and not raum("Bad")["heizlastQuelle"].get("neu")), raum("Bad"))
        s.doc.undo(); ruhe(500); pruefe("Rückgängig: alter Wert mit Hinweis wieder da, Fenster zieht nach", bis(lambda: raum("Bad")["heizlast"] == alt and "für einen Raum geändert" in f.text()), raum("Bad")); s.doc.redo(); ruhe(400)
        pruefe("Wiederholen", bis(lambda: raum("Bad")["heizlast"] > alt), raum("Bad"))

        # Im CAD ändert sich ein Raum
        p = json.loads(json.dumps(s.projekt)); w = next(x for x in p["elemente"] if x["typ"] == "oeffnung" and x["art"] == "fenster" and x["geschoss"] == raum("Bad")["geschoss"]); w["hoehe"] += 0.3; s.aendern("Fenster höher", p)
        pruefe("Raum im CAD geändert: neu senden empfohlen", bis(lambda: "Raum danach im CAD geändert" in f.text() and "Seitdem" in f.text()), f.text()); foto("9-cad-geaendert")
        f.klick("#senden"); pruefe("nur der geänderte Raum geht als Änderung durch", bis(lambda: "1 geändert" in f.text()), f.text())

        # Speichern und Öffnen
        stand = json.dumps(s.projekt, sort_keys=True); datei = os.path.join(tempfile.mkdtemp(), "h.FCStd"); s.doc.saveAs(datei); App.closeDocument(s.doc.Name); ruhe(300); App.openDocument(datei); ruhe(900); s = start.aktuell()
        pruefe("gespeichert und geöffnet: Herkunft und Verbindung noch da", json.dumps(s.projekt, sort_keys=True) == stand); pruefe("Fenster kennt die Verbindung nach dem Öffnen", bis(lambda: "Verbunden mit" in f.text()), (f.js("[cad.projekt.name, cad.projekt.elemente.length, JSON.stringify(cad.projekt.einstellungen.heizlast), document.querySelector(\"#verbindung\").innerText]"), App.ActiveDocument.Name, list(App.listDocuments()), f.fehler, f.text()))
        verbindung.holen("/heizlast/" + am(), "DELETE"); f.klick("#nachsehen"); pruefe("Projekt im Auftragsmanager gelöscht: verständlicher Hinweis", bis(lambda: "gibt es im Auftragsmanager nicht mehr" in f.text()), f.text()); foto("10-geloescht", False)
        f.klick("#anderes"); pruefe("Verbindung gelöst, Werte bleiben", bis(lambda: "Neu anlegen" in f.text()) and raum("Bad")["heizlast"] > 0, f.text()); pruefe("Fenster ohne Fehler im Browser", not f.fehler, f.fehler); f.zu()

        # Heizkreisliste
        f = oeffnen("heizkreise"); pruefe("ohne Fußbodenheizung: wird erklärt", bis(lambda: "keine Fußbodenheizung" in f.text()), f.text()); foto("11-hk-leer", False)
        v = kern.ruf("chat", "verstehen", "Fußbodenheizung statt Heizkörpern im Erdgeschoss", s.projekt, {"geschoss": s.projekt["geschosse"][0]["id"], "ki": False}); da = []; rechnen.auftrag("rechnen", [s.projekt, v["befehle"], {"geschoss": s.projekt["geschosse"][0]["id"], "vorlieben": []}], lambda e, x=None: da.append((e, x)))
        pruefe("Fußbodenheizung gerechnet", bis(lambda: da, 60) and not da[0][1], da and da[0][1]); r = da[0][0]
        s.aendern("Fußbodenheizung", r["projekt"]); kreise = sum(1 for x in s.projekt["elemente"] if x["typ"] == "heizkreis"); pruefe(f"Liste zeigt alle {kreise} gezeichneten Kreise", kreise > 2 and bis(lambda: f.js("document.querySelectorAll('.hk tbody tr').length") == kreise), f.text()); s.geschoss = s.projekt["geschosse"][0]["id"]; ansicht.geschoss_zeigen(s, True); foto("12-hk-liste")
        for i, name in (("#pdf", "pdf"), ("#excel", "xlsx")):
            ziel = f"/tmp/tga-ausgabe/{s.projekt['name']} Heizkreise.{name}"; os.path.exists(ziel) and os.remove(ziel); f.klick(i); pruefe(name + " gespeichert", bis(lambda: os.path.exists(ziel) and os.path.getsize(ziel) > 1000), os.listdir("/tmp/tga-ausgabe"))
        pruefe("Fenster Heizkreise ohne Fehler im Browser", not f.fehler, f.fehler)
        pruefe("kein Element mit Fehler in FreeCAD", not [o.Label for o in s.doc.Objects if "Invalid" in o.State])
    except Exception:
        traceback.print_exc(file=LOG); pruefe("Ablauf", False)
    finally:
        try:
            f.zu()
        except Exception:
            pass
    print("FERTIG" if not fehler else f"{fehler} FEHLER", file=LOG); LOG.flush(); os._exit(1 if fehler else 0)


QtCore.QTimer.singleShot(1500, los)
