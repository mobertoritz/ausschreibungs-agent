# Erzeugt website-bimundcad/assets/muster-bauteilliste.xlsx: Beispiel einer Übergabe-Liste der BIM-Datenarbeit
# (Bauteilliste mit Prüfspalte, Prüfbericht, Änderungsprotokoll). Fiktive Daten, gleiche Leuchten wie im Modellfenster.
# Aufruf: python3 scripts/website/bimundcad-muster-xlsx.py   (braucht openpyxl, nur lokal; die xlsx liegt im Repo)
import os
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.table import Table, TableStyleInfo
from openpyxl.formatting.rule import CellIsRule

ZIEL = os.path.join(os.path.dirname(__file__), "..", "..", "website-bimundcad", "assets", "muster-bauteilliste.xlsx")

# Pos.-Nr., Raum, OKS, Typ, Leistung, Montage, Notbeleuchtung, Wartungsintervall
B = [("L-02-011","2.14","G1.E02.R214","LED-Panel 62x62","34 W","Rasterdecke","nein","—"),
     ("L-02-012","2.14","G1.E02.R214","LED-Panel 62x62","34 W","Rasterdecke","nein","—"),
     ("L-02-013","2.14","G1.E02.R214","LED-Panel 62x62","34 W","Rasterdecke","nein","—"),
     ("L-02-014","2.14","G1.E02.R214","LED-Panel 62x62","34 W","Rasterdecke","nein","—"),
     ("L-02-015","2.14","G1.E02.R214","LED-Panel 62x62","34 W","Rasterdecke","nein","—"),
     ("L-02-016","2.14","G1.E02.R214","LED-Panel 62x62","","Rasterdecke","nein","—"),
     ("L-02-021","2.15","G1.E02.R215","Downlight","18 W","GK-Decke","nein","—"),
     ("L-02-022","2.15","G1.E02.R215","Downlight","18 W","GK-Decke","nein","—"),
     ("L-02-031","2.20","G1.E02.R220","Downlight","12 W","GK-Decke","nein","—"),
     ("L-02-032","2.20","G1.E02.R220","Downlight","12 W","GK-Decke","nein","—"),
     ("L-02-033","2.20","","Notleuchte","3 W","GK-Decke","ja","12 Monate"),
     ("L-02-034","2.20","G1.E02.R220","Notleuchte","3 W","GK-Decke","ja","")]
PFLICHT = ["Pos.-Nr.","Raum","OKS","Typ","Leistung","Montage","Notbeleuchtung","Wartung"]

kopf_f = PatternFill("solid", fgColor="0A1220"); kopf_s = Font(bold=True, color="FFFFFF")
duenn = Border(bottom=Side(style="thin", color="D0D0D0"))
wb = Workbook()

# Blatt 1: Bauteilliste
ws = wb.active; ws.title = "Bauteilliste"
ws["A1"] = "Bauteilliste Leuchten · Ebene 02 · Beispiel"; ws["A1"].font = Font(bold=True, size=13)
ws["A2"] = "Fiktive Daten zur Ansicht. Prüfspalte: fehlende Pflichtmerkmale nach Merkmalliste."; ws["A2"].font = Font(italic=True, color="777777")
kopf = PFLICHT + ["Prüfung"]
ws.append([]); ws.append(kopf)
for z in B:
    werte = dict(zip(PFLICHT, z))
    fehlt = [k for k in PFLICHT if not werte[k] and not (k == "Wartung" and werte["Notbeleuchtung"] == "nein")]
    ws.append(list(z) + ["✓" if not fehlt else "fehlt: " + ", ".join(fehlt)])
letzte = ws.max_row
for c in ws[4]: c.fill = kopf_f; c.font = kopf_s
ws.conditional_formatting.add(f"I5:I{letzte}", CellIsRule(operator="notEqual", formula=['"✓"'], font=Font(color="C0392B", bold=True)))
tab = Table(displayName="Bauteile", ref=f"A4:I{letzte}"); tab.tableStyleInfo = TableStyleInfo(name="TableStyleLight1", showRowStripes=True)
ws.add_table(tab)
for sp, b in zip("ABCDEFGHI", [11,7,14,18,10,12,15,11,26]): ws.column_dimensions[sp].width = b
ws.freeze_panes = "A5"

# Blatt 2: Prüfbericht
pb = wb.create_sheet("Prüfbericht")
pb["A1"] = "Prüfbericht · Vollständigkeit je Merkmal"; pb["A1"].font = Font(bold=True, size=13)
pb.append([]); pb.append(["Merkmal", "befüllt", "von", "Quote"])
for c in pb[3]: c.fill = kopf_f; c.font = kopf_s
for i, k in enumerate(PFLICHT):
    sp = "ABCDEFGH"[i]; r = pb.max_row + 1
    if k == "Wartung":
        pb.append([k + " (nur Notleuchten)", f'=COUNTIFS(Bauteilliste!G5:G{letzte},"ja",Bauteilliste!H5:H{letzte},"<>")', f'=COUNTIF(Bauteilliste!G5:G{letzte},"ja")', f"=B{r}/C{r}"])
    else:
        pb.append([k, f'=COUNTIF(Bauteilliste!{sp}5:{sp}{letzte},"?*")', f"=ROWS(Bauteilliste!{sp}5:{sp}{letzte})", f"=B{r}/C{r}"])
    pb[f"D{r}"].number_format = "0%"
r = pb.max_row + 2
pb[f"A{r}"] = "Bauteile vollständig"; pb[f"B{r}"] = f'=COUNTIF(Bauteilliste!I5:I{letzte},"✓")'; pb[f"C{r}"] = f"=ROWS(Bauteilliste!I5:I{letzte})"
pb[f"D{r}"] = f"=B{r}/C{r}"; pb[f"D{r}"].number_format = "0%"
for c in pb[r]: c.font = Font(bold=True)
pb.column_dimensions["A"].width = 26
for sp in "BCD": pb.column_dimensions[sp].width = 10

# Blatt 3: Änderungsprotokoll
ap = wb.create_sheet("Änderungsprotokoll")
ap["A1"] = "Änderungsprotokoll · was geändert wurde, was offen ist"; ap["A1"].font = Font(bold=True, size=13)
ap.append([]); ap.append(["Nr.", "Pos.-Nr.", "Merkmal", "alt", "neu", "Status", "Bemerkung"])
for c in ap[3]: c.fill = kopf_f; c.font = kopf_s
for z in [(1,"L-02-011 … 016","Pos.-Nr.","L-2-11 … L-2-16","L-02-011 … L-02-016","erledigt","Nummernkreis nach Vorgabe, dreistellig"),
          (2,"L-02-021","Typ","Downlight LED","Downlight","erledigt","Schreibweise nach Merkmalliste"),
          (3,"alle","OKS","—","G1.E02.R…","erledigt","Schlüssel Gebäude.Geschoss.Raum"),
          (4,"L-02-016","Leistung","—","","offen","Typenschild fehlt im Herstellerdatenblatt, Rückfrage gestellt"),
          (5,"L-02-033","OKS","—","","offen","Leuchte im Modell außerhalb Raum 2.20, Lage klären"),
          (6,"L-02-034","Wartung","—","","offen","Intervall Notbeleuchtung vom Betreiber angefragt")]:
    ap.append(list(z))
for r in range(4, ap.max_row + 1):
    ap[f"F{r}"].font = Font(bold=True, color="1E8E5A" if ap[f"F{r}"].value == "erledigt" else "C0392B")
    for c in ap[r]: c.border = duenn; c.alignment = Alignment(vertical="top", wrap_text=True)
for sp, b in zip("ABCDEFG", [5,16,10,18,20,10,44]): ap.column_dimensions[sp].width = b

wb.properties.creator = "BIM und CAD"; wb.properties.title = "Muster-Bauteilliste"
os.makedirs(os.path.dirname(ZIEL), exist_ok=True)
wb.save(ZIEL); print("geschrieben:", os.path.normpath(ZIEL))
