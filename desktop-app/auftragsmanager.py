# =====================================================================
#  Auftragsmanager – Desktop-Programm für die Treffer des Ausschreibungs-Agenten
#
#  - holt die Treffer aus daten/treffer.json (GitHub)
#  - speichert Status, Notizen, Wiedervorlage NUR auf diesem Computer
#    (Ordner "Dokumente/Auftragsmanager"), nichts davon geht ins Internet
#  - braucht nur Python 3.10+ (keine Zusatzpakete) oder die fertige .exe
# =====================================================================
import csv
import hashlib
import io
import json
import math
import os
import re
import sqlite3
import subprocess
import sys
import threading
import tkinter as tk
import urllib.parse
import urllib.request
import uuid
import webbrowser
import zipfile
from datetime import date, datetime, timedelta
from pathlib import Path
from tkinter import messagebox, ttk, filedialog

APP_NAME = "Auftragsmanager"
VERSION = "1.2"
REPO = "mobertoritz/ausschreibungs-agent"
STANDARD_URL = f"https://raw.githubusercontent.com/{REPO}/main/daten/treffer.json"
VERSION_URL = f"https://raw.githubusercontent.com/{REPO}/main/desktop-app/VERSION"
DOWNLOAD_URL = f"https://github.com/{REPO}/releases/tag/app"

STATUS = ["Neu", "Interessant", "Angefragt", "Angebot abgegeben", "Gewonnen", "In Arbeit", "Abgeschlossen",
          "Verloren", "Passt nicht"]
ERLEDIGT = {"Abgeschlossen", "Verloren", "Passt nicht"}
PROJEKT = {"Gewonnen", "In Arbeit"}  # laufende Projekte
FACHGEBIETE = {"bim": "BIM/CAD", "heizlast": "Heizlast/TGA", "entwaesserung": "Entwässerung", "eigen": "Eigene"}
PIPELINE = ["Interessant", "Angefragt", "Angebot abgegeben", "Gewonnen", "In Arbeit", "Abgeschlossen"]
# Schnell-Gründe für "Passt nicht" (helfen Claude beim Nachschärfen der Regeln)
GRUENDE = ["Bauleistung / Lieferung, keine Planung", "Falsches Fachgebiet", "Zu groß / Generalplanung",
           "Zu weit weg", "Nur Wartung / Betrieb", "Frist zu knapp", "Schon bekannt / doppelt"]
# Akquise läuft per Brief: E-Mail-Werbung an Firmen ohne vorherige Einwilligung ist unzulässig (UWG § 7).
BUERO_STATUS = ["Neu", "Brief geplant", "Brief geschickt", "2. Brief geschickt", "Antwort erhalten", "Kunde",
                "Kein Interesse / Sperre"]
BUERO_AKTIV = {"Antwort erhalten", "Kunde"}  # nur hier darf per E-Mail geschrieben werden
LEISTUNGEN = ["Entwässerung", "Heizlast", "BIM"]
AUSTRAGEN = "Sie möchten keine weiteren Schreiben von mir? Eine kurze Nachricht genügt, dann nehme ich Sie aus meiner Liste."
BRIEF_VORLAGEN = {
    "Entwässerung": {
        "betreff": "Entwässerungsanträge als Zuarbeit – schnell, prüffähig, zum Festpreis",
        "text": ("Sehr geehrte Damen und Herren,\n\n{bezug}"
                 "ich bin technischer Zeichner und Systemplaner und erstelle für Planungsbüros Entwässerungsgesuche "
                 "nach DIN 1986-100 und DIN EN 12056: Lagepläne und Grundrisse der Grundstücksentwässerung, Schnitte, "
                 "Bemessung der Leitungen, Überflutungs- und Rückhaltenachweis sowie die Formulare der jeweiligen Stadt.\n\n"
                 "Sie geben mir Ihre Pläne (DWG, PDF oder IFC), ich liefere die fertigen Unterlagen zur Unterschrift durch "
                 "Ihren Bauvorlageberechtigten. Typisch innerhalb von [X] Arbeitstagen, zum Festpreis ab [Y] € netto für "
                 "ein Einfamilienhaus.\n\n"
                 "Das lohnt sich für Sie, wenn Entwässerungsanträge bei Ihnen Zeit binden, die im Entwurf fehlt, oder wenn "
                 "Spitzen abgefangen werden müssen.\n\n"
                 "Ein Beispielplan liegt bei. Haben Sie grundsätzlich Interesse an einer solchen Zuarbeit? Dann melden Sie sich gern per Mail an {mail} oder unter {telefon}."),
    },
    "Heizlast": {
        "betreff": "Raumweise Heizlast nach DIN EN 12831 als externe Zuarbeit",
        "text": ("Sehr geehrte Damen und Herren,\n\n{bezug}"
                 "ich bin technischer Zeichner und Systemplaner und rechne für TGA-Büros die raumweise Heizlast nach "
                 "DIN EN 12831-1 aus Grundrissen, Schnitten und Bauteilaufbauten. Auf Wunsch kommen Heizflächenauslegung, "
                 "hydraulischer Abgleich und das Zeichnen von TGA-Plänen in CAD oder im BIM-Modell dazu.\n\n"
                 "Sie bekommen eine nachvollziehbare Berechnung mit allen Randbedingungen als PDF, damit Ihr Projektleiter "
                 "sie prüfen und übernehmen kann.\n\n"
                 "Gerade in den Leistungsphasen 3 und 5 entlastet das Ihr Team, ohne dass Sie jemanden einstellen müssen. "
                 "Abrechnung pro Projekt oder nach Stunden.\n\n"
                 "Ein anonymisiertes Beispiel liegt bei. Haben Sie grundsätzlich Interesse an einer solchen Zuarbeit? Dann erreichen Sie mich unter {mail} oder {telefon}."),
    },
    "BIM": {
        "betreff": "Attribute, Positionsnummern und Ortskennzeichnung im BIM-Modell – als Zuarbeit",
        "text": ("Sehr geehrte Damen und Herren,\n\n{bezug}"
                 "bei öffentlichen Auftraggebern wie dem BLB NRW stecken in BIM-Projekten viele Stunden Datenpflege: "
                 "Attribute nach AIA befüllen und prüfen, Positionsnummern vergeben, Ortskennzeichnung (OKS) einpflegen, "
                 "Listen ein- und auslesen.\n\n"
                 "Genau diese Arbeit übernehme ich als technischer Zeichner und Systemplaner. Zuletzt habe ich für ein "
                 "BLB-NRW-Projekt Leuchten mit Positionsnummern und Ortskennzeichnung im Modell versehen. Ich liefere "
                 "geprüfte Modelle mit Prüfprotokoll zurück.\n\n"
                 "Sie sparen damit teure Architekten- und Ingenieurstunden für Routinearbeit und halten die AIA-Termine.\n\n"
                 "Haben Sie grundsätzlich Interesse an einer solchen Zuarbeit? Dann melden Sie sich unter {mail} oder {telefon}. Ich zeige Ihnen gern in 15 Minuten am "
                 "Bildschirm, wie das bei Ihnen aussehen könnte."),
    },
}
ANTWORT_MAIL = {
    "betreff": "Re: Ihre Nachricht – Zusammenarbeit",
    "text": ("Guten Tag,\n\ndanke für Ihre Rückmeldung. Damit ich Ihnen ein Angebot machen kann, schicken Sie mir bitte:\n"
             "- die Pläne (DWG, PDF oder IFC),\n- Stadt/Netzbetreiber (Entwässerung) bzw. Gebäudeart und Standort (Heizlast),\n"
             "- Ihren Wunschtermin.\n\nSie bekommen das Angebot innerhalb von 24 Stunden.\n\nViele Grüße\n{name}\n{strasse}, {ort}\nTel. {telefon}"),
}
ANSICHTEN = ["Offene", "Alle", "Laufende Projekte", "Frist in 7 Tagen", "Wiedervorlage fällig", "Ungelesen"] + STATUS

FARBE = {"akzent": "#2b6cb0", "rot": "#c53030", "grau": "#8a8a8a", "gruen": "#2f855a", "hell": "#f4f6f9"}


# ---------------------------------------------------------------------
#  Speicherort und Datenbank
# ---------------------------------------------------------------------
def datenordner() -> Path:
    basis = Path.home() / "Documents"
    if not basis.exists():
        basis = Path.home()
    ordner = basis / APP_NAME
    ordner.mkdir(parents=True, exist_ok=True)
    return ordner


class Speicher:
    def __init__(self, ordner: Path):
        self.ordner = ordner
        self.db = sqlite3.connect(ordner / "auftraege.db")
        self.db.row_factory = sqlite3.Row
        self.db.executescript(
            """
            CREATE TABLE IF NOT EXISTS treffer (
              id TEXT PRIMARY KEY, daten TEXT NOT NULL, gefunden TEXT, eigen INTEGER DEFAULT 0);
            CREATE TABLE IF NOT EXISTS bearbeitung (
              id TEXT PRIMARY KEY, status TEXT DEFAULT 'Neu', notiz TEXT DEFAULT '',
              grund TEXT DEFAULT '', wiedervorlage TEXT DEFAULT '', gelesen INTEGER DEFAULT 0,
              geaendert TEXT);
            CREATE TABLE IF NOT EXISTS einstellungen (schluessel TEXT PRIMARY KEY, wert TEXT);
            CREATE TABLE IF NOT EXISTS bueros (
              id TEXT PRIMARY KEY, name TEXT, ansprechpartner TEXT DEFAULT '', mail TEXT DEFAULT '',
              telefon TEXT DEFAULT '', web TEXT DEFAULT '', ort TEXT DEFAULT '', status TEXT DEFAULT 'Neu',
              angeschrieben TEXT DEFAULT '', wiedervorlage TEXT DEFAULT '', notiz TEXT DEFAULT '',
              herkunft TEXT DEFAULT '[]', verlauf TEXT DEFAULT '[]', angelegt TEXT);
            """
        )
        # neuere Spalten in ältere Datenbanken nachtragen
        vorhanden = {r["name"] for r in self.db.execute("PRAGMA table_info(bearbeitung)")}
        for spalte, typ in (("auftragswert", "TEXT DEFAULT ''"), ("verlauf", "TEXT DEFAULT '[]'")):
            if spalte not in vorhanden:
                self.db.execute(f"ALTER TABLE bearbeitung ADD COLUMN {spalte} {typ}")
        vorhanden = {r["name"] for r in self.db.execute("PRAGMA table_info(bueros)")}
        for spalte in ("strasse", "leistung", "bezug", "quelle", "quelle_url"):
            if spalte not in vorhanden:
                self.db.execute(f"ALTER TABLE bueros ADD COLUMN {spalte} TEXT DEFAULT ''")
        self.db.commit()
        self.sichern()

    def sichern(self):
        """Einmal am Tag eine Kopie der Datenbank in 'Sicherungen' ablegen, die letzten 14 behalten."""
        ordner = self.ordner / "Sicherungen"
        ordner.mkdir(exist_ok=True)
        ziel = ordner / f"auftraege-{date.today().isoformat()}.db"
        if not ziel.exists():
            try:
                kopie = sqlite3.connect(ziel)
                self.db.backup(kopie)
                kopie.close()
            except Exception:
                pass
        for alt in sorted(ordner.glob("auftraege-*.db"))[:-14]:
            try:
                alt.unlink()
            except OSError:
                pass

    # Einstellungen
    def hole(self, k, standard=""):
        r = self.db.execute("SELECT wert FROM einstellungen WHERE schluessel=?", (k,)).fetchone()
        return r["wert"] if r else standard

    def setze(self, k, v):
        self.db.execute("INSERT OR REPLACE INTO einstellungen VALUES (?,?)", (k, v))
        self.db.commit()

    # Treffer
    def uebernehme(self, liste):
        """Neue Treffer eintragen, vorhandene aktualisieren. Gibt Anzahl neuer zurück."""
        neu = 0
        for t in liste:
            if not t.get("id"):
                continue
            alt = self.db.execute("SELECT 1 FROM treffer WHERE id=?", (t["id"],)).fetchone()
            if alt:
                self.db.execute("UPDATE treffer SET daten=? WHERE id=?", (json.dumps(t, ensure_ascii=False), t["id"]))
            else:
                self.db.execute(
                    "INSERT INTO treffer (id, daten, gefunden) VALUES (?,?,?)",
                    (t["id"], json.dumps(t, ensure_ascii=False), t.get("gefunden", "")),
                )
                neu += 1
        self.db.commit()
        return neu

    def eigener(self, t):
        t["id"] = "eigen|" + uuid.uuid4().hex[:12]
        t["fachgebiet"] = t.get("fachgebiet") or "eigen"
        t["gefunden"] = date.today().isoformat()
        self.db.execute(
            "INSERT INTO treffer (id, daten, gefunden, eigen) VALUES (?,?,?,1)",
            (t["id"], json.dumps(t, ensure_ascii=False), t["gefunden"]),
        )
        self.db.commit()
        return t["id"]

    def loesche(self, tid):
        self.db.execute("DELETE FROM treffer WHERE id=?", (tid,))
        self.db.execute("DELETE FROM bearbeitung WHERE id=?", (tid,))
        self.db.commit()

    def alle(self):
        sql = """SELECT t.id, t.daten, t.eigen, b.status, b.notiz, b.grund, b.wiedervorlage, b.gelesen,
                        b.auftragswert, b.verlauf
                 FROM treffer t LEFT JOIN bearbeitung b ON b.id = t.id"""
        out = []
        for r in self.db.execute(sql):
            d = json.loads(r["daten"])
            d.update(
                id=r["id"], eigen=bool(r["eigen"]), status=r["status"] or "Neu", notiz=r["notiz"] or "",
                grund=r["grund"] or "", wiedervorlage=r["wiedervorlage"] or "", gelesen=bool(r["gelesen"]),
                auftragswert=r["auftragswert"] or "", verlauf=json.loads(r["verlauf"] or "[]"),
            )
            out.append(d)
        return out

    # Büros (Kontakte für Sub-Aufträge und Kaltakquise)
    @staticmethod
    def buero_id(name):
        t = re.sub(r"[^a-z0-9äöüß]+", " ", (name or "").lower())
        t = re.sub(r"\b(gmbh|mbh|co|kg|ag|ug|haftungsbeschränkt|partg|mbb|gbr|ohg|e k|ek|ingenieurgesellschaft)\b", " ", t)
        return re.sub(r"\s+", " ", t).strip()

    def buero_merken(self, name, mail="", ort="", herkunft=None):
        """Büro anlegen oder ergänzen. herkunft = {"id":…, "titel":…, "fachgebiet":…}. Gibt True zurück, wenn neu."""
        bid = self.buero_id(name)
        if not bid:
            return False
        r = self.db.execute("SELECT * FROM bueros WHERE id=?", (bid,)).fetchone()
        if not r:
            self.db.execute("INSERT INTO bueros (id, name, mail, ort, herkunft, angelegt) VALUES (?,?,?,?,?,?)",
                            (bid, name.strip(), mail or "", ort or "", json.dumps([herkunft] if herkunft else [],
                                                                                  ensure_ascii=False),
                             date.today().isoformat()))
            self.db.commit()
            return True
        her = json.loads(r["herkunft"] or "[]")
        if herkunft and not any(h.get("id") == herkunft.get("id") for h in her):
            her.append(herkunft)
        self.db.execute("UPDATE bueros SET herkunft=?, mail=COALESCE(NULLIF(mail,''),?), ort=COALESCE(NULLIF(ort,''),?) "
                        "WHERE id=?", (json.dumps(her, ensure_ascii=False), mail or "", ort or "", bid))
        self.db.commit()
        return False

    def bueros(self):
        out = []
        for r in self.db.execute("SELECT * FROM bueros"):
            d = dict(r)
            d["herkunft"] = json.loads(d["herkunft"] or "[]")
            d["verlauf"] = json.loads(d["verlauf"] or "[]")
            out.append(d)
        return out

    def buero_aendern(self, bid, verlauf_eintrag=None, **felder):
        if verlauf_eintrag:
            r = self.db.execute("SELECT verlauf FROM bueros WHERE id=?", (bid,)).fetchone()
            liste = json.loads((r and r["verlauf"]) or "[]")
            liste.append([datetime.now().strftime("%d.%m.%Y %H:%M"), verlauf_eintrag])
            felder["verlauf"] = json.dumps(liste, ensure_ascii=False)
        if felder:
            sets = ", ".join(f"{k}=?" for k in felder)
            self.db.execute(f"UPDATE bueros SET {sets} WHERE id=?", (*felder.values(), bid))
            self.db.commit()

    def buero_loeschen(self, bid):
        self.db.execute("DELETE FROM bueros WHERE id=?", (bid,))
        self.db.commit()

    def bearbeite(self, tid, verlauf_eintrag=None, **felder):
        self.db.execute("INSERT OR IGNORE INTO bearbeitung (id) VALUES (?)", (tid,))
        if verlauf_eintrag:
            r = self.db.execute("SELECT verlauf FROM bearbeitung WHERE id=?", (tid,)).fetchone()
            liste = json.loads((r and r["verlauf"]) or "[]")
            liste.append([datetime.now().strftime("%d.%m.%Y %H:%M"), verlauf_eintrag])
            felder["verlauf"] = json.dumps(liste, ensure_ascii=False)
        felder["geaendert"] = datetime.now().isoformat(timespec="seconds")
        sets = ", ".join(f"{k}=?" for k in felder)
        self.db.execute(f"UPDATE bearbeitung SET {sets} WHERE id=?", (*felder.values(), tid))
        self.db.commit()


# ---------------------------------------------------------------------
#  Hilfsfunktionen
# ---------------------------------------------------------------------
def als_datum(s):
    """'2026-12-20', '20.12.2026' oder '' -> date oder None"""
    s = (s or "").strip()[:10]
    for fmt in ("%Y-%m-%d", "%d.%m.%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            pass
    return None


def de(d):
    return d.strftime("%d.%m.%Y") if d else ""


def als_euro(s):
    """'12.500', '12500,50 €', '12 T€' -> 12500.0 oder None"""
    t = (s or "").lower().replace("€", "").replace("eur", "").replace(" ", "").strip()
    faktor = 1
    if t.endswith("t") or t.endswith("tsd"):
        faktor, t = 1000, t.rstrip("tsd")
    if "," in t:
        t = t.replace(".", "").replace(",", ".")
    elif t.count(".") >= 1 and len(t.split(".")[-1]) == 3:
        t = t.replace(".", "")
    try:
        return float(t) * faktor
    except ValueError:
        return None


def euro(betrag):
    return f"{betrag:,.0f} €".replace(",", ".") if betrag else ""


def tage_text(d):
    if not d:
        return ""
    n = (d - date.today()).days
    return "heute" if n == 0 else "morgen" if n == 1 else f"in {n} Tagen" if n > 0 else f"vor {-n} Tagen"


def version_neuer(neu, alt):
    try:
        return tuple(int(x) for x in neu.strip().split(".")) > tuple(int(x) for x in alt.split("."))
    except ValueError:
        return False


def oeffnen(ziel):
    """Link, mailto oder Ordner mit dem Standardprogramm öffnen"""
    try:
        if sys.platform.startswith("win"):
            os.startfile(ziel)  # noqa: S606 (nur Windows)
        elif sys.platform == "darwin":
            subprocess.Popen(["open", ziel])
        else:
            webbrowser.open(ziel)
    except Exception as e:  # pragma: no cover
        messagebox.showerror(APP_NAME, f"Konnte nicht öffnen:\n{ziel}\n\n{e}")


def lade_treffer(url, token=""):
    if token:
        # privates Repository: über die GitHub-API mit persönlichem Zugriffsschlüssel
        url = f"https://api.github.com/repos/{REPO}/contents/daten/treffer.json?ref=main"
        req = urllib.request.Request(url, headers={
            "Authorization": f"Bearer {token}", "Accept": "application/vnd.github.raw+json",
            "User-Agent": APP_NAME})
    else:
        if url.startswith("http"):
            url += ("&" if "?" in url else "?") + "t=" + str(int(datetime.now().timestamp()))  # nicht zwischenspeichern
        req = urllib.request.Request(url, headers={"User-Agent": APP_NAME, "Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=30) as r:
        daten = json.loads(r.read().decode("utf-8"))
    return daten.get("treffer", []), daten.get("stand", "")


# ---------------------------------------------------------------------
#  Orte und Entfernungen (Postleitzahlen-Daten von GeoNames, CC BY 4.0,
#  werden beim ersten Start einmalig heruntergeladen)
# ---------------------------------------------------------------------
GEONAMES_URL = "https://download.geonames.org/export/zip/DE.zip"


class Orte:
    def __init__(self, ordner: Path):
        self.datei = ordner / "plz-orte.json"
        self.plz = {}     # "50667" -> [lat, lon, ort, bundesland]
        self.namen = {}   # "köln" -> "50667"
        if self.datei.exists():
            try:
                self._index(json.loads(self.datei.read_text(encoding="utf-8")))
            except Exception:
                self.plz = {}

    @property
    def bereit(self):
        return bool(self.plz)

    def _index(self, plz):
        self.plz = plz
        self.namen = {}
        for k in sorted(plz):
            name = self._norm(plz[k][2])
            self.namen.setdefault(name, k)
            self.namen.setdefault(name.split(" ")[0], k)

    @staticmethod
    def _norm(t):
        t = (t or "").lower().strip()
        t = re.sub(r"\(.*?\)|,.*$", "", t)
        return re.sub(r"\s+", " ", t.replace("-", " ")).strip()

    def herunterladen(self):
        req = urllib.request.Request(GEONAMES_URL, headers={"User-Agent": APP_NAME})
        with urllib.request.urlopen(req, timeout=60) as r:
            daten = r.read()
        self.aus_zip(daten)

    def aus_zip(self, daten):
        with zipfile.ZipFile(io.BytesIO(daten)) as z:
            text = z.read("DE.txt").decode("utf-8")
        self.aus_text(text)

    def aus_text(self, text):
        plz = {}
        for zeile in text.splitlines():
            f = zeile.split("\t")
            if len(f) < 11 or not f[1].isdigit():
                continue
            if f[1] not in plz:
                plz[f[1]] = [round(float(f[9]), 4), round(float(f[10]), 4), f[2], f[3]]
        if plz:
            self.datei.write_text(json.dumps(plz, ensure_ascii=False), encoding="utf-8")
            self._index(plz)

    def finde(self, ort_text):
        """'50667 Köln NRW' oder 'Köln' -> (plz, lat, lon, ort, bundesland) oder None"""
        t = ort_text or ""
        m = re.search(r"\b(\d{5})\b", t)
        if m and m.group(1) in self.plz:
            p = m.group(1)
            return (p, *self.plz[p])
        if m:
            return (m.group(1), None, None, "", "")
        name = self._norm(re.sub(r"\d+", "", t))
        for kandidat in (name, name.split(" ")[0] if name else ""):
            if kandidat and kandidat in self.namen:
                p = self.namen[kandidat]
                return (p, *self.plz[p])
        return None


def rtf_text(t):
    """Text für RTF maskieren (Umlaute als Unicode, Zeilen als Absätze)"""
    out = []
    for ch in str(t or ""):
        if ch in "\\{}":
            out.append("\\" + ch)
        elif ch == "\n":
            out.append("\\par ")
        elif ord(ch) > 127:
            code = ord(ch)
            out.append(f"\\u{code if code < 32768 else code - 65536}?")
        else:
            out.append(ch)
    return "".join(out)


def entfernung_km(a, b):
    """Luftlinie zwischen zwei (lat, lon)"""
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


# ---------------------------------------------------------------------
#  Programmfenster
# ---------------------------------------------------------------------
class App(tk.Tk):
    def __init__(self, selbsttest=False):
        super().__init__()
        self.selbsttest = selbsttest
        self.speicher = Speicher(datenordner())
        self.orte = Orte(self.speicher.ordner)
        self._abruf = None  # laufender Abruf im Hintergrund
        self.neue_version = ""
        self.title(f"{APP_NAME} – Ausschreibungen und Aufträge")
        gespeichert = self.speicher.hole("fenster")
        self.geometry(gespeichert or "1500x900")
        if not gespeichert and sys.platform.startswith("win"):
            self.state("zoomed")  # beim ersten Start bildschirmfüllend
        self.minsize(1000, 600)
        self.protocol("WM_DELETE_WINDOW", self.beenden)
        self._stil()
        self.daten = []
        self.aktuell = None  # id des gewählten Eintrags
        self.sortierung = ("gefunden_sort", True)  # neueste und beste zuerst
        self._bauen()
        self.neu_laden()
        if not selbsttest:
            self.after(300, self.treffer_holen)

    # --- Aussehen ---
    def _stil(self):
        s = ttk.Style(self)
        try:
            import sv_ttk  # optional: modernes Windows-11-Aussehen, steckt in der .exe

            sv_ttk.set_theme("light")
        except Exception:
            if "vista" in s.theme_names():
                s.theme_use("vista")
            elif "clam" in s.theme_names():
                s.theme_use("clam")
        basis = ("Segoe UI", 10) if sys.platform.startswith("win") else ("Helvetica", 11)
        self.option_add("*Font", basis)
        s.configure("Treeview", rowheight=28)
        s.map("Treeview", background=[("selected", "#cfe0f5")], foreground=[("selected", "#000")])
        s.configure("Klein.TLabel", foreground="#555")
        s.configure("Link.TLabel", foreground=FARBE["akzent"])
        s.configure("Akzent.TButton", font=(basis[0], 10, "bold"))
        self.schrift = basis

    # --- Aufbau ---
    def _bauen(self):
        self._rad_einrichten()
        menue = tk.Menu(self)
        datei = tk.Menu(menue, tearoff=False)
        datei.add_command(label="Neue Treffer holen", command=self.treffer_holen, accelerator="F5")
        datei.add_command(label="Eigenen Auftrag anlegen …", command=self.eigener_auftrag)
        datei.add_separator()
        datei.add_command(label="Feedback für Claude kopieren", command=self.feedback_kopieren)
        datei.add_command(label="Liste als Excel-Datei (CSV) speichern …", command=self.csv_export)
        datei.add_command(label="Fristen und Wiedervorlagen in den Kalender (.ics) …", command=self.ics_export)
        datei.add_command(label="Datenordner öffnen", command=lambda: oeffnen(str(self.speicher.ordner)))
        datei.add_separator()
        datei.add_command(label="Einstellungen …", command=self.einstellungen)
        datei.add_separator()
        datei.add_command(label="Beenden", command=self.beenden)
        menue.add_cascade(label="Datei", menu=datei)
        hilfe = tk.Menu(menue, tearoff=False)
        hilfe.add_command(label="Kurzanleitung", command=self.anleitung)
        hilfe.add_command(label="Tastenkürzel", command=self.tastenkuerzel)
        hilfe.add_command(label="Neueste Version herunterladen", command=lambda: oeffnen(DOWNLOAD_URL))
        menue.add_cascade(label="Hilfe", menu=hilfe)
        self.config(menu=menue)
        self.bind("<F5>", lambda e: self.treffer_holen())
        self.bind("<Control-f>", lambda e: self.suche_feld.focus_set())

        # Werkzeugleiste
        leiste = ttk.Frame(self, padding=(10, 8))
        leiste.pack(fill="x")
        ttk.Button(leiste, text="⟳  Neue Treffer holen", style="Akzent.TButton",
                   command=self.treffer_holen).pack(side="left")
        ttk.Button(leiste, text="+  Eigener Auftrag", command=self.eigener_auftrag).pack(side="left", padx=(6, 18))
        ttk.Label(leiste, text="Ansicht").pack(side="left")
        self.ansicht = tk.StringVar(value="Offene")
        cb = ttk.Combobox(leiste, textvariable=self.ansicht, values=ANSICHTEN, state="readonly", width=20)
        cb.pack(side="left", padx=(4, 12))
        cb.bind("<<ComboboxSelected>>", lambda e: self.filter_geaendert())
        leiste2 = ttk.Frame(self, padding=(10, 0, 10, 8))
        leiste2.pack(fill="x")
        ttk.Label(leiste2, text="Filter:  Fachgebiet").pack(side="left")
        self.fach = tk.StringVar(value="Alle")
        cb2 = ttk.Combobox(leiste2, textvariable=self.fach, values=["Alle"] + list(FACHGEBIETE.values()),
                           state="readonly", width=14)
        cb2.pack(side="left", padx=(4, 12))
        cb2.bind("<<ComboboxSelected>>", lambda e: self.filter_geaendert())
        ttk.Label(leiste2, text="Suche").pack(side="left")
        self.suche = tk.StringVar()
        self.suche.trace_add("write", lambda *a: self.filter_geaendert())
        self.suche_feld = ttk.Entry(leiste2, textvariable=self.suche, width=24)
        self.suche_feld.pack(side="left", padx=(4, 12))
        ttk.Label(leiste2, text="Bundesland").pack(side="left")
        self.land = tk.StringVar(value="Alle")
        self.c_land = ttk.Combobox(leiste2, textvariable=self.land, values=["Alle"], state="readonly", width=20)
        self.c_land.pack(side="left", padx=(4, 12))
        self.c_land.bind("<<ComboboxSelected>>", lambda e: self.filter_geaendert())
        ttk.Label(leiste2, text="Umkreis").pack(side="left")
        self.umkreis = tk.StringVar(value="ganz Deutschland")
        cu = ttk.Combobox(leiste2, textvariable=self.umkreis, state="readonly", width=16,
                          values=["ganz Deutschland", "50 km", "100 km", "150 km", "200 km", "300 km", "500 km"])
        cu.pack(side="left", padx=4)
        cu.bind("<<ComboboxSelected>>", lambda e: self.filter_geaendert())
        ttk.Button(leiste2, text="Filter zurücksetzen", command=self.filter_zuruecksetzen).pack(side="left", padx=8)
        self.b_update = ttk.Button(leiste, text="⬆ Neue Version", command=lambda: oeffnen(DOWNLOAD_URL))

        # Kacheln mit Zahlen (wie ein kleines Dashboard)
        self.kacheln = ttk.Frame(self, padding=(10, 0, 10, 6))
        self.kacheln.pack(fill="x")
        self.kachel_vars = {}
        self.kachel_zahl = {}
        for name, ansicht in [("Ungelesen", "Ungelesen"), ("Offen", "Offene"), ("Frist ≤ 7 Tage", "Frist in 7 Tagen"),
                              ("Wiedervorlage fällig", "Wiedervorlage fällig"), ("Angefragt", "Angefragt"),
                              ("Angebot abgegeben", "Angebot abgegeben"), ("Laufende Projekte", "Laufende Projekte")]:
            v = tk.StringVar(value="0")
            self.kachel_vars[name] = v
            f = tk.Frame(self.kacheln, bg=FARBE["hell"], padx=12, pady=4, cursor="hand2")
            f.pack(side="left", padx=(0, 8))
            z = tk.Label(f, textvariable=v, bg=FARBE["hell"], fg=FARBE["akzent"], font=(self.schrift[0], 15, "bold"))
            z.pack(anchor="w")
            self.kachel_zahl[name] = z
            t = tk.Label(f, text=name, bg=FARBE["hell"], fg="#555")
            t.pack(anchor="w")
            for w in (f, z, t):
                w.bind("<Button-1>", lambda e, a=ansicht: self.ansicht_waehlen(a))

        # Statuszeile (vor dem Hauptbereich packen, damit sie nie abgeschnitten wird)
        self.statuszeile = tk.StringVar(value="")
        ttk.Label(self, textvariable=self.statuszeile, style="Klein.TLabel", padding=(10, 2, 10, 6)).pack(
            side="bottom", fill="x")

        # Hauptbereich mit zwei Reitern: Liste (mit Details) und Pipeline (Kanban)
        self.reiter = ttk.Notebook(self)
        self.reiter.pack(fill="both", expand=True, padx=10, pady=(0, 6))
        teil = ttk.PanedWindow(self.reiter, orient="horizontal")
        self.reiter.add(teil, text="  Aufträge  ")
        self.pipeline_rahmen = ttk.Frame(self.reiter, padding=6)
        self.reiter.add(self.pipeline_rahmen, text="  Pipeline  ")
        self.buero_rahmen = ttk.PanedWindow(self.reiter, orient="horizontal")
        self.reiter.add(self.buero_rahmen, text="  Büros & Akquise  ")
        self.heute_rahmen = ttk.Frame(self.reiter)
        self.reiter.insert(0, self.heute_rahmen, text="  Heute  ")
        self.grund = ttk.Style(self).lookup("TFrame", "background") or FARBE["hell"]
        h_aussen, self.heute_innen, _ = self._scrollbereich(self.heute_rahmen, bg=self.grund)
        self.heute_innen.configure(padx=10, pady=10)
        h_aussen.pack(fill="both", expand=True)
        self.reiter.bind("<<NotebookTabChanged>>", lambda e: self.reiter_gewechselt())
        self._bueros_bauen(self.buero_rahmen)

        links = ttk.Frame(teil)
        spalten = [("top", "★", 30), ("punkte", "Pkt", 45), ("fach", "Fachgebiet", 100), ("art", "Art", 105),
                   ("titel", "Titel", 340), ("auftraggeber", "Auftraggeber", 170), ("plz", "PLZ", 55),
                   ("ort", "Ort", 110), ("km", "km", 45), ("frist", "Frist", 85),
                   ("status", "Status", 115), ("wv", "Wiedervorl.", 85), ("gefunden", "Gefunden", 85)]
        self.baum = ttk.Treeview(links, columns=[s[0] for s in spalten], show="headings", selectmode="browse")
        sortschl = {"top": "top", "punkte": "punkte", "fach": "fachgebiet", "art": "art", "titel": "titel",
                    "auftraggeber": "auftraggeber", "plz": "plz", "ort": "ortname", "km": "km", "frist": "frist_sort", "status": "status_nr",
                    "wv": "wv_sort", "gefunden": "gefunden_sort"}
        for key, text, breite in spalten:
            self.baum.heading(key, text=text, command=lambda k=sortschl[key]: self.sortiere(k))
            self.baum.column(key, width=breite, stretch=key in ("titel", "auftraggeber"),
                             anchor="center" if key in ("top", "punkte", "km") else "w")
        sb = ttk.Scrollbar(links, orient="vertical", command=self.baum.yview)
        self.baum.configure(yscrollcommand=sb.set)
        self.baum.pack(side="left", fill="both", expand=True)
        sb.pack(side="right", fill="y")
        self.baum.tag_configure("ungelesen", font=(self.schrift[0], self.schrift[1], "bold"))
        self.baum.tag_configure("frist", foreground=FARBE["rot"])
        self.baum.tag_configure("erledigt", foreground=FARBE["grau"])
        self.baum.tag_configure("gewonnen", foreground=FARBE["gruen"])
        self.baum.bind("<<TreeviewSelect>>", self.auswahl)
        self.baum.bind("<Double-1>", lambda e: self.link_oeffnen())
        self.baum.bind("<Return>", lambda e: self.link_oeffnen())
        # Schnell-Sichtung wie im Mailprogramm: Taste drücken, nächster Eintrag kommt
        for taste, status in (("i", "Interessant"), ("n", "Passt nicht"), ("a", "Angefragt"), ("g", "Gewonnen")):
            self.baum.bind(f"<KeyPress-{taste}>", lambda e, st=status: self.schnell_status(st))
            self.baum.bind(f"<KeyPress-{taste.upper()}>", lambda e, st=status: self.schnell_status(st))
        self.baum.bind("<Button-3>", self.kontextmenue)
        teil.add(links, weight=3)

        r_aussen, rechts, _ = self._scrollbereich(teil, bg=self.grund)
        rechts.configure(padx=12)
        teil.add(r_aussen, weight=2)
        self._details(rechts)
        # Detailbereich rechts mindestens 560 Pixel breit
        self.after(150, lambda: teil.sashpos(0, max(450, teil.winfo_width() - 580)))
        self.after(150, lambda: self.buero_rahmen.sashpos(0, max(450, self.buero_rahmen.winfo_width() - 560)))

    def _details(self, p):
        self.d_titel = ttk.Label(p, text="Links einen Eintrag wählen", wraplength=480, justify="left",
                                 font=(self.schrift[0], 14, "bold"))
        self.d_titel.pack(anchor="w", fill="x")
        self.d_info = ttk.Label(p, text="", justify="left", wraplength=480, style="Klein.TLabel")
        self.d_info.pack(anchor="w", fill="x", pady=(4, 8))

        knoepfe = ttk.Frame(p)
        knoepfe.pack(fill="x", pady=(0, 8))
        self.b_link = ttk.Button(knoepfe, text="Bekanntmachung öffnen", command=self.link_oeffnen)
        self.b_link.pack(side="left")
        self.b_mail = ttk.Button(knoepfe, text="Anfrage-Entwurf öffnen", command=self.entwurf_oeffnen)
        self.b_mail.pack(side="left", padx=6)
        self.b_kopie = ttk.Button(knoepfe, text="Entwurf kopieren", command=self.entwurf_kopieren)
        self.b_kopie.pack(side="left")

        # Bearbeitung
        rahmen = ttk.LabelFrame(p, text="Meine Bearbeitung (bleibt nur auf diesem Computer)", padding=8)
        rahmen.pack(fill="x", pady=(0, 8))
        ttk.Label(rahmen, text="Status").grid(row=0, column=0, sticky="w")
        self.v_status = tk.StringVar()
        self.c_status = ttk.Combobox(rahmen, textvariable=self.v_status, values=STATUS, state="readonly", width=20)
        self.c_status.grid(row=0, column=1, sticky="w", padx=6, pady=2)
        self.c_status.bind("<<ComboboxSelected>>", lambda e: self.speichern())
        schnell1 = ttk.Frame(rahmen)
        schnell1.grid(row=0, column=2, columnspan=2, sticky="w")
        self.b_gut = ttk.Button(schnell1, text="Interessant", command=lambda: self.schnell_status("Interessant"))
        self.b_gut.pack(side="left")
        self.b_schlecht = ttk.Button(schnell1, text="Passt nicht", command=lambda: self.schnell_status("Passt nicht"))
        self.b_schlecht.pack(side="left", padx=4)

        ttk.Label(rahmen, text="Wiedervorlage").grid(row=1, column=0, sticky="w", pady=(6, 0))
        self.v_wv = tk.StringVar()
        e_wv = ttk.Entry(rahmen, textvariable=self.v_wv, width=12)
        e_wv.grid(row=1, column=1, sticky="w", padx=6, pady=(6, 0))
        e_wv.bind("<FocusOut>", lambda e: self.speichern())
        e_wv.bind("<Return>", lambda e: self.speichern())
        schnell = ttk.Frame(rahmen)
        schnell.grid(row=1, column=2, columnspan=2, sticky="w", pady=(6, 0))
        for text, tage in (("+3 T", 3), ("+1 W", 7), ("+2 W", 14), ("weg", None)):
            ttk.Button(schnell, text=text, width=5, command=lambda t=tage: self.wv_setzen(t)).pack(side="left", padx=1)

        ttk.Label(rahmen, text="Auftragswert (€)").grid(row=2, column=0, sticky="w", pady=(6, 0))
        self.v_wert = tk.StringVar()
        self.e_wert = ttk.Entry(rahmen, textvariable=self.v_wert, width=12)
        self.e_wert.grid(row=2, column=1, sticky="w", padx=6, pady=(6, 0))
        self.e_wert.bind("<FocusOut>", lambda e: self.speichern())
        self.e_wert.bind("<Return>", lambda e: self.speichern())

        ttk.Label(rahmen, text="Passt nicht, weil").grid(row=3, column=0, sticky="w", pady=(6, 0))
        self.v_grund = tk.StringVar()
        self.e_grund = ttk.Entry(rahmen, textvariable=self.v_grund)
        self.e_grund.grid(row=3, column=1, columnspan=2, sticky="we", padx=6, pady=(6, 0))
        self.e_grund.bind("<FocusOut>", lambda e: self.speichern())
        self.e_grund.bind("<Return>", lambda e: self.speichern())
        self.m_grund = ttk.Menubutton(rahmen, text="Grund ▾")
        gm = tk.Menu(self.m_grund, tearoff=False)
        for g in GRUENDE:
            gm.add_command(label=g, command=lambda g=g: self.grund_waehlen(g))
        self.m_grund["menu"] = gm
        self.m_grund.grid(row=3, column=3, sticky="w", pady=(6, 0))

        ttk.Label(rahmen, text="Notizen").grid(row=4, column=0, sticky="nw", pady=(6, 0))
        self.t_notiz = tk.Text(rahmen, height=5, wrap="word", relief="solid", borderwidth=1, font=self.schrift)
        self.t_notiz.grid(row=4, column=1, columnspan=3, sticky="we", padx=6, pady=(6, 0))
        self.t_notiz.bind("<FocusOut>", lambda e: self.speichern())
        rahmen.columnconfigure(2, weight=1)
        self.v_gespeichert = tk.StringVar()
        ttk.Label(rahmen, textvariable=self.v_gespeichert, style="Klein.TLabel").grid(row=5, column=1, sticky="w",
                                                                                     padx=6, pady=(4, 0))
        self.b_loeschen = ttk.Button(rahmen, text="Eigenen Auftrag löschen", command=self.eigenen_loeschen)

        ttk.Label(p, text="Beschreibung, Gründe für die Punkte, Verlauf", style="Klein.TLabel").pack(anchor="w")
        bf = ttk.Frame(p)
        bf.pack(fill="both", expand=True)
        self.t_beschr = tk.Text(bf, wrap="word", relief="flat", bg=FARBE["hell"], padx=8, pady=6, font=self.schrift,
                                height=16)
        sb = ttk.Scrollbar(bf, orient="vertical", command=self.t_beschr.yview)
        self.t_beschr.configure(yscrollcommand=sb.set, state="disabled")
        self.t_beschr.pack(side="left", fill="both", expand=True)
        sb.pack(side="right", fill="y")
        self._details_aktiv(False)

    def _details_aktiv(self, an):
        zustand = "normal" if an else "disabled"
        for w in (self.b_link, self.b_mail, self.b_kopie, self.e_grund, self.e_wert, self.b_gut, self.b_schlecht,
                  self.m_grund):
            w.configure(state=zustand)
        self.c_status.configure(state="readonly" if an else "disabled")
        self.t_notiz.configure(state=zustand)

    # --- Daten ---
    def neu_laden(self):
        self.daten = self.speicher.alle()
        h = self.orte.finde(self.speicher.hole("standort_plz"))
        self.heimat = h[1:3] if h and h[1] is not None else None
        for d in self.daten:
            self._ableiten(d)
        laender = sorted({d["bundesland"] for d in self.daten if d["bundesland"]})
        self.c_land.configure(values=["Alle"] + laender)
        self.kacheln_aktualisieren()
        self.liste_zeigen()
        self.reiter_gewechselt()

    def filter_zuruecksetzen(self):
        self.fach.set("Alle")
        self.land.set("Alle")
        self.umkreis.set("ganz Deutschland")
        self.suche.set("")
        self.filter_geaendert()

    def filter_geaendert(self):
        self.liste_zeigen()
        if self.reiter.index("current") in (2, 3):
            self.reiter_gewechselt()

    def _ableiten(self, d):
        """Hilfswerte für Anzeige, Sortierung und Filter berechnen"""
        heute = date.today()
        if "geo" not in d:
            d["geo"] = self.orte.finde(d.get("ort")) or self.orte.finde(d.get("auftraggeber")) or ()
        g = d["geo"]
        d["plz"] = g[0] if g else ""
        d["bundesland"] = g[4] if g else ""
        d["ortname"] = (g[3] if g and g[3] else re.sub(r"^\d{5}\s*", "", d.get("ort", "")).strip())
        d["km"] = (round(entfernung_km(self.heimat, g[1:3])) if self.heimat and g and g[1] is not None else None)
        f = als_datum(d.get("frist"))
        w = als_datum(d.get("wiedervorlage"))
        d["frist_d"], d["wv_d"] = f, w
        d["frist_sort"] = f.isoformat() if f else "9999"
        d["wv_sort"] = w.isoformat() if w else "9999"
        d["gefunden_sort"] = f"{d.get('gefunden', '')}|{int(d.get('punkte') or 0):04d}"
        d["status_nr"] = STATUS.index(d["status"]) if d["status"] in STATUS else 0
        d["fristbald"] = bool(f and heute <= f <= heute + timedelta(days=7)) and d["status"] not in ERLEDIGT
        d["wvfaellig"] = bool(w and w <= heute) and d["status"] not in ERLEDIGT

    def kacheln_aktualisieren(self):
        z = lambda f: str(sum(1 for d in self.daten if f(d)))  # noqa: E731
        self.kachel_vars["Ungelesen"].set(z(lambda d: not d["gelesen"]))
        self.kachel_vars["Offen"].set(z(lambda d: d["status"] not in ERLEDIGT))
        self.kachel_vars["Frist ≤ 7 Tage"].set(z(lambda d: d["fristbald"]))
        self.kachel_vars["Wiedervorlage fällig"].set(z(lambda d: d["wvfaellig"]))
        for s in ("Angefragt", "Angebot abgegeben"):
            self.kachel_vars[s].set(z(lambda d, s=s: d["status"] == s))
        self.kachel_vars["Laufende Projekte"].set(z(lambda d: d["status"] in PROJEKT))
        # dringende Kacheln rot hervorheben
        for name in ("Frist ≤ 7 Tage", "Wiedervorlage fällig"):
            self.kachel_zahl[name].configure(fg=FARBE["rot"] if self.kachel_vars[name].get() != "0" else FARBE["akzent"])

    def gefiltert(self):
        for d in self.daten:
            if not self.passt_filter(d):
                continue
            yield d

    def passt_filter(self, d, mit_ansicht=True):
        """Fachgebiet, Suche, Bundesland, Umkreis (und Ansicht) prüfen"""
        a, f, q = self.ansicht.get(), self.fach.get(), self.suche.get().strip().lower()
        land, umkreis = self.land.get(), self.umkreis.get()
        if True:
            if f != "Alle" and FACHGEBIETE.get(d.get("fachgebiet"), "") != f:
                return False
            if land != "Alle" and d["bundesland"] != land:
                return False
            if umkreis.endswith("km") and (d["km"] is None or d["km"] > int(umkreis.split()[0])):
                return False
            if q:
                heu = " ".join(str(d.get(k, "")) for k in ("titel", "auftraggeber", "ort", "gewinner", "notiz",
                                                            "beschreibung", "kategorie", "plz")).lower()
                if not all(w in heu for w in q.split()):
                    return False
            if not mit_ansicht:
                return True
            if a == "Laufende Projekte" and d["status"] not in PROJEKT:
                return False
            if a == "Offene" and d["status"] in ERLEDIGT:
                return False
            if a == "Frist in 7 Tagen" and not d["fristbald"]:
                return False
            if a == "Wiedervorlage fällig" and not d["wvfaellig"]:
                return False
            if a == "Ungelesen" and d["gelesen"]:
                return False
            if a in STATUS and d["status"] != a:
                return False
        return True

    def sortiere(self, schl):
        alt, rueck = self.sortierung
        self.sortierung = (schl, not rueck if alt == schl else schl in ("punkte", "gefunden_sort", "top"))
        self.liste_zeigen()

    @staticmethod
    def _sortwert(v):
        if v is None:
            return (2, 0, "")
        if isinstance(v, bool):
            v = int(v)
        if isinstance(v, (int, float)):
            return (0, v, "")
        return (1, 0, str(v or "").lower())

    def _zeile(self, d):
        tags = []
        if not d["gelesen"]:
            tags.append("ungelesen")
        if d["status"] in PROJEKT or d["status"] == "Abgeschlossen":
            tags.append("gewonnen")
        elif d["status"] in ERLEDIGT:
            tags.append("erledigt")
        elif d["fristbald"] or d["wvfaellig"]:
            tags.append("frist")
        werte = ("★" if d.get("top") else "", d.get("punkte", ""), FACHGEBIETE.get(d.get("fachgebiet"), ""),
                 d.get("art", ""), d.get("titel", ""), d.get("auftraggeber", ""), d["plz"], d["ortname"],
                 "" if d["km"] is None else d["km"], de(d["frist_d"]) or d.get("frist", ""), d["status"], de(d["wv_d"]), de(als_datum(d.get("gefunden"))))
        return werte, tags

    def liste_zeigen(self):
        schl, rueck = self.sortierung
        liste = sorted(self.gefiltert(), key=lambda d: self._sortwert(d.get(schl)), reverse=rueck)
        self.baum.delete(*self.baum.get_children())
        for d in liste:
            werte, tags = self._zeile(d)
            self.baum.insert("", "end", iid=d["id"], tags=tags, values=werte)
        if self.aktuell and self.baum.exists(self.aktuell):
            self.baum.selection_set(self.aktuell)
            self.baum.see(self.aktuell)
        self.statuszeile.set(f"{len(liste)} von {len(self.daten)} Einträgen angezeigt   ·   "
                             f"Letzter Abruf: {self.speicher.hole('stand', 'noch nie')}   ·   "
                             f"Daten: {self.speicher.ordner}")

    def eintrag(self, tid):
        return next((d for d in self.daten if d["id"] == tid), None)

    # --- Auswahl und Bearbeitung ---
    def auswahl(self, _e=None):
        sel = self.baum.selection()
        if not sel:
            return
        if self.aktuell and self.aktuell != sel[0]:
            self.speichern(still=True)
        self.aktuell = sel[0]
        d = self.eintrag(self.aktuell)
        if not d:
            return
        self._details_aktiv(True)
        self.d_titel.configure(text=d.get("titel", ""))
        lage = " · ".join(x for x in [d["bundesland"], f"{d['km']} km von dir" if d["km"] is not None else ""] if x)
        zeilen = [
            f"{d.get('auftraggeber', '')}  {d.get('ort', '')}".strip() + (f"   ({lage})" if lage else ""),
            " · ".join(x for x in [FACHGEBIETE.get(d.get("fachgebiet"), ""), d.get("art", ""), d.get("kategorie", ""),
                                   f"{d.get('punkte')} Punkte" if d.get("punkte") not in (None, "") else ""] if x),
            (f"Frist: {de(d['frist_d']) or d.get('frist', '')}  ({tage_text(d['frist_d'])})" if d["frist_d"]
             else f"Frist: {d.get('frist')}" if d.get("frist") else "Frist: keine Angabe"),
        ]
        if d.get("gewinner"):
            zeilen.append("Gewinner: " + d["gewinner"])
        zeilen.append(f"Quelle: {d.get('quelle', '')}   ·   gefunden am {de(als_datum(d.get('gefunden')))}")
        auch = sorted({FACHGEBIETE.get(x.get("fachgebiet"), "") for x in self.daten
                       if x["id"] != d["id"] and x.get("titel") == d.get("titel")} - {""})
        if auch:
            zeilen.append("Auch gefunden unter: " + ", ".join(auch))
        self.d_info.configure(text="\n".join(z for z in zeilen if z))
        e = d.get("entwurf")
        self.b_mail.configure(state="normal" if e else "disabled")
        self.b_kopie.configure(state="normal" if e else "disabled")
        self.b_link.configure(state="normal" if d.get("link") else "disabled")
        self.v_status.set(d["status"])
        self.v_wv.set(de(d["wv_d"]))
        self.v_grund.set(d["grund"])
        self.v_wert.set(d.get("auftragswert", ""))
        self.t_notiz.delete("1.0", "end")
        self.t_notiz.insert("1.0", d["notiz"])
        self.v_gespeichert.set("")
        if d.get("eigen"):
            self.b_loeschen.grid(row=5, column=3, sticky="e", pady=(4, 0))
        else:
            self.b_loeschen.grid_remove()
        text = d.get("beschreibung", "") or "(keine Beschreibung)"
        if d.get("gruende"):
            text += "\n\nGründe für die Punkte:\n• " + "\n• ".join(d["gruende"])
        if d.get("cpv"):
            text += "\n\nCPV: " + ", ".join(d["cpv"])
        if e:
            text += f"\n\nAnfrage-Entwurf an: {e.get('an') or '(Adresse fehlt, bitte selbst eintragen)'}"
        if d.get("verlauf"):
            text += "\n\nVerlauf:\n" + "\n".join(f"{z}  {t}" for z, t in reversed(d["verlauf"]))
        self.t_beschr.configure(state="normal")
        self.t_beschr.delete("1.0", "end")
        self.t_beschr.insert("1.0", text)
        self.t_beschr.configure(state="disabled")
        if not d["gelesen"]:
            self.speicher.bearbeite(d["id"], gelesen=1)
            d["gelesen"] = True
            self.baum.item(d["id"], tags=[t for t in self.baum.item(d["id"], "tags") if t != "ungelesen"])
            self.kacheln_aktualisieren()

    def speichern(self, still=False):
        if not self.aktuell:
            return
        d = self.eintrag(self.aktuell)
        if not d:
            return
        wv_text = self.v_wv.get().strip()
        wv = als_datum(wv_text)
        if wv_text and not wv:
            if not still:
                messagebox.showwarning(APP_NAME, "Wiedervorlage bitte als TT.MM.JJJJ eingeben, z. B. 15.01.2027.")
            return
        wert_text = self.v_wert.get().strip()
        if wert_text and als_euro(wert_text) is None:
            if not still:
                messagebox.showwarning(APP_NAME, "Auftragswert bitte als Zahl eingeben, z. B. 4500 oder 12.000.")
            return
        neu = dict(status=self.v_status.get() or "Neu", notiz=self.t_notiz.get("1.0", "end").rstrip(),
                   grund=self.v_grund.get().strip(), wiedervorlage=wv.isoformat() if wv else "",
                   auftragswert=wert_text)
        alt = dict(status=d["status"], notiz=d["notiz"], grund=d["grund"],
                   wiedervorlage=d["wv_d"].isoformat() if d["wv_d"] else "", auftragswert=d.get("auftragswert", ""))
        if neu == alt:
            return
        self._schreiben(d, neu, alt)
        if neu["status"] == "Passt nicht" and not neu["grund"] and not still:
            self.e_grund.focus_set()

    def _schreiben(self, d, neu, alt):
        """Änderungen speichern, Verlauf ergänzen, Liste/Kacheln/Pipeline aktualisieren"""
        schritte = []
        if neu.get("status", alt.get("status")) != alt.get("status"):
            schritte.append(f"Status: {alt.get('status')} → {neu['status']}")
        if neu.get("wiedervorlage", alt.get("wiedervorlage")) != alt.get("wiedervorlage"):
            schritte.append("Wiedervorlage: " + (de(als_datum(neu["wiedervorlage"])) or "entfernt"))
        if neu.get("auftragswert", alt.get("auftragswert")) != alt.get("auftragswert"):
            schritte.append("Auftragswert: " + (euro(als_euro(neu["auftragswert"])) or "entfernt"))
        if neu.get("grund") and neu.get("grund") != alt.get("grund"):
            schritte.append("Grund: " + neu["grund"])
        self.speicher.bearbeite(d["id"], verlauf_eintrag="; ".join(schritte) or None, **neu)
        if schritte:
            d.setdefault("verlauf", []).append([datetime.now().strftime("%d.%m.%Y %H:%M"), "; ".join(schritte)])
        self.v_gespeichert.set("✓ gespeichert " + datetime.now().strftime("%H:%M"))
        # Eintrag im Speicher und in der Liste direkt aktualisieren (ohne alles neu zu laden)
        d.update(neu)
        self._ableiten(d)
        if self.baum.exists(d["id"]):
            werte, tags = self._zeile(d)
            self.baum.item(d["id"], values=werte, tags=tags)
        self.kacheln_aktualisieren()
        if self.reiter.index("current") == 2:
            self.pipeline_zeigen()

    def status_setzen(self, tid, status, grund=None):
        """Status ändern, z. B. aus Schnell-Sichtung oder Pipeline"""
        d = self.eintrag(tid)
        if not d or d["status"] == status and grund is None:
            return
        if tid == self.aktuell:
            self.speichern(still=True)
        neu = {"status": status}
        if grund is not None:
            neu["grund"] = grund
        alt = {"status": d["status"], "grund": d["grund"]}
        self._schreiben(d, neu, alt)
        if tid == self.aktuell:
            self.v_status.set(d["status"])
            self.v_grund.set(d["grund"])

    def schnell_status(self, status):
        """Status setzen und zum nächsten Eintrag springen (Sichtung wie im Posteingang)"""
        if not self.aktuell:
            return "break"
        tid = self.aktuell
        naechster = self.baum.next(tid) or self.baum.prev(tid)
        self.status_setzen(tid, status)
        if status == "Passt nicht":
            # Grund gleich abfragen, ohne die Hand von der Tastatur zu nehmen
            self.auswahl()
            self.e_grund.focus_set()
            self.e_grund.bind("<Return>", lambda e, n=naechster: self._weiter(n), add=False)
            return "break"
        self._weiter(naechster)
        return "break"

    def _weiter(self, naechster):
        self.speichern(still=True)
        self.e_grund.bind("<Return>", lambda e: self.speichern())
        if naechster and self.baum.exists(naechster):
            self.baum.selection_set(naechster)
            self.baum.focus(naechster)
            self.baum.see(naechster)
            self.baum.focus_set()

    def grund_waehlen(self, g):
        if not self.aktuell:
            return
        alt = self.v_grund.get().strip()
        self.v_grund.set(g if not alt or alt in GRUENDE else f"{alt}; {g}")
        if self.v_status.get() != "Passt nicht":
            self.v_status.set("Passt nicht")
        self.speichern()

    def kontextmenue(self, e):
        zeile = self.baum.identify_row(e.y)
        if not zeile:
            return
        self.baum.selection_set(zeile)
        self.baum.focus(zeile)
        self._status_menue(zeile).tk_popup(e.x_root, e.y_root)

    def _status_menue(self, tid):
        m = tk.Menu(self, tearoff=False)
        d = self.eintrag(tid) or {}
        m.add_command(label="Bekanntmachung öffnen", command=lambda: d.get("link") and oeffnen(d["link"]))
        m.add_separator()
        for st in STATUS:
            m.add_command(label=("✓ " if d.get("status") == st else "    ") + st,
                          command=lambda st=st: self.status_setzen(tid, st))
        return m

    def ansicht_waehlen(self, ansicht):
        self.ansicht.set(ansicht)
        self.reiter.select(1)
        self.liste_zeigen()

    def wv_setzen(self, tage):
        if not self.aktuell:
            return
        self.v_wv.set(de(date.today() + timedelta(days=tage)) if tage else "")
        self.speichern()

    def link_oeffnen(self):
        d = self.eintrag(self.aktuell) if self.aktuell else None
        if d and d.get("link"):
            oeffnen(d["link"])

    def _entwurf(self):
        d = self.eintrag(self.aktuell) if self.aktuell else None
        e = (d or {}).get("entwurf")
        if not e:
            return None
        text = e.get("text", "")
        # eigene Signatur (nur lokal gespeichert) statt der Platzhalter aus dem Repository
        for platzhalter, schl in (("DEIN NAME", "sig_name"), ("DEINE TELEFONNUMMER", "sig_tel")):
            wert = self.speicher.hole(schl)
            if wert:
                text = text.replace(platzhalter, wert)
        return {"an": e.get("an", ""), "betreff": e.get("betreff", ""), "text": text}

    def entwurf_oeffnen(self):
        e = self._entwurf()
        if not e:
            return
        d0 = self.eintrag(self.aktuell)
        if d0 and d0.get("art") == "Zuschlag" and d0.get("gewinner"):
            antwort = messagebox.askyesnocancel(
                APP_NAME, "Werbe-Mails an Firmen ohne vorherige Einwilligung sind unzulässig. Für den Erstkontakt "
                          "mit dem Gewinner-Büro ist ein Brief der sichere Weg.\n\n"
                          "Ja = Büro unter „Büros & Akquise“ öffnen und dort einen Brief erstellen\n"
                          "Nein = trotzdem Mail-Entwurf öffnen (z. B. weil ihr euch schon kennt)")
            if antwort is None:
                return
            if antwort:
                self.zeige_buero(self.speicher.buero_id(d0["gewinner"].split(";")[0]))
                return
        href = (f"mailto:{urllib.parse.quote(e['an'])}?subject={urllib.parse.quote(e['betreff'])}"
                f"&body={urllib.parse.quote(e['text'])}")
        oeffnen(href)
        d = self.eintrag(self.aktuell)
        if d and d["status"] in ("Neu", "Interessant") and messagebox.askyesno(
                APP_NAME, "Entwurf geöffnet. Status auf „Angefragt“ setzen und Wiedervorlage in 1 Woche?\n\n"
                          "(Erst klicken, wenn du die Mail wirklich abgeschickt hast.)"):
            self.v_status.set("Angefragt")
            self.v_wv.set(de(date.today() + timedelta(days=7)))
            self.speichern()

    def entwurf_kopieren(self):
        e = self._entwurf()
        if not e:
            return
        self.clipboard_clear()
        self.clipboard_append(f"An: {e['an']}\nBetreff: {e['betreff']}\n\n{e['text']}")
        self.v_gespeichert.set("✓ Entwurf in die Zwischenablage kopiert")


    # --- Pipeline (Kanban) ---
    def pipeline_zeigen(self):
        if self.reiter.index("current") != 2:
            return
        p = self.pipeline_rahmen
        for w in p.winfo_children():
            w.destroy()
        for i, st in enumerate(PIPELINE):
            p.columnconfigure(i, weight=1, uniform="spalte")
            karten = [d for d in self.daten if d["status"] == st and self.passt_filter(d, mit_ansicht=False)]
            karten.sort(key=lambda d: (d["wv_sort"], d["frist_sort"]))
            summe = sum(als_euro(d.get("auftragswert")) or 0 for d in karten)
            kopf = tk.Frame(p, bg=FARBE["gruen"] if st in PROJEKT or st == "Abgeschlossen" else FARBE["akzent"],
                            padx=8, pady=6)
            kopf.grid(row=0, column=i, sticky="we", padx=4)
            tk.Label(kopf, text=f"{st}  ({len(karten)})", bg=kopf["bg"], fg="white",
                     font=(self.schrift[0], 11, "bold")).pack(anchor="w")
            tk.Label(kopf, text=euro(summe) or " ", bg=kopf["bg"], fg="white").pack(anchor="w")
            aussen, spalte, leinwand = self._scrollbereich(p)
            aussen.grid(row=1, column=i, sticky="nsew", padx=4, pady=(4, 0))
            for d in karten:
                self._karte(spalte, leinwand, d, i)
            if not karten:
                tk.Label(spalte, text="(leer)", bg=FARBE["hell"], fg="#999").pack(pady=10)
        p.rowconfigure(1, weight=1)
        ttk.Label(p, text="Karte anklicken = in der Liste öffnen · ◀ ▶ = Status verschieben · Rechtsklick = Status wählen. "
                          "Neue Treffer kommen in die Pipeline, sobald du sie als „Interessant“ markierst.",
                  style="Klein.TLabel").grid(row=2, column=0, columnspan=len(PIPELINE), sticky="w", pady=(6, 0))

    def _scrollbereich(self, eltern, bg=FARBE["hell"]):
        aussen = tk.Frame(eltern, bg=bg)
        leinwand = tk.Canvas(aussen, bg=bg, highlightthickness=0, width=200, yscrollincrement=20)
        leinwand.rollbar = True  # Mausrad scrollt diesen Bereich (siehe _rad)
        sb = ttk.Scrollbar(aussen, orient="vertical", command=leinwand.yview)
        innen = tk.Frame(leinwand, bg=bg)
        fenster = leinwand.create_window((0, 0), window=innen, anchor="nw")
        innen.bind("<Configure>", lambda e: leinwand.configure(scrollregion=leinwand.bbox("all")))
        leinwand.bind("<Configure>", lambda e: leinwand.itemconfigure(fenster, width=e.width))
        leinwand.configure(yscrollcommand=sb.set)
        leinwand.pack(side="left", fill="both", expand=True)
        sb.pack(side="right", fill="y")
        return aussen, innen, leinwand

    # --- Mausrad und Touchpad: scrollt immer den Bereich unter dem Mauszeiger ---
    def _rad_einrichten(self):
        self._rad_rest = 0
        # Eigene Bindungen der Tk-Klassen abschalten, sonst wird doppelt gescrollt oder
        # eine Auswahlliste ändert beim Darüberscrollen ihren Wert
        for klasse in ("Treeview", "Text", "Canvas", "TCombobox"):
            for ereignis in ("<MouseWheel>", "<Shift-MouseWheel>", "<Button-4>", "<Button-5>",
                             "<Shift-Button-4>", "<Shift-Button-5>"):
                self.unbind_class(klasse, ereignis)
        self.bind_all("<MouseWheel>", self._rad)
        self.bind_all("<Shift-MouseWheel>", lambda e: self._rad(e, quer=True))
        self.bind_all("<Button-4>", self._rad)
        self.bind_all("<Button-5>", self._rad)
        self.bind_all("<Shift-Button-4>", lambda e: self._rad(e, quer=True))
        self.bind_all("<Shift-Button-5>", lambda e: self._rad(e, quer=True))

    @staticmethod
    def _rollbar(w, quer):
        try:
            klasse = w.winfo_class()
            if klasse not in ("Treeview", "Text") and not (klasse == "Canvas" and getattr(w, "rollbar", False)):
                return False
            a, b = w.xview() if quer else w.yview()
            return a > 0 or b < 1
        except (tk.TclError, AttributeError, ValueError):
            return False

    def _rad(self, e, quer=False):
        if e.num in (4, 5):  # Linux
            schritte = -3 if e.num == 4 else 3
        else:
            # Windows: 120 pro Rasterstufe, Touchpads schicken kleinere Werte -> aufsammeln
            self._rad_rest += e.delta if sys.platform != "darwin" else e.delta * 40
            n = int(self._rad_rest / 40)
            self._rad_rest -= n * 40
            schritte = -n
        try:
            w = self.winfo_containing(e.x_root, e.y_root)
        except (KeyError, tk.TclError):
            return None  # z. B. aufgeklappte Auswahlliste: die scrollt selbst
        while w is not None:
            if self._rollbar(w, quer):
                if schritte:
                    (w.xview_scroll if quer else w.yview_scroll)(schritte, "units")
                return "break"
            w = w.master
        return None

    def _karte(self, spalte, leinwand, d, i):
        dringend = d["fristbald"] or d["wvfaellig"]
        karte = tk.Frame(spalte, bg="white", highlightbackground=FARBE["rot"] if dringend else "#d5dbe3",
                         highlightthickness=2 if dringend else 1, padx=8, pady=6, cursor="hand2")
        karte.pack(fill="x", padx=4, pady=4)
        titel = d.get("titel", "")
        w = [tk.Label(karte, text=titel[:110] + ("…" if len(titel) > 110 else ""), bg="white", justify="left",
                      wraplength=220, anchor="w", font=(self.schrift[0], 10, "bold"))]
        zeilen = [d.get("auftraggeber", "")[:60], FACHGEBIETE.get(d.get("fachgebiet"), "")]
        if d["frist_d"]:
            zeilen.append(f"Frist {de(d['frist_d'])} ({tage_text(d['frist_d'])})")
        if d["wv_d"]:
            zeilen.append(f"Wiedervorlage {de(d['wv_d'])}")
        if als_euro(d.get("auftragswert")):
            zeilen.append(euro(als_euro(d["auftragswert"])))
        w.append(tk.Label(karte, text="\n".join(z for z in zeilen if z), bg="white", fg=FARBE["rot"] if dringend else "#555",
                          justify="left", anchor="w", wraplength=220))
        for x in w:
            x.pack(fill="x")
        karte.bind("<Configure>", lambda e: [x.configure(wraplength=max(120, e.width - 24)) for x in w], add="+")
        leiste = tk.Frame(karte, bg="white")
        leiste.pack(fill="x", pady=(4, 0))
        if i > 0:
            ttk.Button(leiste, text="◀", width=3,
                       command=lambda: self.status_setzen(d["id"], PIPELINE[i - 1])).pack(side="left")
        if i < len(PIPELINE) - 1:
            ttk.Button(leiste, text="▶", width=3,
                       command=lambda: self.status_setzen(d["id"], PIPELINE[i + 1])).pack(side="right")
        for x in [karte] + w:
            x.bind("<Button-1>", lambda e: self.zeige_in_liste(d["id"]))
            x.bind("<Button-3>", lambda e: self._status_menue(d["id"]).tk_popup(e.x_root, e.y_root))

    def zeige_in_liste(self, tid):
        self.ansicht.set("Alle")
        self.suche.set("")
        self.reiter.select(1)
        self.aktuell = tid
        self.liste_zeigen()
        self.auswahl()
        self.baum.focus_set()

    def reiter_gewechselt(self):
        i = self.reiter.index("current")
        if i == 0:
            self.heute_zeigen()
        elif i == 2:
            self.pipeline_zeigen()
        elif i == 3:
            self.bueros_zeigen()

    # --- Heute (Startseite) ---
    def heute_zeigen(self):
        p = self.heute_innen
        for w in p.winfo_children():
            w.destroy()
        heute = date.today()
        wochentag = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"][heute.weekday()]
        ttk.Label(p, text=f"Guten Tag! Heute ist {wochentag}, {de(heute)}.",
                  font=(self.schrift[0], 16, "bold")).grid(row=0, column=0, columnspan=2, sticky="w")
        offen = [d for d in self.daten if d["status"] not in ERLEDIGT]
        bueros = getattr(self, "buero_daten", None) or self._bueros_laden()
        warten = [d for d in offen if d["status"] in ("Angefragt", "Angebot abgegeben") and self._tage_seit(d) >= 14
                  and not d["wv_d"]]
        bereiche = [
            ("Wiedervorlagen fällig", [d for d in offen if d["wvfaellig"]], "auftrag"),
            ("Fristen in den nächsten 7 Tagen", sorted([d for d in offen if d["fristbald"]], key=lambda d: d["frist_sort"]),
             "auftrag"),
            ("Laufende Projekte", [d for d in self.daten if d["status"] in PROJEKT], "auftrag"),
            ("Nachfassen? (Anfrage/Angebot seit 14+ Tagen ohne Wiedervorlage)", warten, "auftrag"),
            ("Büros: Wiedervorlage fällig",
             [b for b in bueros if b["wv_d"] and b["wv_d"] <= heute and b["status"] != "Kein Interesse / Sperre"], "buero"),
            ("Neue Treffer, noch nicht angesehen", [d for d in self.daten if not d["gelesen"]][:15], "auftrag"),
        ]
        for n, (titel, liste, art) in enumerate(bereiche):
            r, c = 1 + n // 2, n % 2
            box = ttk.LabelFrame(p, text=f"{titel}  ({len(liste)})", padding=8)
            box.grid(row=r, column=c, sticky="nsew", padx=6, pady=6)
            if not liste:
                ttk.Label(box, text="Nichts zu tun.", style="Klein.TLabel").pack(anchor="w")
            for d in liste[:8]:
                if art == "auftrag":
                    zusatz = (f"Frist {de(d['frist_d'])}" if titel.startswith("Fristen") and d["frist_d"]
                              else f"WV {de(d['wv_d'])}" if d["wv_d"] else d["status"])
                    text = f"• {d.get('titel', '')[:70]}  –  {d.get('auftraggeber', '')[:30]}  ({zusatz})"
                    ziel = (lambda tid=d["id"]: self.zeige_in_liste(tid))
                else:
                    text = f"• {d['name'][:60]}  –  {d['status']}  (WV {de(d['wv_d'])})"
                    ziel = (lambda bid=d["id"]: self.zeige_buero(bid))
                lab = ttk.Label(box, text=text, style="Link.TLabel", cursor="hand2", anchor="w")
                lab.pack(anchor="w", fill="x")
                lab.bind("<Button-1>", lambda e, z=ziel: z())
            if len(liste) > 8:
                ttk.Label(box, text=f"… und {len(liste) - 8} weitere", style="Klein.TLabel").pack(anchor="w")
        # Zahlen
        monat = heute.strftime("%Y-%m")
        gewonnen = [d for d in self.daten if d["status"] in PROJEKT or d["status"] == "Abgeschlossen"]
        entschieden = gewonnen + [d for d in self.daten if d["status"] == "Verloren"]
        pipeline_wert = sum(als_euro(d.get("auftragswert")) or 0 for d in self.daten
                            if d["status"] in ("Interessant", "Angefragt", "Angebot abgegeben"))
        projekt_wert = sum(als_euro(d.get("auftragswert")) or 0 for d in gewonnen)
        zahlen = [
            ("Neue Treffer diesen Monat", str(sum(1 for d in self.daten if str(d.get("gefunden", "")).startswith(monat)))),
            ("Anfragen / Angebote offen", str(sum(1 for d in self.daten if d["status"] in ("Angefragt", "Angebot abgegeben")))),
            ("Erfolgsquote", f"{round(100 * len(gewonnen) / len(entschieden))} %" if entschieden else "–"),
            ("Wert in der Pipeline", euro(pipeline_wert) or "–"),
            ("Wert gewonnene Aufträge", euro(projekt_wert) or "–"),
            ("Büros angeschrieben", str(sum(1 for b in bueros if b["status"] not in ("Neu", "Brief geplant")))),
        ]
        leiste = ttk.Frame(p)
        leiste.grid(row=5, column=0, columnspan=2, sticky="w", pady=(10, 0))
        for name, wert in zahlen:
            f = tk.Frame(leiste, bg=FARBE["hell"], padx=14, pady=6)
            f.pack(side="left", padx=(0, 8))
            tk.Label(f, text=wert, bg=FARBE["hell"], fg=FARBE["akzent"], font=(self.schrift[0], 15, "bold")).pack(anchor="w")
            tk.Label(f, text=name, bg=FARBE["hell"], fg="#555").pack(anchor="w")
        p.columnconfigure(0, weight=1, uniform="h")
        p.columnconfigure(1, weight=1, uniform="h")

    @staticmethod
    def _tage_seit(d):
        """Tage seit der letzten Statusänderung"""
        for zeit, text in reversed(d.get("verlauf") or []):
            if text.startswith("Status"):
                try:
                    return (datetime.now() - datetime.strptime(zeit, "%d.%m.%Y %H:%M")).days
                except ValueError:
                    break
        return 0

    # --- Büros & Akquise ---
    def _bueros_bauen(self, teil):
        links = ttk.Frame(teil)
        teil.add(links, weight=3)
        kopf = ttk.Frame(links)
        kopf.pack(fill="x", pady=(4, 6))
        ttk.Button(kopf, text="+ Büro anlegen", command=self.buero_neu).pack(side="left")
        ttk.Button(kopf, text="Liste importieren (CSV) …", command=self.bueros_import).pack(side="left", padx=6)
        ttk.Button(kopf, text="Briefvorlagen …", command=self.brief_vorlagen).pack(side="left")
        ttk.Button(kopf, text="Briefe für die Liste …", command=self.briefe_liste).pack(side="left", padx=6)
        ttk.Label(kopf, text="  Status").pack(side="left")
        self.b_filter = tk.StringVar(value="Alle")
        cb = ttk.Combobox(kopf, textvariable=self.b_filter, values=["Alle"] + BUERO_STATUS, state="readonly", width=18)
        cb.pack(side="left", padx=4)
        cb.bind("<<ComboboxSelected>>", lambda e: self.bueros_zeigen())
        ttk.Label(links, text="Erstkontakt nur per Brief: E-Mail-Werbung ohne Einwilligung ist unzulässig. "
                              "Per Mail erst, wenn das Büro geantwortet hat. Filter oben gelten auch hier.",
                  style="Klein.TLabel").pack(anchor="w", pady=(0, 4))
        spalten = [("name", "Büro", 250), ("plz", "PLZ", 55), ("ort", "Ort", 110), ("km", "km", 45),
                   ("leistung", "Leistung", 140), ("anzahl", "Zuschläge", 70), ("status", "Status", 130),
                   ("angeschrieben", "Angeschrieben", 95), ("wv", "Wiedervorl.", 85)]
        self.b_baum = ttk.Treeview(links, columns=[x[0] for x in spalten], show="headings", selectmode="browse")
        self.b_sort = ("anzahl", True)
        for k, t, b in spalten:
            self.b_baum.heading(k, text=t, command=lambda k=k: self._buero_sortiere(k))
            self.b_baum.column(k, width=b, stretch=k in ("name", "leistung"), anchor="center" if k in ("km", "anzahl") else "w")
        sb = ttk.Scrollbar(links, orient="vertical", command=self.b_baum.yview)
        self.b_baum.configure(yscrollcommand=sb.set)
        self.b_baum.pack(side="left", fill="both", expand=True)
        sb.pack(side="right", fill="y")
        self.b_baum.tag_configure("faellig", foreground=FARBE["rot"])
        self.b_baum.tag_configure("aus", foreground=FARBE["grau"])
        self.b_baum.tag_configure("gut", foreground=FARBE["gruen"])
        self.b_baum.bind("<<TreeviewSelect>>", lambda e: self.buero_auswahl())

        r_aussen, r, _ = self._scrollbereich(teil, bg=self.grund)
        r.configure(padx=12)
        teil.add(r_aussen, weight=2)
        self.b_titel = ttk.Label(r, text="Links ein Büro wählen", font=(self.schrift[0], 14, "bold"), wraplength=460)
        self.b_titel.pack(anchor="w")
        form = ttk.Frame(r)
        form.pack(fill="x", pady=6)
        self.b_vars = {}
        for i, (k, t) in enumerate([("name", "Name"), ("strasse", "Straße"), ("ort", "PLZ und Ort"),
                                    ("leistung", "Passende Leistung"), ("bezug", "Bezug für den Brief"),
                                    ("telefon", "Telefon"), ("web", "Website"), ("mail", "E-Mail"),
                                    ("ansprechpartner", "Ansprechpartner")]):
            ttk.Label(form, text=t).grid(row=i, column=0, sticky="w", pady=2)
            v = tk.StringVar()
            e = ttk.Entry(form, textvariable=v)
            e.grid(row=i, column=1, columnspan=3, sticky="we", padx=6, pady=2)
            e.bind("<FocusOut>", lambda ev: self.buero_speichern())
            self.b_vars[k] = v
        R = 9
        ttk.Label(form, text="Status").grid(row=R, column=0, sticky="w", pady=2)
        self.b_vars["status"] = tk.StringVar()
        cs = ttk.Combobox(form, textvariable=self.b_vars["status"], values=BUERO_STATUS, state="readonly", width=20)
        cs.grid(row=R, column=1, sticky="w", padx=6)
        cs.bind("<<ComboboxSelected>>", lambda e: self.buero_speichern())
        ttk.Label(form, text="Wiedervorlage").grid(row=R, column=2, sticky="w", padx=(10, 0))
        self.b_vars["wiedervorlage"] = tk.StringVar()
        ew = ttk.Entry(form, textvariable=self.b_vars["wiedervorlage"], width=12)
        ew.grid(row=R, column=3, sticky="w", padx=6)
        ew.bind("<FocusOut>", lambda e: self.buero_speichern())
        ttk.Label(form, text="Notizen").grid(row=R + 1, column=0, sticky="nw", pady=(4, 0))
        self.b_notiz = tk.Text(form, height=4, wrap="word", relief="solid", borderwidth=1, font=self.schrift)
        self.b_notiz.grid(row=R + 1, column=1, columnspan=3, sticky="we", padx=6, pady=(4, 0))
        self.b_notiz.bind("<FocusOut>", lambda e: self.buero_speichern())
        form.columnconfigure(1, weight=1)
        k = ttk.Frame(r)
        k.pack(fill="x", pady=4)
        mb = ttk.Menubutton(k, text="✉ Brief erstellen ▾", style="Akzent.TButton")
        bm = tk.Menu(mb, tearoff=False)
        for l in LEISTUNGEN:
            bm.add_command(label=f"Brief {l}", command=lambda l=l: self.brief_einzeln(l))
        mb["menu"] = bm
        mb.pack(side="left")
        ttk.Button(k, text="Antwort-Mail", command=self.buero_mail).pack(side="left", padx=4)
        ttk.Button(k, text="Website", command=lambda: self._buero_web(False)).pack(side="left")
        ttk.Button(k, text="Im Web suchen", command=lambda: self._buero_web(True)).pack(side="left", padx=4)
        ttk.Button(k, text="Löschen", command=self.buero_entfernen).pack(side="right")
        ttk.Label(r, text="Woher bekannt und Verlauf", style="Klein.TLabel").pack(anchor="w", pady=(6, 0))
        self.b_info = tk.Text(r, wrap="word", relief="flat", bg=FARBE["hell"], padx=8, pady=6, font=self.schrift, height=10)
        self.b_info.pack(fill="both", expand=True)
        self.b_info.configure(state="disabled")
        self.b_aktuell = None

    def _bueros_laden(self):
        self.buero_daten = self.speicher.bueros()
        for b in self.buero_daten:
            g = self.orte.finde(b.get("ort")) if b.get("ort") else None
            b["plz"] = g[0] if g else ""
            b["bundesland"] = g[4] if g else ""
            b["ortname"] = g[3] if g and g[3] else re.sub(r"^\d{5}\s*", "", b.get("ort", ""))
            b["km"] = round(entfernung_km(self.heimat, g[1:3])) if self.heimat and g and g[1] is not None else None
            b["wv_d"] = als_datum(b.get("wiedervorlage"))
            b["anzahl"] = len(b["herkunft"])
            b["fach"] = ", ".join(sorted({FACHGEBIETE.get(h.get("fachgebiet"), "") for h in b["herkunft"]} - {""}))
            b["leistung_alle"] = ", ".join(x for x in [b.get("leistung") or "", b["fach"]] if x)
        return self.buero_daten

    def bueros_zeigen(self):
        self._bueros_laden()
        f, q = self.b_filter.get(), self.suche.get().strip().lower()
        land, umkreis = self.land.get(), self.umkreis.get()
        liste = []
        for b in self.buero_daten:
            if f != "Alle" and b["status"] != f:
                continue
            if land != "Alle" and b["bundesland"] != land:
                continue
            if umkreis.endswith("km") and (b["km"] is None or b["km"] > int(umkreis.split()[0])):
                continue
            if q and not all(w in " ".join(str(b.get(k, "")) for k in ("name", "ort", "notiz", "leistung_alle", "plz")).lower()
                             for w in q.split()):
                continue
            liste.append(b)
        k, rueck = self.b_sort
        liste.sort(key=lambda b: self._sortwert(b.get(k)), reverse=rueck)
        self.b_baum.delete(*self.b_baum.get_children())
        heute = date.today()
        for b in liste:
            tag = ("aus" if b["status"] == "Kein Interesse / Sperre" else "faellig" if b["wv_d"] and b["wv_d"] <= heute
                   else "gut" if b["status"] in BUERO_AKTIV else "")
            self.b_baum.insert("", "end", iid=b["id"], tags=[tag] if tag else [], values=(
                b["name"], b["plz"], b["ortname"], "" if b["km"] is None else b["km"], b["leistung_alle"],
                b["anzahl"] or "", b["status"], de(als_datum(b.get("angeschrieben"))), de(b["wv_d"])))
        if self.b_aktuell and self.b_baum.exists(self.b_aktuell):
            self.b_baum.selection_set(self.b_aktuell)
            self.b_baum.see(self.b_aktuell)
        self.statuszeile.set(f"{len(liste)} von {len(self.buero_daten)} Büros angezeigt")

    def _buero_sortiere(self, k):
        alt, rueck = self.b_sort
        self.b_sort = (k, not rueck if alt == k else k == "anzahl")
        self.bueros_zeigen()

    def _buero(self, bid=None):
        bid = bid or self.b_aktuell
        return next((b for b in getattr(self, "buero_daten", []) if b["id"] == bid), None)

    def buero_auswahl(self):
        sel = self.b_baum.selection()
        if not sel:
            return
        if self.b_aktuell and self.b_aktuell != sel[0]:
            self.buero_speichern()
        self.b_aktuell = sel[0]
        b = self._buero()
        if not b:
            return
        self.b_titel.configure(text=b["name"])
        for k, v in self.b_vars.items():
            v.set(de(b["wv_d"]) if k == "wiedervorlage" else b.get(k, "") or "")
        self.b_notiz.delete("1.0", "end")
        self.b_notiz.insert("1.0", b.get("notiz", ""))
        text = ""
        if b["herkunft"]:
            text += "Bekannt aus Zuschlägen:\n" + "\n".join(
                f"• {h.get('titel', '')} ({h.get('auftraggeber', '')}, {FACHGEBIETE.get(h.get('fachgebiet'), '')})"
                for h in b["herkunft"])
        if b.get("angeschrieben"):
            text += f"\n\nZuletzt angeschrieben am {de(als_datum(b['angeschrieben']))}"
        if b.get("quelle"):
            text += f"\n\nQuelle der Adresse: {b['quelle']} {b.get('quelle_url', '')}"
        if b["verlauf"]:
            text += "\n\nVerlauf:\n" + "\n".join(f"{z}  {t}" for z, t in reversed(b["verlauf"]))
        self.b_info.configure(state="normal")
        self.b_info.delete("1.0", "end")
        self.b_info.insert("1.0", text.strip() or "Selbst angelegt.")
        self.b_info.configure(state="disabled")

    def buero_speichern(self):
        b = self._buero()
        if not b:
            return
        neu = {k: v.get().strip() for k, v in self.b_vars.items()}
        wv = als_datum(neu["wiedervorlage"])
        neu["wiedervorlage"] = wv.isoformat() if wv else ""
        neu["notiz"] = self.b_notiz.get("1.0", "end").rstrip()
        alt = {k: b.get(k, "") or "" for k in neu}
        if neu == alt:
            return
        schritt = f"Status: {alt['status']} → {neu['status']}" if neu["status"] != alt["status"] else None
        if neu["status"] in ("Brief geschickt", "2. Brief geschickt") and neu["status"] != alt["status"]:
            neu["angeschrieben"] = date.today().isoformat()
        self.speicher.buero_aendern(b["id"], verlauf_eintrag=schritt, **neu)
        self.bueros_zeigen()

    def zeige_buero(self, bid):
        self.b_filter.set("Alle")
        self.suche.set("")
        self.reiter.select(3)
        self.b_aktuell = bid
        self.bueros_zeigen()
        self.buero_auswahl()

    def buero_neu(self):
        dlg = tk.Toplevel(self)
        dlg.title("Büro anlegen")
        dlg.transient(self)
        dlg.grab_set()
        r = ttk.Frame(dlg, padding=14)
        r.pack(fill="both", expand=True)
        vs = {}
        for i, (k, t) in enumerate([("name", "Name *"), ("strasse", "Straße"), ("ort", "PLZ und Ort"),
                                    ("leistung", "Passende Leistung"), ("telefon", "Telefon"), ("web", "Website"),
                                    ("mail", "E-Mail"), ("ansprechpartner", "Ansprechpartner")]):
            ttk.Label(r, text=t).grid(row=i, column=0, sticky="w", pady=3)
            vs[k] = tk.StringVar()
            ttk.Entry(r, textvariable=vs[k], width=45).grid(row=i, column=1, pady=3)

        def ok():
            name = vs["name"].get().strip()
            if not name:
                return
            self.speicher.buero_merken(name, vs["mail"].get().strip(), vs["ort"].get().strip())
            bid = self.speicher.buero_id(name)
            self.speicher.buero_aendern(bid, **{k: v.get().strip() for k, v in vs.items() if k not in ("name",)})
            dlg.destroy()
            self.zeige_buero(bid)

        ttk.Button(r, text="Anlegen", style="Akzent.TButton", command=ok).grid(row=9, column=1, sticky="e", pady=(10, 0))

    def buero_entfernen(self):
        b = self._buero()
        if b and messagebox.askyesno(APP_NAME, f"„{b['name']}“ wirklich löschen?"):
            self.speicher.buero_loeschen(b["id"])
            self.b_aktuell = None
            self.bueros_zeigen()

    def _buero_web(self, suchen):
        b = self._buero()
        if not b:
            return
        if not suchen and b.get("web"):
            w = b["web"]
            oeffnen(w if w.startswith("http") else "https://" + w)
        else:
            oeffnen("https://www.google.com/search?q=" + urllib.parse.quote(f"{b['name']} {b.get('ortname', '')} Kontakt"))

    def buero_aus_treffern(self, liste):
        """Gewinner aus Zuschlägen als Büros merken (Kandidaten für Sub-Aufträge)"""
        for t in liste:
            if t.get("art") != "Zuschlag" or not t.get("gewinner"):
                continue
            mail = t.get("mailGewinner") or ((t.get("entwurf") or {}).get("an") or "")
            for name in [n.strip() for n in t["gewinner"].split(";") if n.strip()]:
                neu = self.speicher.buero_merken(name, mail if ";" not in t["gewinner"] else "", "",
                                           {"id": t["id"], "titel": t.get("titel", ""), "fachgebiet": t.get("fachgebiet"),
                                            "auftraggeber": t.get("auftraggeber", "")})
                if neu:
                    self.speicher.buero_aendern(self.speicher.buero_id(name), **{
                        "leistung": {"bim": "BIM", "heizlast": "Heizlast", "entwaesserung": "Entwässerung"}.get(
                            t.get("fachgebiet"), ""),
                        "quelle": f"Zuschlagsbekanntmachung {t.get('quelle', '')}".strip(),
                        "quelle_url": t.get("link", "")})

    def bueros_import(self):
        pfad = filedialog.askopenfilename(filetypes=[("CSV-Datei", "*.csv"), ("Alle Dateien", "*.*")])
        if not pfad:
            return
        roh = open(pfad, "rb").read()
        try:
            text = roh.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = roh.decode("cp1252")
        trenner = ";" if text.count(";") >= text.count(",") else ","
        zeilen = list(csv.DictReader(io.StringIO(text), delimiter=trenner))
        if not zeilen:
            messagebox.showinfo(APP_NAME, "Keine Zeilen gefunden.")
            return
        def spalte(z, *namen):
            for k, v in z.items():
                if k and any(n in k.lower() for n in namen):
                    return (v or "").strip()
            return ""
        neu = 0
        for z in zeilen:
            name = spalte(z, "name", "firma", "büro", "buero", "unternehmen")
            if not name:
                continue
            ort = " ".join(x for x in [spalte(z, "plz", "postleitzahl"), z.get("ort") or spalte(z, "stadt", "ort")] if x)
            if self.speicher.buero_merken(name, spalte(z, "mail"), ort):
                neu += 1
            bid = self.speicher.buero_id(name)
            notiz = spalte(z, "notiz", "bemerkung")
            if spalte(z, "adresse_geprueft", "geprüft").lower() == "nein":
                notiz = "Adresse vor dem Brief im Impressum prüfen. " + notiz
            vorhanden = next((b for b in self.speicher.bueros() if b["id"] == bid), {})
            extra = {k: v for k, v in (("telefon", spalte(z, "telefon", "tel")), ("web", spalte(z, "website", "web", "internet")),
                                       ("ansprechpartner", spalte(z, "ansprech", "kontakt")),
                                       ("strasse", spalte(z, "strasse", "straße", "adresse")),
                                       ("leistung", spalte(z, "leistung")), ("quelle", z.get("quelle", "")),
                                       ("quelle_url", spalte(z, "quelle_url")),
                                       ("notiz", notiz if not vorhanden.get("notiz") else "")) if v}
            self.speicher.buero_aendern(bid, **extra)
        messagebox.showinfo(APP_NAME, f"{neu} neue Büros übernommen ({len(zeilen)} Zeilen gelesen).\n\n"
                                      "Erkannte Spalten: Name/Firma, Straße, PLZ, Ort, Leistung, Telefon, Website, E-Mail, "
                                      "Quelle, Notiz.")
        self.bueros_zeigen()

    def _vorlagen(self):
        try:
            eigene = json.loads(self.speicher.hole("brief_vorlagen") or "{}")
        except ValueError:
            eigene = {}
        return {l: {**BRIEF_VORLAGEN[l], **eigene.get(l, {})} for l in LEISTUNGEN}

    def brief_vorlagen(self):
        v = self._vorlagen()
        dlg = tk.Toplevel(self)
        dlg.title("Briefvorlagen")
        dlg.transient(self)
        dlg.grab_set()
        r = ttk.Frame(dlg, padding=14)
        r.pack(fill="both", expand=True)
        ttk.Label(r, text="Platzhalter: {bezug} (Satz zum Anlass, aus dem Feld „Bezug“ des Büros), {mail}, {telefon}, "
                          "{name}, {web}, {firma}, {ort}. In [eckigen Klammern] stehen Stellen, die du einmal "
                          "selbst ausfüllen solltest. Der Austragen-Satz wird automatisch unten angefügt.",
                  style="Klein.TLabel", wraplength=700).pack(anchor="w")
        nb = ttk.Notebook(r)
        nb.pack(fill="both", expand=True, pady=8)
        felder = {}
        for l in LEISTUNGEN:
            f = ttk.Frame(nb, padding=8)
            nb.add(f, text=l)
            ttk.Label(f, text="Betreff").pack(anchor="w")
            bv = tk.StringVar(value=v[l]["betreff"])
            ttk.Entry(f, textvariable=bv, width=90).pack(fill="x")
            ttk.Label(f, text="Text").pack(anchor="w", pady=(8, 0))
            t = tk.Text(f, height=18, width=90, wrap="word", relief="solid", borderwidth=1, font=self.schrift)
            t.pack(fill="both", expand=True)
            t.insert("1.0", v[l]["text"])
            felder[l] = (bv, t)

        def ok():
            self.speicher.setze("brief_vorlagen", json.dumps(
                {l: {"betreff": bv.get(), "text": t.get("1.0", "end").rstrip()} for l, (bv, t) in felder.items()},
                ensure_ascii=False))
            dlg.destroy()

        def standard():
            l = LEISTUNGEN[nb.index("current")]
            bv, t = felder[l]
            bv.set(BRIEF_VORLAGEN[l]["betreff"])
            t.delete("1.0", "end")
            t.insert("1.0", BRIEF_VORLAGEN[l]["text"])

        k = ttk.Frame(r)
        k.pack(fill="x")
        ttk.Button(k, text="Speichern", style="Akzent.TButton", command=ok).pack(side="right")
        ttk.Button(k, text="Diesen Reiter auf Standard zurücksetzen", command=standard).pack(side="left")

    def _absender(self):
        h = self.speicher.hole
        return {"name": h("sig_name") or "[Dein Name]", "firma": h("sig_firma"), "strasse": h("sig_strasse"),
                "ort": h("sig_ort"), "telefon": h("sig_tel") or "[Telefon]", "mail": h("sig_mail") or "[E-Mail]",
                "web": h("sig_web")}

    def _leistung_fuer(self, b):
        """Passende Briefvorlage für ein Büro: Feld Leistung, sonst Fachgebiet aus Zuschlägen, sonst Filter oben"""
        text = f"{b.get('leistung', '')} {b.get('fach', '')} {self.fach.get()}".lower()
        for l, w in (("Entwässerung", "entw"), ("Heizlast", "heiz"), ("BIM", "bim")):
            if w in text:
                return l
        return None

    def _brief(self, b, leistung):
        """Ein Brief als RTF-Abschnitt (öffnet in Word/LibreOffice/WordPad)"""
        a = self._absender()
        v = self._vorlagen()[leistung]
        bezug = (b.get("bezug") or "").strip()
        if bezug.startswith("Sie haben den Zuschlag für"):  # alter Anlass-Satz: Projekt nicht mehr ansprechen
            bezug = ""
        if bezug and not bezug.endswith((".", "!")):
            bezug += "."
        werte = {**a, "bezug": (bezug + "\n\n" if bezug else ""), "firma": b["name"], "ort": b.get("ortname", "")}
        fuell = lambda x: re.sub(r"\{(\w+)\}", lambda m: str(werte.get(m.group(1), m.group(0))), x)  # noqa: E731
        absender_zeile = " · ".join(x for x in [a["firma"] or a["name"], a["strasse"], a["ort"]] if x)
        gruss = "\n".join(x for x in ["Mit freundlichen Grüßen", "", "", a["name"], a["firma"],
                                      " · ".join(y for y in [a["strasse"], a["ort"]] if y),
                                      " · ".join(y for y in [a["telefon"], a["mail"], a["web"]] if y)] if x is not None)
        datenschutz = ""
        if b.get("quelle"):
            datenschutz = (f"Ihre Geschäftsadresse habe ich aus öffentlichen Quellen ({b['quelle']}). "
                           "Ich nutze sie nur, um Ihnen dieses Angebot zu schicken.")
        r = lambda t: rtf_text(t)  # noqa: E731
        teile = [
            r"\par\par\par\fs16 " + r(absender_zeile) + r"\fs22\par\par ",
            r(b["name"]) + r"\par " + r("Geschäftsleitung") + r"\par " + r(b.get("strasse", "")) + r"\par "
            + r(b.get("ort", "")) + r"\par\par\par ",
            r"\qr " + r(f"{a['ort'].split(' ', 1)[-1] if a['ort'] else ''}{', ' if a['ort'] else ''}{de(date.today())}")
            + r"\par\ql\par ",
            r"\b " + r(fuell(v["betreff"])) + r"\b0\par\par ",
            r(fuell(v["text"])) + r"\par\par ",
            r(gruss) + r"\par\par ",
            r"\fs16\i " + r(AUSTRAGEN) + (r"\par " + r(datenschutz) if datenschutz else "") + r"\i0\fs22 ",
        ]
        return "".join(teile)

    def _briefe_speichern(self, liste):
        """liste = [(büro, leistung)] -> eine RTF-Datei, jeder Brief auf eigener Seite"""
        name = "brief" if len(liste) == 1 else f"briefe-{len(liste)}"
        vorschlag = re.sub(r"[^\w\-]+", "_", liste[0][0]["name"])[:40] if len(liste) == 1 else date.today().isoformat()
        ordner = self.speicher.ordner / "Briefe"
        ordner.mkdir(exist_ok=True)
        pfad = filedialog.asksaveasfilename(initialdir=str(ordner), initialfile=f"{name}-{vorschlag}.rtf",
                                            defaultextension=".rtf", filetypes=[("Word/RTF", "*.rtf")])
        if not pfad:
            return False
        kopf = (r"{\rtf1\ansi\ansicpg1252\deff0{\fonttbl{\f0 Arial;}}\paperw11906\paperh16838"
                r"\margl1700\margr1300\margt1300\margb1100\f0\fs22 ")
        inhalt = r"\page ".join(self._brief(b, l) for b, l in liste)
        with open(pfad, "w", encoding="ascii") as f:
            f.write(kopf + inhalt + "}")
        oeffnen(pfad)
        return True

    def brief_einzeln(self, leistung):
        b = self._buero()
        if not b:
            return
        self.buero_speichern()
        b = self._buero() or b
        if b["status"] == "Kein Interesse / Sperre":
            messagebox.showwarning(APP_NAME, "Dieses Büro möchte keine Post mehr (Sperre).")
            return
        if not b.get("strasse") or not b.get("ort"):
            messagebox.showwarning(APP_NAME, "Für einen Brief fehlen Straße oder PLZ/Ort. Bitte zuerst eintragen "
                                             "(z. B. aus dem Impressum der Website).")
            return
        if not self._briefe_speichern([(b, leistung)]):
            return
        if messagebox.askyesno(APP_NAME, "Brief erstellt und geöffnet. Prüfen, drucken, verschicken.\n\n"
                                         "Status auf „Brief geschickt“ setzen und Wiedervorlage in 4 Wochen?"):
            self._brief_vermerken(b, leistung)
            self.bueros_zeigen()
            self.buero_auswahl()

    def _brief_vermerken(self, b, leistung):
        status = "2. Brief geschickt" if b["status"] in ("Brief geschickt", "2. Brief geschickt") else "Brief geschickt"
        self.speicher.buero_aendern(b["id"], verlauf_eintrag=f"{status} ({leistung})", status=status,
                                    angeschrieben=date.today().isoformat(),
                                    wiedervorlage=(date.today() + timedelta(days=28)).isoformat())

    def briefe_liste(self):
        """Serienbrief für alle angezeigten Büros mit Status Neu oder Brief geplant"""
        self.bueros_zeigen()
        sichtbar = [self._buero(i) for i in self.b_baum.get_children()]
        kandidaten = [b for b in sichtbar if b and b["status"] in ("Neu", "Brief geplant")]
        ohne_adresse = [b for b in kandidaten if not b.get("strasse") or not b.get("ort")]
        ohne_leistung = [b for b in kandidaten if b not in ohne_adresse and not self._leistung_fuer(b)]
        liste = [(b, self._leistung_fuer(b)) for b in kandidaten if b not in ohne_adresse and b not in ohne_leistung]
        if not liste:
            messagebox.showinfo(APP_NAME, "Keine passenden Büros in der aktuellen Liste. Es werden nur Büros mit "
                                          "Status „Neu“ oder „Brief geplant“, mit Adresse und mit erkennbarer "
                                          "Leistung genommen. Tipp: oben nach Region filtern.")
            return
        hinweis = ""
        if ohne_adresse:
            hinweis += f"\n{len(ohne_adresse)} ohne vollständige Adresse werden übersprungen."
        if ohne_leistung:
            hinweis += f"\n{len(ohne_leistung)} ohne erkennbare Leistung werden übersprungen (Feld „Passende Leistung“)."
        if not messagebox.askyesno(APP_NAME, f"{len(liste)} Briefe in einer Datei erstellen (je Brief eine Seite)?"
                                             f"{hinweis}"):
            return
        if not self._briefe_speichern(liste):
            return
        if messagebox.askyesno(APP_NAME, f"{len(liste)} Briefe erstellt.\n\nAlle auf „Brief geschickt“ setzen "
                                         "(Wiedervorlage in 4 Wochen)? Erst bestätigen, wenn du sie wirklich verschickst."):
            for b, l in liste:
                self._brief_vermerken(b, l)
            self.bueros_zeigen()

    def buero_mail(self):
        b = self._buero()
        if not b:
            return
        if b["status"] not in BUERO_AKTIV and not messagebox.askyesno(
                APP_NAME, "Dieses Büro hat noch nicht geantwortet. Werbe-Mails ohne Einwilligung sind unzulässig; "
                          "für den Erstkontakt bitte einen Brief nehmen.\n\nTrotzdem eine Mail öffnen "
                          "(z. B. weil ihr schon in Kontakt seid)?"):
            return
        a = self._absender()
        text = re.sub(r"\{(\w+)\}", lambda m: str(a.get(m.group(1), "")), ANTWORT_MAIL["text"])
        if b.get("ansprechpartner"):
            text = text.replace("Guten Tag,", f"Guten Tag {b['ansprechpartner']},", 1)
        oeffnen(f"mailto:{urllib.parse.quote(b.get('mail', ''))}?subject={urllib.parse.quote(ANTWORT_MAIL['betreff'])}"
                f"&body={urllib.parse.quote(text)}")

    # --- Kalender ---
    def ics_export(self):
        termine = []
        for d in self.daten:
            if d["status"] in ERLEDIGT:
                continue
            if d["frist_d"] and d["frist_d"] >= date.today():
                termine.append((d["frist_d"], f"Frist: {d.get('titel', '')}", d))
            if d["wv_d"]:
                termine.append((d["wv_d"], f"Wiedervorlage: {d.get('titel', '')}", d))
        if not termine:
            messagebox.showinfo(APP_NAME, "Keine offenen Fristen oder Wiedervorlagen.")
            return
        pfad = filedialog.asksaveasfilename(defaultextension=".ics", initialfile="auftraege-termine.ics",
                                            filetypes=[("Kalender", "*.ics")])
        if not pfad:
            return
        esc = lambda t: str(t).replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")  # noqa: E731
        stempel = datetime.utcnow().strftime("%Y%m%dT%H%M%SZ")
        z = ["BEGIN:VCALENDAR", "VERSION:2.0", f"PRODID:-//{APP_NAME}//DE", "CALSCALE:GREGORIAN"]
        for tag, titel, d in termine:
            uid = hashlib.md5(f"{d['id']}|{titel}".encode()).hexdigest()[:16] + "@auftragsmanager"
            z += ["BEGIN:VEVENT", f"UID:{uid}", f"DTSTAMP:{stempel}",
                  f"DTSTART;VALUE=DATE:{tag.strftime('%Y%m%d')}",
                  f"DTEND;VALUE=DATE:{(tag + timedelta(days=1)).strftime('%Y%m%d')}",
                  f"SUMMARY:{esc(titel[:150])}",
                  f"DESCRIPTION:{esc((d.get('auftraggeber', '') + chr(10) + d.get('link', '') + chr(10) + d.get('notiz', '')).strip())}",
                  "BEGIN:VALARM", "TRIGGER:-PT15H", "ACTION:DISPLAY", f"DESCRIPTION:{esc(titel[:150])}", "END:VALARM",
                  "END:VEVENT"]
        z.append("END:VCALENDAR")
        with open(pfad, "w", encoding="utf-8", newline="") as f:
            f.write("\r\n".join(z) + "\r\n")
        if messagebox.askyesno(APP_NAME, f"{len(termine)} Termine gespeichert.\n\nJetzt öffnen (z. B. in Outlook importieren)?"):
            oeffnen(pfad)

    def tastenkuerzel(self):
        messagebox.showinfo(APP_NAME, (
            "In der Liste:\n\n"
            "↑ ↓        Eintrag wechseln\n"
            "I              Interessant (und weiter zum nächsten)\n"
            "N             Passt nicht, Grund tippen, Enter = weiter\n"
            "A              Angefragt\n"
            "G             Gewonnen\n"
            "Enter       Bekanntmachung öffnen\n"
            "Rechtsklick  Status wählen\n\n"
            "Überall:\n\n"
            "F5            Neue Treffer holen\n"
            "Strg+F      Suche"))

    # --- Treffer holen ---
    def treffer_holen(self):
        """Treffer (und beim ersten Mal die Ortsdaten) im Hintergrund holen, Fenster bleibt bedienbar"""
        if self._abruf and self._abruf.is_alive():
            return
        self.statuszeile.set("Hole neue Treffer von GitHub …")
        url, token = self.speicher.hole("url", STANDARD_URL), self.speicher.hole("token")
        ergebnis = {}

        def arbeit():
            try:
                ergebnis["treffer"] = lade_treffer(url, token)
            except Exception as e:  # noqa: BLE001
                ergebnis["fehler"] = str(e)
            try:
                req = urllib.request.Request(VERSION_URL, headers={"User-Agent": APP_NAME})
                with urllib.request.urlopen(req, timeout=15) as r:
                    ergebnis["version"] = r.read().decode("utf-8").strip()
            except Exception:
                pass
            if not self.orte.bereit:
                try:
                    self.orte.herunterladen()
                    ergebnis["orte"] = True
                except Exception:
                    pass

        self._abruf = threading.Thread(target=arbeit, daemon=True)
        self._abruf.start()
        self.after(200, lambda: self._abruf_fertig(ergebnis))

    def _abruf_fertig(self, ergebnis):
        if self._abruf.is_alive():
            self.after(200, lambda: self._abruf_fertig(ergebnis))
            return
        if version_neuer(ergebnis.get("version", ""), VERSION):
            self.neue_version = ergebnis["version"]
            self.b_update.pack(side="right")
        if "fehler" in ergebnis:
            fehler = ergebnis["fehler"]
            if "404" in fehler:
                fehler += ("\n\nDie Trefferdatei gibt es noch nicht. Sie entsteht beim nächsten Lauf des Agenten "
                           "(oder auf GitHub unter Actions → Run workflow → Modus „nachladen“). "
                           "Ist das Repository privat, unter Datei → Einstellungen einen Zugriffsschlüssel eintragen.")
            self.neu_laden()
            self.statuszeile.set("Abruf fehlgeschlagen.   ·   " + self.statuszeile.get())
            messagebox.showwarning(APP_NAME, f"Neue Treffer konnten nicht geholt werden:\n\n{fehler}\n\n"
                                             "Deine gespeicherten Einträge sind alle noch da.")
            return
        liste, _stand = ergebnis["treffer"]
        neu = self.speicher.uebernehme(liste)
        self.speicher.setze("stand", datetime.now().strftime("%d.%m.%Y %H:%M"))
        self.buero_aus_treffern(liste)
        self.neu_laden()
        self.statuszeile.set(f"{neu} neue Treffer übernommen ({len(liste)} in der Datei).   ·   " + self.statuszeile.get())

    # --- Eigener Auftrag ---
    def eigener_auftrag(self):
        dlg = tk.Toplevel(self)
        dlg.title("Eigenen Auftrag anlegen")
        dlg.transient(self)
        dlg.grab_set()
        rahmen = ttk.Frame(dlg, padding=14)
        rahmen.pack(fill="both", expand=True)
        felder = [("titel", "Titel *"), ("auftraggeber", "Auftraggeber / Kunde"), ("ort", "Ort"),
                  ("frist", "Frist (TT.MM.JJJJ)"), ("link", "Link (optional)")]
        vars_ = {}
        for i, (k, t) in enumerate(felder):
            ttk.Label(rahmen, text=t).grid(row=i, column=0, sticky="w", pady=3)
            vars_[k] = tk.StringVar()
            ttk.Entry(rahmen, textvariable=vars_[k], width=50).grid(row=i, column=1, sticky="we", pady=3)
        ttk.Label(rahmen, text="Fachgebiet").grid(row=len(felder), column=0, sticky="w", pady=3)
        fach = tk.StringVar(value="Eigene")
        ttk.Combobox(rahmen, textvariable=fach, values=list(FACHGEBIETE.values()), state="readonly").grid(
            row=len(felder), column=1, sticky="w", pady=3)
        ttk.Label(rahmen, text="Beschreibung").grid(row=len(felder) + 1, column=0, sticky="nw", pady=3)
        beschr = tk.Text(rahmen, height=5, width=50, wrap="word", relief="solid", borderwidth=1, font=self.schrift)
        beschr.grid(row=len(felder) + 1, column=1, sticky="we", pady=3)

        def ok():
            if not vars_["titel"].get().strip():
                messagebox.showwarning(APP_NAME, "Bitte einen Titel eingeben.", parent=dlg)
                return
            f = als_datum(vars_["frist"].get())
            t = {k: v.get().strip() for k, v in vars_.items()}
            t.update(frist=f.isoformat() if f else t["frist"], art="Eigener Auftrag", quelle="selbst eingetragen",
                     beschreibung=beschr.get("1.0", "end").strip(),
                     fachgebiet=next((k for k, v in FACHGEBIETE.items() if v == fach.get()), "eigen"))
            tid = self.speicher.eigener(t)
            self.speicher.bearbeite(tid, gelesen=1, status="Interessant")
            dlg.destroy()
            self.ansicht.set("Offene")
            self.aktuell = tid
            self.neu_laden()

        knoepfe = ttk.Frame(rahmen)
        knoepfe.grid(row=len(felder) + 2, column=1, sticky="e", pady=(10, 0))
        ttk.Button(knoepfe, text="Abbrechen", command=dlg.destroy).pack(side="right")
        ttk.Button(knoepfe, text="Anlegen", style="Akzent.TButton", command=ok).pack(side="right", padx=6)

    def eigenen_loeschen(self):
        d = self.eintrag(self.aktuell) if self.aktuell else None
        if d and d.get("eigen") and messagebox.askyesno(APP_NAME, f"„{d.get('titel')}“ wirklich löschen?"):
            self.speicher.loesche(d["id"])
            self.aktuell = None
            self._details_aktiv(False)
            self.neu_laden()

    # --- Export ---
    def feedback_kopieren(self):
        schlecht = [d for d in self.daten if d["status"] == "Passt nicht"]
        gut = [d for d in self.daten if d["status"] in ("Interessant", "Angefragt", "Angebot abgegeben", "Gewonnen")
               and not d.get("eigen")]
        if not schlecht and not gut:
            messagebox.showinfo(APP_NAME, "Noch nichts zum Melden. Setze bei Treffern den Status "
                                          "„Passt nicht“ (mit Grund) oder „Interessant“.")
            return
        zeile = lambda d: (f"- [{FACHGEBIETE.get(d.get('fachgebiet'), '')}] {d.get('titel', '')} "  # noqa: E731
                           f"({d.get('auftraggeber', '')}, {d.get('punkte', '?')} Pkt, {d.get('art', '')})")
        s = "Feedback zu den Treffern des Ausschreibungs-Agenten, bitte Regeln anpassen:\n\n"
        if schlecht:
            s += "PASST NICHT:\n" + "\n".join(zeile(d) + (f"\n  Grund: {d['grund']}" if d["grund"] else "")
                                             for d in schlecht) + "\n\n"
        if gut:
            s += "PASST GUT (mehr davon):\n" + "\n".join(zeile(d) for d in gut) + "\n"
        self.clipboard_clear()
        self.clipboard_append(s)
        messagebox.showinfo(APP_NAME, f"{len(schlecht)} „passt nicht“ und {len(gut)} „passt gut“ kopiert.\n\n"
                                      "Einfach in den Chat mit Claude einfügen (Strg+V).")

    def csv_export(self):
        pfad = filedialog.asksaveasfilename(defaultextension=".csv", initialfile="auftraege.csv",
                                            filetypes=[("CSV für Excel", "*.csv")])
        if not pfad:
            return
        felder = ["titel", "auftraggeber", "ort", "fachgebiet", "art", "punkte", "frist", "status", "wiedervorlage",
                  "notiz", "grund", "gewinner", "quelle", "link", "gefunden"]
        with open(pfad, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f, delimiter=";")
            w.writerow(felder)
            for d in self.gefiltert():
                w.writerow([FACHGEBIETE.get(d.get(k), d.get(k)) if k == "fachgebiet" else d.get(k, "")
                            for k in felder])
        messagebox.showinfo(APP_NAME, f"Gespeichert:\n{pfad}")

    # --- Einstellungen und Hilfe ---
    def einstellungen(self):
        dlg = tk.Toplevel(self)
        dlg.title("Einstellungen")
        dlg.transient(self)
        dlg.grab_set()
        r = ttk.Frame(dlg, padding=14)
        r.pack(fill="both", expand=True)
        eintraege = [
            ("standort_plz", "Dein Standort (Postleitzahl, für Umkreis-Filter und Entfernung)", ""),
            ("sig_name", "Dein Name (für Briefe und Entwürfe)", ""),
            ("sig_firma", "Firmenname (z. B. BIM und CUT)", ""),
            ("sig_strasse", "Deine Straße und Hausnummer (Briefabsender)", ""),
            ("sig_ort", "Deine PLZ und Ort (Briefabsender)", ""),
            ("sig_tel", "Deine Telefonnummer", ""),
            ("sig_mail", "Deine E-Mail-Adresse", ""),
            ("sig_web", "Deine Website", ""),
            ("token", "GitHub-Zugriffsschlüssel (nur nötig, wenn das Repository privat ist)", ""),
            ("url", "Adresse der Trefferdatei (normalerweise nicht ändern)", STANDARD_URL),
        ]
        vars_ = {}
        for i, (k, text, std) in enumerate(eintraege):
            ttk.Label(r, text=text).grid(row=2 * i, column=0, sticky="w", pady=(6, 0))
            vars_[k] = tk.StringVar(value=self.speicher.hole(k, std))
            ttk.Entry(r, textvariable=vars_[k], width=70, show="•" if k == "token" else "").grid(
                row=2 * i + 1, column=0, sticky="we")
        ttk.Label(r, text="Alles wird nur auf diesem Computer gespeichert.", style="Klein.TLabel").grid(
            row=40, column=0, sticky="w", pady=(10, 0))

        def ok():
            for k, v in vars_.items():
                self.speicher.setze(k, v.get().strip())
            dlg.destroy()
            self.neu_laden()

        k = ttk.Frame(r)
        k.grid(row=41, column=0, sticky="e", pady=(10, 0))
        ttk.Button(k, text="Abbrechen", command=dlg.destroy).pack(side="right")
        ttk.Button(k, text="Speichern", style="Akzent.TButton", command=ok).pack(side="right", padx=6)

    def anleitung(self):
        messagebox.showinfo(f"{APP_NAME} {VERSION}", (
            "So arbeitest du damit:\n\n"
            "HEUTE: deine Startseite. Was ist fällig, welche Fristen laufen ab, laufende Projekte, "
            "wo solltest du nachfassen. Ein Klick auf eine Zeile öffnet den Eintrag.\n\n"
            "AUFTRÄGE: alle Treffer. Fett = neu, rot = Frist/Wiedervorlage in 7 Tagen. Rechts Status, "
            "Wiedervorlage, Auftragswert und Notizen pflegen, wird automatisch gespeichert. "
            "Schnell sichten: Taste I = interessant, N = passt nicht (Grund tippen, Enter).\n\n"
            "PIPELINE: alles, was du verfolgst, als Spalten von „Interessant“ bis „Abgeschlossen“. "
            "Mit ◀ ▶ weiterschieben.\n\n"
            "BÜROS & AKQUISE: Büros, die Zuschläge gewonnen haben, landen automatisch hier. "
            "Eigene Listen per CSV importieren. „Brief erstellen“ macht einen fertigen Brief (Word/RTF) aus deiner "
            "Vorlage, „Briefe für die Liste“ einen Serienbrief für alle gefilterten Büros. Erstkontakt nur per "
            "Brief, E-Mail erst nach einer Antwort.\n\n"
            "Filter oben (Fachgebiet, Bundesland, Umkreis um deine PLZ) gelten überall. "
            "Deine PLZ trägst du unter Datei → Einstellungen ein.\n\n"
            "Feedback: Datei → „Feedback für Claude kopieren“ und in den Chat einfügen, dann werden die "
            "Suchregeln besser.\n\n"
            f"Deine Daten liegen in:\n{self.speicher.ordner}\n"
            "Täglich wird automatisch eine Sicherung im Unterordner „Sicherungen“ angelegt.\n\n"
            "Ortsdaten: GeoNames (geonames.org), CC BY 4.0."))

    def beenden(self):
        self.speichern(still=True)
        self.speicher.setze("fenster", self.geometry())
        self.destroy()


def selbsttest():
    """Startet das Fenster kurz und beendet es wieder (für den automatischen Test beim Bauen)."""
    try:
        app = App(selbsttest=True)
        fehler = []
        app.report_callback_exception = lambda *a: (fehler.append(a), app.destroy())
        app.after(300, lambda: app.reiter.select(2))
        app.after(600, lambda: app.reiter.select(3))
        app.after(900, lambda: app.reiter.select(1))
        app.after(1000, lambda: app._rad(type("E", (), {"num": 0, "delta": -120, "x_root": app.baum.winfo_rootx() + 20,
                                                         "y_root": app.baum.winfo_rooty() + 40})()))
        app.after(1200, app.eigener_auftrag)
        app.after(2500, app.destroy)
        app.mainloop()
        sys.exit(2 if fehler else 0)
    except SystemExit:
        raise
    except Exception:
        sys.exit(1)


if __name__ == "__main__":
    if "--selbsttest" in sys.argv:
        selbsttest()
    App().mainloop()
