# =====================================================================
#  Auftragsmanager – Desktop-Programm für die Treffer des Ausschreibungs-Agenten
#
#  - holt die Treffer aus daten/treffer.json (GitHub)
#  - speichert Status, Notizen, Wiedervorlage NUR auf diesem Computer
#    (Ordner "Dokumente/Auftragsmanager"), nichts davon geht ins Internet
#  - braucht nur Python 3.10+ (keine Zusatzpakete) oder die fertige .exe
# =====================================================================
import csv
import json
import os
import sqlite3
import subprocess
import sys
import tkinter as tk
import urllib.parse
import urllib.request
import uuid
import webbrowser
from datetime import date, datetime, timedelta
from pathlib import Path
from tkinter import messagebox, ttk, filedialog

APP_NAME = "Auftragsmanager"
VERSION = "1.0"
REPO = "mobertoritz/ausschreibungs-agent"
STANDARD_URL = f"https://raw.githubusercontent.com/{REPO}/main/daten/treffer.json"

STATUS = ["Neu", "Interessant", "Angefragt", "Angebot abgegeben", "Gewonnen", "Verloren", "Passt nicht"]
ERLEDIGT = {"Gewonnen", "Verloren", "Passt nicht"}
FACHGEBIETE = {"bim": "BIM/CAD", "heizlast": "Heizlast/TGA", "entwaesserung": "Entwässerung", "eigen": "Eigene"}
ANSICHTEN = ["Offene", "Alle", "Frist in 7 Tagen", "Wiedervorlage fällig", "Ungelesen"] + STATUS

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
            """
        )
        self.db.commit()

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
        sql = """SELECT t.id, t.daten, t.eigen, b.status, b.notiz, b.grund, b.wiedervorlage, b.gelesen
                 FROM treffer t LEFT JOIN bearbeitung b ON b.id = t.id"""
        out = []
        for r in self.db.execute(sql):
            d = json.loads(r["daten"])
            d.update(
                id=r["id"], eigen=bool(r["eigen"]), status=r["status"] or "Neu", notiz=r["notiz"] or "",
                grund=r["grund"] or "", wiedervorlage=r["wiedervorlage"] or "", gelesen=bool(r["gelesen"]),
            )
            out.append(d)
        return out

    def bearbeite(self, tid, **felder):
        self.db.execute("INSERT OR IGNORE INTO bearbeitung (id) VALUES (?)", (tid,))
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
#  Programmfenster
# ---------------------------------------------------------------------
class App(tk.Tk):
    def __init__(self, selbsttest=False):
        super().__init__()
        self.selbsttest = selbsttest
        self.speicher = Speicher(datenordner())
        self.title(f"{APP_NAME} – Ausschreibungen und Aufträge")
        self.geometry(self.speicher.hole("fenster", "1400x820"))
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
        s.configure("Akzent.TButton", font=(basis[0], 10, "bold"))
        self.schrift = basis

    # --- Aufbau ---
    def _bauen(self):
        menue = tk.Menu(self)
        datei = tk.Menu(menue, tearoff=False)
        datei.add_command(label="Neue Treffer holen", command=self.treffer_holen, accelerator="F5")
        datei.add_command(label="Eigenen Auftrag anlegen …", command=self.eigener_auftrag)
        datei.add_separator()
        datei.add_command(label="Feedback für Claude kopieren", command=self.feedback_kopieren)
        datei.add_command(label="Liste als Excel-Datei (CSV) speichern …", command=self.csv_export)
        datei.add_command(label="Datenordner öffnen", command=lambda: oeffnen(str(self.speicher.ordner)))
        datei.add_separator()
        datei.add_command(label="Einstellungen …", command=self.einstellungen)
        datei.add_separator()
        datei.add_command(label="Beenden", command=self.beenden)
        menue.add_cascade(label="Datei", menu=datei)
        hilfe = tk.Menu(menue, tearoff=False)
        hilfe.add_command(label="Kurzanleitung", command=self.anleitung)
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
        cb.bind("<<ComboboxSelected>>", lambda e: self.liste_zeigen())
        ttk.Label(leiste, text="Fachgebiet").pack(side="left")
        self.fach = tk.StringVar(value="Alle")
        cb2 = ttk.Combobox(leiste, textvariable=self.fach, values=["Alle"] + list(FACHGEBIETE.values()),
                           state="readonly", width=14)
        cb2.pack(side="left", padx=(4, 12))
        cb2.bind("<<ComboboxSelected>>", lambda e: self.liste_zeigen())
        ttk.Label(leiste, text="Suche").pack(side="left")
        self.suche = tk.StringVar()
        self.suche.trace_add("write", lambda *a: self.liste_zeigen())
        self.suche_feld = ttk.Entry(leiste, textvariable=self.suche, width=28)
        self.suche_feld.pack(side="left", padx=4)

        # Kacheln mit Zahlen (wie ein kleines Dashboard)
        self.kacheln = ttk.Frame(self, padding=(10, 0, 10, 6))
        self.kacheln.pack(fill="x")
        self.kachel_vars = {}
        for name, ansicht in [("Ungelesen", "Ungelesen"), ("Offen", "Offene"), ("Frist ≤ 7 Tage", "Frist in 7 Tagen"),
                              ("Wiedervorlage fällig", "Wiedervorlage fällig"), ("Angefragt", "Angefragt"),
                              ("Angebot abgegeben", "Angebot abgegeben"), ("Gewonnen", "Gewonnen")]:
            v = tk.StringVar(value="0")
            self.kachel_vars[name] = v
            f = tk.Frame(self.kacheln, bg=FARBE["hell"], padx=12, pady=4, cursor="hand2")
            f.pack(side="left", padx=(0, 8))
            z = tk.Label(f, textvariable=v, bg=FARBE["hell"], fg=FARBE["akzent"], font=(self.schrift[0], 15, "bold"))
            z.pack(anchor="w")
            t = tk.Label(f, text=name, bg=FARBE["hell"], fg="#555")
            t.pack(anchor="w")
            for w in (f, z, t):
                w.bind("<Button-1>", lambda e, a=ansicht: (self.ansicht.set(a), self.liste_zeigen()))

        # Statuszeile (vor dem Hauptbereich packen, damit sie nie abgeschnitten wird)
        self.statuszeile = tk.StringVar(value="")
        ttk.Label(self, textvariable=self.statuszeile, style="Klein.TLabel", padding=(10, 2, 10, 6)).pack(
            side="bottom", fill="x")

        # Hauptbereich: Liste links, Details rechts
        teil = ttk.PanedWindow(self, orient="horizontal")
        teil.pack(fill="both", expand=True, padx=10, pady=(0, 6))

        links = ttk.Frame(teil)
        spalten = [("top", "★", 30), ("punkte", "Pkt", 45), ("fach", "Fachgebiet", 100), ("art", "Art", 115),
                   ("titel", "Titel", 360), ("auftraggeber", "Auftraggeber", 180), ("frist", "Frist", 85),
                   ("status", "Status", 115), ("wv", "Wiedervorl.", 85), ("gefunden", "Gefunden", 85)]
        self.baum = ttk.Treeview(links, columns=[s[0] for s in spalten], show="headings", selectmode="browse")
        sortschl = {"top": "top", "punkte": "punkte", "fach": "fachgebiet", "art": "art", "titel": "titel",
                    "auftraggeber": "auftraggeber", "frist": "frist_sort", "status": "status_nr",
                    "wv": "wv_sort", "gefunden": "gefunden_sort"}
        for key, text, breite in spalten:
            self.baum.heading(key, text=text, command=lambda k=sortschl[key]: self.sortiere(k))
            self.baum.column(key, width=breite, stretch=key in ("titel", "auftraggeber"),
                             anchor="center" if key in ("top", "punkte") else "w")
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
        teil.add(links, weight=3)

        rechts = ttk.Frame(teil, padding=(12, 0, 0, 0))
        teil.add(rechts, weight=2)
        self._details(rechts)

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
        ttk.Label(rahmen, text="Wiedervorlage").grid(row=0, column=2, sticky="w", padx=(12, 0))
        self.v_wv = tk.StringVar()
        e_wv = ttk.Entry(rahmen, textvariable=self.v_wv, width=12)
        e_wv.grid(row=0, column=3, sticky="w", padx=6)
        e_wv.bind("<FocusOut>", lambda e: self.speichern())
        e_wv.bind("<Return>", lambda e: self.speichern())
        schnell = ttk.Frame(rahmen)
        schnell.grid(row=1, column=2, columnspan=2, sticky="w", padx=(12, 0))
        for text, tage in (("+3 T", 3), ("+1 W", 7), ("+2 W", 14), ("weg", None)):
            ttk.Button(schnell, text=text, width=5, command=lambda t=tage: self.wv_setzen(t)).pack(side="left", padx=1)
        ttk.Label(rahmen, text="Warum passt es nicht?").grid(row=2, column=0, sticky="w", pady=(6, 0))
        self.v_grund = tk.StringVar()
        self.e_grund = ttk.Entry(rahmen, textvariable=self.v_grund)
        self.e_grund.grid(row=2, column=1, columnspan=3, sticky="we", padx=6, pady=(6, 0))
        self.e_grund.bind("<FocusOut>", lambda e: self.speichern())
        ttk.Label(rahmen, text="Notizen").grid(row=3, column=0, sticky="nw", pady=(6, 0))
        self.t_notiz = tk.Text(rahmen, height=6, wrap="word", relief="solid", borderwidth=1, font=self.schrift)
        self.t_notiz.grid(row=3, column=1, columnspan=3, sticky="we", padx=6, pady=(6, 0))
        self.t_notiz.bind("<FocusOut>", lambda e: self.speichern())
        rahmen.columnconfigure(1, weight=1)
        rahmen.columnconfigure(3, weight=1)
        self.v_gespeichert = tk.StringVar()
        ttk.Label(rahmen, textvariable=self.v_gespeichert, style="Klein.TLabel").grid(row=4, column=1, sticky="w",
                                                                                     padx=6, pady=(4, 0))
        self.b_loeschen = ttk.Button(rahmen, text="Eigenen Auftrag löschen", command=self.eigenen_loeschen)

        ttk.Label(p, text="Beschreibung und Gründe für die Punkte", style="Klein.TLabel").pack(anchor="w")
        bf = ttk.Frame(p)
        bf.pack(fill="both", expand=True)
        self.t_beschr = tk.Text(bf, wrap="word", relief="flat", bg=FARBE["hell"], padx=8, pady=6, font=self.schrift)
        sb = ttk.Scrollbar(bf, orient="vertical", command=self.t_beschr.yview)
        self.t_beschr.configure(yscrollcommand=sb.set, state="disabled")
        self.t_beschr.pack(side="left", fill="both", expand=True)
        sb.pack(side="right", fill="y")
        self._details_aktiv(False)

    def _details_aktiv(self, an):
        zustand = "normal" if an else "disabled"
        for w in (self.b_link, self.b_mail, self.b_kopie, self.e_grund):
            w.configure(state=zustand)
        self.c_status.configure(state="readonly" if an else "disabled")
        self.t_notiz.configure(state=zustand)

    # --- Daten ---
    def neu_laden(self):
        self.daten = self.speicher.alle()
        for d in self.daten:
            self._ableiten(d)
        self.kacheln_aktualisieren()
        self.liste_zeigen()

    @staticmethod
    def _ableiten(d):
        """Hilfswerte für Anzeige, Sortierung und Filter berechnen"""
        heute = date.today()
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
        for s in ("Angefragt", "Angebot abgegeben", "Gewonnen"):
            self.kachel_vars[s].set(z(lambda d, s=s: d["status"] == s))

    def gefiltert(self):
        a, f, q = self.ansicht.get(), self.fach.get(), self.suche.get().strip().lower()
        for d in self.daten:
            if f != "Alle" and FACHGEBIETE.get(d.get("fachgebiet"), "") != f:
                continue
            if a == "Offene" and d["status"] in ERLEDIGT:
                continue
            if a == "Frist in 7 Tagen" and not d["fristbald"]:
                continue
            if a == "Wiedervorlage fällig" and not d["wvfaellig"]:
                continue
            if a == "Ungelesen" and d["gelesen"]:
                continue
            if a in STATUS and d["status"] != a:
                continue
            if q:
                heu = " ".join(str(d.get(k, "")) for k in ("titel", "auftraggeber", "ort", "gewinner", "notiz",
                                                            "beschreibung", "kategorie")).lower()
                if not all(w in heu for w in q.split()):
                    continue
            yield d

    def sortiere(self, schl):
        alt, rueck = self.sortierung
        self.sortierung = (schl, not rueck if alt == schl else schl in ("punkte", "gefunden_sort", "top"))
        self.liste_zeigen()

    @staticmethod
    def _sortwert(v):
        if isinstance(v, bool):
            v = int(v)
        if isinstance(v, (int, float)):
            return (0, v, "")
        return (1, 0, str(v or "").lower())

    @staticmethod
    def _zeile(d):
        tags = []
        if not d["gelesen"]:
            tags.append("ungelesen")
        if d["status"] == "Gewonnen":
            tags.append("gewonnen")
        elif d["status"] in ERLEDIGT:
            tags.append("erledigt")
        elif d["fristbald"] or d["wvfaellig"]:
            tags.append("frist")
        werte = ("★" if d.get("top") else "", d.get("punkte", ""), FACHGEBIETE.get(d.get("fachgebiet"), ""),
                 d.get("art", ""), d.get("titel", ""), d.get("auftraggeber", ""),
                 de(d["frist_d"]) or d.get("frist", ""), d["status"], de(d["wv_d"]), de(als_datum(d.get("gefunden"))))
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
        zeilen = [
            f"{d.get('auftraggeber', '')}  {d.get('ort', '')}".strip(),
            " · ".join(x for x in [FACHGEBIETE.get(d.get("fachgebiet"), ""), d.get("art", ""), d.get("kategorie", ""),
                                   f"{d.get('punkte')} Punkte" if d.get("punkte") not in (None, "") else ""] if x),
            ("Frist: " + (de(d["frist_d"]) or d.get("frist", ""))) if d.get("frist") else "Frist: keine Angabe",
        ]
        if d.get("gewinner"):
            zeilen.append("Gewinner: " + d["gewinner"])
        zeilen.append(f"Quelle: {d.get('quelle', '')}   ·   gefunden am {de(als_datum(d.get('gefunden')))}")
        self.d_info.configure(text="\n".join(z for z in zeilen if z))
        e = d.get("entwurf")
        self.b_mail.configure(state="normal" if e else "disabled")
        self.b_kopie.configure(state="normal" if e else "disabled")
        self.b_link.configure(state="normal" if d.get("link") else "disabled")
        self.v_status.set(d["status"])
        self.v_wv.set(de(d["wv_d"]))
        self.v_grund.set(d["grund"])
        self.t_notiz.delete("1.0", "end")
        self.t_notiz.insert("1.0", d["notiz"])
        self.v_gespeichert.set("")
        if d.get("eigen"):
            self.b_loeschen.grid(row=4, column=3, sticky="e", pady=(4, 0))
        else:
            self.b_loeschen.grid_remove()
        text = d.get("beschreibung", "") or "(keine Beschreibung)"
        if d.get("gruende"):
            text += "\n\nGründe für die Punkte:\n• " + "\n• ".join(d["gruende"])
        if d.get("cpv"):
            text += "\n\nCPV: " + ", ".join(d["cpv"])
        if e:
            text += f"\n\nAnfrage-Entwurf an: {e.get('an') or '(Adresse fehlt, bitte selbst eintragen)'}"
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
        neu = dict(status=self.v_status.get() or "Neu", notiz=self.t_notiz.get("1.0", "end").rstrip(),
                   grund=self.v_grund.get().strip(), wiedervorlage=wv.isoformat() if wv else "")
        alt = dict(status=d["status"], notiz=d["notiz"], grund=d["grund"],
                   wiedervorlage=d["wv_d"].isoformat() if d["wv_d"] else "")
        if neu == alt:
            return
        self.speicher.bearbeite(d["id"], **neu)
        self.v_gespeichert.set("✓ gespeichert " + datetime.now().strftime("%H:%M"))
        if neu["status"] == "Passt nicht" and not neu["grund"] and not still:
            self.e_grund.focus_set()
        # Eintrag im Speicher und in der Liste direkt aktualisieren (ohne alles neu zu laden)
        d.update(neu)
        self._ableiten(d)
        if self.baum.exists(d["id"]):
            werte, tags = self._zeile(d)
            self.baum.item(d["id"], values=werte, tags=tags)
        self.kacheln_aktualisieren()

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

    # --- Treffer holen ---
    def treffer_holen(self):
        self.statuszeile.set("Hole neue Treffer von GitHub …")
        self.update_idletasks()
        try:
            liste, stand = lade_treffer(self.speicher.hole("url", STANDARD_URL), self.speicher.hole("token"))
        except Exception as e:
            fehler = str(e)
            if "404" in fehler:
                fehler += ("\n\nDie Trefferdatei gibt es noch nicht. Sie entsteht beim nächsten Lauf des Agenten "
                           "(oder auf GitHub unter Actions → Run workflow → Modus „nachladen“). "
                           "Ist das Repository privat, unter Datei → Einstellungen einen Zugriffsschlüssel eintragen.")
            self.statuszeile.set("Abruf fehlgeschlagen.")
            messagebox.showwarning(APP_NAME, f"Neue Treffer konnten nicht geholt werden:\n\n{fehler}\n\n"
                                             "Deine gespeicherten Einträge sind alle noch da.")
            self.liste_zeigen()
            return
        neu = self.speicher.uebernehme(liste)
        stand_txt = datetime.now().strftime("%d.%m.%Y %H:%M")
        self.speicher.setze("stand", stand_txt)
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
            ("sig_name", "Dein Name (für Anfrage-Entwürfe)", ""),
            ("sig_tel", "Deine Telefonnummer (für Anfrage-Entwürfe)", ""),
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
            row=10, column=0, sticky="w", pady=(10, 0))

        def ok():
            for k, v in vars_.items():
                self.speicher.setze(k, v.get().strip())
            dlg.destroy()

        k = ttk.Frame(r)
        k.grid(row=11, column=0, sticky="e", pady=(10, 0))
        ttk.Button(k, text="Abbrechen", command=dlg.destroy).pack(side="right")
        ttk.Button(k, text="Speichern", style="Akzent.TButton", command=ok).pack(side="right", padx=6)

    def anleitung(self):
        messagebox.showinfo(f"{APP_NAME} {VERSION}", (
            "So arbeitest du damit:\n\n"
            "1. Beim Start holt das Programm automatisch die neuen Treffer (oder F5).\n"
            "2. Fett = noch nicht angesehen. Rot = Frist oder Wiedervorlage innerhalb von 7 Tagen.\n"
            "3. Eintrag anklicken, rechts Status, Wiedervorlage und Notizen pflegen. "
            "Das wird automatisch gespeichert.\n"
            "4. Doppelklick öffnet die Bekanntmachung im Browser.\n"
            "5. „Anfrage-Entwurf öffnen“ öffnet dein Mailprogramm. Du prüfst und sendest selbst.\n"
            "6. Passt ein Treffer nicht: Status „Passt nicht“ und kurz den Grund eintragen. "
            "Datei → „Feedback für Claude kopieren“ und in den Chat einfügen, dann werden die Regeln angepasst.\n\n"
            f"Deine Daten liegen in:\n{self.speicher.ordner}\n"
            "(Datei auftraege.db, gern ab und zu sichern.)"))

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
        app.after(500, app.eigener_auftrag)
        app.after(1500, app.destroy)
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
