"""Läuft in FreeCAD mit Oberfläche: „Automatisch verbinden“ mit echter Maus und Tastatur, das Fenster läuft daneben in einem Browser.
Projekt: Beispielhaus, oder die Datei in TGA_PROJEKT. Leitungen des Erdgeschosses werden vorher gelöscht."""
import json, os, shutil, subprocess, sys, tempfile, time, traceback
sys.path[:0] = [os.environ["TGA_ORDNER"], os.path.join(os.environ["TGA_ORDNER"], "test")]
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtWidgets
from maus import Maus, ruhe
NAME = "verbinden" + os.environ.get("TGA_NAME", "")
LOG = open("/tmp/tga-verbinden.txt", "w", buffering=1)
fehler, browser = 0, None


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def foto(name):
    ruhe(250); os.makedirs("/tmp/tga-bilder", exist_ok=True)
    w = Gui.getMainWindow(); w.screen().grabWindow(w.winId()).save(f"/tmp/tga-bilder/{NAME}-{name}.png")


def bis(fn, s=25):
    ende = time.time() + s
    while time.time() < ende:
        if fn():
            return True
        ruhe(60)
    return False


def los():
    global browser
    try:
        App.ParamGet("User parameter:BaseApp/Preferences/Mod/TGA").RemString("Rohrstile"); Gui.activateWorkbench("TGA"); ruhe(300)
        from tga import ansicht, bruecke, kern, start, tafel, werkzeuge
        from tga.dokument import Sitzung
        if os.environ.get("TGA_PROJEKT"):
            start.neues_projekt(json.load(open(os.environ["TGA_PROJEKT"])))
        else:
            Gui.runCommand("TGA_Beispiel")
        ruhe(400); s = start.aktuell(); s.geschoss = "eg"; ansicht.geschoss_zeigen(s, True)
        s.aendern("Leitungen weg", lambda p: p.update(elemente=[e for e in p["elemente"] if e["geschoss"] != "eg" or not (e["typ"] == "leitung" or e["typ"] == "text" and e.get("bezug"))])); ruhe(300)
        hier = lambda typ: [e for e in s.projekt["elemente"] if e["typ"] == typ and e["geschoss"] == "eg"]
        rohre, offen = lambda: {e["id"] for e in hier("leitung")}, lambda: sum(1 for x in w().b["ringe"])
        w = lambda: werkzeuge.aktiv
        L = lambda: w().leiste
        geg = lambda art: next(e for e in hier("gegenstand") if e["art"] == art)
        mitte = lambda e: next(((x0 + x1) / 2, (y0 + y1) / 2) for i, x0, y0, x1, y1 in w().flaechen if i == e["id"])

        # Knopf öffnet das Fenster, das Fenster startet das Werkzeug
        pruefe("Knopf steht in der Zeichentafel", tafel._tafel.auto.isVisible() and tafel._tafel.auto.isEnabled())
        adresse = bruecke.automatisch_verbinden(s)
        browser = subprocess.Popen([os.environ.get("CHROMIUM") or shutil.which("chromium") or "/opt/pw-browsers/chromium", "--headless=new", "--no-sandbox", "--remote-debugging-port=9333", "--window-size=520,900", "--user-data-dir=" + tempfile.mkdtemp(), adresse], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        bereit = lambda: w() and w().name == "verbinden" and w().b["ringe"] and not w().b.get("rechnet") and not w().b.get("belegt")
        pruefe("Fenster offen: Werkzeug läuft und zeigt offene Anschlüsse", bis(bereit), w() and w().b)
        pruefe("Leiste sagt, was zu tun ist", L().isVisible() and "Klicke" in L().schritt.text() and "etage" in L().knoepfe, L().schritt.text()); foto("1-start")
        alle = offen(); m = Maus(s)
        vorschau = lambda: bis(lambda: w() and w().b.get("wahl"))

        # Gegenstand anklicken, Vorschau, anderer Weg, übernehmen
        a = geg("wc") if any(e["art"] == "wc" for e in hier("gegenstand")) else hier("gegenstand")[0]
        m.hin(*mitte(a)); pruefe("Überfahren hebt hervor und nennt den Gegenstand", w().ueber == a["id"] and "offen" in w().b["namen"][a["id"]], w().ueber)
        m.klick(*mitte(a)); pruefe("Klick auf den Gegenstand zeigt sofort eine Vorschau", vorschau() and w().b["teile"] and "nehmen" in L().knoepfe, w().b); foto("2-vorschau")
        pruefe("Vorschau ändert das Projekt nicht", not rohre())
        if bis(lambda: "weiter" in L().knoepfe, 12):
            t0 = w().b["teile"]; m.taste("Tab"); pruefe("Tab zeigt einen anderen Weg", bis(lambda: w().b["teile"] != t0, 5)); foto("3-anderer-weg")
        m.taste("Return"); pruefe("Eingabe übernimmt", bis(lambda: rohre() and not w().b.get("wahl"))); eins = rohre()
        pruefe("danach geht es gleich weiter, weniger offen", bis(bereit) and offen() < alle, offen()); foto("4-uebernommen")
        Gui.runCommand("Std_Undo"); pruefe("Rückgängig nimmt es zurück, Werkzeug läuft weiter", bis(lambda: not rohre() and bereit() and offen() == alle), (len(rohre()), offen(), alle))
        Gui.runCommand("Std_Redo"); pruefe("Wiederholen holt es zurück", bis(lambda: rohre() == eins and bereit() and offen() < alle), (len(rohre()), len(eins), offen(), alle, s.doc.UndoNames[:3], s.doc.RedoNames[:3]))
        m.klick(*mitte(a)); pruefe("schon verbunden wird erklärt", bis(lambda: "schon verbunden" in L().text.text() and "neu" in L().knoepfe), L().text.text()); foto("5-schon-verbunden")
        L().knoepfe["neu"].click(); pruefe("Neu verlegen zeigt eine Vorschau und blendet die alte Leitung aus", vorschau() and w().versteckt); m.taste("Escape")
        pruefe("Esc verwirft, alte Leitung ist wieder da", bis(lambda: not w().b.get("belegt")) and rohre() == eins and all(s.nachId[i].ViewObject.Visibility for i in eins))

        # Erst die Leitung, dann der Gegenstand
        l = next(e for e in hier("leitung") if e["medium"] == "sw"); q0, q1 = max(zip(l["punkte"], l["punkte"][1:]), key=lambda k: abs(k[0][0] - k[1][0]) + abs(k[0][1] - k[1][1]))
        d, stelle = w().r() / 5, lambda f: (q0[0] + (q1[0] - q0[0]) * f, q0[1] + (q1[1] - q0[1]) * f)
        punkt = next((q for q in map(stelle, (.5, .4, .6, .3, .7, .2, .8, .1, .9)) if all(w().treffer((q[0] + x * d, q[1] + y * d)) == l["id"] for x in (-1, 0, 1) for y in (-1, 0, 1))), None)
        pruefe("Abwasserleitung lässt sich anklicken", punkt is not None)
        b = next(e for e in hier("gegenstand") if e["id"] != a["id"] and "Abwasser" in w().b["namen"].get(e["id"], ""))
        if punkt:
            m.klick(*punkt); pruefe("Leitung gewählt: Leiste sagt, dass jetzt der Gegenstand kommt", bis(lambda: "fest" in L().knoepfe) and "jetzt" in L().schritt.text(), L().schritt.text()); foto("6-ziel")
            m.klick(*mitte(b)); pruefe("Gegenstand an die gewählte Leitung", vorschau() and "Ziel" in L().text.text(), L().text.text()); foto("7-an-leitung")
            m.taste("Escape"); bis(lambda: not w().b.get("belegt"))
            # Festhalten
            m.klick(*punkt); bis(lambda: "fest" in L().knoepfe); L().knoepfe["fest"].click()
            pruefe("Festhalten bleibt am Element und steht in den Eigenschaften", bis(lambda: next(e for e in hier("leitung") if e["id"] == l["id"]).get("fest") is True) and s.nachId[l["id"]].Festgehalten is True)
            bis(bereit)
        # Raum
        r = next(e for e in hier("raum") if any(x in e["name"] for x in ("Bad", "Küche")) and any(kern.ruf("modell", "raumBei", s.projekt, "eg", [*x["p"]]) and kern.ruf("modell", "raumBei", s.projekt, "eg", [*x["p"]])["id"] == e["id"] for x in w().b["ringe"]))
        frei = next(((x / 10, y / 10) for x in range(int(min(k[0] for k in r["umriss"]) * 10) + 3, 400) for y in range(int(min(k[1] for k in r["umriss"]) * 10) + 3, 400) if w().treffer((x / 10, y / 10)) is None and (kern.ruf("modell", "raumBei", s.projekt, "eg", [x / 10, y / 10]) or {}).get("id") == r["id"]))
        m.klick(*frei); pruefe("Klick in den Raum verbindet den ganzen Raum", vorschau() and r["name"] in L().titel.text(), L().titel.text()); foto("8-raum")
        m.rechts(*frei); pruefe("Rechtsklick übernimmt", bis(lambda: len(rohre()) > len(eins) and not w().b.get("wahl"))); bis(bereit)
        pruefe("Rechtsklick öffnet kein FreeCAD-Menü", not [x for x in QtWidgets.QApplication.topLevelWidgets() if isinstance(x, QtWidgets.QMenu) and x.isVisible()])
        # Ganze Etage
        vor = rohre(); pruefe("Knopf Ganze Etage ist da", "etage" in L().knoepfe, list(L().knoepfe)); L().knoepfe["etage"].click(); pruefe("ganze Etage: Vorschau", vorschau(), w().b.get("schritt")); foto("9-etage")
        L().knoepfe["nehmen"].click(); pruefe("danach ist alles verbunden", bis(lambda: "alles verbunden" in L().titel.text()), L().titel.text()); foto("10-fertig")
        pruefe("vorhandene Leitungen sind geblieben", vor <= rohre(), vor - rohre())
        L().knoepfe["etageneu"].click(); vorschau(); m.taste("Return"); bis(lambda: not w().b.get("wahl")); bis(bereit)
        pruefe("Etage neu verlegt, die festgehaltene Leitung liegt noch", not punkt or l["id"] in rohre() and next(e for e in hier("leitung") if e["id"] == l["id"])["punkte"] == l["punkte"]); foto("11-neu")
        # Speichern und laden
        datei = os.path.join(tempfile.mkdtemp(), "v.FCStd"); n, fest = len(rohre()), [e["id"] for e in hier("leitung") if e.get("fest")]
        m.taste("Escape"); pruefe("Esc ohne Wahl beendet, Leiste ist weg", bis(lambda: w() is None) and not [x for x in Gui.getMainWindow().findChildren(QtWidgets.QFrame, "tga_verbinden") if x.isVisible()], w() and {k: w().b.get(k) for k in ("titel", "schritt", "belegt", "wahl")})
        s.doc.saveAs(datei); App.closeDocument(s.doc.Name); ruhe(300); App.openDocument(datei); ruhe(600); s = start.aktuell()
        s.geschoss = "eg"; ansicht.geschoss_zeigen(s, True); pruefe("gespeichert und geladen, Festgehalten bleibt", len(rohre()) == n and [e["id"] for e in hier("leitung") if e.get("fest")] == fest and len(fest) == (1 if punkt else 0), (len(rohre()), n, fest))
        # Knopf bei offenem Fenster, Auswahl wird mitgenommen
        ruhe(800); Gui.Selection.clearSelection(); Gui.Selection.addSelection(s.nachId[a["id"]]); ruhe(200); tafel._tafel.auto.click()
        pruefe("Knopf bei offenem Fenster nimmt die Auswahl mit", bis(lambda: w() and w().name == "verbinden" and L() and "schon verbunden" in L().text.text()), w() and w().b)
        # Kein Steigstrang da: verständlich und mit Lösung
        m = Maus(s); m.taste("Escape"); bis(lambda: w() and not w().b.get("belegt"))
        s.aendern("leer", lambda p: p.update(elemente=[e for e in p["elemente"] if e["typ"] not in ("leitung", "strang") and (e["typ"] != "gegenstand" or e["id"] == a["id"])])); bis(lambda: bereit() and offen() > 1)
        m.klick(*mitte(a)); pruefe("ohne Steigstrang: Grund und Knopf", bis(lambda: L() and "straenge" in L().knoepfe) and "Steigstr" in L().schritt.text() + L().text.text() + L().warnung.text(), L() and L().schritt.text()); foto("12-ohne-strang")
        if "straenge" in L().knoepfe and os.environ.get("TGA_PROJEKT"):
            L().knoepfe["straenge"].click(); pruefe("Stränge gesetzt, gleich Vorschau", vorschau() and bool(hier("strang")), L().schritt.text()); foto("13-strang-gesetzt")
        # Fenster geschlossen
        m.taste("Escape"); browser.terminate(); browser.wait(); ruhe(4500); m.klick(*mitte(a)); pruefe("Fenster zu: Leiste sagt es und bietet Öffnen an", bis(lambda: "oeffnen" in L().knoepfe, 8), L().titel.text()); foto("14-fenster-zu")
        L().knoepfe["ende"].click(); pruefe("Beenden geht auch ohne Fenster", w() is None)
    except Exception:
        global fehler
        fehler += 1; print(traceback.format_exc(), file=LOG)
    if browser and browser.poll() is None:
        browser.terminate()
    print(f"\n{fehler} Fehler", file=LOG); LOG.close(); os._exit(1 if fehler else 0)


QtCore.QTimer.singleShot(1500, los)
