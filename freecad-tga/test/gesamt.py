"""Läuft in FreeCAD mit Oberfläche: alle Bereiche nacheinander im selben Beispielhaus, so wie ein Planer arbeitet.
Heizlast holen, Heizkörper auslegen, Fußbodenheizung per Chat, Handskizze, Eigenschaften, Speichern und Öffnen, danach eine Revit-Datei (TGA_RVT).
Claude ist nachgestellt (web-app/test/hilfe/ki-server.mjs). Die Bereiche einzeln und genauer: heizlast.py, fussboden.py, skizze.py, bauteile.py."""
import json, os, sys, tempfile, time, traceback
sys.path[:0] = [os.environ["TGA_ORDNER"], os.path.join(os.environ["TGA_ORDNER"], "test")]
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtTest, QtWidgets
from browser import Seite
from maus import Maus, ruhe
LOG = open("/tmp/tga-gesamt.txt", "w", buffering=1, encoding="utf-8")
B = "http://127.0.0.1:" + os.environ.get("TGA_KI_PORT", "8796")
FOTO = os.path.realpath(os.path.join(os.environ["TGA_ORDNER"], "..", "web-app", "test", "hilfe", "skizze-foto.jpg"))
fehler, f = 0, None


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def bis(fn, s=60):
    ende = time.time() + s
    while time.time() < ende:
        if fn():
            return True
        ruhe(80)
    return False


def foto(name):
    ruhe(600); os.makedirs("/tmp/tga-bilder", exist_ok=True); w = Gui.getMainWindow(); w.screen().grabWindow(w.winId()).save(f"/tmp/tga-bilder/gesamt-{name}.png")
    if f:
        f.foto(f"/tmp/tga-bilder/gesamt-{name}-fenster.png")


def auf(i):
    global f
    from tga import bruecke, kern
    e = next(e for e in kern.erweiterungen() if e["id"] == i); f = Seite(bruecke.fenster(i, *e["groesse"]) or bruecke.server().adresse(i), *e["groesse"])


def zu():
    global f
    pruefe("Fenster ohne Fehler im Browser", not f.fehler, f.fehler); f.zu(); f = None; ruhe(400)


def setze(wahl, wert):
    f.js(f"(()=>{{const e=document.querySelector({json.dumps(wahl)});e.value={json.dumps(wert)};e.dispatchEvent(new Event('change'))}})()"); ruhe(150)


def knopf(text):
    i = f.js(f"[...document.querySelectorAll('#seite button')].findIndex(b=>b.textContent.trim().startsWith({json.dumps(text)}))")
    f.js(f"document.querySelectorAll('[data-hier]').forEach(b=>b.removeAttribute('data-hier'));document.querySelectorAll('#seite button')[{i}].setAttribute('data-hier','')"); f.klick("[data-hier]"); ruhe(150)


def datei(pfad):
    o = f.ruf("Runtime.evaluate", expression="document.querySelector('input[type=file]')")["result"]["objectId"]; f.ruf("DOM.setFileInputFiles", files=[pfad], objectId=o)


def los():
    global fehler
    try:
        Gui.activateWorkbench("TGA"); ruhe(400)
        from tga import ansicht, bruecke, chat, eigenschaften, kern, start, verbindung as v
        v.abmelden(); v.ki_entfernen(); start.neues_projekt(kern.ruf("beispiel", "beispielProjekt")); ruhe(800); s = start.aktuell()
        E = lambda **m: [e for e in s.projekt["elemente"] if all(e.get(k) == w for k, w in m.items())]
        raum = lambda n: E(typ="raum", name=n)[0]
        eg, og = s.projekt["geschosse"][0]["id"], next(g["id"] for g in s.projekt["geschosse"] if g["z"] > 1)

        # 1. Heizlast aus dem Auftragsmanager, danach Heizkörper auslegen
        v.anmelden(B, "test-passwort"); auf("heizlast"); bis(lambda: "Neu anlegen" in f.text()); setze("#nord", "0"); f.klick("#senden"); pruefe("Gebäude gesendet", bis(lambda: "Gebäude gesendet" in f.text()), f.text())
        nr = v.holen("/heizlast")["projekte"][0]["id"]; q = v.holen(f"/heizlast/{nr}")
        for k, x in q["daten"]["gebaeude"]["katalog"].items():
            x["u"] = 1.3 if k == "FE" else 0.35
        q["daten"]["gebaeude"].update(theta_e=-10, theta_m_e=10, baujahr=1995); v.holen(f"/heizlast/{nr}", "PUT", {"daten": q["daten"]})
        f.klick("#nachsehen"); bis(lambda: "übernehmen" in f.text() and f.js("!!document.querySelector('#nimm')")); f.klick("#nimm"); pruefe("Heizlast steht im Raum", bis(lambda: raum("Bad").get("heizlastQuelle")), raum("Bad"))
        n = len(E(art="heizkoerper")); f.klick("#auslegen"); bis(lambda: f.js("!!document.querySelector('#ok')")); f.klick("#ok"); pruefe("Heizkörper ausgelegt", bis(lambda: len(E(art="heizkoerper")) == n + 1), len(E(art="heizkoerper"))); foto("1-heizlast"); zu()

        # 2. Fußbodenheizung per Chat, sie rechnet mit der geholten Heizlast
        bruecke._geschoss(eg); ruhe(400); c = chat._fenster
        if not c.isVisible():
            Gui.runCommand("TGA_Chat"); ruhe(300)
        texte = lambda: " ".join(c.liste.itemAt(i).widget().text() for i in range(1, c.liste.count()) if isinstance(c.liste.itemAt(i).widget(), QtWidgets.QLabel))

        def sag(t):
            n = len(texte()); c.feld.setFocus(); c.feld.setText(t); QtTest.QTest.keyClick(c.feld, QtCore.Qt.Key.Key_Return); bis(lambda: not c.auftrag and not c.ki_lauf, 180); ruhe(300); return texte()[n:]

        def drueck(t):
            k = next((k for k in (c.nr_knopf.k if c.nr_knopf else []) if k.text() == t), None); pruefe(f"Knopf „{t}“ im Chat", bool(k), texte()[-400:])
            if k:
                QtTest.QTest.mouseClick(k, QtCore.Qt.MouseButton.LeftButton); ruhe(200); bis(lambda: not c.auftrag and not c.ki_lauf, 180); ruhe(300)
        sag("Fußbodenheizung statt Heizkörpern in der Etage und dafür einen separaten Heizkreis"); drueck("Übernehmen")
        pruefe("Rohrschlangen im Erdgeschoss, Heizlast bleibt", E(typ="heizkreis", geschoss=eg) and raum("Bad").get("heizlastQuelle"), len(E(typ="heizkreis"))); foto("2-fussboden")
        auf("heizkreise"); pruefe("Heizkreisliste nennt die Kreise", bis(lambda: "Verteiler" in f.text() and "l/min" in f.text() or "l/h" in f.text(), 90), f.text()); foto("3-heizkreise"); zu()
        n = len(s.projekt["elemente"]); a = sag("Was für ein Rohr brauche ich beim WC?"); pruefe("Wissensfrage: Antwort, nichts geändert", "DN" in a and len(s.projekt["elemente"]) == n, a)

        # 3. Handskizze im Obergeschoss
        auf("skizze"); bis(lambda: "Datei wählen" in f.text()); setze("[data-geschoss]", og); datei(FOTO)
        pruefe("Skizze liegt auf dem Plan", bis(lambda: "Der Plan passt auf das Foto" in f.text()), f.text()); bis(lambda: f.js("(document.querySelector('[data-erkennen]')||{}).disabled") is False); knopf("Zeichnung erkennen"); pruefe("Skizze erkannt", bis(lambda: "Stimmt das so?" in f.text()), f.text())
        while f.js("!!document.querySelector('.frage [data-weglassen]')"):
            f.klick(".frage [data-weglassen]"); ruhe(200)
        foto("4-skizze"); n = len(s.projekt["elemente"]); f.klick("[data-rein]"); pruefe("Skizze im Modell", bis(lambda: "im Modell" in f.text()) and len(s.projekt["elemente"]) > n, f.text()); foto("5-skizze-im-modell"); zu()

        # 4. Heizkörper anklicken und in „Eigenschaften“ breiter machen
        bruecke._geschoss(og); ruhe(500); hk = E(art="heizkoerper", geschoss=og)[0]; i = hk["id"]; m = s.nachId[i].Shape.BoundBox.Center; Maus(s).klick(m.x / 1000, m.y / 1000); ruhe(400); F = eigenschaften._fenster
        pruefe("Heizkörper angeklickt: Eigenschaften stehen da", F.isVisible() and i in F.ids, (F.ids, i)); foto("6-eigenschaften"); w = F.form.felder["breite"][1]; e = w.lineEdit() if isinstance(w, QtWidgets.QComboBox) else w; e.setText("1400"); e.editingFinished.emit(); ruhe(400)
        neu = next(x for x in s.projekt["elemente"] if x["id"] == i); pruefe("Breite geändert", neu["breite"] == 1.4, neu)
        ansicht.ansicht_wechseln(s, True); ruhe(1000); foto("7-3d"); ansicht.ansicht_wechseln(s, False); s.doc.recompute(); pruefe("kein Teil mit Fehler in FreeCAD", not [o.Label for o in s.doc.Objects if "Invalid" in o.State])

        # 5. Speichern und Öffnen
        stand = json.dumps(s.projekt, sort_keys=True); pfad = os.path.join(tempfile.mkdtemp(), "Gesamt Häuschen.FCStd"); s.doc.saveAs(pfad); App.closeDocument(s.doc.Name); ruhe(400); App.openDocument(pfad); ruhe(1500); s = start.aktuell()
        pruefe("gespeichert und geöffnet: genau gleich", json.dumps(s.projekt, sort_keys=True) == stand); foto("8-geoeffnet"); v.abmelden()

        # 6. Revit-Datei als neues Gebäude
        rvt = os.environ.get("TGA_RVT")
        if not rvt:
            print("        ohne Revit-Datei (TGA_RVT nicht gesetzt)", file=LOG)
        else:
            start.neues_projekt(None, "Revit"); ruhe(500); s = start.aktuell(); auf("ifc_einlesen"); bis(lambda: "Datei wählen" in f.text()); datei(rvt)
            pruefe("Revit-Datei umgewandelt", bis(lambda: f.js("!!document.querySelector('[data-rein]')"), 300), f.text()); foto("9-revit"); f.klick("[data-rein]"); pruefe("Revit-Gebäude im Modell", bis(lambda: E(typ="wand") and E(typ="raum"), 120), f.text())
            print("        " + ", ".join(f"{len(E(typ=t))} {t}" for t in ("wand", "oeffnung", "raum")), file=LOG); ansicht.ansicht_wechseln(s, True); ruhe(1000); foto("10-revit-3d"); zu()
    except Exception:
        fehler += 1; traceback.print_exc(file=LOG)
        if f:
            f.zu()
    print(f"\n{fehler} Fehler", file=LOG); LOG.flush(); os._exit(0)


QtCore.QTimer.singleShot(2500, los)
