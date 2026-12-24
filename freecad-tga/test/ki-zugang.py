"""Läuft in FreeCAD mit Oberfläche: KI-Zugang wie ein fremdes Büro eintragen und benutzen (Fassung für Büros).
Gegenstelle ist web-app/test/hilfe/ki-server.mjs: echter Worker, Claude nachgestellt."""
import base64, json, os, sys, traceback, urllib.request
sys.path.insert(0, os.environ["TGA_ORDNER"])
import FreeCAD as App, FreeCADGui as Gui
from PySide6 import QtCore, QtWidgets
LOG = open("/tmp/tga-ki-zugang.txt", "w", buffering=1)
B = "http://127.0.0.1:" + os.environ.get("TGA_KI_PORT", "8799")
fehler = 0


def pruefe(was, ok, mehr=""):
    global fehler
    fehler += not ok
    print(("ok      " if ok else "FEHLER  ") + was + ("" if ok else f"  {mehr}"), file=LOG)


def ruhe(ms=80):
    l = QtCore.QEventLoop(); QtCore.QTimer.singleShot(ms, l.quit); l.exec()


def mo(pfad, m="GET", d=None, token=[None]):
    if not token[0]:
        token[0] = json.loads(urllib.request.urlopen(urllib.request.Request(B + "/api/login", b'{"passwort":"test-passwort"}', {"Content-Type": "application/json"})).read())["token"]
    r = urllib.request.Request(B + pfad, None if d is None else json.dumps(d).encode(), {"Content-Type": "application/json", "Authorization": "Bearer " + token[0]}, method=m)
    return json.loads(urllib.request.urlopen(r).read())


def dialog(schritt, name):
    """Öffnet „KI-Zugang“ über den echten Knopf, führt schritt(d) aus, liefert die Texte im Fenster."""
    aus = {}
    def drin():
        d = QtWidgets.QApplication.activeModalWidget()
        try:
            f = lambda art, n: d.findChild(art, n)
            aus["vorher"] = f(QtWidgets.QLabel, "stand").text()
            schritt and schritt(d, f)
            ruhe(150)
            aus.update(stand=f(QtWidgets.QLabel, "stand").text(), fehler=f(QtWidgets.QLabel, "fehler").text(), weg=f(QtWidgets.QPushButton, "entfernen").isVisible(), knopf=f(QtWidgets.QPushButton, "verbinden").isEnabled())
            os.makedirs("/tmp/tga-bilder", exist_ok=True); d.grab().save(f"/tmp/tga-bilder/ki-{name}.png")
        except Exception:
            traceback.print_exc(file=LOG)
        d.reject()
    QtCore.QTimer.singleShot(400, drin)
    Gui.runCommand("TGA_KiZugang")
    return aus


def eintragen(text):
    def s(d, f):
        f(QtWidgets.QLineEdit, "code").setText(text); f(QtWidgets.QPushButton, "verbinden").click()
    return s


def los():
    try:
        Gui.activateWorkbench("TGA"); ruhe(300)
        from tga import verbindung as v, bruecke, kern, start
        v.ki_entfernen(); v.P().RemString("Rechenwerte")
        def holt(*a):
            try: return v.holen(*a), ""
            except v.ApiFehler as x: return None, str(x)
        leiste = [a.text() for t in Gui.getMainWindow().findChildren(QtWidgets.QToolBar) if t.objectName() == "TGA Projekt" for a in t.actions()]
        pruefe("Fassung für Büros: Knopf „KI-Zugang“ da, „Auftragsmanager“ nicht", "KI-Zugang" in leiste and "Auftragsmanager" not in leiste, leiste)
        start.neues_projekt(kern.ruf("beispiel", "beispielProjekt")); ruhe(300)
        Gui.getMainWindow().grab().save("/tmp/tga-bilder/ki-freecad.png")
        a = dialog(None, "leer"); pruefe("ohne Code: „Noch kein Zugang eingetragen“, Knopf aus", "Noch kein Zugang" in a["stand"] and not a["fehler"] and not a["weg"] and not a["knopf"], a)
        _, x = holt("/cad/routing-ki", "POST", {"text": "a"}); pruefe("KI ohne Code sagt, wo man ihn einträgt", "KI-Zugang" in x and "ohne KI weiter" in x, x)
        a = dialog(eintragen("hallo"), "unsinn"); pruefe("Unsinn eingefügt", "kein vollständiger Zugangscode" in a["fehler"], a)
        n = mo("/api/cad-zugang", "POST", {"name": "Planungsbüro Muster", "grenze": 5})["neu"]; code, weg = n["code"], "/api/cad-zugang/" + n["id"]
        a = dialog(eintragen(code[:-1] + ("A" if code[-1] != "A" else "B")), "falsch"); pruefe("falscher Code wird nicht gespeichert", "gilt nicht" in a["fehler"] and not v.ki_code(), a)
        tot = "tga1." + base64.urlsafe_b64encode(b"http://127.0.0.1:9").decode().rstrip("=") + "." + code.split(".")[2]
        a = dialog(eintragen(tot), "kein-internet"); pruefe("kein Internet", "Internetverbindung" in a["fehler"] and "ohne KI weiter" in a["fehler"] and not v.ki_code(), a)
        boese = "tga1." + base64.urlsafe_b64encode(b"http://fremd.example").decode().rstrip("=") + "." + code.split(".")[2]
        a = dialog(eintragen(boese), "http"); pruefe("Code ohne https wird abgelehnt", "https" in a["fehler"], a)
        a = dialog(eintragen(f"Hallo,\nhier euer Code: {code}\nViele Grüße"), "verbunden"); pruefe("Code samt Mailtext eingefügt: verbunden", "Verbunden als „Planungsbüro Muster“" in a["stand"] and "0 %" in a["stand"] and a["weg"] and v.ki_code() == code, a)
        v.ki_entfernen(); a = dialog(eintragen(code[:60] + "\r\n" + code[60:]), "umbruch"); pruefe("Code mit Zeilenumbruch", v.ki_code() == code, a)
        r, x = holt("/cad/routing-ki", "POST", {"text": "RÄUME"}); pruefe("KI für Leitungen antwortet, ohne Preis", r and r["antwort"]["medien"] and "kosten" not in r, x)
        r, x = holt("/cad-ki", "GET"); pruefe("KI fürs Einlesen ist bereit", r and r["bereit"], x)
        for p, m, d in (("/heizlast", "GET", None), ("/alles?x=1", "GET", None), ("/einstellungen", "PUT", {"stundensatz": "1"})):
            _, x = holt(p, m, d); pruefe(f"{m} {p} gibt es für Büros nicht", "gibt es in dieser Fassung nicht" in x, x)
        v.holen("/einstellungen", "PUT", {"cad_werte": '{"a":1}'}); pruefe("eigene Rechenwerte bleiben auf dem PC", v.holen("/alles")["einstellungen"]["cad_werte"] == '{"a":1}'); v.P().RemString("Rechenwerte")
        mo(weg, "PUT", {"gesperrt": True}); _, x = holt("/cad/routing-ki", "POST", {"text": "a"}); pruefe("gesperrt: Meldung mit Büroname", "gesperrt" in x and "Planungsbüro Muster" in x, x)
        a = dialog(None, "gesperrt"); pruefe("gesperrt steht auch im Fenster", "gesperrt" in a["fehler"] and a["weg"], a)
        mo(weg, "PUT", {"gesperrt": False}); mo("/_test", "POST", {"sql": f"UPDATE cad_verbrauch SET kosten=5 WHERE zugang='{n['id']}'"})
        _, x = holt("/cad/routing-ki", "POST", {"text": "a"}); pruefe("Grenze erreicht", "aufgebraucht" in x and "Ab dem 1." in x, x)
        a = dialog(None, "grenze"); pruefe("Fenster zeigt 100 %", "100 %" in a["stand"], a)
        mo("/_test", "POST", {"schluessel": False}); a = dialog(None, "ohne-schluessel"); pruefe("ohne Claude-Schlüssel: verbunden, KI noch nicht eingeschaltet", "noch nicht eingeschaltet" in a["stand"], a); mo("/_test", "POST", {"schluessel": True})
        # Ohne KI geht alles weiter: mit totem Internet zeichnen, verlegen, berechnen
        v.P().SetString("KiCode", tot); s = start.aktuell(); n0 = len(s.projekt["elemente"])
        s.kern_aendern("Automatisch beschriften", "bearbeiten", "autoBeschriften", s.geschoss); pruefe("ohne Internet weiter zeichnen", len(s.projekt["elemente"]) >= n0)
        v.ki_entfernen(); a = dialog(eintragen(code), "wieder"); a = dialog(lambda d, f: f(QtWidgets.QPushButton, "entfernen").click(), "entfernt"); pruefe("Zugang entfernen", "Noch kein Zugang" in a["stand"] and not v.ki_code(), a)
        mo(weg, "DELETE")
    except Exception:
        traceback.print_exc(file=LOG); pruefe("Ablauf", False)
    print("FERTIG" if not fehler else f"{fehler} FEHLER", file=LOG); LOG.flush(); os._exit(1 if fehler else 0)


QtCore.QTimer.singleShot(1500, los)
