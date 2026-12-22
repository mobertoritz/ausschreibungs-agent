/**
 * Projektablage für den Auftragsmanager (Google Apps Script)
 * ---------------------------------------------------------------
 * Läuft in DEINEM Google-Konto. Es macht zwei Dinge:
 *
 * A) Auf Zuruf der App (Reiter Projekte):
 *    - „Kunde hat zugesagt“: Ordner „<Projekt-Nr> <Titel>“ anlegen, Angebot ablegen, Zeile im Blatt „Projekte“
 *    - Rechnung festschreiben: Rechnung als PDF in den Projektordner, Zeile im Blatt „Rechnungen Planung“
 *
 * B) Alle 10 Minuten von selbst (Abgleich mit dem Reiter Heizlast):
 *    - Jedes Heizlast-Projekt bekommt einen Ordner in
 *      BIM und CAD / 01 Planung und Zeichnen / Projekte / „2026-12-11 Heizlast Name – Ort“
 *    - Mail-Anhänge und in der App hochgeladene Pläne werden dort abgelegt.
 *    - Was du selbst in den Ordner legst, erscheint im Projekt in der App
 *      (PDF und Bilder als Plan, alles andere als Link).
 *    - Zu jedem PDF holt es ein Seitenbild aus der Drive-Vorschau, damit die kostenlose
 *      Bilderkennung CAD-Pläne auch ohne Browser lesen kann.
 *    Gelöscht wird nie etwas, weder im Drive noch in der App.
 *
 * Einrichtung (einmalig, ca. 5 Minuten):
 *  1. https://script.google.com → Neues Projekt (oder Tabelle „Projektliste BIM und CAD“ → Erweiterungen → Apps Script).
 *  2. Den ganzen Inhalt dieser Datei hineinkopieren (vorhandenen Text ersetzen), speichern.
 *     Bei einem eigenständigen Skript unten bei TABELLE_ID die ID der Tabelle eintragen.
 *  3. Zahnrad „Projekteinstellungen“ → Skripteigenschaften → Eigenschaft „TOKEN“
 *     mit dem Schlüssel aus der App (Projekte → Einstellungen → Google) anlegen.
 *  4. Bereitstellen → Neue Bereitstellung → Typ „Web-App“ → Ausführen als: Ich, Zugriff: Jeder
 *     → Bereitstellen → Zugriff erlauben.
 *  5. Die Web-App-URL in der App unter Projekte → Einstellungen → Google eintragen und
 *     „Verbindung testen“ drücken. Dabei merkt sich das Skript die Adresse der App und
 *     schaltet den 10-Minuten-Abgleich ein. (Falls nicht: oben die Funktion „einrichten“ wählen
 *     und auf „Ausführen“ klicken.)
 *  Bei einer neuen Fassung dieses Skripts: Text ersetzen, speichern, Bereitstellen →
 *  Bereitstellungen verwalten → Stift → Version „Neue Version“ → Bereitstellen.
 * Ohne den richtigen Schlüssel macht das Skript nichts.
 */

// Leer lassen, wenn das Skript über die Tabelle (Erweiterungen → Apps Script) angelegt wurde.
// Bei einem eigenständigen Skript hier die ID der Tabelle „Projektliste BIM und CAD“ eintragen
// (der lange Teil der Adresse zwischen /d/ und /edit).
var TABELLE_ID = '';

var STUECK = 500000;              // Base64-Zeichen je Übertragung an die App
var MAX_PLAN = 15 * 1024 * 1024;  // größere Dateien bleiben nur im Drive (Link in der App)
var MARKE = 'Auftragsmanager';    // Beschreibung der Dateien, die das Skript selbst ablegt

function tabelle() { return TABELLE_ID ? SpreadsheetApp.openById(TABELLE_ID) : SpreadsheetApp.getActive(); }
function eigenschaft(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    var token = eigenschaft('TOKEN');
    if (!token || d.token !== token) return antwort({ ok: false, fehler: 'Schlüssel falsch' });
    if (d.app_url && /^https:\/\//.test(d.app_url)) PropertiesService.getScriptProperties().setProperty('APP_URL', d.app_url);
    if (d.aktion === 'test') {
      var ausloeser = '';
      try { ausloeserAnlegen(); ausloeser = 'Abgleich alle 10 Minuten eingeschaltet'; } catch (x) { ausloeser = 'Abgleich bitte einmal mit „einrichten“ einschalten (' + x.message + ')'; }
      return antwort({ ok: true, tabelle: tabelle().getName(), ordner: projekteOrdner().getUrl(), abgleich: ausloeser });
    }
    if (d.aktion === 'projekt') return antwort(projekt(d));
    if (d.aktion === 'datei') return antwort(datei(d));
    if (d.aktion === 'rechnung') return antwort(rechnung(d));
    if (d.aktion === 'beleg') return antwort(beleg(d));
    if (d.aktion === 'abgleich') return antwort(abgleich(60));
    return antwort({ ok: false, fehler: 'unbekannte Aktion' });
  } catch (err) {
    return antwort({ ok: false, fehler: String(err && err.message || err) });
  }
}

function antwort(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// Einmal von Hand ausführen, falls der Abgleich nicht von selbst startet
function einrichten() {
  ausloeserAnlegen();
  Logger.log('Abgleich alle 10 Minuten eingeschaltet. App-Adresse: ' + (eigenschaft('APP_URL') || '(noch unbekannt: in der App „Verbindung testen“ drücken)'));
  if (eigenschaft('APP_URL')) Logger.log(JSON.stringify(abgleich(240)));
}

function ausloeserAnlegen() {
  var alle = ScriptApp.getProjectTriggers();
  for (var i = 0; i < alle.length; i++) if (alle[i].getHandlerFunction() === 'abgleichZeitgesteuert') return;
  ScriptApp.newTrigger('abgleichZeitgesteuert').timeBased().everyMinutes(10).create();
}

function abgleichZeitgesteuert() { abgleich(270); }

function unterordner(eltern, name) {
  var it = eltern.getFoldersByName(name);
  return it.hasNext() ? it.next() : eltern.createFolder(name);
}

function projekteOrdner() {
  var datei = DriveApp.getFileById(tabelle().getId());
  var wurzel = datei.getParents().hasNext() ? datei.getParents().next() : DriveApp.getRootFolder();
  return unterordner(unterordner(wurzel, '01 Planung und Zeichnen'), 'Projekte');
}

function sauber(name) { return String(name || '').replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120); }

function projektOrdner(d) {
  var name = sauber(d.projekt_nr + ' ' + (d.titel || ''));
  if (d.ordner_id) {
    try {
      var f0 = DriveApp.getFolderById(d.ordner_id);
      // Ordner vom Heizlast-Projekt: bekommt jetzt die Projektnummer vorn
      if (d.projekt_nr && f0.getName().indexOf(d.projekt_nr + ' ') !== 0) f0.setName(name);
      return f0;
    } catch (e) { /* neu anlegen */ }
  }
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
  var f = ordner.createFile(blob);
  f.setDescription(MARKE);
  return { ok: true, datei_url: f.getUrl() };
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

// Abschlags- und Stornorechnung: PDF in den Projektordner, Zeile im Blatt „Rechnungen Planung“ (Storno mit Minus).
// Nach einem Storno steht das Projekt wieder auf „beauftragt“, bis die neue Rechnung kommt.
function beleg(d) {
  var ordner = projektOrdner(d);
  var f = datei({ ordner_id: ordner.getId(), name: d.name, base64: d.base64 });
  var r = blatt('Rechnungen Planung', ['Rechnung-Nr.', 'Datum', 'Kunde', 'Anschrift', 'Leistung', 'Betrag €', 'Hinweis']);
  if (!zeileVon(r, d.nummer)) r.appendRow([d.nummer, d.datum, d.kunde || '', d.anschrift || '', d.leistung || '', Number(d.betrag) || 0, 'Projekt ' + d.projekt_nr + ' · aus dem Auftragsmanager']);
  if (d.storno) {
    var b = blatt('Projekte', KOPF_PROJEKTE);
    var z = zeileVon(b, d.projekt_nr);
    if (z) b.getRange(z, 5, 1, 3).setValues([['beauftragt', '', '']]);
  }
  return { ok: true, ordner_id: ordner.getId(), ordner_url: ordner.getUrl(), datei_url: f.datei_url };
}

// =====================================================================
//  Abgleich mit dem Reiter Heizlast der App
// =====================================================================
function app(pfad, methode, daten) {
  var url = eigenschaft('APP_URL');
  if (!url) throw new Error('Adresse der App unbekannt: in der App unter Projekte → Einstellungen → Google „Verbindung testen“ drücken.');
  var opt = { method: methode || 'get', muteHttpExceptions: true, headers: { 'X-Ablage-Token': eigenschaft('TOKEN') } };
  if (daten) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(daten); }
  var r = UrlFetchApp.fetch(url.replace(/\/$/, '') + '/api' + pfad, opt);
  var j;
  try { j = JSON.parse(r.getContentText()); } catch (e) { throw new Error('App antwortet nicht (HTTP ' + r.getResponseCode() + ')'); }
  if (r.getResponseCode() >= 400 || j.fehler) throw new Error(j.fehler || ('HTTP ' + r.getResponseCode()));
  return j;
}

// sekunden = Zeitbudget (ein Lauf darf bei Google höchstens 6 Minuten dauern)
function abgleich(sekunden) {
  var ende = Date.now() + (sekunden || 270) * 1000;
  var zeitDa = function () { return Date.now() < ende; };
  var bericht = { ordner: 0, abgelegt: 0, uebernommen: 0, links: 0, vorschau: 0, fehler: [] };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return { ok: true, laeuft_schon: true };
  try {
    var a = app('/drive/auftrag');
    var ordnerVon = {};
    var oberordner = null;

    // 1. Ordner anlegen
    a.projekte.forEach(function (p) {
      if (!zeitDa()) return;
      try {
        var f = null;
        if (p.ordner_id) { try { f = DriveApp.getFolderById(p.ordner_id); } catch (e) { f = null; } }
        if (!f && p.vorgang_ordner) { try { f = DriveApp.getFolderById(p.vorgang_ordner); } catch (e) { f = null; } }
        if (!f) {
          oberordner = oberordner || projekteOrdner();
          var it = oberordner.getFoldersByName(p.ordner_name);
          f = it.hasNext() ? it.next() : oberordner.createFolder(p.ordner_name);
        }
        if (f.getId() !== p.ordner_id) {
          app('/drive/ordner', 'post', { projekt_id: p.id, ordner_id: f.getId(), url: f.getUrl(), name: f.getName() });
          bericht.ordner++;
        }
        ordnerVon[p.id] = f;
      } catch (e) { bericht.fehler.push(p.name + ': ' + e.message); }
    });

    // 2. Dateien aus der App ablegen (Mail-Anhänge, hochgeladene Pläne)
    a.hoch.forEach(function (d) {
      if (!zeitDa() || !ordnerVon[d.projekt_id]) return;
      try {
        var ordner = ordnerVon[d.projekt_id];
        var b64 = '';
        for (var i = 0; i < d.teile; i++) b64 += app('/drive/teil/' + encodeURIComponent(d.datei_id) + '/' + i).daten;
        var name = sauber(d.name) || 'Datei';
        var gleich = ordner.getFilesByName(name), f = null;
        while (gleich.hasNext()) { var g = gleich.next(); if (g.getDescription() === MARKE + ' ' + d.datei_id) f = g; }
        if (!f) {
          // gleicher Name, anderer Inhalt (z. B. „Grundriss.pdf“ zweimal): Nummer anhängen
          if (ordner.getFilesByName(name).hasNext()) name = name.replace(/(\.[^.]*)?$/, ' (' + d.datei_id.slice(-4) + ')$1');
          f = ordner.createFile(Utilities.newBlob(Utilities.base64Decode(b64), d.typ || 'application/octet-stream', name));
          f.setDescription(MARKE + ' ' + d.datei_id);
        }
        app('/drive/abgelegt', 'post', { datei_id: d.datei_id, projekt_id: d.projekt_id, drive_id: f.getId(), url: f.getUrl(), name: f.getName(), typ: d.typ, groesse: f.getSize() });
        (a.bekannt[d.projekt_id] = a.bekannt[d.projekt_id] || []).push(f.getId());
        bericht.abgelegt++;
      } catch (e) { bericht.fehler.push(d.name + ': ' + e.message); }
    });

    // 3. Neue Dateien, die du selbst in den Ordner gelegt hast (auch eine Ebene Unterordner)
    Object.keys(ordnerVon).forEach(function (pid) {
      if (!zeitDa()) return;
      var bekannt = {};
      (a.bekannt[pid] || []).forEach(function (id) { bekannt[id] = true; });
      dateienIn(ordnerVon[pid], 1).forEach(function (f) {
        if (!zeitDa() || bekannt[f.getId()]) return;
        if (String(f.getDescription() || '').indexOf(MARKE) === 0) return; // legt die App selbst ab (Angebot, Rechnung, Anhänge)
        try {
          var typ = f.getMimeType(), groesse = f.getSize();
          var plan = /^(application\/pdf|image\/(png|jpeg|webp|gif))$/.test(typ) && groesse > 0 && groesse <= MAX_PLAN;
          var b64 = plan ? Utilities.base64Encode(f.getBlob().getBytes()) : '';
          var teile = plan ? Math.ceil(b64.length / STUECK) : 0;
          var r = app('/drive/neu', 'post', { projekt_id: pid, drive_id: f.getId(), url: f.getUrl(), name: f.getName(), typ: typ, groesse: groesse, teile: teile });
          if (r.laden) {
            stueckweise(r.datei_id, b64);
            app('/drive/fertig', 'post', { datei_id: r.datei_id, teile: teile });
            bericht.uebernommen++;
          } else if (!r.schon_da) bericht.links++;
        } catch (e) { bericht.fehler.push(f.getName() + ': ' + e.message); }
      });
    });

    // 4. Seitenbilder zu PDFs (Drive-Vorschau, nur 1. Seite) für die kostenlose Bilderkennung
    if (zeitDa()) {
      var versuche = JSON.parse(eigenschaft('VORSCHAU_VERSUCHE') || '{}');
      app('/drive/vorschau-fehlt').pdfs.forEach(function (p) {
        if (!zeitDa() || (versuche[p.drive_id] || 0) >= 5) return;
        try {
          var bild = vorschauBild(p.drive_id);
          if (!bild) { versuche[p.drive_id] = (versuche[p.drive_id] || 0) + 1; return; }
          var b64 = Utilities.base64Encode(bild.getBytes());
          var teile = Math.ceil(b64.length / STUECK);
          var typ = /png/.test(bild.getContentType()) ? 'image/png' : 'image/jpeg';
          var r = app('/drive/neu', 'post', { projekt_id: p.projekt_id, drive_id: 'vorschau-' + p.drive_id, vorschau_von: p.drive_id,
            name: p.name.replace(/\.pdf$/i, '') + ' (Seite 1).' + (typ === 'image/png' ? 'png' : 'jpg'), typ: typ, groesse: bild.getBytes().length, teile: teile });
          if (r.laden) { stueckweise(r.datei_id, b64); app('/drive/fertig', 'post', { datei_id: r.datei_id, teile: teile }); bericht.vorschau++; }
        } catch (e) { versuche[p.drive_id] = (versuche[p.drive_id] || 0) + 1; bericht.fehler.push('Vorschau ' + p.name + ': ' + e.message); }
      });
      PropertiesService.getScriptProperties().setProperty('VORSCHAU_VERSUCHE', JSON.stringify(versuche).slice(0, 8000));
    }
  } catch (e) {
    bericht.fehler.push(e.message);
  } finally {
    lock.releaseLock();
  }
  bericht.ok = !bericht.fehler.length;
  if (bericht.fehler.length) console.log('Abgleich: ' + bericht.fehler.join(' | '));
  return bericht;
}

function stueckweise(dateiId, b64) {
  for (var i = 0; i * STUECK < b64.length; i++) {
    app('/drive/teil/' + encodeURIComponent(dateiId) + '/' + i, 'put', { daten: b64.slice(i * STUECK, (i + 1) * STUECK) });
  }
}

function dateienIn(ordner, tiefe) {
  var aus = [], it = ordner.getFiles();
  while (it.hasNext()) aus.push(it.next());
  if (tiefe > 0) { var u = ordner.getFolders(); while (u.hasNext()) aus = aus.concat(dateienIn(u.next(), tiefe - 1)); }
  return aus;
}

// Vorschaubild einer Drive-Datei in großer Auflösung (2000 px). null = noch keine Vorschau da.
function vorschauBild(id) {
  var kopf = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  var r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?fields=thumbnailLink', { headers: kopf, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return null;
  var link = JSON.parse(r.getContentText()).thumbnailLink;
  if (!link) return null;
  link = link.replace(/=s\d+$/, '=s2000');
  var b = UrlFetchApp.fetch(link, { headers: kopf, muteHttpExceptions: true });
  if (b.getResponseCode() !== 200) b = UrlFetchApp.fetch(link, { muteHttpExceptions: true });
  if (b.getResponseCode() !== 200) return null;
  return b.getBlob();
}
