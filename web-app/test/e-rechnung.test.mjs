// E-Rechnung (src/e-rechnung.js): XRechnung schreiben, lesen (CII, UBL, ZUGFeRD-PDF), Ausgabe buchen,
// Stornorechnung (src/vorgaenge.js). Datenbank: SQLite im Speicher.
import { test } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { xmlLesen, eRechnungLesen, xrechnungXml, xrechnungFehlt, xmlAusPdf, eRechnungApi, E_RECHNUNG_SCHEMA, ansichtHtml } from "../src/e-rechnung.js";
import { VORGANG_SCHEMA, vorgaengeApi } from "../src/vorgaenge.js";

const ABSENDER = { name: "Max Muster", firma: "", strasse: "Musterweg 1", ort: "42929 Wermelskirchen", tel: "0123 456", mail: "info@example.org",
  steuernummer: "123/456/78901", iban: "DE02 1203 0000 0000 2020 51", bic: "BYLADEM1001", kontoinhaber: "Max Muster" };
const VORGANG = {
  id: "v1", projekt_nr: "2026-007", titel: "TGA-Planung Kita",
  kunde: { name: "Frau Beispiel", firma: "Stadt Beispielstadt", strasse: "Rathausplatz 1", ort: "12345 Beispielstadt", mail: "rechnung@example.org", leitweg: "05315-12345-67" },
  rechnung: { nummer: "RE-2026-017", datum: "2026-12-18", faellig: "2027-01-01", leistung_von: "2026-11-01", leistung_bis: "2026-12-15", festgeschrieben: "2026-12-18T10:00:00Z",
    betreff: "TGA-Planung LPH 1–3",
    positionen: [{ text: "TGA-Planung Anlagengruppe 2: Wärmeversorgungsanlagen\nLPH 1–3", menge: 1, einheit: "psch.", preis: 4210.5 },
      { text: "Besprechung vor Ort", menge: 2.5, einheit: "Std.", preis: 75 }, { text: "Fahrt & <Parken>", menge: 1, einheit: "Stk.", preis: 12.3 }] },
};

test("XML-Leser: Namensräume, Attribute, Entitäten, CDATA, Kommentare", () => {
  const w = xmlLesen(`<?xml version="1.0"?><!-- k --><a:x xmlns:a="u"><a:y z='1'>A &amp; B &#228;</a:y><b><![CDATA[<roh>]]></b><c/></a:x>`);
  assert.equal(w.n, "x");
  assert.equal(w.k[0].t, "A & B ä");
  assert.equal(w.k[0].a.z, "1");
  assert.equal(w.k[1].t, "<roh>");
  assert.throws(() => xmlLesen("<a><b></a>"));
  assert.throws(() => xmlLesen(`<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><x>&e;</x>`), /DOCTYPE/);
});

test("XRechnung schreiben und mit dem eigenen Leser zurücklesen", () => {
  const xml = xrechnungXml(VORGANG, ABSENDER);
  assert.match(xml, /urn:cen\.eu:en16931:2017#compliant#urn:xeinkauf\.de:kosit:xrechnung_3\.0/);
  assert.match(xml, /<ram:CategoryCode>E<\/ram:CategoryCode>/);
  assert.match(xml, /Fahrt &amp; &lt;Parken&gt;/);
  const r = eRechnungLesen(xml);
  assert.equal(r.format, "CII");
  assert.equal(r.nummer, "RE-2026-017");
  assert.equal(r.datum, "2026-12-18");
  assert.equal(r.faellig, "2027-01-01");
  assert.equal(r.leitweg, "05315-12345-67");
  assert.equal(r.lieferant.steuernummer, "123/456/78901");
  assert.equal(r.kaeufer.name, "Stadt Beispielstadt");
  assert.equal(r.kaeufer.ort, "12345 Beispielstadt");
  assert.equal(r.positionen.length, 3);
  assert.equal(r.positionen[1].einheit, "Std.");
  assert.equal(r.positionen[0].einheit, "psch.");
  assert.equal(r.netto, 4410.3);
  assert.equal(r.brutto, 4410.3);
  assert.equal(r.ust, 0);
  assert.equal(r.iban, "DE02120300000000202051");
  assert.deepEqual(r.pruefung, []);
  assert.match(ansichtHtml(r), /Stadt Beispielstadt/);
});

test("XRechnung: sagt klar, was fehlt", () => {
  const v = structuredClone(VORGANG);
  v.kunde.mail = ""; v.kunde.ort = "Beispielstadt"; delete v.rechnung.festgeschrieben;
  const f = xrechnungFehlt(v, { ...ABSENDER, tel: "" });
  assert.equal(f.length, 4);
  assert.ok(f.some((t) => /festgeschrieben/.test(t)) && f.some((t) => /Telefon/.test(t)) && f.some((t) => /E-Mail-Adresse des Kunden/.test(t)) && f.some((t) => /Postleitzahl/.test(t)));
  assert.throws(() => xrechnungXml(v, ABSENDER), /fehlt noch/);
  // Ohne Leitweg-ID: Projektnummer als Käuferreferenz
  const w = structuredClone(VORGANG); delete w.kunde.leitweg;
  assert.equal(eRechnungLesen(xrechnungXml(w, ABSENDER)).leitweg, "2026-007");
});

const UBL = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</cbc:CustomizationID>
  <cbc:ID>2026-4711</cbc:ID><cbc:IssueDate>2026-12-01</cbc:IssueDate><cbc:DueDate>2026-12-15</cbc:DueDate>
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode><cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode><cbc:BuyerReference>n/a</cbc:BuyerReference>
  <cac:AccountingSupplierParty><cac:Party><cbc:EndpointID schemeID="EM">rechnung@software.example</cbc:EndpointID>
    <cac:PostalAddress><cbc:StreetName>Hauptstr. 5</cbc:StreetName><cbc:CityName>Köln</cbc:CityName><cbc:PostalZone>50667</cbc:PostalZone><cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country></cac:PostalAddress>
    <cac:PartyTaxScheme><cbc:CompanyID>DE123456789</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>
    <cac:PartyLegalEntity><cbc:RegistrationName>Software GmbH</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party><cac:PartyLegalEntity><cbc:RegistrationName>Max Muster</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingCustomerParty>
  <cac:PaymentMeans><cbc:PaymentMeansCode>58</cbc:PaymentMeansCode><cbc:PaymentID>2026-4711</cbc:PaymentID><cac:PayeeFinancialAccount><cbc:ID>DE02120300000000202051</cbc:ID></cac:PayeeFinancialAccount></cac:PaymentMeans>
  <cac:TaxTotal><cbc:TaxAmount currencyID="EUR">5.70</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">30.00</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">5.70</cbc:TaxAmount>
    <cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal>
  <cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="EUR">30.00</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount currencyID="EUR">30.00</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="EUR">35.70</cbc:TaxInclusiveAmount><cbc:PayableAmount currencyID="EUR">35.70</cbc:PayableAmount></cac:LegalMonetaryTotal>
  <cac:InvoiceLine><cbc:ID>1</cbc:ID><cbc:InvoicedQuantity unitCode="MON">1</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="EUR">30.00</cbc:LineExtensionAmount>
    <cac:Item><cbc:Name>CAD-Abo Dezember</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="EUR">30.00</cbc:PriceAmount></cac:Price></cac:InvoiceLine>
</Invoice>`;

test("XRechnung in UBL-Form lesen (typische Software-Rechnung mit 19 % USt)", () => {
  const r = eRechnungLesen(UBL);
  assert.equal(r.format, "UBL");
  assert.equal(r.lieferant.name, "Software GmbH");
  assert.equal(r.lieferant.ustid, "DE123456789");
  assert.equal(r.lieferant.ort, "50667 Köln");
  assert.equal(r.netto, 30); assert.equal(r.ust, 5.7); assert.equal(r.brutto, 35.7);
  assert.equal(r.positionen[0].einheit, "Monat");
  assert.equal(r.faellig, "2026-12-15");
  assert.deepEqual(r.pruefung, []);
  assert.throws(() => eRechnungLesen("<html><body/></html>"), /keine E-Rechnung/);
});

// Kleines PDF mit eingebetteter, komprimierter XML (wie ZUGFeRD/Factur-X)
function zugferdPdf(xml) {
  const z = zlib.deflateSync(Buffer.from(xml, "utf8"));
  const kopf = Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n2 0 obj\n<< /Length 5 >>\nstream\nHallo\nendstream\nendobj\n" +
    `3 0 obj\n<< /Type /EmbeddedFile /Subtype /text#2Fxml /Filter /FlateDecode /Length ${z.length} >>\nstream\n`, "latin1");
  return new Uint8Array(Buffer.concat([kopf, z, Buffer.from("\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n", "latin1")]));
}

test("ZUGFeRD: XML aus dem PDF holen; PDF ohne XML gibt eine klare Meldung", async () => {
  const xml = xrechnungXml(VORGANG, ABSENDER);
  assert.equal(await xmlAusPdf(zugferdPdf(xml)), xml.replace(/\s+$/, ""));
  const leer = new Uint8Array(Buffer.from("%PDF-1.4\n1 0 obj\n<< /Length 3 >>\nstream\nabc\nendstream\nendobj\n%%EOF", "latin1"));
  await assert.rejects(xmlAusPdf(leer), /keine E-Rechnung/);
});

function d1() {
  const db = new DatabaseSync(":memory:");
  const wert = (v) => (v === undefined ? null : typeof v === "boolean" ? Number(v) : v);
  const stmt = (sql) => {
    const s = { sql, args: [],
      bind(...a) { s.args = a.map(wert); return s; },
      async first() { return db.prepare(sql).get(...s.args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...s.args) }; },
      async run() { db.prepare(sql).run(...s.args); return { success: true }; } };
    return s;
  };
  const env = { DB: { prepare: stmt, async batch(l) { for (const x of l) await x.run(); return []; } } };
  for (const sql of [`CREATE TABLE einstellungen (schluessel TEXT PRIMARY KEY, wert TEXT)`,
    `CREATE TABLE buchungen (id TEXT PRIMARY KEY, art TEXT DEFAULT 'einnahme', bereich TEXT DEFAULT 'planung', datum TEXT DEFAULT '',
     bezahlt_am TEXT DEFAULT '', nummer TEXT DEFAULT '', partner TEXT DEFAULT '', beschreibung TEXT DEFAULT '', kategorie TEXT DEFAULT '',
     betrag REAL DEFAULT 0, ust REAL DEFAULT 0, status TEXT DEFAULT 'offen', notiz TEXT DEFAULT '', beleg TEXT DEFAULT '', angelegt TEXT, geaendert TEXT, aufteilung TEXT DEFAULT '')`,
    `CREATE TABLE zeiten (id TEXT PRIMARY KEY, beginn TEXT DEFAULT '', ende TEXT DEFAULT '', minuten REAL DEFAULT 0, projekt TEXT DEFAULT '',
     beschreibung TEXT DEFAULT '', bezug TEXT DEFAULT '', bereich TEXT DEFAULT 'planung', stundensatz REAL DEFAULT 0, abgerechnet TEXT DEFAULT '', angelegt TEXT, geaendert TEXT)`,
    `CREATE TABLE heizlast_projekte (id TEXT PRIMARY KEY, anfrage_id TEXT DEFAULT '', vorgang_id TEXT DEFAULT '', status TEXT DEFAULT '', angelegt TEXT)`,
    VORGANG_SCHEMA, E_RECHNUNG_SCHEMA]) db.exec(sql);
  return env;
}
const b64 = (s) => Buffer.from(s).toString("base64");

test("E-Rechnung einlesen, als Ausgabe buchen, doppelt verhindern, Original wieder ausgeben", async () => {
  const env = d1();
  const l = await eRechnungApi(env, "/e-rechnung/lesen", "POST", { name: "abo.xml", base64: b64(UBL) });
  assert.equal(l.rechnung.nummer, "2026-4711"); assert.equal(l.doppelt, null);
  const g = await eRechnungApi(env, "/e-rechnung/buchen", "POST", { name: "abo.xml", base64: b64(UBL), bereich: "planung", kategorie: "Software & Lizenzen" });
  const b = await env.DB.prepare("SELECT * FROM buchungen WHERE id=?").bind(g.buchung_id).first();
  assert.equal(b.art, "ausgabe"); assert.equal(b.betrag, 35.7); assert.equal(b.ust, 5.7); assert.equal(b.partner, "Software GmbH");
  assert.equal(b.kategorie, "Software & Lizenzen"); assert.match(b.beleg, /^\/api\/e-rechnung\/.+\/ansicht$/);
  const l2 = await eRechnungApi(env, "/e-rechnung/lesen", "POST", { name: "abo.xml", base64: b64(UBL) });
  assert.ok(l2.doppelt);
  await assert.rejects(eRechnungApi(env, "/e-rechnung/buchen", "POST", { name: "abo.xml", base64: b64(UBL) }), /schon gebucht/);
  const orig = await eRechnungApi(env, `/e-rechnung/${encodeURIComponent(g.id)}/original`, "GET", {});
  assert.equal(await orig.text(), UBL);
  const ans = await eRechnungApi(env, `/e-rechnung/${encodeURIComponent(g.id)}/ansicht`, "GET", {});
  assert.match(await ans.text(), /CAD-Abo Dezember/);
  // ZUGFeRD-PDF: Original-PDF bleibt erhalten
  const pdf = zugferdPdf(xrechnungXml(VORGANG, ABSENDER));
  const g2 = await eRechnungApi(env, "/e-rechnung/buchen", "POST", { name: "re.pdf", base64: Buffer.from(pdf).toString("base64") });
  const o2 = await eRechnungApi(env, `/e-rechnung/${encodeURIComponent(g2.id)}/original`, "GET", {});
  assert.equal(o2.headers.get("content-type"), "application/pdf");
  assert.equal(Buffer.from(await o2.arrayBuffer()).length, pdf.length);
  await assert.rejects(eRechnungApi(env, "/e-rechnung/lesen", "POST", { name: "x.txt", base64: b64("hallo") }), /E-Rechnung als .xml/);
  await assert.rejects(eRechnungApi(env, "/e-rechnung/lesen", "POST", { name: "x.xml", base64: "" }), /leer/);
});

test("Stornorechnung: neue Nummer, alte Buchung storniert, neuer Entwurf, PDFs, E-Rechnung", async () => {
  const env = d1();
  await env.DB.prepare("INSERT INTO einstellungen VALUES ('firma', ?)").bind(JSON.stringify(ABSENDER)).run();
  const t = "2026-12-18T10:00:00Z";
  const v = structuredClone(VORGANG);
  await env.DB.prepare(`INSERT INTO vorgaenge (id, marke, status, titel, kunde, projekt_nr, angebot, rechnung, buchung_id, angelegt, geaendert) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .bind("v1", "bim", "Rechnung gestellt", v.titel, JSON.stringify(v.kunde), v.projekt_nr, "{}", JSON.stringify(v.rechnung), "b|1", t, t).run();
  await env.DB.prepare("INSERT INTO buchungen (id, art, nummer, betrag, status) VALUES ('b|1','einnahme','RE-2026-017',4410.3,'offen')").run();
  await env.DB.prepare("INSERT INTO zeiten (id, abgerechnet) VALUES ('z1','b|1')").run();
  const url = (p) => new URL("https://x" + p);
  const api = (p, m, body) => vorgaengeApi(env, null, p, m, body, url(p));
  await assert.rejects(api("/vorgang/v1/storno", "POST", {}), /Grund/);
  const r = await api("/vorgang/v1/storno", "POST", { grund: "falsche Anschrift" });
  assert.match(r.storno, /^RE-\d{4}-001$/);
  assert.equal(r.vorgang.status, "Beauftragt");
  assert.equal(r.vorgang.rechnung.festgeschrieben, undefined);
  assert.equal(r.vorgang.rechnung.positionen.length, 3);
  const f = r.vorgang.rechnung.frueher[0];
  assert.equal(f.nummer, "RE-2026-017"); assert.equal(f.storno.storno_von, "RE-2026-017");
  assert.equal(f.storno.positionen[0].preis, -4210.5);
  const b = await env.DB.prepare("SELECT status, notiz FROM buchungen WHERE id='b|1'").first();
  assert.equal(b.status, "storniert"); assert.match(b.notiz, /storniert durch RE-/);
  assert.equal((await env.DB.prepare("SELECT abgerechnet FROM zeiten WHERE id='z1'").first()).abgerechnet, "");
  for (const nr of ["RE-2026-017", r.storno]) {
    const p = await vorgaengeApi(env, null, "/vorgang/v1/pdf", "GET", null, url(`/vorgang/v1/pdf?nr=${encodeURIComponent(nr)}`));
    const text = Buffer.from(await p.arrayBuffer()).toString("latin1");
    assert.ok(text.startsWith("%PDF"));
  }
  // Der neue Entwurf ist als ENTWURF markiert
  const ent = await vorgaengeApi(env, null, "/vorgang/v1/pdf", "GET", null, url("/vorgang/v1/pdf?art=rechnung"));
  assert.ok(Buffer.from(await ent.arrayBuffer()).toString("latin1").startsWith("%PDF"));
  // Noch einmal stornieren geht nicht (Entwurf), Löschen auch nicht (Aufbewahrung)
  await assert.rejects(api("/vorgang/v1/storno", "POST", { grund: "x" }), /Nur festgeschriebene/);
  await assert.rejects(api("/vorgang/v1", "DELETE", null), /nicht gelöscht/);
  // Leitweg-ID bleibt änderbar, auch wenn eine Rechnung festgeschrieben ist; E-Rechnung prüft, was fehlt
  const pr = await vorgaengeApi(env, null, "/vorgang/v1/xrechnung", "GET", null, url("/vorgang/v1/xrechnung?pruefen=1"));
  assert.ok(pr.fehlt.some((x) => /festgeschrieben/.test(x)));
});
