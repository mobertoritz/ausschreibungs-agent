# =====================================================================
#  Auftragsmanager 2 – Windows-Programm
#
#  Eigenes Programmfenster (Microsoft Edge WebView2) um die Web-App
#  https://auftragsmanager.eisbach-moritz.workers.dev – also dieselben Daten
#  wie auf dem Handy und im Browser (Aufträge, Büros, To-dos, Kalender,
#  Zeiterfassung, Geld).
#
#  Was das Programm zusätzlich zum Browser macht:
#   - eigenes Fenster, merkt sich Größe und Position, bleibt angemeldet
#   - Verknüpfung im Startmenü und auf dem Desktop
#   - Links öffnen im normalen Browser, Mail-Entwürfe im Mailprogramm
#   - Downloads (CSV, Kalender) mit "Speichern unter"
#   - übernimmt beim ersten Start die Daten der alten Version 1.x
#     (Dokumente\Auftragsmanager\auftraege.db) auf den Server
#
#  Persönliche Daten liegen nur auf dem Server bzw. in
#  Dokumente\Auftragsmanager – nie im Programm selbst.
# =====================================================================
import json
import os
import sqlite3
import subprocess
import sys
import threading
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

VERSION = "2.0"
SERVER = "https://auftragsmanager.eisbach-moritz.workers.dev"


def ordner() -> Path:
    """Dokumente\\Auftragsmanager (wie in Version 1.x)."""
    basis = Path.home() / "Documents"
    if sys.platform == "win32":
        try:
            import winreg
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
                                r"Software\Microsoft\Windows\CurrentVersion\Explorer\Shell Folders") as k:
                basis = Path(winreg.QueryValueEx(k, "Personal")[0])
        except OSError:
            pass
    o = basis / "Auftragsmanager"
    o.mkdir(parents=True, exist_ok=True)
    return o


def server_adresse() -> str:
    """Optional andere Adresse in Dokumente\\Auftragsmanager\\server.txt."""
    try:
        t = (ordner() / "server.txt").read_text(encoding="utf-8").strip()
        if t.startswith("http"):
            return t.rstrip("/")
    except OSError:
        pass
    return SERVER


# ---------------------------------------------------------------------
#  Alte Daten (Version 1.x) lesen
# ---------------------------------------------------------------------
def alte_daten_lesen(db_pfad: Path) -> dict:
    """Liest Bearbeitungen, Büros, eigene Aufträge und Einstellungen aus der alten Datenbank."""
    if not db_pfad.exists():
        return {}
    con = sqlite3.connect(f"file:{db_pfad}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    tabellen = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}

    def alle(sql):
        return [dict(r) for r in con.execute(sql)]

    daten = {"bearbeitung": [], "bueros": [], "eigen": [], "einstellungen": {}}
    if "bearbeitung" in tabellen:
        daten["bearbeitung"] = [r for r in alle("SELECT * FROM bearbeitung")
                                if (r.get("status") or "Neu") != "Neu" or r.get("notiz") or r.get("grund")
                                or r.get("wiedervorlage") or r.get("auftragswert")]
    if "bueros" in tabellen:
        daten["bueros"] = alle("SELECT * FROM bueros")
    if "treffer" in tabellen:
        for r in alle("SELECT * FROM treffer WHERE eigen=1"):
            try:
                t = json.loads(r["daten"])
                t["id_alt"] = r["id"]
                daten["eigen"].append(t)
            except (ValueError, TypeError):
                pass
    if "einstellungen" in tabellen:
        daten["einstellungen"] = {r["schluessel"]: r["wert"] for r in alle("SELECT * FROM einstellungen")
                                  if r["wert"] and not str(r["schluessel"]).startswith("_")}
    con.close()
    return daten


# ---------------------------------------------------------------------
#  Schnittstelle für die Web-App (window.pywebview.api.…)
# ---------------------------------------------------------------------
class Api:
    def __init__(self):
        self.fenster = None

    def info(self):
        return {"version": VERSION, "ordner": str(ordner())}

    def extern(self, url):
        """Link im normalen Browser bzw. mailto: im Mailprogramm öffnen."""
        url = str(url or "")
        if not url.startswith(("http://", "https://", "mailto:", "tel:")):
            return False
        if sys.platform == "win32":
            os.startfile(url)  # nutzt das Standardprogramm (Browser, Thunderbird …)
        else:
            webbrowser.open(url)
        return True

    def alte_daten(self):
        if (ordner() / "uebernommen.txt").exists():
            return {}
        try:
            return alte_daten_lesen(ordner() / "auftraege.db")
        except Exception as e:  # noqa: BLE001
            return {"fehler": str(e)}

    def alte_daten_erledigt(self):
        (ordner() / "uebernommen.txt").write_text("Daten aus Version 1.x wurden auf den Server übernommen.\n",
                                                   encoding="utf-8")
        return True

    def benachrichtigen(self, titel, text):
        """Windows-Hinweis unten rechts (ohne Zusatzprogramme, über PowerShell)."""
        if sys.platform != "win32":
            return False
        t = str(titel)[:120].replace("'", "’")
        x = str(text)[:300].replace("'", "’")
        ps = (
            "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null;"
            "$v = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02);"
            f"$t = $v.GetElementsByTagName('text'); $t.Item(0).AppendChild($v.CreateTextNode('{t}')) > $null;"
            f"$t.Item(1).AppendChild($v.CreateTextNode('{x}')) > $null;"
            "$n = [Windows.UI.Notifications.ToastNotification]::new($v);"
            "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Auftragsmanager').Show($n)"
        )
        try:
            subprocess.Popen(["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps],
                             creationflags=0x08000000)  # CREATE_NO_WINDOW
            return True
        except OSError:
            return False


# ---------------------------------------------------------------------
#  Fenster-Größe merken, Verknüpfungen anlegen
# ---------------------------------------------------------------------
FENSTER_DATEI = "fenster.json"


def fenster_laden() -> dict:
    try:
        f = json.loads((ordner() / FENSTER_DATEI).read_text(encoding="utf-8"))
        if f.get("breite", 0) >= 800 and f.get("hoehe", 0) >= 500:
            return f
    except (OSError, ValueError):
        pass
    return {"breite": 1360, "hoehe": 860}


def fenster_speichern(w):
    try:
        f = {"breite": w.width, "hoehe": w.height, "x": w.x, "y": w.y}
        if f["breite"] >= 800 and f["hoehe"] >= 500 and f["x"] > -5000:
            (ordner() / FENSTER_DATEI).write_text(json.dumps(f), encoding="utf-8")
    except Exception:  # noqa: BLE001
        pass


def verknuepfungen_anlegen():
    """Startmenü- und Desktop-Verknüpfung auf diese .exe (wird bei jedem Start aktualisiert)."""
    if sys.platform != "win32" or not getattr(sys, "frozen", False):
        return
    exe = sys.executable.replace("'", "''")
    ziele = [
        Path(os.environ.get("APPDATA", "")) / "Microsoft/Windows/Start Menu/Programs/Auftragsmanager.lnk",
    ]
    desktop = Path.home() / "Desktop"
    if desktop.exists():
        ziele.append(desktop / "Auftragsmanager.lnk")
    befehle = "; ".join(
        f"$s = $w.CreateShortcut('{str(z).replace(chr(39), chr(39) * 2)}'); $s.TargetPath = '{exe}'; "
        f"$s.WorkingDirectory = '{str(Path(sys.executable).parent).replace(chr(39), chr(39) * 2)}'; "
        "$s.Description = 'Auftragsmanager'; $s.Save()"
        for z in ziele)
    try:
        subprocess.Popen(["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command",
                          "$w = New-Object -ComObject WScript.Shell; " + befehle], creationflags=0x08000000)
    except OSError:
        pass


def kontextmenue_einschalten(w):
    """Rechtsklick-Menü (Kopieren, Einfügen) im Fenster erlauben."""
    try:
        from System import Action  # type: ignore
        wv = w.native.browser.webview

        def setzen():
            wv.CoreWebView2.Settings.AreDefaultContextMenusEnabled = True
            wv.CoreWebView2.Settings.AreBrowserAcceleratorKeysEnabled = True  # Strg+F, Strg+P, F5
        wv.Invoke(Action(setzen))
    except Exception:  # noqa: BLE001
        pass


OFFLINE_HTML = """<!doctype html><html lang="de"><head><meta charset="utf-8"><style>
body{font:15px 'Segoe UI',sans-serif;background:#0f172a;color:#e2e8f0;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}
.k{background:#1e293b;border-radius:14px;padding:32px 36px;max-width:460px;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.4)}
h1{font-size:20px;margin:0 0 8px}p{color:#94a3b8}button{background:#3b82f6;color:#fff;border:0;border-radius:8px;padding:10px 20px;font-size:15px;cursor:pointer}
</style></head><body><div class="k"><h1>Keine Verbindung zum Server</h1>
<p>Der Auftragsmanager braucht Internet, weil deine Daten auf dem Server liegen (dieselben wie auf dem Handy).</p>
<p>Bitte Internetverbindung prüfen.</p><button onclick="location.href='%URL%'">Erneut versuchen</button></div></body></html>"""


def erreichbar(url: str) -> bool:
    """Nur echte Netzprobleme zählen; jede Antwort des Servers (auch 403/500) heißt: erreichbar."""
    req = urllib.request.Request(url + "/manifest.webmanifest", headers={"User-Agent": f"Auftragsmanager/{VERSION} (Windows)"})
    try:
        urllib.request.urlopen(req, timeout=8)
        return True
    except urllib.error.HTTPError:
        return True
    except Exception:  # noqa: BLE001
        return False


def bildschirm():
    """Arbeitsbereich (ohne Taskleiste) in Pixeln, sonst None."""
    if sys.platform != "win32":
        return None
    try:
        import ctypes
        from ctypes import wintypes
        r = wintypes.RECT()
        ctypes.windll.user32.SystemParametersInfoW(0x30, 0, ctypes.byref(r), 0)  # SPI_GETWORKAREA
        return r.right - r.left, r.bottom - r.top
    except Exception:  # noqa: BLE001
        return None


# ---------------------------------------------------------------------
#  Selbsttest (für den automatischen Build, ohne Fenster)
# ---------------------------------------------------------------------
def selbsttest() -> int:
    import tempfile
    import webview  # noqa: F401  – prüft, dass pywebview mitgepackt ist
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "auftraege.db"
        con = sqlite3.connect(p)
        con.executescript("""
            CREATE TABLE treffer (id TEXT PRIMARY KEY, daten TEXT NOT NULL, gefunden TEXT, eigen INTEGER DEFAULT 0);
            CREATE TABLE bearbeitung (id TEXT PRIMARY KEY, status TEXT DEFAULT 'Neu', notiz TEXT DEFAULT '',
              grund TEXT DEFAULT '', wiedervorlage TEXT DEFAULT '', gelesen INTEGER DEFAULT 0, geaendert TEXT);
            CREATE TABLE einstellungen (schluessel TEXT PRIMARY KEY, wert TEXT);
            CREATE TABLE bueros (id TEXT PRIMARY KEY, name TEXT, status TEXT DEFAULT 'Neu', herkunft TEXT DEFAULT '[]');
            INSERT INTO bearbeitung (id, status, notiz) VALUES ('x', 'Interessant', 'Test'), ('y', 'Neu', '');
            INSERT INTO treffer VALUES ('e1', '{"titel":"Eigener"}', '2026-12-01', 1);
            INSERT INTO einstellungen VALUES ('sig_name', 'Test'), ('_intern', 'x');
            INSERT INTO bueros (id, name) VALUES ('b', 'Büro B');
        """)
        con.commit()
        con.close()
        d = alte_daten_lesen(p)
        ok = (len(d["bearbeitung"]) == 1 and d["eigen"][0]["titel"] == "Eigener"
              and d["einstellungen"] == {"sig_name": "Test"} and d["bueros"][0]["name"] == "Büro B")
    print("Selbsttest", "OK" if ok else "FEHLER", VERSION)
    return 0 if ok else 1


# ---------------------------------------------------------------------
#  Start
# ---------------------------------------------------------------------
def main():
    if "--selbsttest" in sys.argv:
        sys.exit(selbsttest())

    import webview
    webview.settings["ALLOW_DOWNLOADS"] = True
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True

    url = server_adresse()
    start_url = url + "/?app=desktop"
    if "--url" in sys.argv:  # für Tests: andere Adresse
        start_url = sys.argv[sys.argv.index("--url") + 1]
    f = fenster_laden()
    b = bildschirm()
    if b:  # nie größer als der Bildschirm, gespeicherte Position nur, wenn sie sichtbar ist
        f["breite"], f["hoehe"] = min(f["breite"], b[0] - 20), min(f["hoehe"], b[1] - 20)
        if f.get("x") is not None and not (0 <= f["x"] < b[0] - 100 and 0 <= f.get("y", 0) < b[1] - 100):
            f.pop("x", None); f.pop("y", None)
    api = Api()
    kw = {"html": OFFLINE_HTML.replace("%URL%", start_url)} if not erreichbar(url) and "--url" not in sys.argv else {"url": start_url}
    w = webview.create_window(
        "Auftragsmanager", width=f["breite"], height=f["hoehe"], x=f.get("x"), y=f.get("y"),
        min_size=(760, 520), js_api=api, text_select=True, background_color="#0f172a", **kw)
    api.fenster = w
    w.events.closing += lambda: fenster_speichern(w)
    w.events.loaded += lambda: kontextmenue_einschalten(w)
    threading.Thread(target=verknuepfungen_anlegen, daemon=True).start()

    if "--testlauf" in sys.argv:  # automatischer Test: nach ein paar Sekunden schließen
        sekunden = int(sys.argv[sys.argv.index("--testlauf") + 1])

        def ende():
            import time
            time.sleep(sekunden)
            try:
                titel = w.evaluate_js("document.title + ' | ' + location.href + ' | ' + document.body.innerText.slice(0, 300)")
            except Exception as e:  # noqa: BLE001
                titel = "evaluate_js: " + str(e)
            (ordner() / "testlauf.txt").write_text(str(titel), encoding="utf-8")
            w.destroy()
        threading.Thread(target=ende, daemon=True).start()

    webview.start(private_mode=False, storage_path=str(ordner() / "Browserdaten"))


if __name__ == "__main__":
    main()
