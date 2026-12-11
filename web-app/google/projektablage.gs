/**
 * Projektablage für den Auftragsmanager (Google Apps Script)
 * ---------------------------------------------------------------
 * Läuft in DEINEM Google-Konto, gebunden an die Tabelle „Projektliste BIM und CAD“.
 * Der Auftragsmanager ruft dieses Skript auf, wenn du in der App
 *  - „Kunde hat zugesagt“ klickst: Ordner „<Projekt-Nr> <Titel>“ anlegen, Angebot ablegen,
 *    Zeile im Blatt „Projekte“ ergänzen,
 *  - eine Rechnung festschreibst: Rechnung als PDF in den Projektordner, Zeile im Blatt
 *    „Rechnungen Planung“, Projekt auf „abgerechnet“.
 * Ablage: Ordner der Tabelle (BIM und CAD) / 01 Planung und Zeichnen / Projekte / <Projekt>
 *
 * Einrichtung (einmalig, ca. 5 Minuten):
 *  1. Tabelle „Projektliste BIM und CAD“ öffnen → Erweiterungen → Apps Script.
 *  2. Den ganzen Inhalt dieser Datei hineinkopieren (vorhandenen Text ersetzen), speichern.
 *  3. Links „Projekteinstellungen“ (Zahnrad) → Skripteigenschaften → Eigenschaft „TOKEN“
 *     mit dem Schlüssel aus der App (Projekte → Einstellungen → Google) anlegen.
 *  4. Bereitstellen → Neue Bereitstellung → Typ „Web-App“ → Ausführen als: Ich,
 *     Zugriff: Jeder → Bereitstellen → Zugriff erlauben.
 *  5. Die angezeigte Web-App-URL in der App unter Projekte → Einstellungen → Google eintragen.
 * Ohne den richtigen Schlüssel macht das Skript nichts.
 */

// Leer lassen, wenn das Skript über die Tabelle (Erweiterungen → Apps Script) angelegt wurde.
// Bei einem eigenständigen Skript hier die ID der Tabelle „Projektliste BIM und CAD“ eintragen
// (der lange Teil der Adresse zwischen /d/ und /edit).
var TABELLE_ID = '';
function tabelle() { return TABELLE_ID ? SpreadsheetApp.openById(TABELLE_ID) : SpreadsheetApp.getActive(); }

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    var token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token || d.token !== token) return antwort({ ok: false, fehler: 'Schlüssel falsch' });
    if (d.aktion === 'test') return antwort({ ok: true, tabelle: tabelle().getName(), ordner: projekteOrdner().getUrl() });
    if (d.aktion === 'projekt') return antwort(projekt(d));
    if (d.aktion === 'datei') return antwort(datei(d));
    if (d.aktion === 'rechnung') return antwort(rechnung(d));
    return antwort({ ok: false, fehler: 'unbekannte Aktion' });
  } catch (err) {
    return antwort({ ok: false, fehler: String(err && err.message || err) });
  }
}

function antwort(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function unterordner(eltern, name) {
  var it = eltern.getFoldersByName(name);
  return it.hasNext() ? it.next() : eltern.createFolder(name);
}

function projekteOrdner() {
  var tabelle = DriveApp.getFileById(tabelle().getId());
  var wurzel = tabelle.getParents().hasNext() ? tabelle.getParents().next() : DriveApp.getRootFolder();
  return unterordner(unterordner(wurzel, '01 Planung und Zeichnen'), 'Projekte');
}

function projektOrdner(d) {
  if (d.ordner_id) { try { return DriveApp.getFolderById(d.ordner_id); } catch (e) { /* neu anlegen */ } }
  var name = (d.projekt_nr + ' ' + (d.titel || '')).replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120);
  var p = projekteOrdner();
  var it = p.getFolders();
  while (it.hasNext()) { var f = it.next(); if (f.getName().indexOf(d.projekt_nr + ' ') === 0) return f; }
  return p.createFolder(name);
}

function blatt(name, kopf) {
  var ss = tabelle();
  var b = ss.getSheetByName(name);
  if (!b) { b = ss.insertSheet(name); b.appendRow(kopf); b.setFrozenRows(1); }
  return b;
}

// Zeile mit Projekt-Nr. in Spalte A suchen (1-basiert), 0 = nicht vorhanden
function zeileVon(b, nr) {
  var werte = b.getRange(1, 1, Math.max(b.getLastRow(), 1), 1).getDisplayValues();
  for (var i = 1; i < werte.length; i++) if (String(werte[i][0]).trim() === String(nr)) return i + 1;
  return 0;
}

var KOPF_PROJEKTE = ['Projekt-Nr.', 'Projekt', 'Kunde', 'Bereich', 'Status', 'Rechnung', 'Betrag €', 'Hinweis'];

function projekt(d) {
  var ordner = projektOrdner(d);
  var b = blatt('Projekte', KOPF_PROJEKTE);
  var z = zeileVon(b, d.projekt_nr);
  var werte = [d.projekt_nr, d.titel || '', d.kunde || '', d.bereich || '', d.status || 'beauftragt', '', Number(d.betrag) || '', d.hinweis || ''];
  if (z) b.getRange(z, 1, 1, 5).setValues([werte.slice(0, 5)]);
  else b.appendRow(werte);
  return { ok: true, ordner_id: ordner.getId(), ordner_url: ordner.getUrl() };
}

function datei(d) {
  var ordner = DriveApp.getFolderById(d.ordner_id);
  var alt = ordner.getFilesByName(d.name);
  if (alt.hasNext()) return { ok: true, datei_url: alt.next().getUrl(), schon_da: true };
  var blob = Utilities.newBlob(Utilities.base64Decode(d.base64), 'application/pdf', d.name);
  return { ok: true, datei_url: ordner.createFile(blob).getUrl() };
}

function rechnung(d) {
  var ordner = projektOrdner(d);
  var f = datei({ ordner_id: ordner.getId(), name: d.name, base64: d.base64 });
  var r = blatt('Rechnungen Planung', ['Rechnung-Nr.', 'Datum', 'Kunde', 'Anschrift', 'Leistung', 'Betrag €', 'Hinweis']);
  if (!zeileVon(r, d.nummer)) r.appendRow([d.nummer, d.datum, d.kunde || '', d.anschrift || '', d.leistung || '', Number(d.betrag) || 0, 'Projekt ' + d.projekt_nr + ' · aus dem Auftragsmanager']);
  var b = blatt('Projekte', KOPF_PROJEKTE);
  var z = zeileVon(b, d.projekt_nr);
  if (z) { b.getRange(z, 5, 1, 3).setValues([['abgerechnet', d.nummer, Number(d.betrag) || 0]]); }
  else b.appendRow([d.projekt_nr, d.titel || '', d.kunde || '', d.bereich || '', 'abgerechnet', d.nummer, Number(d.betrag) || 0, '']);
  return { ok: true, ordner_id: ordner.getId(), ordner_url: ordner.getUrl(), datei_url: f.datei_url };
}
