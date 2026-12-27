"""Prüft tga/revit.py ohne FreeCAD und ohne fremde Dateien: python3 freecad-tga/test/revit_pruefen.py
Statt des echten Umwandlers läuft ein kleines Skript, das je nach Dateiinhalt antwortet."""
import io
import os
import socket
import stat
import sys
import tempfile
import threading
import time

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from tga import revit  # noqa: E402

FALSCHER_UMWANDLER = f"""#!{sys.executable}
import json, os, sys, time
t = open(sys.argv[1], 'rb').read()[8:].decode()
if t == 'gut':
    open(sys.argv[2], 'w', encoding='utf-8').write('ISO-10303-21; Küche')
    print(json.dumps({{'revit': 2024, 'glas': 2, 'hinweise': ['1 room left out, x (ids 1)']}}))
elif t == 'haengt':
    open(os.environ['TGA_PROBE'], 'w').write(str(os.getpid())); time.sleep(60)
elif t == 'stirbt':
    os.abort()
elif t.isdigit():
    print(json.dumps({{'fehler': 'version', 'revit': int(t)}})); sys.exit(1)
else:
    print(json.dumps({{'fehler': t, 'text': 'english'}})); sys.exit(1)
"""


def annehmen(inhalt, verbindung=None, kopf=revit.OLE):
    b = kopf + inhalt.encode()
    return revit.annehmen(io.BytesIO(b).read, len(b), verbindung)


def fehler(teil, fn, status=None):
    try:
        fn()
    except revit.RevitFehler as x:
        assert teil in str(x), f"„{teil}“ fehlt in: {x}"
        assert "english" not in str(x) and "None" not in str(x), x
        assert status is None or x.status == status, x.status
        return
    raise AssertionError(f"Kein Fehler, erwartet: {teil}")


with tempfile.TemporaryDirectory() as d:
    tempfile.tempdir = os.path.join(d, "Zwischen Ablage Ä")
    os.mkdir(tempfile.tempdir)
    p = os.path.join(d, "umwandler")
    with open(p, "w") as f:
        f.write(FALSCHER_UMWANDLER)
    os.environ["TGA_REVIT"] = os.path.join(d, "gibt-es-nicht")
    fehler("Umwandler fehlt", lambda: annehmen("gut"), 501)
    os.environ["TGA_REVIT"] = p
    fehler("lässt sich nicht starten", lambda: annehmen("gut"), 500)  # nicht ausführbar, wie vom Virenschutz gesperrt
    os.chmod(p, os.stat(p).st_mode | stat.S_IXUSR)

    a = annehmen("gut")
    assert a == {"ifc": "ISO-10303-21; Küche", "revit": 2024, "glas": 2, "hinweise": ["1 room left out, x (ids 1)"]}, a
    fehler("aus Revit 2014. Gelesen werden Revit 2015 bis 2027", lambda: annehmen("2014"), 422)
    fehler("aus Revit 2028", lambda: annehmen("2028"))
    fehler("beschädigt", lambda: annehmen("beschaedigt"))
    fehler("nicht zurecht", lambda: annehmen("absturz"))
    fehler("nicht zurecht", lambda: annehmen("stirbt"))
    fehler("nicht zurecht", lambda: annehmen("etwas-neues"))
    fehler("keine Revit-Projektdatei", lambda: annehmen("gut", kopf=b"PK\x03\x04...."))
    fehler("Datei ist leer", lambda: revit.annehmen(io.BytesIO(b"").read, 0))
    fehler("zu groß", lambda: revit.annehmen(io.BytesIO(b"").read, revit.GRENZE + 1), 413)

    # Übertragung reißt ab
    try:
        revit.annehmen(io.BytesIO(revit.OLE).read, 5000)
        raise AssertionError("Abgerissene Datei wurde angenommen")
    except revit.Abgebrochen:
        pass

    # Fenster zu, während umgewandelt wird: Das Programm wird beendet und nichts bleibt liegen
    probe = os.environ["TGA_PROBE"] = os.path.join(d, "probe")
    hier, dort = socket.socketpair()
    def zu():
        while not os.path.exists(probe) or not os.path.getsize(probe):
            time.sleep(0.05)
        dort.close()
    threading.Thread(target=zu, daemon=True).start()
    try:
        annehmen("haengt", hier)
        raise AssertionError("Abbruch wurde nicht bemerkt")
    except revit.Abgebrochen:
        pass
    with open(probe) as f:
        nr = int(f.read())
    try:
        os.kill(nr, 0)
        raise AssertionError("Der Umwandler läuft noch")
    except ProcessLookupError:
        pass
    revit.FRIST = 0.5
    fehler("wurde abgebrochen", lambda: annehmen("haengt"), 504)
    assert os.listdir(tempfile.tempdir) == [], os.listdir(tempfile.tempdir)
print("revit.py: alles in Ordnung")
