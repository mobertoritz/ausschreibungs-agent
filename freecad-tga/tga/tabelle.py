"""Schreibt einfache Excel-Dateien (.xlsx) ohne Zusatzprogramm: Blätter mit Kopfzeile, Zahlen bleiben Zahlen."""
import io
import zipfile
from xml.sax.saxutils import escape

_KOPF = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
_NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"


def _spalte(i):
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def _zelle(z, s, v, fett):
    if v is None or v == "":
        return ""
    ort = f"{_spalte(s)}{z}"
    if isinstance(v, (int, float)):
        return f'<c r="{ort}" s="{0 if isinstance(v, int) else 2 if abs(v * 10 - round(v * 10)) < 1e-6 else 3}"><v>{v}</v></c>'
    return f'<c r="{ort}" t="inlineStr" s="{1 if fett else 0}"><is><t xml:space="preserve">{escape(str(v))}</t></is></c>'


def _blatt(zeilen):
    n = max((len(z) for z in zeilen), default=1)
    breiten = [min(45, max([9] + [len(str(z[i])) + 2 for z in zeilen if i < len(z) and z[i] is not None])) for i in range(n)]
    cols = "".join(f'<col min="{i + 1}" max="{i + 1}" width="{b}" customWidth="1"/>' for i, b in enumerate(breiten))
    reihen = "".join(f'<row r="{i}">{"".join(_zelle(i, j, v, i == 1) for j, v in enumerate(z))}</row>' for i, z in enumerate(zeilen, 1))
    fest = '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    filt = f'<autoFilter ref="A1:{_spalte(n - 1)}{len(zeilen)}"/>' if len(zeilen) > 1 else ""
    return f'{_KOPF}<worksheet {_NS}>{fest}<cols>{cols}</cols><sheetData>{reihen}</sheetData>{filt}</worksheet>'


def xlsx(blaetter):
    """blaetter = [(Name, [Zeile, …])], erste Zeile = Überschriften. Liefert Bytes."""
    n = range(1, len(blaetter) + 1)
    teile = {
        "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        + "".join(f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' for i in n) + "</Types>",
        "_rels/.rels": f'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{_REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": f'<workbook {_NS} xmlns:r="{_REL}"><sheets>' + "".join(f'<sheet name="{escape(b[0][:31])}" sheetId="{i}" r:id="rId{i}"/>' for i, b in zip(n, blaetter)) + "</sheets></workbook>",
        "xl/_rels/workbook.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + "".join(f'<Relationship Id="rId{i}" Type="{_REL}/worksheet" Target="worksheets/sheet{i}.xml"/>' for i in n) + f'<Relationship Id="rId{len(blaetter) + 1}" Type="{_REL}/styles" Target="styles.xml"/></Relationships>',
        "xl/styles.xml": f'<styleSheet {_NS}><numFmts count="2"><numFmt numFmtId="164" formatCode="0.0"/><numFmt numFmtId="165" formatCode="0.00#"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    }
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
        for name, t in teile.items():
            z.writestr(name, t if t.startswith("<?xml") else _KOPF + t)
        for i, (_, zeilen) in zip(n, blaetter):
            z.writestr(f"xl/worksheets/sheet{i}.xml", _blatt(zeilen))
    return b.getvalue()
