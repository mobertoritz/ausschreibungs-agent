"""Läuft in FreeCAD mit Oberfläche: Chat, Vorschau, Gedächtnis und Spracheingabe über die echten Bedienteile.
Claude ist nachgestellt (web-app/test/hilfe/ki-server.mjs). Ton kommt aus WAV-Dateien, wenn TGA_SPRACHE und TGA_TON gesetzt sind."""
import glob, json, os, sys, time, traceback, urllib.request
sys.path.insert(0, os.environ["TGA_ORDNER"])
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtTest, QtWidgets
LOG = open("/tmp/tga-chat.txt", "w", buffering=1)
B = "http://127.0.0.1:" + os.environ.get("TGA_KI_PORT", "8797")
fehler = 0


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def ruhe(ms=80):
    l = QtCore.QEventLoop(); QtCore.QTimer.singleShot(ms, l.quit); l.exec()


def bis(fn, s=120):  # langsame Laptops brauchen mehr Zeit
    t = time.time()
    while time.time() - t < s:
        if fn():
            return True
        ruhe(50)
    return False


def foto(name):
    ruhe(350); os.makedirs("/tmp/tga-bilder", exist_ok=True); Gui.getMainWindow().grab().save(f"/tmp/tga-bilder/chat-{name}.png")


def server(d):
    urllib.request.urlopen(urllib.request.Request(B + "/_test", json.dumps(d).encode(), {"Content-Type": "application/json"})).read()


def mo(pfad, m="GET", d=None, token=[None]):
    if not token[0]:
        token[0] = json.loads(urllib.request.urlopen(urllib.request.Request(B + "/api/login", b'{"passwort":"test-passwort"}', {"Content-Type": "application/json"})).read())["token"]
    return json.loads(urllib.request.urlopen(urllib.request.Request(B + pfad, None if d is None else json.dumps(d).encode(), {"Content-Type": "application/json", "Authorization": "Bearer " + token[0]}, method=m)).read())


def los():
    try:
        Gui.activateWorkbench("TGA"); ruhe(300)
        from tga import bruecke, chat, gedaechtnis, kern, rechnen, sprache, start, verbindung as v, werkzeuge
        v.ki_entfernen()
        ruhe(300); c = chat._fenster; pruefe("Chat ist beim Wechsel in TGA gleich offen", c is not None and c.isVisible())
        P = App.ParamGet("User parameter:BaseApp/Preferences/General"); pruefe("FreeCAD startet künftig in TGA", P.GetString("AutoloadModule") == "TGA", P.GetString("AutoloadModule"))
        Gui.runCommand("TGA_Chat"); Gui.activateWorkbench("PartDesignWorkbench"); Gui.activateWorkbench("TGA"); ruhe(200); pruefe("geschlossener Chat bleibt zu", not c.isVisible()); Gui.runCommand("TGA_Chat"); ruhe(200)
        texte = lambda n=0: [c.liste.itemAt(i).widget().text() for i in range(1, c.liste.count()) if isinstance(c.liste.itemAt(i).widget(), QtWidgets.QLabel)][-n:]
        knoepfe = lambda: [k.text() for k in c.nr_knopf.k] if c.nr_knopf else []
        def klick(t):
            if t not in knoepfe():
                return pruefe(f"Knopf „{t}“ ist da", False, (knoepfe(), texte(3)))
            QtTest.QTest.mouseClick(next(k for k in c.nr_knopf.k if k.text() == t), QtCore.Qt.MouseButton.LeftButton); ruhe(150)
        def sag(t, warte=True):
            """Tippen und Eingabetaste, wartet auf die Rechnung. → neue Texte"""
            n = len(texte()); c.feld.setFocus(); c.feld.setText(t); QtTest.QTest.keyClick(c.feld, QtCore.Qt.Key.Key_Return)
            if warte:
                bis(lambda: not c.auftrag and not c.ki_lauf); ruhe(100)
            return " ".join(texte()[n + 1:])
        s = None
        finde = lambda gid, typ, **m: [e for e in s.projekt["elemente"] if e["geschoss"] == gid and e["typ"] == typ and all(e.get(k) == w for k, w in m.items())]
        raum = lambda gid, n: finde(gid, "raum", name=n)[0]["umriss"]

        # leer
        laden = ["Grundriss laden", "IFC-Gebäude laden", "Beispielhaus öffnen"]; fenster = []; bruecke._fenster, echt = fenster.append, bruecke._fenster
        pruefe("ohne Projekt: Knöpfe zum Laden", c.isVisible() and knoepfe() == laden, knoepfe()); pruefe("Chat hat mehr Platz als die Tafel", c.height() > Gui.getMainWindow().findChild(QtWidgets.QDockWidget, "TGA_Tafel").height(), c.height()); foto("leer")
        a = sag("Mach im Flur die Leitungen an den Rand"); pruefe("ohne Projekt: Hinweis und Knöpfe", "kein Projekt" in a and knoepfe() == laden, a)
        from tga import befehle
        frage = befehle.QInputDialog; befehle.QInputDialog = type("I", (), {"getText": staticmethod(lambda *a: ("", False))}); klick("Grundriss laden"); pruefe("Name abgebrochen: kein Projekt, Knöpfe noch da", start.aktuell() is None and knoepfe() == laden and not fenster, (knoepfe(), fenster))
        befehle.QInputDialog = type("I", (), {"getText": staticmethod(lambda *a: ("Haus Test", True))}); sag("Lade den Grundriss"); ruhe(300); befehle.QInputDialog = frage
        pruefe("„Lade den Grundriss“ legt das Projekt an und öffnet das Fenster", start.aktuell() is not None and fenster == ["einlesen"], (fenster, texte(3))); foto("leeres-projekt")
        for t in ("Setz ein Waschbecken ins Bad", "Setz ein Waschbecken", "Zeichne das ganze Haus"):
            a = sag(t); pruefe(f"leeres Projekt, „{t}“: erst das Gebäude", "zuerst das Gebäude" in a and knoepfe() == laden and len(fenster) == 1, a)
        klick("IFC-Gebäude laden"); pruefe("IFC-Fenster geöffnet", fenster[-1] == "ifc_einlesen", fenster); leer = App.ActiveDocument.Name
        klick("Beispielhaus öffnen"); ruhe(600); pruefe("mit Gebäude: Beispielsätze", "Zeichne das ganze Haus" in knoepfe(), knoepfe()); foto("haus")
        sag("Zeichne das ganze Haus"); pruefe("„Zeichne das ganze Haus“ öffnet das Fenster", fenster[-1] == "ganzes_haus", fenster); bruecke._fenster = echt
        d = App.ActiveDocument.Name; App.closeDocument(leer); App.setActiveDocument(d); ruhe(300)
        s = start.aktuell(); pruefe("Beispielhaus offen", s is not None)
        Gui.runCommand("TGA_Hoeher"); ruhe(200)

        # an den Rand: Vorschau, verwerfen, übernehmen, rückgängig
        vor, nr = json.dumps(s.projekt, sort_keys=True), s.nr; t0 = time.time(); a = sag("Mach im Flur die Leitung an den Rand")
        pruefe(f"Rand: Vorschau nach {time.time() - t0:.1f} s", "geschoben" in a and knoepfe() == ["Übernehmen", "Verwerfen"] and werkzeuge.aktiv is not None, a + str(knoepfe())); foto("vorschau")
        pruefe("Vorschau ändert das Projekt nicht", s.nr == nr)
        klick("Verwerfen"); pruefe("Verwerfen: nichts geändert, Werkzeug zu", json.dumps(s.projekt, sort_keys=True) == vor and werkzeuge.aktiv is None and "Verworfen" in texte(1)[0], texte(2))
        sag("Mach im Flur die Leitung an den Rand"); u = s.doc.UndoCount; klick("Übernehmen"); ruhe(300)
        pruefe("Übernehmen: ein Schritt in Rückgängig", s.doc.UndoCount == u + 1 and s.doc.UndoNames[0].startswith("Chat: ") and json.dumps(s.projekt, sort_keys=True) != vor, s.doc.UndoNames[:2]); foto("uebernommen")
        klick("Rückgängig"); ruhe(300); pruefe("Knopf Rückgängig stellt alles wieder her", sorted(map(json.dumps, s.projekt["elemente"])) == sorted(map(json.dumps, json.loads(vor)["elemente"])) or json.dumps(sorted(s.projekt["elemente"], key=lambda e: e["id"]), sort_keys=True) == json.dumps(sorted(json.loads(vor)["elemente"], key=lambda e: e["id"]), sort_keys=True))
        sag("Mach im Flur die Leitung an den Rand"); sag("ja, übernehmen"); ruhe(300); pruefe("„ja“ übernimmt", "Übernommen." in texte(3), texte(3))
        sag("rückgängig"); ruhe(200); pruefe("„rückgängig“ geschrieben", "Zurückgenommen" in texte(1)[0], texte(2))
        sag("Mach im Flur die Leitung an den Rand"); Gui.getDocument(s.doc.Name).activeView().graphicsView().setFocus(); g = Gui.getDocument(s.doc.Name).activeView().graphicsView()
        QtTest.QTest.keyClick(g.viewport(), QtCore.Qt.Key.Key_Escape); ruhe(300); pruefe("Esc in der Zeichnung verwirft", not c.vorschau and "Verworfen" in texte(1)[0], texte(2))

        # Auswahl, Rückfragen, Folge
        wc = finde("og", "gegenstand", art="wc")[0]; Gui.Selection.clearSelection(); Gui.Selection.addSelection(s.nachId[wc["id"]]); ruhe(100)
        a = sag("Schieb das nach links"); pruefe("Rückfrage nach der Länge", "Zentimeter" in a and "10 cm" in knoepfe(), a); klick("10 cm"); bis(lambda: not c.auftrag); ruhe(100); foto("rueckfrage"); klick("Übernehmen"); ruhe(300)
        x = finde("og", "gegenstand", art="wc")[0]["p"][0]; pruefe("Auswahl 10 cm nach links", abs(x - (wc["p"][0] - 0.1)) < 1e-6, x)
        sag("noch mal"); klick("Übernehmen"); ruhe(300); x = finde("og", "gegenstand", art="wc")[0]["p"][0]; pruefe("„noch mal“ meint dasselbe Teil", abs(x - (wc["p"][0] - 0.2)) < 1e-6, x)
        sag("rückgängig"); sag("rückgängig"); ruhe(200)
        a = sag("mach in der Garage die Leitungen an den Rand"); pruefe("unbekannter Raum nennt die vorhandenen", "garage" in a.lower() and "Flur" in a, a)
        sag("Blende die Heizung aus"); pruefe("Layer sofort aus", all(not l["sichtbar"] for l in s.projekt["layer"] if l["id"] in ("hvl", "hrl"))); sag("Zeig alles"); pruefe("Layer wieder an", all(l["sichtbar"] for l in s.projekt["layer"] if l["id"] in ("hvl", "hrl")), texte(2))
        a = sag("Wie viele Meter Trinkwasser gibt es?"); pruefe("Zählen", " m" in a and "13 Leitungen" in a, a)
        sag("Zeig mir das Erdgeschoss"); pruefe("Geschoss gewechselt", s.geschoss == "eg", texte(2))
        a = sag("Mach im Bad im Obergeschoss die Heizung an den Rand"); pruefe("Befehl in anderem Geschoss wechselt dorthin", s.geschoss == "og" or "schon" in a or "keine" in a, a); c.vorschau and klick("Verwerfen")

        # Viele Teile auf einmal: Größe, Rückgängig, Tauschen, Kopieren
        hk = lambda: {e["id"]: e.get("breite") for e in s.projekt["elemente"] if e.get("art") == "heizkoerper"}; vor = hk(); a = sag("Mach alle Heizkörper 20 % größer"); pruefe("alle Heizkörper 20 % größer: Vorschau nennt alt und neu", "→" in a and "+20 %" in a and "Übernehmen" in knoepfe(), a); foto("groesser")
        klick("Übernehmen"); ruhe(300); nach = hk(); pruefe("alle Heizkörper sind größer", len(nach) == len(vor) and all(nach[i] > vor[i] for i in vor), (vor, nach)); foto("groesser-fertig"); sag("rückgängig"); ruhe(300); pruefe("ein Rückgängig holt alle zurück", hk() == vor, hk())
        a = sag("Kopier den Heizkörper aus dem Wohnzimmer in den Flur"); klick("Übernehmen"); ruhe(300); pruefe("Heizkörper kopiert", len(hk()) == len(vor) + 1, a); sag("rückgängig"); ruhe(200)
        bruecke._geschoss("og"); a = sag("Tausch die Badewanne gegen eine Dusche"); klick("Übernehmen"); ruhe(300); pruefe("Badewanne ist jetzt eine Dusche", not finde("og", "gegenstand", art="wanne") and finde("og", "gegenstand", art="dusche"), a); foto("tausch"); sag("rückgängig"); ruhe(200)
        bruecke._geschoss("eg"); a = sag("Fußbodenheizung statt Heizkörpern in der Etage und dafür einen separaten Heizkreis"); foto("fbh"); klick("Übernehmen"); ruhe(400); pruefe("Fußbodenheizung statt Heizkörpern", bool(finde("eg", "heizkreis")) and not finde("eg", "gegenstand", art="heizkoerper"), a); foto("fbh-fertig"); sag("rückgängig"); ruhe(300); pruefe("Fußbodenheizung zurückgenommen", not finde("eg", "heizkreis") and hk() == vor)

        # lang rechnen, abbrechen, Zeichnung währenddessen geändert
        bruecke._geschoss("og"); a = sag("Verleg im Obergeschoss alles neu"); pruefe("von Hand gezeichnete Leitungen bleiben, mit Hinweis", "von Hand" in a, a); sag("Lösch alle Leitungen im Obergeschoss"); foto("loeschen"); klick("Übernehmen"); t0 = time.time(); a = sag("Verleg im Obergeschoss alles neu"); pruefe(f"Verlegen neu: Vorschau nach {time.time() - t0:.1f} s", "verlegt" in a, a); foto("verlegt"); c.vorschau and klick("Übernehmen"); ruhe(300)
        n = len(finde("og", "leitung")); pruefe("Leitungen liegen im Projekt", n > 5, n)
        sag("Verleg im Obergeschoss alles neu", False); pruefe("während der Rechnung gesperrt, Abbrechen da", c.lauf.isVisible() and not c.feld.isEnabled()); c.abbrechen(); ruhe(200); pruefe("Abbrechen", c.feld.isEnabled() and "Abgebrochen." in texte(1), texte(2))
        a = sag("Verleg im Obergeschoss alles neu"); pruefe("„Anderer Weg“ angeboten", knoepfe() == ["Übernehmen", "Anderer Weg", "Verwerfen"], knoepfe()); klick("Anderer Weg"); bis(lambda: not c.auftrag); ruhe(300); pruefe("anderer Weg als neue Vorschau", bool(c.vorschau) and texte(2)[-1] != a, texte(4)); foto("anderer-weg"); sag("anderer Weg"); pruefe("anderer Weg geschrieben", bool(c.vorschau), texte(3)); klick("Verwerfen"); ruhe(200)
        laeufe = rechnen._lauf; pruefe("alte Anfrage bekommt keinen Auftrag mehr", rechnen.holen(laeufe - 1) == {"nr": -1})
        for _ in range(2):
            sag("Verleg im Obergeschoss alles neu", False); c.abbrechen()
        t0 = time.time(); a = sag("Verleg im Obergeschoss alles neu"); pruefe(f"zweimal abgebrochen, danach rechnet es wieder ({time.time() - t0:.1f} s)", "verlegt" in a and rechnen._lauf > laeufe, a); klick("Verwerfen"); ruhe(200)
        a = sag("Halt die Heizung im Flur fest"); fest = [e["id"] for e in s.projekt["elemente"] if e.get("fest")]; pruefe("festgehalten, sofort", bool(fest) and not c.vorschau, a); sag("rückgängig"); ruhe(200); pruefe("Festhalten zurückgenommen", not any(e.get("fest") for e in s.projekt["elemente"]))
        a = sag("Setz noch ein Waschbecken ins Bad"); pruefe("nach dem Abbrechen rechnet es wieder", "gesetzt" in a, a); foto("waschbecken"); klick("Übernehmen"); ruhe(200); pruefe("nächster Schritt angeboten", "Jetzt anschließen" in knoepfe(), knoepfe())
        klick("Jetzt anschließen"); bis(lambda: not c.auftrag); ruhe(200); pruefe("Anschließen rechnet", "verlegt" in " ".join(texte(3)), texte(3)); foto("anschliessen"); c.vorschau and klick("Übernehmen"); ruhe(200)
        sag("Setz eine Dusche ins Bad", False); s.kern_aendern("Test", "bearbeiten", "verschieben", [wc["id"]], 0.0, 0.01); bis(lambda: not c.auftrag); ruhe(150); pruefe("inzwischen geändert: ehrlich gemeldet", "inzwischen" in " ".join(texte(2)) and knoepfe() == ["Noch einmal"], texte(2))

        # KI
        a = sag("Man stolpert ja fast über die Wasserrohre vor den Zimmern, räum das mal auf"); pruefe("ohne KI-Zugang: Beispiele und Knopf", "nicht verstanden" in a and "KI-Zugang eintragen" in knoepfe(), a)
        satz = "Man stolpert ja fast über die Wasserrohre vor den Zimmern, räum das mal auf"; v.BUERO = False
        a = sag(satz); pruefe("eigene Fassung: Auftragsmanager statt Code", "Zugangscode brauchst du dafür nicht" in a and knoepfe()[0] == "Mit dem Auftragsmanager verbinden" and "KI-Zugang eintragen" not in knoepfe(), (a, knoepfe())); foto("verbinden")
        antworten = iter([(B, True), ("test-passwort", True)]); frage = befehle.QInputDialog, befehle.QMessageBox; befehle.QInputDialog = type("I", (), {"getText": staticmethod(lambda *a: next(antworten))}); befehle.QMessageBox = type("M", (), {"information": staticmethod(lambda *a: None)})
        klick("Mit dem Auftragsmanager verbinden"); bis(lambda: not c.ki_lauf and not c.auftrag); ruhe(300); befehle.QInputDialog, befehle.QMessageBox = frage; pruefe("nach dem Verbinden liest die KI den Satz noch einmal", v.verbunden() and any(x in " ".join(texte(4)) for x in ("geschoben", "liegen", "quer", "läuft")), texte(4)); c.vorschau and klick("Verwerfen")
        v.P().SetString("Zugang", "abgelaufen"); a = sag(satz); pruefe("Anmeldung abgelaufen: gleich neu verbinden", "abgelaufen" in a and knoepfe()[0] == "Mit dem Auftragsmanager verbinden", (a, knoepfe())); v.abmelden(); v.BUERO = True; foto("ohne-ki")
        code = mo("/api/cad-zugang", "POST", {"name": "Testbüro", "grenze": 5})["neu"]["code"]; v.ki_eintragen(code)
        a = sag("Man stolpert ja fast über die Wasserrohre vor den Zimmern, räum das mal auf"); pruefe("KI wählt Befehl, Vorschau aus eigenem Code", ("geschoben" in a or "liegen" in a or "quert" in a or "queren" in a or "läuft" in a) and "Fehler" not in a, a); c.vorschau and klick("Verwerfen")
        a = sag("Wie wird das Wetter wohl so"); pruefe("KI antwortet nur", "helfe dir beim Zeichnen" in a, a)
        a = sag("Bitte irgendeinen Unsinn veranstalten"); pruefe("KI erfindet einen Raum: abgelehnt", "nicht verstanden" in a, a)
        for d, wort in (({"claude": "ueberlastet"}, "überlastet"), ({"claude": "kaputt"}, "lesbar"), ({"claude": "guthaben"}, "BIM und CAD"), ({"claude": "gut", "schluessel": False}, "")):
            server(d); a = sag("Man stolpert ja fast über die Wasserrohre vor den Zimmern"); pruefe(f"KI-Fehler {d}", wort in a and "Einfache Sätze" in a, a)
        server({"claude": "gut", "schluessel": True})
        alt = v.P().GetString("KiCode"); foto("ki-fehler")
        sag("Man stolpert ja fast über die Wasserrohre vor den Zimmern", False); c.abbrechen(); ruhe(1500); pruefe("KI abgebrochen, späte Antwort zählt nicht", texte(1) == ["Abgebrochen."], texte(2))

        # Gedächtnis: gesagt
        a = sag("Heizungsleitungen im Flur immer mit 5 cm Abstand zur Wand"); pruefe("gemerkt", "Gemerkt" in a and len(gedaechtnis.liste()) == 1, a)
        sag("Nimm für Trinkwasser immer Edelstahl"); c.vorschau and klick("Übernehmen"); ruhe(200); pruefe("Rohrart gemerkt und hier umgestellt", kern.ruf("rohre", "rohrVorgabe", s.projekt, "trinkwasser") == "edelstahl", kern.ruf("rohre", "rohrVorgabe", s.projekt, "trinkwasser"))
        c.reiter.setCurrentIndex(1); ruhe(200); foto("gedaechtnis")
        haken = [k for k in c.findChildren(QtWidgets.QCheckBox) if k.objectName().startswith("an_") and k.isVisible()]; pruefe("Liste zeigt beide Regeln", len(haken) == 2, len(haken))
        haken_name = haken[0].objectName(); haken[0].click(); ruhe(100); pruefe("einzeln abschalten", len(gedaechtnis.gueltig()) == 1); da = lambda: [k for k in c.findChildren(QtWidgets.QCheckBox) if k.objectName() == haken_name and k.isVisible()]; bis(da, 10); da()[0].click(); ruhe(100)
        c.g_an.click(); ruhe(100); pruefe("ganz abschalten", gedaechtnis.gueltig() == [] and not gedaechtnis.an()); foto("gedaechtnis-aus"); c.g_an.click(); ruhe(100)
        c.g_neu.setText("Im Schlafzimmer nie Leitungen"); QtTest.QTest.keyClick(c.g_neu, QtCore.Qt.Key.Key_Return); ruhe(150); pruefe("Regel von Hand dazu", len(gedaechtnis.liste()) == 3, gedaechtnis.liste())
        chat.QInputDialog = type("I", (), {"getText": staticmethod(lambda *a: (a[4].replace("5 cm", "8 cm"), True))}); r = next(x for x in gedaechtnis.anzeige(s.projekt) if x.get("regel") == "wandabstand"); c.regel_aendern(r); ruhe(100)
        pruefe("Regel ändern", [x["wert"] for x in gedaechtnis.liste() if x.get("regel") == "wandabstand"] == [0.08], gedaechtnis.liste())
        gedaechtnis._daten = None; pruefe("steht nach Neustart noch da", len(gedaechtnis.liste()) == 3)
        st = bruecke._stand(); pruefe("Fenster „Leitungen verlegen“ bekommt die Regeln", len(st["vorlieben"]) == 3)
        c.reiter.setCurrentIndex(0); sag("Vergiss das mit dem Schlafzimmer"); pruefe("„vergiss“ löscht", len(gedaechtnis.liste()) == 2, texte(2))
        d = s.doc.Name; start.neues_projekt(None, "Zweites"); ruhe(300); pruefe("neues Projekt beginnt mit der gemerkten Rohrart", kern.ruf("rohre", "rohrVorgabe", start.aktuell().projekt, "trinkwasser") == "edelstahl"); App.closeDocument(App.ActiveDocument.Name); App.setActiveDocument(d); ruhe(200)

        # Gedächtnis: gelernt aus Korrekturen
        gedaechtnis.alles_loeschen(); s = start.aktuell(); s.geschoss = "og"
        auto = [e for e in finde("og", "leitung") if (e.get("auto") or {}).get("spur")]; fl = raum("og", "Flur"); innen = lambda q: min(p[0] for p in fl) < q[0] < max(p[0] for p in fl) and min(p[1] for p in fl) < q[1] < max(p[1] for p in fl)
        print("Kandidaten im Flur:", [(e["id"], e["medium"], e["punkte"]) for e in auto if any(innen(q) for q in e["punkte"])][:4], fl, file=LOG)
        geaendert = 0
        for e in auto:
            # die längste Strecke im Flur, denn nach ihr richtet sich das Lernen
            drin = lambda i: sum(max(0, min(max(e["punkte"][i][k], e["punkte"][i + 1][k]), max(p[k] for p in fl)) - max(min(e["punkte"][i][k], e["punkte"][i + 1][k]), min(p[k] for p in fl))) for k in (0, 1))
            for i in sorted(range(len(e["punkte"]) - 1), key=drin, reverse=True):
                a_, b_ = e["punkte"][i], e["punkte"][i + 1]; l = abs(a_[0] - b_[0]) + abs(a_[1] - b_[1])
                if l > 0.8 and innen([(a_[0] + b_[0]) / 2, (a_[1] + b_[1]) / 2]) and geaendert < 2 and kern.medien()[e["medium"]]["gewerk"] == "heizung":
                    quer = abs(a_[0] - b_[0]) > abs(a_[1] - b_[1]); k = 1 if quer else 0; w = min((p[k] for p in fl), key=lambda x: abs(x - a_[k])); soll = w + (0.2 if a_[k] > w else -0.2)
                    d_ = soll - a_[k]; s.kern_aendern("Strecke schieben", "bearbeiten", "streckeSchieben", e["id"], i, 0 if quer else d_, d_ if quer else 0); ruhe(150); geaendert += 1; print("Verbessert:", e["id"], e["medium"], round(d_, 3), gedaechtnis._lesen()["zaehler"], file=LOG)
                    break
        bis(lambda: gedaechtnis.liste(), 10); l = gedaechtnis.liste(); pruefe("zweimal gleich verbessert: gelernt", geaendert == 2 and any(x["quelle"] == "gelernt" and x["raum"] == "flur" for x in l), (geaendert, l, gedaechtnis._lesen()["zaehler"])); foto("gelernt")
        if "Nicht merken" in knoepfe():
            klick("Nicht merken"); pruefe("„Nicht merken“ löscht und lernt es nicht wieder", not gedaechtnis.liste() and gedaechtnis._lesen()["nie"], gedaechtnis._lesen())

        # Sprache
        # Geschosse, Maßstab und Farbe
        namen = lambda: [g["name"] for g in s.projekt["geschosse"]]; da, wo, voll = namen(), s.geschoss, len(s.projekt["elemente"])
        a = sag("Neues Geschoss darüber"); ruhe(300); pruefe("neues Geschoss angelegt und offen", len(namen()) == len(da) + 1 and s.geschoss == s.projekt["geschosse"][-1]["id"] and not c.vorschau, (namen(), s.geschoss, a)); foto("geschoss-neu")
        a = sag("Lösch dieses Geschoss"); ruhe(200); pruefe("Löschen zeigt erst die Vorschau", c.vorschau and len(namen()) == len(da) + 1, a); foto("geschoss-weg"); klick("Übernehmen"); ruhe(300)
        pruefe("gelöscht, ein anderes Geschoss ist offen", namen() == da and s.geschoss in [g["id"] for g in s.projekt["geschosse"]] and len(s.projekt["elemente"]) == voll, (namen(), s.geschoss, texte(2)))
        s.doc.undo(); ruhe(300); pruefe("Rückgängig bringt das Geschoss zurück", len(namen()) == len(da) + 1, namen()); s.doc.undo(); ruhe(300); pruefe("noch einmal: alles wie vorher", namen() == da and len(s.projekt["elemente"]) == voll, namen())
        a = sag("Stell den Maßstab auf 1:100"); pruefe("Maßstab per Chat", s.projekt["massstab"] == 100, a); s.doc.undo(); ruhe(200)
        a = sag("Mach die Heizung lila"); pruefe("Farbe per Chat", next(l for l in s.projekt["layer"] if l["id"] == "hvl")["farbe"] == "#7b3fa0", a); s.doc.undo(); ruhe(200)
        from tga import bruecke; bruecke._geschoss(wo); ruhe(200)
        a = sag("Zeichne eine Kaltwasserleitung"); ruhe(200); pruefe("Zeichenwerkzeug per Chat, Medium stimmt", werkzeuge.aktiv is not None and werkzeuge.aktiv.name == "leitung" and werkzeuge.optionen["medium"] == "twk", a); werkzeuge.beenden()
        gedrueckt = []
        chat.Gui = type("G", (), {"__getattr__": lambda _, n: gedrueckt.append if n == "runCommand" else getattr(Gui, n)})(); a = sag("Erstelle ein PDF"); ruhe(200); chat.Gui = Gui
        pruefe("Knopf per Chat", gedrueckt == ["TGA_PDF"], (gedrueckt, a))
        a = sag("Zeig mir nur das Abwasser"); ruhe(200); lay = {l["id"]: l["sichtbar"] for l in s.projekt["layer"]}; teil = {e["id"]: e for e in s.projekt["elemente"]}
        zu = [e for e in s.projekt["elemente"] if e["typ"] == "text" and e.get("bezug") in teil and not lay.get(teil[e["bezug"]].get("layer"), True)]; pruefe("Nur Abwasser: Beschriftung der anderen ist weg", zu and not any(s.nachId[e["id"]].ViewObject.Visibility for e in zu), (len(zu), a)); foto("nur-abwasser"); sag("Alles wieder einblenden")
        if not sprache.eingerichtet():
            c.sprechen(); pruefe("nicht eingerichtet: verständlich", "Windows" in texte(1)[0] or "Herunterladen" in knoepfe(), texte(1))
        else:
            os.environ.update(json.loads(os.environ.get("TGA_HOEREN", "{}")))  # Umgebung für den Prozess, der aufnimmt
            Gui.runCommand("TGA_Sprechen"); bis(lambda: c.hoert and c.pegel.isVisible(), 20); foto("hoert"); bis(lambda: not c.hoert, 40); bis(lambda: not c.auftrag); ruhe(200); foto("gesprochen")
            if os.environ.get("TGA_MIKRO"):  # Ton über ein nachgestelltes Mikrofon
                pruefe("ins Mikrofon gesprochen: Satz geschrieben und ausgeführt", os.environ["TGA_MIKRO"] in " ".join(texte(3)), texte(3)); c.vorschau and klick("Verwerfen")
                Gui.runCommand("TGA_Sprechen"); bis(lambda: c.pegel.isVisible(), 20); c.abbrechen(); ruhe(500); pruefe("Aufnahme abgebrochen", not c.hoert and texte(1) == ["Abgebrochen."] and c.feld.isEnabled(), texte(2))
            else:
                pruefe("kein Mikrofon: verständlich", "Mikrofon" in texte(1)[0], texte(2))
            for d in sorted(glob.glob(os.environ.get("TGA_TON", "/nichts") + "/*.wav")):
                n = len(texte()); t0 = time.time(); c.hoert = "an"; sprache.sende("datei", pfad=d); bis(lambda: not c.hoert, 30); bis(lambda: not c.auftrag and not c.ki_lauf); ruhe(100)
                print(f"Ton {os.path.basename(d)} ({time.time() - t0:.1f} s):", texte()[n:], file=LOG)
                c.vorschau and klick("Verwerfen")
            foto("sprache")
        c.hoert = "an"; c.mikro.setChecked(True); c._ton({"art": "hoert"}); c._ton({"art": "pegel", "wert": 0.6}); foto("hoert"); c._stumm()
        da, geht = sprache.eingerichtet, sprache.geht_hier; sprache.eingerichtet = lambda: False; sprache.geht_hier = lambda: True
        c.sprechen(); pruefe("nicht eingerichtet: Größe und Knopf zum Herunterladen", "MB" in texte(1)[0] and knoepfe() == ["Herunterladen", "Jetzt nicht"], texte(1)); foto("einrichten"); klick("Jetzt nicht")
        sprache.geht_hier = lambda: False; c.sprechen(); pruefe("anderes System: ehrlicher Hinweis", "Windows" in texte(1)[0] and not c.mikro.isChecked(), texte(1)); sprache.eingerichtet, sprache.geht_hier = da, geht
        rechnen.beenden(); pruefe("Rechenhilfe beendet", rechnen._prozess is None)
        Gui.activateWorkbench("PartDesignWorkbench"); ruhe(200); pruefe("anderer Arbeitsbereich: Chat zu", not c.isVisible())
    except Exception:
        global fehler
        fehler += 1; traceback.print_exc(file=LOG)
    print(f"\n{fehler} Fehler", file=LOG)
    LOG.close(); os._exit(0)


QtCore.QTimer.singleShot(1500, los)
