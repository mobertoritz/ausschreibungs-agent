"""Läuft in FreeCAD mit Oberfläche: „Ganzes Haus“ im Fenster bedienen. Beispielhaus ohne Haustechnik, oder die Datei in TGA_PROJEKT.
Mit TGA_KURZ=1 nur der eine Durchlauf mit Bildern (für große Häuser)."""
import json, os, sys, tempfile, time, traceback
sys.path[:0] = [os.environ["TGA_ORDNER"], os.path.join(os.environ["TGA_ORDNER"], "test")]
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore
from browser import Seite
from maus import ruhe
NAME = "ganzeshaus" + os.environ.get("TGA_NAME", "")
LOG = open("/tmp/tga-ganzeshaus.txt", "w", buffering=1)
fehler, f = 0, None


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def foto(name):
    ruhe(400); os.makedirs("/tmp/tga-bilder", exist_ok=True)
    w = Gui.getMainWindow(); w.screen().grabWindow(w.winId()).save(f"/tmp/tga-bilder/{NAME}-{name}.png"); f.foto(f"/tmp/tga-bilder/{NAME}-{name}-fenster.png")


def bis(fn, s=30):
    ende = time.time() + s
    while time.time() < ende:
        if fn():
            return True
        ruhe(80)
    return False


def los():
    global f, fehler
    try:
        Gui.activateWorkbench("TGA"); ruhe(300)
        from tga import ansicht, bruecke, kern, start
        kurz = os.environ.get("TGA_KURZ")
        leer = start.neues_projekt(None, "Leer") or start.aktuell(); ruhe(300)
        e = next(e for e in kern.erweiterungen() if e["id"] == "ganzes_haus")
        f = Seite(bruecke.fenster("ganzes_haus", *e["groesse"]), *e["groesse"])

        # Leere Zustände
        pruefe("ohne Gebäude: Grund und nächster Schritt", bis(lambda: "kein Gebäude" in f.text()) and "Grundriss einlesen" in f.text() and "Ganzes Haus zeichnen" not in f.text(), f.text()); foto("0-leer")
        if os.environ.get("TGA_PROJEKT"):
            p = json.load(open(os.environ["TGA_PROJEKT"]))
        else:
            p = kern.ruf("beispiel", "beispielProjekt"); p["elemente"] = [x for x in p["elemente"] if x["typ"] in ("raum", "wand", "oeffnung")]; p["layouts"] = []
        nurwand = dict(p, elemente=[x for x in p["elemente"] if x["typ"] == "wand"]); start.neues_projekt(nurwand); ruhe(400)
        pruefe("Wände ohne Räume: wird erklärt", bis(lambda: "keine Räume" in f.text()), f.text())
        start.neues_projekt(p); ruhe(600); s = start.aktuell()
        zahl = lambda typ: sum(1 for x in s.projekt["elemente"] if x["typ"] == typ)
        haus, schritte = lambda: s.projekt["einstellungen"].get("ganzesHaus") or {}, lambda: list(haus().get("schritte", {}))
        bild = lambda: json.dumps([{k: v for k, v in sorted(x.items())} for x in sorted(s.projekt["elemente"], key=lambda x: x["id"])], sort_keys=True)
        vorher = bild()
        pruefe("mit Gebäude: Fragen mit Vorgaben und Startknopf", bis(lambda: "Wie wird geheizt" in f.text()) and "Ganzes Haus zeichnen" in f.text() and f.js("document.querySelectorAll('.gh fieldset').length") <= 4, f.text()); foto("1-fragen")

        if not kurz:
            # Abbrechen mitten in der Rechnung, dann weiter
            f.klick("#los"); pruefe("Fortschritt sichtbar, Abbrechen da", bis(lambda: "Schritt" in f.text() and "Abbrechen" in f.text()), f.text())
            bis(lambda: f.js("(document.querySelector('li.an .nr')||{}).textContent") == "5", 60); foto("2-laeuft"); f.klick("#stopp")
            pruefe("Abbrechen lässt Fertiges stehen", bis(lambda: "Abgebrochen" in f.text()) and "abwasser" in schritte() and "heizung" not in schritte() and "Weiter mit" in f.text(), (schritte(), f.text())); foto("3-abgebrochen")
            f.klick("#weiter")
        else:
            f.klick("#los")
        t0 = time.time(); fertig = lambda: "Der Vorschlag ist fertig" in f.text()
        pruefe("läuft bis zum Ende durch", bis(lambda: fertig() or "nicht weiter" in f.text(), 400) and fertig() and len(schritte()) == 10, f.text()); print(f"        {time.time() - t0:.0f} s, {zahl('leitung')} Leitungen, {zahl('strang')} Stränge", file=LOG)
        pruefe("Prüfliste steht da, nichts fehlt", bis(lambda: "Angenommen (" in f.text(), 60) and "Fehlt oder stimmt nicht" not in f.text(), f.text())
        for g in s.projekt["geschosse"]:
            s.geschoss = g["id"]; ansicht.geschoss_zeigen(s, True); foto("4-fertig-" + str(s.projekt["geschosse"].index(g)))
        nr = f.js("[...document.querySelectorAll('[data-i]')].findIndex(b=>/Schacht 1/.test(b.textContent))"); Gui.Selection.clearSelection()
        if nr >= 0:
            i = f.js(f"document.querySelectorAll('[data-i]')[{nr}].dataset.i"); f.klick(f"[data-i='{i}']"); pruefe("Klick in der Prüfliste wählt die Stelle in der Zeichnung", bis(lambda: Gui.Selection.getSelection(), 5)); foto("5-stelle")
        f.klick("#dreid"); ruhe(900); foto("6-3d"); ansicht.geschoss_zeigen(s, True)
        doc = s.doc; doc.recompute(); pruefe("kein Element mit Fehler in FreeCAD", not [o.Label for o in doc.Objects if "Invalid" in o.State], [o.Label for o in doc.Objects if "Invalid" in o.State][:5])
        endstand = bild()
        # Speichern und Öffnen
        datei = os.path.join(tempfile.mkdtemp(), "g.FCStd"); doc.saveAs(datei); App.closeDocument(doc.Name); ruhe(300); App.openDocument(datei); ruhe(900); s = start.aktuell()
        pruefe("gespeichert und geöffnet: alles noch da", bild() == endstand and len(schritte()) == 10, (len(bild()), len(endstand))); pruefe("Fenster kennt den Stand nach dem Öffnen", bis(lambda: "ab hier neu" in f.text() and "Angenommen (" in f.text(), 60), f.text())

        if not kurz:
            # Von Hand ändern, ab einem Schritt neu
            hk = next(x for x in s.projekt["elemente"] if x.get("art") == "heizkoerper"); s.aendern("Schieben", lambda q: kern_schieben(kern, q, hk["id"])); ruhe(500)
            ort = next(x["p"] for x in s.projekt["elemente"] if x["id"] == hk["id"]); pruefe("Heizkörper ist verschoben", ort != hk["p"], ort)
            f.klick("[data-ab='heizung']"); pruefe("ab Heizung neu", bis(lambda: "Abbrechen" in f.text(), 10) and bis(fertig, 200), f.text())
            pruefe("verschobener Heizkörper bleibt und ist angeschlossen", next(x["p"] for x in s.projekt["elemente"] if x["id"] == hk["id"]) == ort and bis(lambda: "Angenommen (" in f.text(), 60) and "Fehlt oder" not in f.text(), f.text())
            # Rückgängig: ein Schritt je Eintrag
            Gui.runCommand("Std_Undo"); ruhe(600); pruefe("Rückgängig nimmt genau die Pläne zurück", "plaene" not in schritte() and "schema" in schritte(), schritte()); pruefe("Fenster zeigt es", bis(lambda: "Weiter mit „Pläne“" in f.text()), f.text())
            Gui.runCommand("Std_Redo"); ruhe(1500); pruefe("Wiederholen", "plaene" in schritte())
            # Angaben ändern
            bis(lambda: "Angenommen (" in f.text(), 60); f.klick("summary"); f.klick("[data-f=heizung][value=fbh]"); pruefe("andere Angabe: Knopf neu zeichnen", bis(lambda: "Mit diesen Angaben neu zeichnen" in f.text(), 5) and "Heizlast" in f.text() and "Wärmepumpe draußen" in f.text()); foto("7-angaben")
            f.klick("#neu"); pruefe("mit Fußbodenheizung bis zum Ende", bis(lambda: "Abbrechen" in f.text(), 10) and bis(fertig, 200) and any(x.get("heizflaeche") for x in s.projekt["elemente"]), f.text()); foto("8-fbh")
            # Alles zurück: nur der von Hand geschobene Heizkörper bleibt
            f.klick("#weg"); pruefe("Alles zurücknehmen lässt nur das von Hand Geänderte", bis(lambda: "entfernt" in f.text()) and [x["id"] for x in s.projekt["elemente"] if x["typ"] in ("gegenstand", "leitung", "strang")] == [hk["id"]] and not s.projekt.get("layouts"), [x["typ"] for x in s.projekt["elemente"]]); foto("9-zurueck")
            s.aendern("weg", lambda q: q.update(elemente=[x for x in q["elemente"] if x["id"] != hk["id"]])); ruhe(300); pruefe("Gebäude ist wieder wie am Anfang", bild() == vorher, (len(bild()), len(vorher)))
        pruefe("keine Fehler im Fenster", not f.fehler, f.fehler)
    except Exception:
        fehler += 1; print(traceback.format_exc(), file=LOG)
        if f:
            print(f.fehler, file=LOG)
    if f:
        f.zu()
    print(f"\n{fehler} Fehler", file=LOG); LOG.close(); os._exit(1 if fehler else 0)


def kern_schieben(kern, q, i):
    neu, _ = kern.aendern(q, "bearbeiten", "verschieben", [i], 0.2, 0); q.clear(); q.update(neu)


QtCore.QTimer.singleShot(1500, los)
