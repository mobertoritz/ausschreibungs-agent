"""Läuft in FreeCAD mit Oberfläche: Fenster „Handskizze übernehmen“ vom Foto bis ins Modell bedienen.
Das Foto ist web-app/test/hilfe/skizze-foto.jpg, Claude ist nachgestellt (web-app/test/hilfe/ki-server.mjs)."""
import json, os, sys, tempfile, time, traceback, urllib.request
sys.path[:0] = [os.environ["TGA_ORDNER"], os.path.join(os.environ["TGA_ORDNER"], "test")]
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore
from browser import Seite
from maus import ruhe
LOG = open("/tmp/tga-skizze.txt", "w", buffering=1)
B = "http://127.0.0.1:" + os.environ.get("TGA_KI_PORT", "8796")
HILFE = os.path.join(os.environ["TGA_ORDNER"], "..", "web-app", "test", "hilfe")
FOTO = os.path.realpath(os.path.join(HILFE, "skizze-foto.jpg"))
fehler, f = 0, None


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def bis(fn, s=40):
    ende = time.time() + s
    while time.time() < ende:
        if fn():
            return True
        ruhe(80)
    return False


def foto(name, cad=False):
    ruhe(350); os.makedirs("/tmp/tga-bilder", exist_ok=True); f.foto(f"/tmp/tga-bilder/skizze-{name}.png")
    if cad:
        w = Gui.getMainWindow(); w.screen().grabWindow(w.winId()).save(f"/tmp/tga-bilder/skizze-{name}-freecad.png")


def server(d):
    urllib.request.urlopen(urllib.request.Request(B + "/_test", json.dumps(d).encode(), {"Content-Type": "application/json"})).read()


def zugang():
    k = {"Content-Type": "application/json"}
    k["Authorization"] = "Bearer " + json.loads(urllib.request.urlopen(urllib.request.Request(B + "/api/login", b'{"passwort":"test-passwort"}', k)).read())["token"]
    return json.loads(urllib.request.urlopen(urllib.request.Request(B + "/api/cad-zugang", json.dumps({"name": "Testbüro", "grenze": 5}).encode(), k)).read())["neu"]["code"]


def datei(pfad):
    """Datei auswählen wie über „Datei wählen“"""
    o = f.ruf("Runtime.evaluate", expression="document.querySelector('input[type=file]')")["result"]["objectId"]
    f.ruf("DOM.setFileInputFiles", files=[pfad], objectId=o)


def neue_datei(name, inhalt):
    pfad = os.path.join(tempfile.mkdtemp(), name)
    with open(pfad, "wb") as d:
        d.write(inhalt)
    return pfad


def knopf(text):
    """Klick auf den Knopf mit diesem Text"""
    i = f.js(f"[...document.querySelectorAll('#seite button')].findIndex(b=>b.textContent.trim().startsWith({json.dumps(text)}))")
    if i < 0:
        raise LookupError(f"Knopf „{text}“ fehlt: " + f.text())
    f.js("document.querySelectorAll('[data-hier]').forEach(b=>b.removeAttribute('data-hier'))"); f.js(f"document.querySelectorAll('#seite button')[{i}].setAttribute('data-hier','')"); f.klick("[data-hier]"); ruhe(150)


def ziehe(a, b):
    f.ruf("Input.dispatchMouseEvent", type="mouseMoved", x=a[0], y=a[1]); f.ruf("Input.dispatchMouseEvent", type="mousePressed", x=a[0], y=a[1], button="left", buttons=1, clickCount=1)
    for i in range(1, 6):
        f.ruf("Input.dispatchMouseEvent", type="mouseMoved", x=a[0] + (b[0] - a[0]) * i / 5, y=a[1] + (b[1] - a[1]) * i / 5, button="left", buttons=1)
    f.ruf("Input.dispatchMouseEvent", type="mouseReleased", x=b[0], y=b[1], button="left", clickCount=1); ruhe(200)


def taste(k, code, strg=False):
    for art in ("keyDown", "keyUp"):
        f.ruf("Input.dispatchKeyEvent", type=art, key=k, code=code, windowsVirtualKeyCode=ord(k.upper()) if len(k) == 1 else 46, modifiers=2 if strg else 0)
    ruhe(150)


def setze(wahl, wert):
    f.js(f"(()=>{{const e=document.querySelector({json.dumps(wahl)});e.value={json.dumps(wert)};e.dispatchEvent(new Event('change'))}})()"); ruhe(150)


def los():
    global f, fehler
    try:
        Gui.activateWorkbench("TGA"); ruhe(300)
        from tga import ansicht, bruecke, kern, start, verbindung as v
        v.ki_entfernen(); start.neues_projekt(None, "Leer"); ruhe(300)
        e = next(e for e in kern.erweiterungen() if e["id"] == "skizze")
        f = Seite(bruecke.fenster("skizze", *e["groesse"]), *e["groesse"], port=9347); T = f.text

        # Leer- und Fehlerzustände beim Laden
        pruefe("ohne Gebäude: Grund und nächster Schritt", bis(lambda: "noch kein Gebäude" in T()) and "Grundriss einlesen" in T() and "Datei wählen" not in T(), T()); foto("0-kein-gebaeude")
        p = kern.ruf("beispiel", "beispielProjekt"); p["elemente"] = [x for x in p["elemente"] if x["typ"] in ("raum", "wand", "oeffnung")]; p["layouts"] = []; start.neues_projekt(p); ruhe(600); s = start.aktuell()
        pruefe("mit Gebäude: Foto wählen", bis(lambda: "Datei wählen" in T()), T()); og = next(g["id"] for g in s.projekt["geschosse"] if g["z"] > 1)
        zahl = lambda: sum(x["typ"] in ("leitung", "strang", "gegenstand") for x in s.projekt["elemente"])
        for name, inhalt, wort in (("bild.heic", b"x" * 99, "HEIC"), ("kaputt.jpg", b"\xff\xd8kaputt", "beschädigt"), ("leer.png", b"", "leer"), ("falsch.pdf", b"%PDF-1.4 kaputt", "PDF")):
            datei(neue_datei(name, inhalt)); pruefe(f"{name}: verständliche Meldung", bis(lambda: wort in (f.js("(document.querySelector('#seite [role=alert]')||{}).innerText") or ""), 15), T())
        f.js("(async()=>{const c=document.createElement('canvas');c.width=1200;c.height=900;const x=c.getContext('2d');x.fillStyle='#777';x.fillRect(0,0,1200,900);const b=await new Promise(o=>c.toBlob(o,'image/jpeg'));const d=new DataTransfer();d.items.add(new File([b],'dunkel.jpg'));const i=document.querySelector('input[type=file]');i.files=d.files;i.dispatchEvent(new Event('change'))})()")
        pruefe("Foto ohne Linien: Tipp zum Fotografieren", bis(lambda: "keine klaren Linien" in T(), 15), T()); foto("1-unscharf")

        # Lage
        setze("[data-geschoss]", og); t0 = time.time(); datei(FOTO)
        pruefe("Foto liegt von selbst richtig auf dem Plan", bis(lambda: "Der Plan passt auf das Foto" in T()), T()); print(f"        {time.time() - t0:.1f} s", file=LOG); foto("2-lage")
        pruefe("ohne KI-Zugang: wird erklärt, Knopf gesperrt, Foto trotzdem nutzbar", bis(lambda: "Das Erkennen braucht die KI" in T()) and f.js("document.querySelector('[data-erkennen]').disabled") and "Nur Foto hinter den Plan legen" in T(), T()); foto("3-ohne-ki")
        knopf("Nur Foto hinter"); pruefe("Foto liegt hinter dem Plan", bis(lambda: "liegt jetzt hinter dem Plan" in T()) and len(s.projekt["hintergrund"]) == 1, T()); foto("4-nur-foto", True)
        Gui.runCommand("Std_Undo"); ruhe(600); pruefe("Rückgängig nimmt das Foto wieder weg", not s.projekt["hintergrund"])
        v.ki_eintragen(zugang()); knopf("Noch einmal prüfen"); pruefe("nach dem Eintragen geht es weiter", bis(lambda: f.js("(document.querySelector('[data-erkennen]')||{}).disabled") is False), T())
        r = f.js("(()=>{const r=document.querySelector('canvas').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width,r.height]})()")
        # Einen Punkt verziehen: Die Griffe sind im Bild an den Hausecken, gesucht wird die weiße Scheibe
        g = f.js("(()=>{const c=document.querySelector('canvas'),k=c.width/c.clientWidth;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;const R=c.getBoundingClientRect();for(let y=9;y<c.height-9;y++)for(let x=9;x<c.width/2;x++){let n=0;for(let i=0;i<24;i++){const q=(Math.round(y+7*k*Math.sin(i*.2618))*c.width+Math.round(x+7*k*Math.cos(i*.2618)))*4;if(d[q]<60&&d[q+1]<65&&d[q+2]<70)n++}const m=(y*c.width+x)*4;if(n>21&&d[m]>250&&d[m+1]>250&&d[m+2]>250)return [R.x+x/k,R.y+y/k]}return null})()")
        pruefe("Griffe sind zu sehen", bool(g), g); ziehe(g, [g[0] + 28, g[1] + 22]); pruefe("verzogen: Hinweis, was zu tun ist", "Noch nicht genau" in T(), T()); foto("5-verzogen")
        knopf("Einrasten"); pruefe("Einrasten legt den Plan wieder genau hin", "Der Plan passt auf das Foto" in T(), T())
        knopf("Plan drehen"); pruefe("um 90° gedreht: passt nicht", "passt auf das Foto" not in T(), T()); knopf("Neu suchen"); pruefe("Neu suchen findet die Lage", bis(lambda: "Der Plan passt auf das Foto" in T()), T())

        # KI-Fehler
        for d, wort in (({"claude": "ueberlastet"}, "überlastet"), ({"claude": "kaputt"}, "nicht brauchbar"), ({"claude": "leer"}, "nichts Eingezeichnetes")):
            server(d); knopf("Zeichnung erkennen"); pruefe(f"KI-Fehler {d['claude']}: verständlich, neuer Versuch möglich", bis(lambda: wort in (f.js("(document.querySelector('#seite [role=alert]')||{}).innerText") or "")) and f.js("document.querySelector('[data-erkennen]').disabled") is False, T()); foto("6-fehler-" + d["claude"])
        server({"claude": "gut"})

        # Vorschau
        f.js("(()=>{const t=document.querySelector('[data-hinweis]');t.value='Blau ist Kaltwasser';t.dispatchEvent(new Event('input'))})()")
        knopf("Zeichnung erkennen"); pruefe("Vorschau ist da", bis(lambda: "Stimmt das so?" in T()), T()); foto("7-vorschau")
        pruefe("Unklares wird gefragt, Erfundenes auch", "Zu klären (3)" in T() and "Warmwasser oder Heizung" in T() and "Viereck mit Kreuz" in T() and "kaum ein Strich" in T(), T())
        pruefe("noch nichts im Modell", zahl() == 0, zahl())
        i = lambda q: f.js(q)
        f.klick(".frage [data-wert='tww']"); pruefe("Antwort: Warmwasser", "Zu klären (2)" in T(), T()); f.klick(".frage [data-wert='dusche']"); f.klick(".frage [data-weglassen]"); pruefe("alle Fragen beantwortet", "Zu klären" not in T() and "Bleibt weg" in T(), T())
        taste("z", "KeyZ", True); pruefe("Strg+Z in der Vorschau", "Zu klären (1)" in T(), T()); taste("y", "KeyY", True); pruefe("Strg+Y", "Zu klären" not in T(), T())
        nr = i("[...document.querySelectorAll('[data-sel]')].find(b=>/^WC/.test(b.textContent)).dataset.sel"); f.klick(f"li [data-sel='{nr}']"); foto("8-ausgewaehlt")
        f.klick(f"[data-an='{nr}']"); pruefe("weggelassen", i(f"!document.querySelector(\"[data-an='{nr}']\").checked"), T())
        f.klick(f"[data-an='{nr}']"); wt = i("[...document.querySelectorAll('[data-sel]')].find(b=>/^Waschtisch/.test(b.textContent)).dataset.sel"); f.klick(f"li [data-sel='{wt}']"); setze("[data-f=art]", "handwaschbecken"); pruefe("Art geändert", "Handwaschbecken" in T(), T()); setze("[data-f=art]", "waschtisch")
        hk = i("[...document.querySelectorAll('[data-sel]')].find(b=>/^Heizk/.test(b.textContent)).dataset.sel"); f.klick(f"li [data-sel='{hk}']"); setze("[data-f=breite]", "100")
        st = i("[...document.querySelectorAll('[data-sel]')].find(b=>/^Steigstrang Schmutz/.test(b.textContent)).dataset.sel"); f.klick(f"li [data-sel='{st}']"); f.klick("[data-f=alle]"); foto("9-geaendert")
        # Zurück zur Lage und wieder vor: Antworten bleiben
        knopf("Zurück zur Lage"); pruefe("Zurück zur Lage: kein neuer KI-Aufruf nötig", "Weiter zur Vorschau" in T(), T()); knopf("Weiter zur Vorschau"); pruefe("Änderungen sind noch da", "Zu klären" not in T() and "Handwaschbecken" not in T(), T())

        # Übernehmen
        pruefe("Zahl der Teile steht am Knopf", f.js("document.querySelector('[data-rein]').textContent").startswith("12 "), f.js("document.querySelector('[data-rein]').textContent")); f.klick("[data-mitfoto]"); f.klick("[data-rein]")
        pruefe("übernommen", bis(lambda: "im Modell" in T()), T()); el = s.projekt["elemente"]; art = lambda a: [x for x in el if x.get("art") == a and x["typ"] == "gegenstand"]
        pruefe("alles ist da", all(len(art(a)) == 1 for a in ("wc", "wanne", "waschtisch", "heizkoerper", "dusche")) and sum(x["typ"] == "leitung" for x in el) == 5 and sum(x["typ"] == "strang" for x in el) == 3, [(x["typ"], x.get("art") or x.get("medium")) for x in el if x["typ"] in ("leitung", "strang", "gegenstand")])
        pruefe("Heizkörper 1 m breit, Foto im Hintergrund, Geschoss gewählt", art("heizkoerper")[0].get("breite") == 1 and len(s.projekt["hintergrund"]) == 1 and s.geschoss == og, art("heizkoerper")); foto("10-uebernommen", True)
        n = zahl(); doc = s.doc; doc.recompute(); pruefe("kein Element mit Fehler in FreeCAD", not [o.Label for o in doc.Objects if "Invalid" in o.State])
        Gui.runCommand("Std_Undo"); ruhe(800); pruefe("Rückgängig nimmt alles in einem Schritt weg", zahl() == 0 and not s.projekt["hintergrund"], zahl()); pruefe("Fenster bietet das Übernehmen wieder an", bis(lambda: "ins Modell übernehmen" in T()), T())
        Gui.runCommand("Std_Redo"); ruhe(800); pruefe("Wiederholen", zahl() == n and len(s.projekt["hintergrund"]) == 1, zahl())
        stand = json.dumps(sorted((json.dumps(x, sort_keys=True) for x in s.projekt["elemente"]))); pfad = os.path.join(tempfile.mkdtemp(), "s.FCStd"); doc.saveAs(pfad); App.closeDocument(doc.Name); ruhe(300); App.openDocument(pfad); ruhe(900); s = start.aktuell()
        pruefe("gespeichert und geöffnet: alles noch da", json.dumps(sorted((json.dumps(x, sort_keys=True) for x in s.projekt["elemente"]))) == stand and len(s.projekt["hintergrund"]) == 1, zahl())
        # Dasselbe Foto noch einmal: Vorhandenes wird erkannt und nicht doppelt gesetzt
        f.js("location.reload()"); ruhe(1500); bis(lambda: "Datei wählen" in T()); setze("[data-geschoss]", og); datei(FOTO); bis(lambda: "Der Plan passt auf das Foto" in T()); bis(lambda: f.js("(document.querySelector('[data-erkennen]')||{}).disabled") is False); knopf("Zeichnung erkennen"); bis(lambda: "Stimmt das so?" in T())
        pruefe("zweites Mal: schon Vorhandenes bleibt weg", T().count("Steht dort schon im Plan") >= 6, T()); foto("11-zweites-mal")
        pruefe("keine Fehler im Fenster", not f.fehler, f.fehler)
    except Exception:
        fehler += 1; print(traceback.format_exc(), file=LOG)
        if f:
            print(f.fehler, file=LOG)
            try:
                foto("abbruch")
            except Exception:
                pass
    if f:
        f.zu()
    print(f"\n{fehler} Fehler", file=LOG); LOG.close(); os._exit(1 if fehler else 0)


QtCore.QTimer.singleShot(1500, los)
