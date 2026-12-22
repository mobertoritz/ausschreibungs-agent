// =====================================================================
//  E-Rechnung: lesen (XRechnung UBL/CII, ZUGFeRD/Factur-X-PDF) und schreiben (XRechnung 3.0, CII)
//  - Seit 1.1.2025 muss jedes Unternehmen E-Rechnungen empfangen und die Originaldatei aufbewahren
//    können, auch Kleinunternehmer. Lesen → lesbare Ansicht → Ausgabe im Reiter Geld, Original bleibt gespeichert.
//  - Schreiben: Behörden (Bund, viele Länder/Kommunen) verlangen XRechnung. Kleinunternehmer müssen
//    nicht, dürfen aber. Steuer-Kategorie „E“ (befreit) mit Hinweis auf § 19 UStG.
//  Ohne fremde Bibliothek: kleiner XML-Leser unten, nur was Rechnungen brauchen.
// =====================================================================
import { NutzerFehler } from "./fehler.js";
import { posSumme, summe } from "./beleg-pdf.js";

// ---------------------------------------------------------------------
//  Kleiner XML-Leser: Elemente, Attribute, Text, CDATA, Kommentare, Entitäten.
//  Knoten: { n: lokaler Name ohne Präfix, a: Attribute, k: Kinder, t: Text }
// ---------------------------------------------------------------------
const ENT = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const entitaeten = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e] ?? m));
const lokal = (n) => n.slice(n.indexOf(":") + 1);

export function xmlLesen(text) {
  const s = String(text || "").replace(/^\uFEFF/, "");
  const wurzel = { n: "#", a: {}, k: [], t: "" };
  const stapel = [wurzel];
  let i = 0;
  while (i < s.length) {
    const lt = s.indexOf("<", i);
    const oben = stapel[stapel.length - 1];
    if (lt < 0) { oben.t += entitaeten(s.slice(i)); break; }
    if (lt > i) oben.t += entitaeten(s.slice(i, lt));
    if (s.startsWith("<!--", lt)) { const e = s.indexOf("-->", lt); if (e < 0) throw new Error("Kommentar nicht geschlossen"); i = e + 3; continue; }
    if (s.startsWith("<![CDATA[", lt)) { const e = s.indexOf("]]>", lt); if (e < 0) throw new Error("CDATA nicht geschlossen"); oben.t += s.slice(lt + 9, e); i = e + 3; continue; }
    if (s.startsWith("<?", lt)) { const e = s.indexOf("?>", lt); if (e < 0) throw new Error("Kopfzeile nicht geschlossen"); i = e + 2; continue; }
    if (s.startsWith("<!", lt)) throw new Error("DOCTYPE wird aus Sicherheitsgründen nicht gelesen");
    const gt = s.indexOf(">", lt);
    if (gt < 0) throw new Error("Tag nicht geschlossen");
    let tag = s.slice(lt + 1, gt);
    if (tag[0] === "/") {
      const name = lokal(tag.slice(1).trim());
      const k = stapel.pop();
      if (!k || k.n !== name || stapel.length === 0) throw new Error(`Unerwartetes Ende </${name}>`);
      i = gt + 1; continue;
    }
    const zu = tag.endsWith("/");
    if (zu) tag = tag.slice(0, -1);
    const m = tag.match(/^([^\s]+)/);
    if (!m) throw new Error("Leerer Tag");
    const knoten = { n: lokal(m[1]), a: {}, k: [], t: "" };
    for (const am of tag.slice(m[1].length).matchAll(/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) knoten.a[lokal(am[1])] = entitaeten(am[3] ?? am[4] ?? "");
    oben.k.push(knoten);
    if (!zu) stapel.push(knoten);
    i = gt + 1;
  }
  if (stapel.length !== 1) throw new Error(`<${stapel[stapel.length - 1].n}> nicht geschlossen`);
  const el = wurzel.k[0];
  if (!el) throw new Error("Kein XML-Inhalt");
  return el;
}

// Pfad aus lokalen Namen, z. B. "SellerTradeParty/PostalTradeAddress/CityName"
export function alle(knoten, pfad) {
  let ebene = [knoten];
  for (const teil of pfad.split("/")) ebene = ebene.flatMap((x) => x.k.filter((c) => c.n === teil));
  return ebene;
}
const eins = (k, p) => (k ? alle(k, p)[0] : null);
const txt = (k, p) => { const x = p ? eins(k, p) : k; return x ? x.t.trim() : ""; };
const zahl = (s) => { const n = parseFloat(String(s || "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const runde = (n) => Math.round((Number(n) || 0) * 100) / 100;
// CII-Datum "20261218" (Format 102) oder UBL "2026-12-18" → "2026-12-18"
const datum = (s) => { s = String(s || "").trim(); const m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}` : ""; };

const EINHEITEN = { C62: "Stk.", H87: "Stk.", HUR: "Std.", LS: "psch.", DAY: "Tag", MON: "Monat", KGM: "kg", MTR: "m", MTK: "m²", LTR: "l", KMT: "km", XPP: "Stk.", ANN: "Jahr", MIN: "Min." };
const ART = { 380: "Rechnung", 381: "Gutschrift", 384: "Rechnungskorrektur", 389: "Gutschrift (Selbstfakturierung)", 326: "Teilrechnung", 875: "Teilrechnung (Bau)", 876: "Teilschlussrechnung (Bau)", 877: "Schlussrechnung (Bau)" };

// ---------------------------------------------------------------------
//  Lesen: XML-Text → einheitliches Objekt
// ---------------------------------------------------------------------
export function eRechnungLesen(xmlText) {
  let w;
  try { w = xmlLesen(xmlText); } catch (e) { throw new NutzerFehler("Die Datei ist kein lesbares XML: " + e.message); }
  if (w.n === "CrossIndustryInvoice") return ciiLesen(w);
  if (w.n === "Invoice" || w.n === "CreditNote") return ublLesen(w);
  throw new NutzerFehler(`Das ist keine E-Rechnung (gefunden: <${w.n}>). Erwartet wird XRechnung oder ZUGFeRD.`);
}

function ciiLesen(w) {
  const doc = eins(w, "ExchangedDocument");
  const tx = eins(w, "SupplyChainTradeTransaction");
  const ag = eins(tx, "ApplicableHeaderTradeAgreement");
  const st = eins(tx, "ApplicableHeaderTradeSettlement");
  const sum = eins(st, "SpecifiedTradeSettlementHeaderMonetarySummation");
  const partei = (p) => p ? {
    name: txt(p, "Name"),
    strasse: [txt(p, "PostalTradeAddress/LineOne"), txt(p, "PostalTradeAddress/LineTwo")].filter(Boolean).join(", "),
    ort: [txt(p, "PostalTradeAddress/PostcodeCode"), txt(p, "PostalTradeAddress/CityName")].filter(Boolean).join(" "),
    land: txt(p, "PostalTradeAddress/CountryID"),
    ustid: alle(p, "SpecifiedTaxRegistration/ID").filter((x) => x.a.schemeID === "VA").map((x) => x.t.trim())[0] || "",
    steuernummer: alle(p, "SpecifiedTaxRegistration/ID").filter((x) => x.a.schemeID === "FC").map((x) => x.t.trim())[0] || "",
    mail: txt(p, "URIUniversalCommunication/URIID") || txt(p, "DefinedTradeContact/EmailURIUniversalCommunication/URIID"),
    tel: txt(p, "DefinedTradeContact/TelephoneUniversalCommunication/CompleteNumber"),
    kontakt: txt(p, "DefinedTradeContact/PersonName"),
  } : {};
  const zm = alle(st, "SpecifiedTradeSettlementPaymentMeans");
  const konto = zm.map((z) => ({ iban: txt(z, "PayeePartyCreditorFinancialAccount/IBANID"), bic: txt(z, "PayeeSpecifiedCreditorFinancialInstitution/BICID"),
    inhaber: txt(z, "PayeePartyCreditorFinancialAccount/AccountName") })).find((z) => z.iban) || {};
  const positionen = alle(tx, "IncludedSupplyChainTradeLineItem").map((l) => {
    const menge = eins(l, "SpecifiedLineTradeDelivery/BilledQuantity");
    const preisK = eins(l, "SpecifiedLineTradeAgreement/NetPriceProductTradePrice");
    const basis = zahl(txt(preisK, "BasisQuantity")) || 1;
    return {
      text: [txt(l, "SpecifiedTradeProduct/Name"), txt(l, "SpecifiedTradeProduct/Description")].filter(Boolean).join(" – "),
      menge: zahl(menge && menge.t), einheit: EINHEITEN[menge && menge.a.unitCode] || (menge && menge.a.unitCode) || "",
      preis: runde(zahl(txt(preisK, "ChargeAmount")) / basis),
      netto: runde(zahl(txt(l, "SpecifiedLineTradeSettlement/SpecifiedTradeSettlementLineMonetarySummation/LineTotalAmount"))),
      ust_satz: zahl(txt(l, "SpecifiedLineTradeSettlement/ApplicableTradeTax/RateApplicablePercent")),
    };
  });
  const steuern = alle(st, "ApplicableTradeTax").map((t) => ({ satz: zahl(txt(t, "RateApplicablePercent")), basis: runde(zahl(txt(t, "BasisAmount"))),
    betrag: runde(zahl(txt(t, "CalculatedAmount"))), kategorie: txt(t, "CategoryCode"), grund: txt(t, "ExemptionReason") }));
  // TaxTotalAmount kann zweimal vorkommen (Rechnungs- und Buchungswährung): die in Rechnungswährung nehmen
  const waehrung = txt(st, "InvoiceCurrencyCode") || "EUR";
  const ustK = alle(sum, "TaxTotalAmount");
  const ust = runde(zahl((ustK.find((x) => !x.a.currencyID || x.a.currencyID === waehrung) || ustK[0] || { t: "" }).t));
  const typ = txt(doc, "TypeCode");
  return fertig({
    format: "CII", profil: txt(w, "ExchangedDocumentContext/GuidelineSpecifiedDocumentContextParameter/ID"),
    typ, art: ART[typ] || "Rechnung", nummer: txt(doc, "ID"), datum: datum(txt(doc, "IssueDateTime/DateTimeString")),
    faellig: datum(txt(st, "SpecifiedTradePaymentTerms/DueDateDateTime/DateTimeString")),
    zahlungsbedingungen: alle(st, "SpecifiedTradePaymentTerms/Description").map((x) => x.t.trim()).filter(Boolean).join(" "),
    leistung_von: datum(txt(st, "BillingSpecifiedPeriod/StartDateTime/DateTimeString")),
    leistung_bis: datum(txt(st, "BillingSpecifiedPeriod/EndDateTime/DateTimeString")) || datum(txt(tx, "ApplicableHeaderTradeDelivery/ActualDeliverySupplyChainEvent/OccurrenceDateTime/DateTimeString")),
    lieferant: partei(eins(ag, "SellerTradeParty")), kaeufer: partei(eins(ag, "BuyerTradeParty")),
    leitweg: txt(ag, "BuyerReference"), bestellung: txt(ag, "BuyerOrderReferencedDocument/IssuerAssignedID"),
    waehrung, netto: runde(zahl(txt(sum, "TaxBasisTotalAmount"))), ust,
    brutto: runde(zahl(txt(sum, "GrandTotalAmount"))), zahlbetrag: runde(zahl(txt(sum, "DuePayableAmount"))),
    bereits_bezahlt: runde(zahl(txt(sum, "TotalPrepaidAmount"))),
    ...konto, verwendungszweck: txt(st, "PaymentReference"),
    hinweise: alle(doc, "IncludedNote/Content").map((x) => x.t.trim()).filter(Boolean),
    positionen, steuern,
  });
}

function ublLesen(w) {
  const gutschrift = w.n === "CreditNote";
  const zeile = gutschrift ? "CreditNoteLine" : "InvoiceLine";
  const mengeN = gutschrift ? "CreditedQuantity" : "InvoicedQuantity";
  const partei = (p) => p ? {
    name: txt(p, "Party/PartyLegalEntity/RegistrationName") || txt(p, "Party/PartyName/Name"),
    strasse: [txt(p, "Party/PostalAddress/StreetName"), txt(p, "Party/PostalAddress/AdditionalStreetName")].filter(Boolean).join(", "),
    ort: [txt(p, "Party/PostalAddress/PostalZone"), txt(p, "Party/PostalAddress/CityName")].filter(Boolean).join(" "),
    land: txt(p, "Party/PostalAddress/Country/IdentificationCode"),
    ustid: alle(p, "Party/PartyTaxScheme").filter((x) => txt(x, "TaxScheme/ID") === "VAT").map((x) => txt(x, "CompanyID"))[0] || "",
    steuernummer: alle(p, "Party/PartyTaxScheme").filter((x) => txt(x, "TaxScheme/ID") !== "VAT").map((x) => txt(x, "CompanyID"))[0] || "",
    mail: txt(p, "Party/EndpointID") || txt(p, "Party/Contact/ElectronicMail"),
    tel: txt(p, "Party/Contact/Telephone"), kontakt: txt(p, "Party/Contact/Name"),
  } : {};
  const zm = alle(w, "PaymentMeans");
  const konto = zm.map((z) => ({ iban: txt(z, "PayeeFinancialAccount/ID"), bic: txt(z, "PayeeFinancialAccount/FinancialInstitutionBranch/ID"),
    inhaber: txt(z, "PayeeFinancialAccount/Name") })).find((z) => z.iban) || {};
  const sum = eins(w, "LegalMonetaryTotal");
  const positionen = alle(w, zeile).map((l) => {
    const menge = eins(l, mengeN);
    const basis = zahl(txt(l, "Price/BaseQuantity")) || 1;
    return {
      text: [txt(l, "Item/Name"), txt(l, "Item/Description")].filter(Boolean).join(" – "),
      menge: zahl(menge && menge.t), einheit: EINHEITEN[menge && menge.a.unitCode] || (menge && menge.a.unitCode) || "",
      preis: runde(zahl(txt(l, "Price/PriceAmount")) / basis), netto: runde(zahl(txt(l, "LineExtensionAmount"))),
      ust_satz: zahl(txt(l, "Item/ClassifiedTaxCategory/Percent")),
    };
  });
  const waehrung = txt(w, "DocumentCurrencyCode") || "EUR";
  const tt = alle(w, "TaxTotal").find((t) => { const a = eins(t, "TaxAmount"); return a && (!a.a.currencyID || a.a.currencyID === waehrung); }) || eins(w, "TaxTotal");
  const steuern = tt ? alle(tt, "TaxSubtotal").map((t) => ({ satz: zahl(txt(t, "TaxCategory/Percent")), basis: runde(zahl(txt(t, "TaxableAmount"))),
    betrag: runde(zahl(txt(t, "TaxAmount"))), kategorie: txt(t, "TaxCategory/ID"), grund: txt(t, "TaxCategory/TaxExemptionReason") })) : [];
  const typ = txt(w, gutschrift ? "CreditNoteTypeCode" : "InvoiceTypeCode") || (gutschrift ? "381" : "380");
  return fertig({
    format: "UBL", profil: txt(w, "CustomizationID"), typ, art: ART[typ] || (gutschrift ? "Gutschrift" : "Rechnung"),
    nummer: txt(w, "ID"), datum: datum(txt(w, "IssueDate")),
    faellig: datum(txt(w, "DueDate") || txt(w, "PaymentMeans/PaymentDueDate")),
    zahlungsbedingungen: alle(w, "PaymentTerms/Note").map((x) => x.t.trim()).filter(Boolean).join(" "),
    leistung_von: datum(txt(w, "InvoicePeriod/StartDate")), leistung_bis: datum(txt(w, "InvoicePeriod/EndDate") || txt(w, "Delivery/ActualDeliveryDate")),
    lieferant: partei(eins(w, "AccountingSupplierParty")), kaeufer: partei(eins(w, "AccountingCustomerParty")),
    leitweg: txt(w, "BuyerReference"), bestellung: txt(w, "OrderReference/ID"),
    waehrung, netto: runde(zahl(txt(sum, "TaxExclusiveAmount"))), ust: runde(zahl(tt ? txt(tt, "TaxAmount") : 0)),
    brutto: runde(zahl(txt(sum, "TaxInclusiveAmount"))), zahlbetrag: runde(zahl(txt(sum, "PayableAmount"))),
    bereits_bezahlt: runde(zahl(txt(sum, "PrepaidAmount"))),
    ...konto, verwendungszweck: txt(w, "PaymentMeans/PaymentID"),
    hinweise: alle(w, "Note").map((x) => x.t.trim()).filter(Boolean),
    positionen, steuern,
  });
}

// Prüfen, was für Mo zählt: Pflichtangaben da? Summen stimmig?
function fertig(r) {
  const p = [];
  if (!r.nummer) p.push("Rechnungsnummer fehlt");
  if (!r.datum) p.push("Rechnungsdatum fehlt");
  if (!r.lieferant.name) p.push("Name des Lieferanten fehlt");
  if (!r.brutto && !r.zahlbetrag) p.push("Kein Rechnungsbetrag gefunden");
  const summePos = runde(r.positionen.reduce((s, x) => s + x.netto, 0));
  if (r.positionen.length && r.netto && Math.abs(summePos - r.netto) > 0.05 && !r.hinweise.some((h) => /rabatt|zuschlag/i.test(h)))
    p.push(`Positionen ergeben ${summePos.toFixed(2).replace(".", ",")} €, die Rechnung nennt netto ${r.netto.toFixed(2).replace(".", ",")} € (Zu- oder Abschläge?)`);
  if (r.netto && Math.abs(runde(r.netto + r.ust) - r.brutto) > 0.05) p.push("Netto + Umsatzsteuer ergibt nicht den Bruttobetrag");
  if (r.waehrung !== "EUR") p.push(`Währung ist ${r.waehrung}, nicht Euro`);
  // Gutschrift: Betrag fürs Buchen negativ
  r.vorzeichen = /^(381|389)$/.test(r.typ) ? -1 : 1;
  r.pruefung = p;
  return r;
}

// ---------------------------------------------------------------------
//  ZUGFeRD / Factur-X: XML steckt als Anhang im PDF. Alle Datenströme durchsuchen.
// ---------------------------------------------------------------------
async function entpacken(u8) {
  const ds = new DecompressionStream("deflate");
  const w = ds.writable.getWriter();
  w.write(u8).catch(() => {}); w.close().catch(() => {});
  const teile = []; const r = ds.readable.getReader();
  let n = 0;
  for (;;) { const { value, done } = await r.read(); if (done) break; teile.push(value); n += value.length; if (n > 20e6) throw new Error("zu groß"); }
  const out = new Uint8Array(n); let o = 0; for (const t of teile) { out.set(t, o); o += t.length; }
  return out;
}
export async function xmlAusPdf(u8) {
  const latin = new TextDecoder("latin1").decode(u8);
  if (!latin.startsWith("%PDF")) throw new NutzerFehler("Die Datei ist kein PDF.");
  const dec = new TextDecoder("utf-8");
  const re = /stream\r?\n/g;
  let m;
  while ((m = re.exec(latin))) {
    if (latin.slice(m.index - 3, m.index) === "end") continue; // „endstream“ ist kein Anfang
    const start = m.index + m[0].length;
    const ende = latin.indexOf("endstream", start);
    if (ende < 0) break;
    const kopf = latin.slice(Math.max(0, m.index - 400), m.index);
    const dict = kopf.slice(kopf.lastIndexOf("<<"));
    // Länge aus dem Wörterbuch (wenn direkt angegeben), sonst bis vor das Zeilenende vor „endstream“
    const len = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
    let stop = ende;
    if (len && start + Number(len[1]) <= ende) stop = start + Number(len[1]);
    else while (stop > start && (u8[stop - 1] === 0x0a || u8[stop - 1] === 0x0d)) stop--;
    let roh = u8.subarray(start, stop);
    try {
      if (/\/FlateDecode/.test(dict)) roh = await entpacken(roh);
      else if (/\/Filter/.test(dict)) { re.lastIndex = ende; continue; }
    } catch (e) { re.lastIndex = ende; continue; }
    const t = dec.decode(roh.subarray(0, 4000));
    if (/CrossIndustryInvoice|<(\w+:)?Invoice[\s>]/.test(t)) return dec.decode(roh).replace(/\s+$/, "");
    re.lastIndex = ende;
  }
  throw new NutzerFehler("In diesem PDF steckt keine E-Rechnung (kein ZUGFeRD/Factur-X-Anhang). Ein normales PDF bitte als Ausgabe von Hand erfassen.");
}

// Datei (Name + Bytes) → { xml, rechnung, quelle }
export async function dateiLesen(name, u8) {
  const istPdf = u8.length > 4 && u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46;
  const xml = istPdf ? await xmlAusPdf(u8) : new TextDecoder("utf-8").decode(u8);
  if (!istPdf && !/^\s*(\uFEFF)?</.test(xml)) throw new NutzerFehler("Bitte eine E-Rechnung als .xml (XRechnung) oder als ZUGFeRD-PDF wählen.");
  const rechnung = eRechnungLesen(xml);
  rechnung.quelle = istPdf ? (/factur-x|zugferd/i.test(rechnung.profil) || rechnung.format === "CII" ? "ZUGFeRD-PDF" : "PDF mit XML") : (/xrechnung/i.test(rechnung.profil) ? "XRechnung" : "E-Rechnung (XML)");
  return { xml, rechnung, istPdf };
}

// ---------------------------------------------------------------------
//  Schreiben: XRechnung 3.0 (CII) für eine festgeschriebene Rechnung
// ---------------------------------------------------------------------
const x = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const d102 = (iso) => String(iso || "").replace(/-/g, "").slice(0, 8);
const betrag = (n) => runde(n).toFixed(2);
const menge = (n) => String(Math.round((Number(n) || 0) * 10000) / 10000);
const einheitCode = (e) => {
  const s = String(e || "").toLowerCase().replace(/\.$/, "");
  if (/^(psch|pauschal|pausch|ls)/.test(s)) return "LS";
  if (/^(std|stunde|h$)/.test(s)) return "HUR";
  if (/^(tag|tage|d$)/.test(s)) return "DAY";
  if (/^km/.test(s)) return "KMT";
  if (/^m²|^qm|^m2/.test(s)) return "MTK";
  if (/^monat/.test(s)) return "MON";
  return "C62";
};
// "42929 Wermelskirchen" → ["42929", "Wermelskirchen"]
const plzOrt = (s) => { const m = String(s || "").trim().match(/^(?:D-)?(\d{5})\s+(.+)$/); return m ? [m[1], m[2]] : ["", String(s || "").trim()]; };
export const KU_GRUND = "Kein Ausweis von Umsatzsteuer, da Kleinunternehmer gemäß § 19 UStG";

// Was fehlt für eine gültige XRechnung? (leer = alles da)
export function xrechnungFehlt(v, absender) {
  const r = v.rechnung || {}, k = v.kunde || {};
  const f = [];
  if (!r.festgeschrieben || !r.nummer) f.push("Die Rechnung muss zuerst festgeschrieben sein.");
  if (!absender.mail) f.push("Deine E-Mail-Adresse fehlt (⋮ → Einstellungen → Firma und Absender).");
  if (!absender.tel) f.push("Deine Telefonnummer fehlt (⋮ → Einstellungen → Firma und Absender).");
  if (!absender.steuernummer) f.push("Deine Steuernummer fehlt (⋮ → Einstellungen → Firma und Absender).");
  if (!absender.iban) f.push("Deine IBAN fehlt (⋮ → Einstellungen → Firma und Absender).");
  if (!plzOrt(absender.ort)[0]) f.push("Bei deiner Anschrift fehlt die Postleitzahl (Feld „PLZ und Ort“).");
  if (!k.mail) f.push("Die E-Mail-Adresse des Kunden fehlt (Pflicht in der XRechnung, im Block „Kunde“ eintragen).");
  if (!plzOrt(k.ort)[0]) f.push("Beim Kunden fehlt die Postleitzahl (Feld „PLZ und Ort“, z. B. „42929 Wermelskirchen“).");
  return f;
}

export function xrechnungXml(v, absender) {
  const fehlt = xrechnungFehlt(v, absender);
  if (fehlt.length) throw new NutzerFehler("Für die E-Rechnung fehlt noch: " + fehlt.join(" "));
  const r = v.rechnung, k = v.kunde;
  // Einzelpreise dürfen in der XRechnung nicht negativ sein (Regel BR-27): Abzüge haben dafür eine negative Menge
  const pos = (r.positionen || []).map((p) => ({ ...p, ...(Number(p.preis) < 0 ? { preis: -p.preis, menge: -(Number(p.menge) || 0) } : {}), summe: posSumme(p) }));
  const gesamt = summe(r.positionen);
  const [aPlz, aOrt] = plzOrt(absender.ort), [kPlz, kOrt] = plzOrt(k.ort);
  const leitweg = String(k.leitweg || "").trim() || v.projekt_nr || r.nummer;
  const iban = String(absender.iban).replace(/\s+/g, "");
  const kaeuferName = k.firma || k.name;
  const zeilen = pos.map((p, i) => `
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument><ram:LineID>${i + 1}</ram:LineID></ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct><ram:Name>${x(String(p.text || "Leistung").split("\n")[0].slice(0, 200))}</ram:Name>${String(p.text || "").length > 200 || String(p.text || "").includes("\n") ? `<ram:Description>${x(p.text)}</ram:Description>` : ""}</ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>${betrag(p.preis)}</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${einheitCode(p.einheit)}">${menge(p.menge)}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>E</ram:CategoryCode><ram:RateApplicablePercent>0</ram:RateApplicablePercent></ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${betrag(p.summe)}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>`).join("");
  const von = r.leistung_von || r.leistung_bis || r.datum, bis = r.leistung_bis || r.datum;
  return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext>
    <ram:BusinessProcessSpecifiedDocumentContextParameter><ram:ID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</ram:ID></ram:BusinessProcessSpecifiedDocumentContextParameter>
    <ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>${x(r.nummer)}</ram:ID>
    <ram:TypeCode>${r.storno_von ? "381" : "380"}</ram:TypeCode>
    <ram:IssueDateTime><udt:DateTimeString format="102">${d102(r.datum)}</udt:DateTimeString></ram:IssueDateTime>
    <ram:IncludedNote><ram:Content>${x(KU_GRUND)}</ram:Content></ram:IncludedNote>${r.betreff ? `
    <ram:IncludedNote><ram:Content>${x(r.betreff)}</ram:Content></ram:IncludedNote>` : ""}
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>${zeilen}
    <ram:ApplicableHeaderTradeAgreement>
      <ram:BuyerReference>${x(leitweg)}</ram:BuyerReference>
      <ram:SellerTradeParty>
        <ram:Name>${x(absender.firma || absender.name)}</ram:Name>
        <ram:DefinedTradeContact>
          <ram:PersonName>${x(absender.name)}</ram:PersonName>
          <ram:TelephoneUniversalCommunication><ram:CompleteNumber>${x(absender.tel)}</ram:CompleteNumber></ram:TelephoneUniversalCommunication>
          <ram:EmailURIUniversalCommunication><ram:URIID>${x(absender.mail)}</ram:URIID></ram:EmailURIUniversalCommunication>
        </ram:DefinedTradeContact>
        <ram:PostalTradeAddress><ram:PostcodeCode>${x(aPlz)}</ram:PostcodeCode><ram:LineOne>${x(absender.strasse)}</ram:LineOne><ram:CityName>${x(aOrt)}</ram:CityName><ram:CountryID>DE</ram:CountryID></ram:PostalTradeAddress>
        <ram:URIUniversalCommunication><ram:URIID schemeID="EM">${x(absender.mail)}</ram:URIID></ram:URIUniversalCommunication>
        <ram:SpecifiedTaxRegistration><ram:ID schemeID="FC">${x(absender.steuernummer)}</ram:ID></ram:SpecifiedTaxRegistration>
      </ram:SellerTradeParty>
      <ram:BuyerTradeParty>
        <ram:Name>${x(kaeuferName)}</ram:Name>${k.firma && k.name ? `
        <ram:DefinedTradeContact><ram:PersonName>${x([k.anrede, k.name].filter(Boolean).join(" "))}</ram:PersonName></ram:DefinedTradeContact>` : ""}
        <ram:PostalTradeAddress><ram:PostcodeCode>${x(kPlz)}</ram:PostcodeCode><ram:LineOne>${x(k.strasse)}</ram:LineOne><ram:CityName>${x(kOrt)}</ram:CityName><ram:CountryID>DE</ram:CountryID></ram:PostalTradeAddress>
        <ram:URIUniversalCommunication><ram:URIID schemeID="EM">${x(k.mail)}</ram:URIID></ram:URIUniversalCommunication>
      </ram:BuyerTradeParty>${k.bestellnummer ? `
      <ram:BuyerOrderReferencedDocument><ram:IssuerAssignedID>${x(k.bestellnummer)}</ram:IssuerAssignedID></ram:BuyerOrderReferencedDocument>` : ""}
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery/>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:PaymentReference>${x(r.nummer)}</ram:PaymentReference>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
      <ram:SpecifiedTradeSettlementPaymentMeans>
        <ram:TypeCode>58</ram:TypeCode>
        <ram:PayeePartyCreditorFinancialAccount><ram:IBANID>${x(iban)}</ram:IBANID>${absender.kontoinhaber || absender.name ? `<ram:AccountName>${x(absender.kontoinhaber || absender.name)}</ram:AccountName>` : ""}</ram:PayeePartyCreditorFinancialAccount>${absender.bic ? `
        <ram:PayeeSpecifiedCreditorFinancialInstitution><ram:BICID>${x(String(absender.bic).replace(/\s+/g, ""))}</ram:BICID></ram:PayeeSpecifiedCreditorFinancialInstitution>` : ""}
      </ram:SpecifiedTradeSettlementPaymentMeans>
      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>0.00</ram:CalculatedAmount>
        <ram:TypeCode>VAT</ram:TypeCode>
        <ram:ExemptionReason>${x(KU_GRUND)}</ram:ExemptionReason>
        <ram:BasisAmount>${betrag(gesamt)}</ram:BasisAmount>
        <ram:CategoryCode>E</ram:CategoryCode>
        <ram:RateApplicablePercent>0</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>
      <ram:BillingSpecifiedPeriod>
        <ram:StartDateTime><udt:DateTimeString format="102">${d102(von)}</udt:DateTimeString></ram:StartDateTime>
        <ram:EndDateTime><udt:DateTimeString format="102">${d102(bis)}</udt:DateTimeString></ram:EndDateTime>
      </ram:BillingSpecifiedPeriod>
      <ram:SpecifiedTradePaymentTerms>
        <ram:Description>${x(r.faellig ? `Zahlbar ohne Abzug bis ${r.faellig.split("-").reverse().join(".")}` : "Zahlbar sofort ohne Abzug")}</ram:Description>${r.faellig ? `
        <ram:DueDateDateTime><udt:DateTimeString format="102">${d102(r.faellig)}</udt:DateTimeString></ram:DueDateDateTime>` : ""}
      </ram:SpecifiedTradePaymentTerms>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>${betrag(gesamt)}</ram:LineTotalAmount>
        <ram:TaxBasisTotalAmount>${betrag(gesamt)}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">0.00</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>${betrag(gesamt)}</ram:GrandTotalAmount>
        <ram:DuePayableAmount>${betrag(gesamt)}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>${r.storno_von ? `
      <ram:InvoiceReferencedDocument><ram:IssuerAssignedID>${x(r.storno_von)}</ram:IssuerAssignedID></ram:InvoiceReferencedDocument>` : ""}
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
`;
}

// ---------------------------------------------------------------------
//  Speicher: Original-Datei + gelesene Daten (Aufbewahrung, GoBD)
// ---------------------------------------------------------------------
export const E_RECHNUNG_SCHEMA = `CREATE TABLE IF NOT EXISTS e_rechnungen (id TEXT PRIMARY KEY, buchung_id TEXT DEFAULT '', name TEXT DEFAULT '',
  quelle TEXT DEFAULT '', nummer TEXT DEFAULT '', lieferant TEXT DEFAULT '', betrag REAL DEFAULT 0, daten TEXT DEFAULT '{}',
  xml TEXT DEFAULT '', datei TEXT DEFAULT '', angelegt TEXT)`;

const MAX_BYTES = 1400000; // D1: eine Zeile darf höchstens ca. 2 MB groß sein (Base64 braucht ein Drittel mehr)
const ausB64 = (s) => { const b = atob(String(s || "")); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

async function doppelt(env, r) {
  return env.DB.prepare(`SELECT e.id, e.buchung_id, b.datum FROM e_rechnungen e JOIN buchungen b ON b.id = e.buchung_id
      WHERE e.nummer = ? AND e.lieferant = ? LIMIT 1`).bind(r.nummer, r.lieferant.name || "").first();
}

const html = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const eurDE = (n) => (Number(n) || 0).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const datDE = (s) => s ? s.split("-").reverse().join(".") : "";

// Lesbare Ansicht zum Ansehen und Drucken (eigene kleine Seite)
export function ansichtHtml(r, meta = {}) {
  const partei = (p, titel) => `<div class="p"><h3>${titel}</h3><b>${html(p.name)}</b><br>${html(p.strasse)}<br>${html(p.ort)}${p.land && p.land !== "DE" ? " (" + html(p.land) + ")" : ""}
    ${p.ustid ? `<br>USt-IdNr.: ${html(p.ustid)}` : ""}${p.steuernummer ? `<br>Steuernummer: ${html(p.steuernummer)}` : ""}${p.mail ? `<br>${html(p.mail)}` : ""}${p.tel ? `<br>Tel. ${html(p.tel)}` : ""}</div>`;
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${html(r.art)} ${html(r.nummer)} – ${html(r.lieferant.name)}</title>
<style>body{font:15px/1.45 system-ui,sans-serif;max-width:860px;margin:0 auto;padding:16px;color:#1d2433}h1{font-size:22px;margin:0 0 4px}
.meta{color:#5b6577;font-size:13px}.ps{display:flex;gap:24px;flex-wrap:wrap;margin:16px 0}.p{flex:1;min-width:220px}.p h3{font-size:12px;text-transform:uppercase;color:#5b6577;margin:0 0 4px}
table{width:100%;border-collapse:collapse;margin:12px 0}td,th{padding:6px 8px;border-bottom:1px solid #e3e7ee;text-align:left;vertical-align:top}th{font-size:12px;color:#5b6577}
.z{text-align:right;white-space:nowrap}.summe td{font-weight:700;border-top:2px solid #1d2433}.warn{background:#fff4e5;border:1px solid #f0b46a;padding:8px 12px;border-radius:8px;margin:10px 0}
.knopf{display:inline-block;padding:8px 14px;border:1px solid #c9d1dd;border-radius:8px;text-decoration:none;color:#1d2433;margin-right:8px}@media print{.knopf{display:none}}</style></head><body>
<p class="meta">${html(r.quelle || "E-Rechnung")} · ${html(r.format)}${meta.name ? " · Datei: " + html(meta.name) : ""}${meta.angelegt ? " · eingelesen " + html(datDE(meta.angelegt.slice(0, 10))) : ""}</p>
<h1>${html(r.art)} ${html(r.nummer)}</h1>
<p>Datum: <b>${datDE(r.datum)}</b>${r.faellig ? ` · zahlbar bis <b>${datDE(r.faellig)}</b>` : ""}${r.leistung_von || r.leistung_bis ? ` · Leistung ${r.leistung_von && r.leistung_von !== r.leistung_bis ? datDE(r.leistung_von) + " – " : ""}${datDE(r.leistung_bis)}` : ""}</p>
${r.pruefung.length ? `<div class="warn">⚠ ${r.pruefung.map(html).join("<br>⚠ ")}</div>` : ""}
<div class="ps">${partei(r.lieferant, "Von (Lieferant)")}${partei(r.kaeufer, "An")}</div>
${r.leitweg ? `<p class="meta">Käuferreferenz / Leitweg-ID: ${html(r.leitweg)}${r.bestellung ? " · Bestellung: " + html(r.bestellung) : ""}</p>` : ""}
<table><tr><th>#</th><th>Leistung</th><th class="z">Menge</th><th class="z">Einzelpreis</th><th class="z">USt</th><th class="z">Netto</th></tr>
${r.positionen.map((p, i) => `<tr><td>${i + 1}</td><td>${html(p.text)}</td><td class="z">${String(p.menge).replace(".", ",")} ${html(p.einheit)}</td><td class="z">${eurDE(p.preis)}</td><td class="z">${p.ust_satz}%</td><td class="z">${eurDE(p.netto)}</td></tr>`).join("")}
<tr><td></td><td colspan="4">Summe netto</td><td class="z">${eurDE(r.netto)}</td></tr>
${r.steuern.map((s) => `<tr><td></td><td colspan="4">Umsatzsteuer ${s.satz}%${s.grund ? " – " + html(s.grund) : ""}</td><td class="z">${eurDE(s.betrag)}</td></tr>`).join("")}
<tr class="summe"><td></td><td colspan="4">Gesamtbetrag</td><td class="z">${eurDE(r.brutto)}</td></tr>
${r.bereits_bezahlt ? `<tr><td></td><td colspan="4">bereits bezahlt</td><td class="z">${eurDE(-r.bereits_bezahlt)}</td></tr><tr class="summe"><td></td><td colspan="4">Zu zahlen</td><td class="z">${eurDE(r.zahlbetrag)}</td></tr>` : ""}
</table>
${r.iban ? `<p><b>Zahlung:</b> IBAN ${html(r.iban)}${r.bic ? " · BIC " + html(r.bic) : ""}${r.inhaber ? " · " + html(r.inhaber) : ""}${r.verwendungszweck ? "<br>Verwendungszweck: " + html(r.verwendungszweck) : ""}</p>` : ""}
${r.zahlungsbedingungen ? `<p class="meta">${html(r.zahlungsbedingungen)}</p>` : ""}
${r.hinweise.length ? `<p class="meta">${r.hinweise.map(html).join("<br>")}</p>` : ""}
<p>${meta.original ? `<a class="knopf" href="${html(meta.original)}">Originaldatei herunterladen</a>` : ""}<a class="knopf" href="#" onclick="print();return false">Drucken</a></p>
</body></html>`;
}

export async function eRechnungApi(env, pfad, m, body) {
  // Nur lesen und anzeigen (nichts wird gespeichert)
  if (pfad === "/e-rechnung/lesen" && m === "POST") {
    const u8 = ausB64(body.base64);
    if (!u8.length) throw new NutzerFehler("Die Datei ist leer.");
    if (u8.length > MAX_BYTES) throw new NutzerFehler("Die Datei ist zu groß (höchstens 1,4 MB). Bitte die XML-Datei der Rechnung nehmen.");
    const { rechnung } = await dateiLesen(String(body.name || ""), u8);
    const d = await doppelt(env, rechnung);
    return { ok: true, rechnung, doppelt: d ? { id: d.id, buchung_id: d.buchung_id, datum: d.datum } : null };
  }
  // Als Ausgabe buchen und Original aufbewahren
  if (pfad === "/e-rechnung/buchen" && m === "POST") {
    const u8 = ausB64(body.base64);
    if (!u8.length) throw new NutzerFehler("Die Datei ist leer.");
    if (u8.length > MAX_BYTES) throw new NutzerFehler("Die Datei ist zu groß (höchstens 1,4 MB).");
    const name = String(body.name || "e-rechnung.xml").slice(0, 200);
    const { xml, rechnung: r, istPdf } = await dateiLesen(name, u8);
    if (await doppelt(env, r)) throw new NutzerFehler(`Die Rechnung ${r.nummer} von ${r.lieferant.name} ist schon gebucht.`, 409);
    const bereich = body.bereich === "training" ? "training" : "planung";
    const t = new Date().toISOString();
    const id = "e|" + crypto.randomUUID().slice(0, 13);
    const bid = "b|" + crypto.randomUUID().slice(0, 13);
    const summe = runde((r.zahlbetrag || r.brutto) * r.vorzeichen);
    const bezahlt = body.bezahlt_am ? String(body.bezahlt_am).slice(0, 10) : "";
    const beschreibung = String(body.beschreibung || r.positionen.map((p) => p.text).filter(Boolean).slice(0, 2).join("; ") || r.art).slice(0, 300);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO e_rechnungen (id, buchung_id, name, quelle, nummer, lieferant, betrag, daten, xml, datei, angelegt) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(id, bid, name, r.quelle, r.nummer, r.lieferant.name || "", summe, JSON.stringify(r), xml, istPdf ? String(body.base64) : "", t),
      env.DB.prepare(`INSERT INTO buchungen (id, art, bereich, datum, bezahlt_am, nummer, partner, beschreibung, kategorie, betrag, ust, status, notiz, beleg, angelegt, geaendert)
          VALUES (?, 'ausgabe', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'bezahlt', ?, ?, ?, ?)`)
        .bind(bid, bereich, r.datum || t.slice(0, 10), bezahlt, r.nummer, r.lieferant.name || "", beschreibung, String(body.kategorie || "Sonstiges").slice(0, 60),
          summe, runde(r.ust * r.vorzeichen), String(body.notiz || `${r.quelle}${r.faellig && !bezahlt ? ", fällig " + datDE(r.faellig) : ""}`).slice(0, 1000),
          `/api/e-rechnung/${encodeURIComponent(id)}/ansicht`, t, t),
    ]);
    return { ok: true, id, buchung_id: bid, betrag: summe };
  }
  let mm;
  if ((mm = pfad.match(/^\/e-rechnung\/([^/]+)\/(ansicht|original|xml)$/)) && m === "GET") {
    const e = await env.DB.prepare("SELECT * FROM e_rechnungen WHERE id=?").bind(decodeURIComponent(mm[1])).first();
    if (!e) throw new NutzerFehler("E-Rechnung nicht gefunden.", 404);
    const dateiname = (e.name || "e-rechnung").replace(/[^\w.\-]+/g, "_");
    if (mm[2] === "xml" || (mm[2] === "original" && !e.datei))
      return new Response(e.xml, { headers: { "content-type": "application/xml; charset=utf-8", "content-disposition": `attachment; filename="${dateiname.replace(/\.pdf$/i, "")}${/\.xml$/i.test(dateiname) ? "" : ".xml"}"` } });
    if (mm[2] === "original")
      return new Response(ausB64(e.datei), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${dateiname}"` } });
    let r; try { r = JSON.parse(e.daten); } catch (x) { r = eRechnungLesen(e.xml); }
    return new Response(ansichtHtml(r, { name: e.name, angelegt: e.angelegt, original: `/api/e-rechnung/${encodeURIComponent(e.id)}/original` }),
      { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  }
  return null;
}
