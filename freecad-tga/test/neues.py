"""Läuft in FreeCAD mit Oberfläche: 3D verlegen, Berechnen, enge Stellen lösen, Dämmung, Schlitz-Hinweise,
dann „Ganzes Haus“ mit Wärmepumpe draußen, Ausdehnungsgefäße und Rohrschellen. Alles mit echten Klicks im Fenster."""
import json, os, sys, time, traceback
sys.path[:0] = [os.environ["TGA_ORDNER"], os.path.join(os.environ["TGA_ORDNER"], "test")]
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore
from browser import Seite
from maus import ruhe
LOG = open("/tmp/tga-neues.txt", "w", buffering=1, encoding="utf-8"); fehler, f = 0, None
def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok; print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)
def info(t): print("        " + str(t), file=LOG)
def foto(n, fenster=True):
    ruhe(700); os.makedirs("/tmp/tga-bilder", exist_ok=True); w = Gui.getMainWindow(); w.screen().grabWindow(w.winId()).save(f"/tmp/tga-bilder/neues-{n}.png")
    v = Gui.ActiveDocument and Gui.ActiveDocument.ActiveView
    if hasattr(v, "saveImage"): v.saveImage(f"/tmp/tga-bilder/neues-{n}-zeichnung.png", 1600, 1000, "White")  # geht auch bei dunklem Bildschirm
    if fenster: f.foto(f"/tmp/tga-bilder/neues-{n}-fenster.png")
def bis(fn, s=60):
    e = time.time() + s
    while time.time() < e:
        if fn(): return True
        ruhe(100)
    return False
def auf(i, h=1500):
    global f
    if f: f.zu(); ruhe(500)
    f = Seite(bruecke.fenster(i, 760, h), 760, h); bis(lambda: f.js("!!document.querySelector('#seite') && document.querySelector('#seite').innerText.length > 40"), 60)
def los():
    global fehler, bruecke
    try:
        Gui.activateWorkbench("TGA"); ruhe(300)
        from tga import ansicht, bruecke, kern, start
        p = kern.ruf("beispiel", "beispielProjekt"); p["elemente"] = [x for x in p["elemente"] if x["typ"] != "durchbruch"]
        start.neues_projekt(p); ruhe(600); s = start.aktuell(); L = lambda: [x for x in s.projekt["elemente"] if x["typ"] == "leitung"]
        da = lambda q: f.js(f"!!document.querySelector('{q}') && !document.querySelector('{q}').disabled")
        def dreid():
            auf("routing"); f.klick("[data-tab=dreid]"); bis(lambda: "Prüfung" in f.text(), 20)
        def check():
            bis(lambda: da("[data-d3-pruefen]"), 60); f.klick("[data-d3-pruefen]"); bis(lambda: "Leitungen geprüft" in f.text() or "an " in f.text() and "Mängel" in f.text() or "Ein Mangel" in f.text(), 120); ruhe(500)
            return f.js("document.querySelectorAll('li.fehler').length")
        # 1. verlegen
        dreid(); alt = {x["id"] for x in L()}
        for q in ("[data-d3-ersetzen]", "[data-ki]"):
            if f.js(f"document.querySelector('{q}') && document.querySelector('{q}').checked") != (q == "[data-d3-ersetzen]"): f.klick(q); ruhe(300)
        f.klick("[data-d3-los]"); t = time.time()
        pruefe("In 3D verlegen läuft durch", bis(lambda: not alt & {x["id"] for x in L()} and da("[data-d3-los]") and "Ergebnis" in f.text(), 600), f.text()); info(f"{time.time()-t:.0f} s, {len(L())} Leitungen"); info(f"Mängel direkt nach dem Verlegen: {check()}"); foto("1-verlegt")
        # 2. berechnen
        auf("berechnen")
        for g in ("abwasser", "trinkwasser", "heizung"):
            f.klick(f"[data-tab={g}]"); bis(lambda: da("[data-eintragen]"), 20); n = s.nr; f.klick("[data-eintragen]"); bis(lambda: s.nr != n, 60); ruhe(1500)
        pruefe("Berechnen trägt Nennweiten ein", sum(1 for x in L() if x.get("abschnitte")) > 10, len(L())); foto("2-berechnet")
        # 3. enge Stellen
        dreid(); n = check(); info(f"enge Stellen nach dem Berechnen: {n}"); foto("3-eng")
        if n and not da("[data-d3-platz]"): pruefe("Knopf Enge Stellen lösen da", False, f.text())
        if not n:  # nichts eng: mit dicker Dämmung erzwingen
            s.aendern("dick", lambda q: q["einstellungen"].setdefault("routing", {}).update({g: {**q["einstellungen"].get("routing", {}).get(g, {}), "daemmart": "fest", "daemmung": 0.03} for g in ("trinkwasser", "heizung")})); ruhe(800); n = check(); info(f"mit 3 cm Dämmung überall: {n}"); foto("3b-eng")
        pruefe("es gibt enge Stellen zum Lösen und den Knopf", n > 0 and da("[data-d3-platz]"), n)
        vorher = json.dumps(sorted(s.projekt["elemente"], key=lambda x: x["id"]), sort_keys=True); f.klick("[data-d3-platz]"); t = time.time(); ruhe(400)
        pruefe("Enge Stellen lösen läuft durch", bis(lambda: "engen Stellen" in f.text() or "keinen besseren Weg" in f.text(), 900), f.text()); info(f"{time.time()-t:.0f} s"); ruhe(800)
        rest = f.js("document.querySelectorAll('li.fehler').length"); info(f.text().split("Ergebnis", 1)[-1][:900].replace("\n", " | ")); pruefe("danach weniger Mängel", rest < n, (n, rest)); foto("4-geloest")
        nach = json.dumps(sorted(s.projekt["elemente"], key=lambda x: x["id"]), sort_keys=True); Gui.runCommand("Std_Undo"); ruhe(1200); pruefe("Rückgängig stellt den Stand davor her", json.dumps(sorted(s.projekt["elemente"], key=lambda x: x["id"]), sort_keys=True) == vorher)
        Gui.runCommand("Std_Redo"); ruhe(1200); jetzt = {x["id"]: x for x in s.projekt["elemente"]}; da_ = {x["id"]: x for x in json.loads(nach)}; info([(i, {k: (da_.get(i, {}).get(k), jetzt.get(i, {}).get(k)) for k in set(da_.get(i, {})) | set(jetzt.get(i, {})) if da_.get(i, {}).get(k) != jetzt.get(i, {}).get(k)}) for i in set(da_) | set(jetzt) if da_.get(i) != jetzt.get(i)][:3]); pruefe("Wiederholen", json.dumps(sorted(s.projekt["elemente"], key=lambda x: x["id"]), sort_keys=True) == nach)
        # 4. Dämmung: Vorgabe nach Rohr und Lage, dickere Dämmung braucht mehr Platz
        f.klick("[data-tab=regeln]"); ruhe(800); f.klick("[data-rg=heizung]"); ruhe(500); wahl = f.js("(document.querySelector('[data-regel=daemmart]')||{}).innerText"); pruefe("Einstellung Dämmung der Rohre", wahl and "nach Rohr und Lage" in wahl, wahl); f.js("document.querySelector('[data-regel=daemmart]').scrollIntoView({block:'center'})"); foto("5-einstellungen")
        f.klick("[data-tab=dreid]"); ruhe(500); zahlen = {}
        for name, art, d in (("nach Rohr und Lage", "auto", 0.009), ("überall 0,9 cm", "fest", 0.009), ("überall 6 cm", "fest", 0.06)):
            s.aendern("Dämmung", lambda q: q["einstellungen"].setdefault("routing", {}).update({g: {**q["einstellungen"].get("routing", {}).get(g, {}), "daemmart": art, "daemmung": d} for g in ("trinkwasser", "heizung")})); ruhe(1200); zahlen[name] = check()
        info(zahlen); pruefe("dickere Dämmung braucht mehr Platz", zahlen["überall 6 cm"] > zahlen["nach Rohr und Lage"], zahlen)
        for _ in range(3): Gui.runCommand("Std_Undo"); ruhe(500)
        f.klick("[data-tab=dreid]"); ruhe(500); f.klick("[data-ansicht=dreid]"); ruhe(1500); foto("6-3d"); Gui.SendMsgToActiveView("ViewFit"); ruhe(500); foto("6b-3d", False)
        # 5. Schlitze
        auf("durchbrueche"); f.klick("#suchen"); pruefe("Durchbrüche und Schlitze gefunden", bis(lambda: f.js("document.querySelectorAll('tbody tr[data-id]').length") > 3, 400), f.text()[:600]); ruhe(600)
        # Schlitz von Hand: eine dicke Wand mit Kaltwasser ist im Beispiel nicht sicher, darum zusätzlich 2 Schlitze über den Rechenkern
        db = [x for x in s.projekt["elemente"] if x["typ"] == "durchbruch"]; info({a: sum(x["art"] == a for x in db) for a in {x["art"] for x in db}})
        w = sorted((x for x in s.projekt["elemente"] if x["typ"] == "wand"), key=lambda x: -x["dicke"]); w = next(x for x in w if abs(x["a"][0]-x["b"][0])+abs(x["a"][1]-x["b"][1]) > 3)
        vor = next((x for x in db if x["art"] in ("senkrecht", "waagerecht")), None)
        def zwei(q):
            for i, (art, b, h, t, z) in enumerate((("senkrecht", .1, .8, .03, .5), ("waagerecht", 2.0, .1, .06, 1.2))):
                a = .2 + .5 * i; q["elemente"].append({"id": f"pruef-{i}", "typ": "durchbruch", "art": art, "geschoss": w["geschoss"], "wand": w["id"], "p": [w["a"][k] + (w["b"][k]-w["a"][k]) * a for k in (0, 1)], "z": z, "breite": b, "hoehe": h, "tiefe": t, "seite": 1, "form": "eckig", "nr": f"T{i+1}", "status": "neu", "hand": True})
        s.aendern("Prüfschlitze", zwei); ruhe(1000); bis(lambda: f.js("document.querySelectorAll('.urteil').length") >= 2, 60)
        u = f.js("[...document.querySelectorAll('.urteil')].map(x=>x.textContent)"); pruefe("Schlitz-Hinweise stehen in der Liste", len(u) >= 2 and any("Statiker nötig" in x for x in u), (u, f.text()[:500])); info(u); f.klick("summary"); ruhe(400); foto("7-schlitze")
        pruefe("Tabelle der Grenzen da", bis(lambda: "ohne Statiker" in f.text(), 20)); f.js("document.querySelector('.urteil').scrollIntoView()"); foto("8-schlitz-hinweis")
        s.doc.recompute(); k = [o.Label for o in s.doc.Objects if "Invalid" in o.State]; pruefe("kein Element mit Fehler in FreeCAD", not k, k); pruefe("keine Fehler im Fenster", not f.fehler, f.fehler)
        # 6. Ganzes Haus mit Wärmepumpe draußen: hält Abstand zu Fenstern und Türen
        p = kern.ruf("beispiel", "beispielProjekt"); p["elemente"] = [x for x in p["elemente"] if x["typ"] in ("raum", "wand", "oeffnung")]; p["layouts"] = []
        start.neues_projekt(p); ruhe(800); s = start.aktuell(); auf("ganzes_haus"); f.klick("[data-f=erzeuger][value=aussen]")
        pruefe("Frage nach dem Abstand der Wärmepumpe", bis(lambda: "Wärmepumpe von Fenstern" in f.text(), 10), f.text()); foto("9-frage-abstand"); f.klick("#los")
        pruefe("Ganzes Haus mit Wärmepumpe läuft durch", bis(lambda: "Der Vorschlag ist fertig" in f.text() or "nicht weiter" in f.text(), 1200) and "Der Vorschlag ist fertig" in f.text(), f.text()); foto("10-ganzes-haus")
        wp = [x for x in s.projekt["elemente"] if x.get("art") == "waermepumpe"]; pruefe("Wärmepumpe steht da", len(wp) == 1, wp)
        dreid(); mangel = check(); info(f"Mängel im ganzen Haus: {mangel}"); pruefe("Ganzes Haus ohne Zusammenstoß", mangel == 0, f.text()); pruefe("Wärmepumpe steht nicht zu nah an Fenstern", "Eingestellt sind" not in f.text(), f.text()); foto("11-waermepumpe")
        # vor ein Fenster schieben: wird gemeldet
        o = next(x for x in s.projekt["elemente"] if x["typ"] == "oeffnung" and x["art"] == "fenster" and x["geschoss"] == wp[0]["geschoss"]); w = next(x for x in s.projekt["elemente"] if x["id"] == o["wand"]); l = ((w["b"][0]-w["a"][0])**2 + (w["b"][1]-w["a"][1])**2) ** .5
        ort = [w["a"][k] + (w["b"][k]-w["a"][k]) * o["abstand"] / l for k in (0, 1)]; s.aendern("vors Fenster", lambda q: next(x for x in q["elemente"] if x["id"] == wp[0]["id"]).update(p=ort)); ruhe(1500); check()
        pruefe("Wärmepumpe vor dem Fenster wird gemeldet", bis(lambda: "Eingestellt sind" in f.text(), 30), f.text()); Gui.runCommand("Std_Undo"); ruhe(800)
        # 7. Ausdehnungsgefäße
        auf("berechnen")
        for g, art in (("heizung", "pufferspeicher"), ("trinkwasser", "speicher")):
            f.klick(f"[data-tab={g}]"); pruefe(f"{g}: Abschnitt Ausdehnungsgefäß", bis(lambda: "Ausdehnungsgefäß" in f.text(), 20), f.text()[:400])
            for x in s.projekt["elemente"]:
                if x.get("art") == art: s.aendern("Inhalt", lambda p_, i=x["id"]: next(y for y in p_["elemente"] if y["id"] == i).setdefault("werte", {}).update(inhalt=200))
            pruefe(f"{g}: Gefäß wird berechnet", bis(lambda: "Vordruck" in f.text(), 20), f.text()[-900:]); f.js("[...document.querySelectorAll('h3')].find(h=>h.textContent.includes('Ausdehnung')).scrollIntoView()"); foto("12-gefaess-" + g)
        # 8. Rohrschellen in „Mengen“
        auf("mengen"); pruefe("Mengen nennt Rohrschellen", bis(lambda: "Rohrschelle für Rohr" in f.text(), 30), f.text()[:600]); info([x for x in f.text().split("\n") if "schelle" in x.lower()][:6]); f.js("[...document.querySelectorAll('td,div')].filter(h=>h.textContent.startsWith('Rohrschelle für'))[0]?.scrollIntoView({block:'center'})"); foto("13-schellen")
        f.klick("#sch"); pruefe("Rohrschellen abwählen", bis(lambda: "Rohrschelle für Rohr" not in f.text(), 20)); f.klick("#sch"); bis(lambda: "Rohrschelle für Rohr" in f.text(), 20)
        f.klick("#abst"); pruefe("Abstände der Schellen einstellbar", bis(lambda: "Größter Abstand der Rohrschellen" in f.js("document.body.innerText"), 10)); foto("14-abstaende"); pruefe("keine Fehler in diesen Fenstern", not f.fehler, f.fehler)
        # 9. Technik im Keller: Die Wärmepumpe steht auf dem Gelände, auch in 3D
        import copy
        p = kern.ruf("beispiel", "beispielProjekt"); p["elemente"] = [x for x in p["elemente"] if x["typ"] in ("raum", "wand", "oeffnung")]; p["layouts"] = []; unten = []
        for x in p["elemente"]:
            if x["geschoss"] == "eg" and not (x["typ"] == "oeffnung" and x["art"] == "fenster"):
                y = copy.deepcopy(x); y.update(id="kg" + x["id"], geschoss="kg"); y.update({"wand": "kg" + x["wand"]} if "wand" in x else {}); unten.append(y)
                if x["typ"] == "raum": y.update(name="Technik" if x["name"] == "Technik" else "Keller " + x["nummer"] if x.get("nummer") else "Keller"); x["name"] = "Abstellraum" if x["name"] == "Technik" else x["name"]
        p["elemente"] += unten; p["geschosse"].insert(0, {**p["geschosse"][0], "id": "kg", "name": "Keller", "kurz": "KG", "z": -2.6, "hoehe": 2.6})
        start.neues_projekt(p); ruhe(800); s = start.aktuell(); auf("ganzes_haus"); f.klick("[data-f=erzeuger][value=aussen]")
        pruefe("Frage nach der Geländehöhe", bis(lambda: "Wie hoch liegt das Gelände" in f.text(), 10), f.text()); f.js("(()=>{const e=document.querySelector('[data-f=gelaende]');e.value='-0.3';e.dispatchEvent(new Event('change',{bubbles:true}))})()"); ruhe(800); foto("15-keller-fragen"); f.klick("#los")
        pruefe("Haus mit Keller läuft durch", bis(lambda: "Der Vorschlag ist fertig" in f.text() or "nicht weiter" in f.text(), 1200) and "Der Vorschlag ist fertig" in f.text(), f.text()); foto("16-keller-fertig")
        wp = [x for x in s.projekt["elemente"] if x.get("art") == "waermepumpe"]; pruefe("Wärmepumpe gehört zum Keller", len(wp) == 1 and wp[0]["geschoss"] == "kg", wp)
        o = s.doc.getObject(s.nachId[wp[0]["id"]].Name); f.klick("#dreid"); ruhe(1500); pruefe("in 3D steht sie 30 cm unter dem Erdgeschoss auf dem Gelände", abs(o.Shape.BoundBox.ZMin / 1000 + 0.3) < 0.15, (o.Shape.BoundBox.ZMin, wp[0].get("z"))); info(f"Unterkante in 3D: {o.Shape.BoundBox.ZMin:.0f} mm")
        Gui.SendMsgToActiveView("ViewFit"); ruhe(500); foto("17-keller-3d"); Gui.ActiveDocument.ActiveView.viewLeft(); Gui.SendMsgToActiveView("ViewFit"); ruhe(500); foto("18-keller-seite")
        dreid(); mangel = check(); info(f"Mängel im Haus mit Keller: {mangel}"); pruefe("Haus mit Keller ohne Zusammenstoß", mangel == 0, f.text()); pruefe("keine Fehler im Fenster (Keller)", not f.fehler, f.fehler)
    except Exception:
        fehler += 1; print(traceback.format_exc(), file=LOG)
    if f: f.zu()
    print(f"\n{fehler} Fehler", file=LOG); LOG.close(); os._exit(1 if fehler else 0)
QtCore.QTimer.singleShot(1500, los)
