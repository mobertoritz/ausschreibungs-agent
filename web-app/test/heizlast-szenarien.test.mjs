// Erfundene Kunden, durchgespielt von der ersten Mail bis zur Zahlung (oder bis zum erwarteten Halt).
// Alles läuft nur über E-Mail, ohne Kunden-Link. Namen, Adressen und Häuser sind frei erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spielfeld, mailText } from "./hilfe/kunde.mjs";
import { anliegenErkennen, istWerbung } from "../src/anliegen.js";
import { antwortDeuten } from "../src/autopilot.js";
import { agentSchritt } from "../src/agent.js";
import { BEISPIEL_ERFASSUNG } from "../src/heizlast/beispiel.js";

const VON = "erika@example.org";
const VOLL = "Guten Tag, ich brauche eine Heizlast für unser Einfamilienhaus, Lindenweg 4, 42929 Wermelskirchen. Baujahr 1972, 140 m² Wohnfläche, Raumhöhe 2,50 m. EG und OG beheizt, Keller unbeheizt. Außenwände Ziegel ungedämmt, Dach 2012 gedämmt, Fenster 2010 zweifach, Kellerdecke ungedämmt. Heute Gaskessel, geplant Wärmepumpe, überall Heizkörper.\nViele Grüße\nErika Muster";
const PLAENE = { name: "Erika Muster", dateien: ["Grundriss EG.pdf", "Grundriss OG.pdf"] };
const RE = { name: "Erika Muster", betreff: "Re: Heizlast" };
const KI = () => ({});

// Ein Fall: eigenes Spielfeld, am Ende immer aufräumen (Uhr und Netz)
const fall = (name, opt, lauf) => test(name, async () => {
  const S = await spielfeld({ ki: KI, ...opt });
  try { await lauf(S); } finally { S.ende(); }
});
const arten = async (S) => (await S.freigaben()).map((s) => s.art);
const letzteMail = (S) => mailText(S.post.gesendet.at(-1));
async function bisAngebot(S, text = VOLL, o = PLAENE) { const a = await S.schreibt(VON, text, o); await S.klick("anfrage_angebot"); return a; }
async function bisAuftrag(S) { const a = await bisAngebot(S); await S.schreibt(VON, "Hiermit beauftrage ich Sie.", RE); await S.klick("zusage", "zusage"); return a; }
async function bisErgebnis(S) { const a = await bisAuftrag(S); await S.klick("bestaetigung"); await S.liefern(a.projekt_id); return a; }
async function bisRechnung(S) { const a = await bisErgebnis(S); await S.klick("rechnung"); return a; }
async function bisBezahlt(S) { const a = await bisRechnung(S); S.env.roh.exec("UPDATE buchungen SET status='bezahlt', bezahlt_am='2027-01-12'"); await S.warten(3); return a; }

fall("1 Musterkunde: Anfrage, Angebot, Zusage, Bestätigung, Ergebnis, Rechnung, bezahlt", {}, async (S) => {
  const a = await S.schreibt(VON, VOLL, PLAENE);
  assert.equal(S.projekt(a.projekt_id).agent.phase, "ergebnis_pruefen", "Pläne gelesen und gerechnet");
  const hl = await S.frei("heizlast");
  assert.match(hl.titel, /Auftrag fehlt noch/);
  await S.klick("anfrage_angebot");
  assert.match(letzteMail(S), /AN-2027-001/);
  assert.doesNotMatch(letzteMail(S), /brauche ich noch folgende/, "es fehlt nichts, also auch nicht danach klingen");
  assert.doesNotMatch(letzteMail(S), /\/k\//, "kein Kunden-Link in der Mail");
  const z = await S.schreibt(VON, "Hiermit beauftrage ich Sie.", RE);
  assert.match(S.entwurf(z.id), /vielen Dank für Ihren Auftrag/);
  assert.doesNotMatch(S.entwurf(z.id), /Sobald Sie mir den Auftrag/);
  await S.klick("zusage", "zusage");
  await S.klick("bestaetigung");
  assert.match(letzteMail(S), /Projektnummer ist 2027-001/);
  assert.equal((await S.frei("heizlast")).titel, "Heizlast prüfen und senden");
  await S.liefern(a.projekt_id);
  await S.klick("rechnung");
  assert.match(letzteMail(S), /RE-2027-001/);
  S.env.roh.exec("UPDATE buchungen SET status='bezahlt', bezahlt_am='2027-01-12'");
  await S.warten(1);
  assert.equal(S.vorgang().status, "Bezahlt");
  assert.equal(S.projekt(a.projekt_id).status, "Abgeschlossen");
  assert.deepEqual(await arten(S), []);
});

fall("2 KI ausgefallen: Entwurf kommt aus festen Regeln, Angebot legt Mo selbst an", { ki: "ohne" }, async (S) => {
  await S.schreibt(VON, VOLL, PLAENE);
  assert.match((await S.frei("anfrage")).mail.text, /vollständig/);
  await S.klick("anfrage", "angebot");
  const s = await S.frei("anfrage_angebot");
  assert.equal(s.betrag, 199);
  assert.doesNotMatch(s.mail.text, /kurzfristig mit einem verbindlichen Angebot/, "das Angebot hängt ja schon an");
});

fall("3 Handyfotos statt Plan: Mo schaut kurz, Kunde wird nicht noch einmal gefragt", {}, async (S) => {
  const a = await S.schreibt(VON, "Anbei Fotos.\n" + VOLL, { name: "Erika Muster", dateien: ["IMG_2041.jpg", "IMG_2042.jpg"] });
  assert.deepEqual(S.projekt(a.projekt_id).agent.ansehen, ["Grundrisse"]);
  assert.doesNotMatch(S.entwurf(a.id), /Grundrisse aller Geschosse/);
  await S.punkt(a.projekt_id, "plaene", "da");
  for (let i = 0; i < 4; i++) await agentSchritt(S.env, S.post.verbinde);
  assert.equal(S.projekt(a.projekt_id).agent.phase, "ergebnis_pruefen");
});

fall("4 Mo entscheidet einen Punkt selbst: die Liste im ersten Entwurf zieht nach", {}, async (S) => {
  const a = await S.schreibt(VON, "Ich brauche eine Heizlast für mein Haus, Baujahr 1972, 42929 Wermelskirchen", RE);
  assert.match(S.entwurf(a.id), /- Grundrisse/);
  await S.punkt(a.projekt_id, "plaene", "da");
  assert.doesNotMatch(S.entwurf(a.id), /- Grundrisse/);
  assert.match(S.entwurf(a.id), /Raumhöhen/, "der Rest bleibt");
});

for (const [nr, name, datei, typ, muster] of [[5, "iPhone-Foto (HEIC)", "Grundriss.HEIC", "image/heic", /HEIC/], [6, "Plan nur als DWG", "Grundriss.dwg", "application/acad", /DWG/]])
  fall(`${nr} ${name}: klare Meldung statt stillem Stillstand, mit PDF geht es weiter`, {}, async (S) => {
    const a = await S.schreibt(VON, VOLL, { name: "Erika Muster", dateien: [{ datei, typ }] });
    const s = await S.frei("heizlast");
    assert.equal(s.titel, "Plan konnte nicht ausgelesen werden");
    assert.match(s.text, muster);
    assert.equal(S.projekt(a.projekt_id).agent.log.filter((l) => /fehlgeschlagen/.test(l[1])).length, 1, "kein sinnloser zweiter Versuch");
    await S.schreibt(VON, "Hier noch einmal als PDF.", { ...RE, dateien: ["Grundriss EG.pdf"] });
    assert.equal(S.projekt(a.projekt_id).agent.phase, "ergebnis_pruefen");
  });

fall("7 Schnitt und Raumhöhe fehlen: nur danach wird gefragt", {}, async (S) => {
  const a = await S.schreibt(VON, VOLL.replace("Raumhöhe 2,50 m. EG und OG beheizt, Keller unbeheizt. ", ""), PLAENE);
  const l = S.projekt(a.projekt_id).agent.fehlt;
  assert.equal(l.length, 1);
  assert.match(l[0], /Raumhöhe/);
  await S.schreibt(VON, "Die Raumhöhe ist überall 2,50 m.", RE);
  assert.equal(S.projekt(a.projekt_id).agent.phase, "ergebnis_pruefen");
});

fall("8 Haus mit Anbau: ursprüngliches Baujahr zählt, Hinweis an Mo", {}, async (S) => {
  const a = await S.schreibt(VON, VOLL.replace("Baujahr 1972", "Baujahr 1938, Anbau von 1994"), PLAENE);
  assert.equal(S.projekt(a.projekt_id).daten.gebaeude.baujahr, 1938);
  assert.match((await S.frei("anfrage_angebot")).warnung.join(), /Anbau/);
});

fall("9 Mehrfamilienhaus: anderes Paket, nie ein Angebot über 0 €", { ki: () => ({ angaben: { gebaeudetyp: "Mehrfamilienhaus" } }) }, async (S) => {
  await S.schreibt(VON, VOLL.replace("Einfamilienhaus", "Mehrfamilienhaus mit 8 Wohnungen"), PLAENE);
  const s = await S.frei("anfrage_angebot");
  assert.match(S.vorgang().angebot.positionen[0].text, /Mehrfamilienhaus/);
  if (s.betrag) assert.ok(s.betrag > 199, "teurer als ein Einfamilienhaus");
  else { assert.deepEqual(s.fehlt, ["Preis im Angebot"]); await assert.rejects(S.klick("anfrage_angebot"), /Preis/); }
});

fall("10 Geerbtes Haus, Eigentümer weiß nichts und hat keine Pläne: Annahmen, nur eine Skizze wird erbeten", {}, async (S) => {
  const a = await S.schreibt(VON, "Hallo, brauche Heizlast für mein Haus in 42929 Wermelskirchen. Ich habe es geerbt und weiß leider gar nichts darüber. Pläne habe ich auch keine.", { name: "Erika Muster" });
  assert.equal(S.projekt(a.projekt_id).agent.fehlt.length, 1);
  assert.match(S.entwurf(a.id), /einfache Skizze je Geschoss/);
  assert.doesNotMatch(S.entwurf(a.id), /Baujahr/);
});

fall("11 Heizungsbauer mit drei Häusern in einer Mail: Hinweis, Anzahl und Preis zu prüfen", {}, async (S) => {
  await S.schreibt("shk@example.org", "Hallo, wir sind ein SHK-Betrieb und brauchen Heizlasten für drei Häuser:\n1. Lindenweg 4, 42929 Wermelskirchen\n2. Birkenstraße 9, 51373 Leverkusen\n3. Rosenweg 2, 42899 Remscheid\nWas kostet das zusammen?", { name: "SHK Beispiel GmbH" });
  assert.match((await S.frei("anfrage_angebot")).warnung.join(), /mehreren Häusern/);
});

fall("12 Heizungsbauer schickt während des ersten Auftrags ein zweites Haus: eigenes Projekt, eigenes Angebot", {}, async (S) => {
  const a = await bisAuftrag(S);
  const b = await S.schreibt(VON, "Hallo, wir haben noch ein weiteres Objekt: Rosenweg 2, 42899 Remscheid, Baujahr 1965. Bitte Heizlast rechnen.", { name: "Erika Muster", betreff: "Neues Objekt" });
  assert.notEqual(b.projekt_id, a.projekt_id);
  assert.equal(S.alle("SELECT id FROM vorgaenge").length, 2);
});

fall("13 Eilauftrag bis Freitag: Hinweis auf den Termin", {}, async (S) => {
  await S.schreibt(VON, VOLL + "", PLAENE);
  const S2 = await S.frei("anfrage_angebot");
  assert.ok(!S2.warnung.length, "ohne Termin kein Hinweis");
  await S.schreibt("jonas@example.org", "Wir brauchen dringend eine Heizlast für unser Haus, sie muss bis Freitag vorliegen, sonst verfällt die Förderung.", { name: "Jonas Beispiel" });
  assert.match((await S.freigaben()).find((s) => s.kunde === "Jonas Beispiel").warnung.join(), /eilig/);
});

fall("14 Nur eine Preisfrage: Festpreis steht im Entwurf, keine kW-Schätzung", { ki: "ohne" }, async (S) => {
  const a = await S.schreibt(VON, "Hallo, was kostet eine Heizlastberechnung bei Ihnen und wie lange dauert das?");
  assert.match(S.entwurf(a.id), /199 €/);
  assert.match(S.entwurf(a.id), /48 Stunden/);
  assert.doesNotMatch(S.entwurf(a.id), /\bkW\b/);
});

fall("15 Preis verhandeln: Entwurf sagt nichts zu und lässt sich so nicht senden", {}, async (S) => {
  await bisAngebot(S);
  const b = await S.schreibt(VON, "Können Sie beim Preis noch etwas machen? 150 € wären super, dann beauftrage ich Sie sofort.", RE);
  assert.match(S.entwurf(b.id), /Zum Preis: \[hier antworten\]/);
  await assert.rejects(S.klick("anfrage"), /hier antworten/);
  assert.equal((await S.frei("zusage")).deutung, "unklar", "keine Zusage, solange der Preis offen ist");
  await S.klick("anfrage", "senden", { text: "Guten Tag, der Festpreis bleibt bei 199 €." });
  assert.ok(!(await arten(S)).includes("zusage"), "beantwortet, also weg");
});

fall("16 Zusage und Pläne in zwei Mails: die Zusage geht nicht verloren", {}, async (S) => {
  await bisAngebot(S, "Ich brauche eine Heizlast für mein Haus, Baujahr 1972, 42929 Wermelskirchen", { name: "Erika Muster" });
  await S.schreibt(VON, "Hiermit erteile ich Ihnen den Auftrag. Pläne folgen gleich.", RE);
  await S.schreibt(VON, "Hier die Pläne.", { ...RE, dateien: ["Grundriss EG.pdf"] });
  const s = await S.frei("zusage");
  assert.equal(s.deutung, "zusage");
  assert.match(s.zitat, /erteile ich Ihnen den Auftrag/);
  await S.klick("zusage", "zusage");
  assert.match((await S.frei("bestaetigung")).mail.text, /fehlt mir noch:[\s\S]*- Fenster[\s\S]*Antwort auf diese Mail/, "Liste auch ohne Kunden-Link");
});

fall("17 Lockere Zusage nach der Nachfrage", {}, async (S) => {
  await bisAngebot(S);
  await S.warten(6);
  await S.klick("nachfassen");
  await S.schreibt(VON, "Entschuldigung für die späte Antwort, ja bitte machen Sie das!", { ...RE, betreff: "Re: Ihr Angebot" });
  assert.equal((await S.frei("zusage")).deutung, "zusage");
});

fall("18 Partner sagt von einer anderen Adresse zu", {}, async (S) => {
  const a = await bisAngebot(S);
  const b = await S.schreibt("max@example.net", "Hallo, meine Frau hat angefragt. Wir beauftragen Sie.", { name: "Max Muster", betreff: "Re: Heizlast", antwortAuf: S.eine("SELECT antwort_id FROM anfragen WHERE id=?", a.id).antwort_id });
  assert.equal(b.projekt_id, a.projekt_id);
  await S.klick("zusage", "zusage");
  assert.equal(S.vorgang().status, "Beauftragt");
});

fall("19 Falsch erkannte Antwort: „Weder noch“ räumt sie weg, die nächste Zusage zählt trotzdem", {}, async (S) => {
  await bisAngebot(S);
  await S.schreibt(VON, "Ja, gerne", RE);
  assert.equal((await S.frei("zusage")).deutung, "unklar");
  await S.klick("zusage", "nie");
  assert.ok(!(await arten(S)).includes("zusage"));
  await S.schreibt(VON, "Hiermit beauftrage ich Sie.", RE);
  assert.equal((await S.frei("zusage")).deutung, "zusage");
});

fall("20 Absage vor dem Angebot: verabschieden und abschließen, kein Angebot und keine Erinnerung mehr", {}, async (S) => {
  const a = await S.schreibt(VON, "Ich brauche eine Heizlast für mein Haus", { name: "Erika Muster" });
  await S.klick("anfrage_angebot", "nur_antwort");
  await S.schreibt(VON, "Danke, hat sich erledigt. Der Heizungsbauer macht das.", RE);
  assert.deepEqual(await arten(S), ["zusage"]);
  await S.klick("zusage", "senden");
  assert.doesNotMatch(letzteMail(S), /Grundriss/);
  assert.equal(S.projekt(a.projekt_id).status, "Archiv");
  assert.equal(S.vorgang().status, "Abgelehnt");
  await S.warten(12);
  assert.deepEqual(await arten(S), []);
});

fall("21 Absage nach dem Angebot, Wochen später doch: Projekt geht wieder auf", {}, async (S) => {
  const a = await bisAngebot(S);
  await S.schreibt(VON, "Wir haben uns leider für einen anderen Anbieter entschieden.", RE);
  assert.equal((await S.frei("zusage")).deutung, "absage");
  await S.klick("zusage", "absage");
  assert.equal(S.projekt(a.projekt_id).status, "Archiv");
  await S.warten(20);
  const b = await S.schreibt(VON, "Der andere Anbieter ist abgesprungen. Können Sie doch noch rechnen?", { ...RE, antwortAuf: S.eine("SELECT antwort_id FROM anfragen WHERE id=?", a.id).antwort_id });
  assert.equal(b.projekt_id, a.projekt_id);
  assert.notEqual(S.projekt(a.projekt_id).status, "Archiv");
  assert.ok((await arten(S)).includes("anfrage"));
});

fall("22 Storno nach der Zusage: Warnung an jedem weiteren Schritt, Entwurf sagt nichts zu", {}, async (S) => {
  await bisAuftrag(S);
  const b = await S.schreibt(VON, "Ich möchte den Auftrag leider stornieren und widerrufe hiermit.", RE);
  assert.match(S.entwurf(b.id), /\[hier antworten\]/);
  for (const art of ["bestaetigung", "heizlast", "anfrage"]) assert.match((await S.frei(art)).warnung.join(), /zurückziehen/, art);
});

fall("23 Neuer Plan nach dem Auslesen, vor dem Senden: Warnung am Ergebnis", {}, async (S) => {
  const a = await bisAuftrag(S);
  await S.schreibt(VON, "Hier noch der korrigierte Grundriss vom OG.", { ...RE, dateien: ["Grundriss OG neu.pdf"] });
  assert.match((await S.frei("heizlast")).warnung.join(), /neu ausgelesen/);
  await S.liefern(a.projekt_id);
  assert.equal(S.projekt(a.projekt_id).agent.neu, undefined);
});

fall("24 Zweite Mail, bevor das Angebot raus ist: eine Antwort mit Angebot statt zwei Mails", {}, async (S) => {
  await S.schreibt(VON, VOLL, PLAENE);
  await S.schreibt(VON, "Hier noch der Schnitt.", { ...RE, dateien: ["Schnitt.pdf"] });
  const l = await S.freigaben();
  assert.deepEqual(l.map((s) => s.art), ["anfrage_angebot", "heizlast"]);
  assert.doesNotMatch(l[0].mail.text, /schicke Ihnen kurzfristig/);
  await S.klick("anfrage_angebot");
  assert.equal(S.vorgang().status, "Angebot gesendet");
});

fall("25 Änderung nach dem Ergebnis: kein neues Angebot, neu rechnen und noch einmal senden geht", {}, async (S) => {
  const a = await bisErgebnis(S);
  const b = await S.schreibt(VON, "Wir haben uns jetzt doch für dreifach verglaste Fenster entschieden. Ändert sich dadurch die Heizlast?", RE);
  assert.match(S.entwurf(b.id), /Ich prüfe, was sich dadurch an der Berechnung ändert/);
  assert.match((await S.frei("rechnung")).warnung.join(), /geändert/);
  assert.equal(S.alle("SELECT id FROM vorgaenge").length, 1);
  await S.liefern(a.projekt_id);
  assert.equal((await S.freigaben()).filter((s) => s.art === "rechnung").length, 1, "nur eine Rechnung");
});

fall("26 Förderfrage nach dem Ergebnis: Platzhalter statt erfundener Auskunft", {}, async (S) => {
  await bisErgebnis(S);
  const b = await S.schreibt(VON, "Reicht der Bericht für die KfW-Förderung?", RE);
  assert.match(S.entwurf(b.id), /Zu Ihrer Frage: \[hier antworten\]/);
});

fall("27 Dankesmail nach dem Ergebnis: passender Text oder einfach abhaken", {}, async (S) => {
  await bisErgebnis(S);
  const b = await S.schreibt(VON, "Vielen Dank, das ging ja super schnell!", RE);
  assert.match(S.entwurf(b.id), /das freut mich/);
  const n = S.post.gesendet.length;
  await S.klick("anfrage", "erledigt");
  assert.equal(S.post.gesendet.length, n, "keine Mail");
  assert.deepEqual(await arten(S), ["rechnung"]);
});

fall("28 Reklamation: Warnung auch an der Rechnung", {}, async (S) => {
  await bisErgebnis(S);
  const b = await S.schreibt(VON, "Ich bin unzufrieden, die Fläche vom Wohnzimmer ist falsch.", RE);
  assert.match(S.entwurf(b.id), /Ich sehe mir die genannten Punkte/);
  assert.match((await S.frei("rechnung")).warnung.join(), /bemängelt/);
});

fall("29 Rechnung soll auf die Firma lauten: Hinweis auf Storno und neue Rechnung", {}, async (S) => {
  await bisRechnung(S);
  await S.schreibt(VON, "Können Sie die Rechnung bitte auf meine Firma ausstellen?", RE);
  assert.match((await S.frei("anfrage")).warnung.join(), /stornieren/);
});

fall("30 Zahlt nicht: Erinnerung, zweite Erinnerung, Mahnung, danach Hinweis auf den nächsten Schritt", {}, async (S) => {
  await bisRechnung(S);
  await S.warten(15);
  for (const stufe of [1, 2, 3]) { assert.equal((await S.frei("erinnerung")).stufe, stufe); await S.klick("erinnerung"); await S.warten(8); }
  assert.match((await S.frei("erinnerung")).folge, /Mahnbescheid/);
});

fall("31 „Schon überwiesen“: ein paar Tage keine Mahnung, danach mit Hinweis, kein neues Angebot", {}, async (S) => {
  await bisRechnung(S);
  await S.warten(16);
  const b = await S.schreibt(VON, "Das habe ich gestern überwiesen.", RE);
  assert.match(S.entwurf(b.id), /prüfe den Zahlungseingang/);
  assert.deepEqual(await arten(S), ["anfrage"]);
  await S.klick("anfrage");
  await S.warten(6);
  assert.match((await S.frei("erinnerung")).warnung.join(), /schon bezahlt/);
});

fall("32 Rückfrage Wochen nach der Zahlung in neuer Mail: gehört zum alten Projekt, kein neues Angebot", {}, async (S) => {
  const a = await bisBezahlt(S);
  await S.warten(30);
  const b = await S.schreibt(VON, "Hallo Herr Eisbach, der Energieberater braucht noch die Heizlast als Excel. Können Sie die schicken?", { name: "Erika Muster", betreff: "Frage zur Heizlast" });
  assert.equal(b.projekt_id, a.projekt_id);
  assert.equal(S.alle("SELECT id FROM vorgaenge").length, 1);
  assert.deepEqual(await arten(S), ["anfrage"]);
});

fall("33 Alter Kunde mit neuem Haus: neue Anfrage mit eigenem Angebot", {}, async (S) => {
  const a = await bisBezahlt(S);
  await S.warten(30);
  const b = await S.schreibt(VON, "Hallo, ich brauche noch eine Heizlast für mein Ferienhaus, Baujahr 1990, Rosenweg 2, 42899 Remscheid.", { name: "Erika Muster", betreff: "Neue Anfrage" });
  assert.notEqual(b.projekt_id, a.projekt_id);
  assert.equal(S.alle("SELECT id FROM vorgaenge").length, 2);
});

fall("34 Falsche Mailadresse: Angebot kommt zurück und geht mit richtiger Adresse noch einmal raus", {}, async (S) => {
  const a = await bisAngebot(S);
  await S.schreibt("mailer-daemon@example.net", `Undelivered Mail Returned to Sender. <${VON}>: user unknown`, { betreff: "Undelivered Mail Returned to Sender" });
  const s = await S.frei("anfrage_angebot");
  assert.match(s.warnung.join(), /kam nicht an/);
  assert.equal(s.mail.text.match(/Mein verbindliches Angebot/g).length, 1, "Absatz nicht doppelt");
  await S.klick("anfrage_angebot", "senden", { an: "erika.muster@example.org" });
  assert.equal(S.vorgang().kunde.mail, "erika.muster@example.org");
  assert.equal(S.vorgang().status, "Angebot gesendet");
  assert.equal(S.vorgang().angebot.nummer, "AN-2027-001", "keine neue Nummer");
  await S.schreibt("erika.muster@example.org", "Hiermit beauftrage ich Sie.", RE);
  assert.equal((await S.frei("zusage")).deutung, "zusage");
  assert.equal(S.projekt(a.projekt_id).kunde_mail, "erika.muster@example.org");
});

fall("35 Werbung ohne KI: aussortiert, kein Projekt", { ki: "ohne" }, async (S) => {
  const a = await S.schreibt("sales@seo.example", "Hallo, wir bringen Ihre Website auf Platz 1 bei Google! Jetzt SEO-Paket buchen.", { betreff: "Mehr Kunden für heizlast-profi.de" });
  assert.equal(a.status, "Aussortiert");
  assert.equal(S.alle("SELECT id FROM heizlast_projekte").length, 0);
});

fall("36 Haus in Österreich: Hinweis", { ki: "ohne" }, async (S) => {
  await S.schreibt("hans@example.at", "Grüß Gott, ich brauche eine Heizlast für mein Haus in 6020 Innsbruck, Österreich.");
  assert.match((await S.frei("anfrage")).warnung.join(), /nicht in Deutschland/);
});

fall("37 Bitte um Rückruf: Hinweis, Telefonnummer steht im Projekt", {}, async (S) => {
  const a = await S.schreibt(VON, "Bitte rufen Sie mich kurz an: 0171 2345678. " + VOLL, PLAENE);
  assert.match((await S.frei("anfrage_angebot")).warnung.join(), /Anruf/);
  assert.equal(S.projekt(a.projekt_id).agent.angaben.telefon, "0171 2345678");
});

fall("38 Kein Grundriss auf dem Bild: Meldung statt leerer Berechnung", { plan: { ...BEISPIEL_ERFASSUNG, geschosse: [] } }, async (S) => {
  const a = await S.schreibt(VON, VOLL, PLAENE);
  assert.equal(S.projekt(a.projekt_id).agent.phase, "bereit");
  assert.match((await S.frei("heizlast")).text, /keine Räume erkannt/);
});

fall("39 Claude nicht erreichbar: Meldung, später versucht es die App von selbst noch einmal", { plan: new Error("weg") }, async (S) => {
  const a = await S.schreibt(VON, VOLL, PLAENE);
  assert.match((await S.frei("heizlast")).titel, /nicht ausgelesen/);
  S.planWird(BEISPIEL_ERFASSUNG);
  await S.warten(1);
  await agentSchritt(S.env, S.post.verbinde);
  assert.equal(S.projekt(a.projekt_id).agent.phase, "ergebnis_pruefen");
});

fall("40 „Löschen Sie meine Daten“: Hinweis mit Frist, keine Frage nach Unterlagen", {}, async (S) => {
  await bisAngebot(S, "Ich brauche eine Heizlast für mein Haus", { name: "Erika Muster" });
  const b = await S.schreibt(VON, "Bitte löschen Sie alle meine Daten nach DSGVO.", RE);
  assert.doesNotMatch(S.entwurf(b.id), /Grundriss/);
  assert.match((await S.frei("anfrage")).warnung.join(), /Datenschutz/);
});

test("Anliegen: harmlose Sätze lösen keinen Hinweis aus", () => {
  for (const t of ["Den Energieausweis habe ich leider nicht.", "Die Fenster wurden 2010 erneuert, das Dach 2015 gedämmt.", "Im Bad ist die Heizung kaputt, der Heizkörper hat einen Fehler.",
    "Ich schicke die Pläne bis Freitag.", "Wann muss ich die Rechnung bezahlen?", "Haben Sie eine Widerrufsbelehrung für mich?", "Die Frage hat sich erledigt, anbei die Pläne."])
    assert.deepEqual(anliegenErkennen(t).filter((x) => x !== "danke"), [], t);
  assert.equal(antwortDeuten("Die Frage hat sich erledigt."), "frage");
  assert.ok(!istWerbung("Neukunden", "Wir sind Neukunden und brauchen für unsere Website keinen, aber für das Haus Baujahr 1965 eine Heizlast."));
});
