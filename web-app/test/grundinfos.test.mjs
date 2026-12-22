// Heizlast-Grundinfos beim neuen Kunden abfragen (src/grundinfos.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { d1, EINSTELLUNGEN } from "./hilfe/d1.mjs";
import { ANFRAGE_SCHEMA } from "../src/anfragen.js";
import { AGENT_SCHEMA, AGENT_SPALTEN, mailZuordnen } from "../src/agent.js";
import { HEIZLAST_SCHEMA } from "../src/heizlast/api.js";
import { KUNDENLINK_SCHEMA } from "../src/kundenlink.js";
import { fehltAus } from "../src/unterlagen.js";
import {
  GRUNDINFOS, grundinfosPruefen, antwortZeilen, abfrageText, abfrageAnlegen, abfrageStand, nachfrageAnlegen,
  antwortEintragen, abfragenListe, grundinfosApi,
} from "../src/grundinfos.js";

const db = () => {
  const env = d1([EINSTELLUNGEN, ANFRAGE_SCHEMA, ...HEIZLAST_SCHEMA, ...AGENT_SCHEMA, ...AGENT_SPALTEN, KUNDENLINK_SCHEMA]);
  env.roh.exec(`INSERT INTO einstellungen VALUES ('sig_name','Moritz Eisbach'),('sig_tel','01525 2190276')`);
  return env;
};
const nr = (id) => GRUNDINFOS.findIndex((g) => g.id === id) + 1;
const punkt = (s, id) => s.punkte.find((p) => p.id === id);

test("Mail fragt alle Grundinfos nummeriert ab, mit Anrede, Upload-Link und Signatur", () => {
  const t = abfrageText({ name: "Erika Muster", signatur: "Viele Grüße\nMoritz Eisbach", upload: "Link: https://x/k/abc" });
  assert.match(t, /^Guten Tag Erika Muster,/);
  for (const [i, g] of GRUNDINFOS.entries()) assert.ok(t.includes(`${i + 1}. ${g.frage}`), g.id);
  for (const w of ["Baujahr", "Wohnfläche", "Grundrisse", "Fenster", "Außenwände", "Dach", "Heizung", "Fußbodenheizung"]) assert.match(t, new RegExp(w));
  assert.match(t, /weiß ich nicht/);
  assert.match(t, /https:\/\/x\/k\/abc/);
  assert.match(t, /Moritz Eisbach$/);
  // Firma: keine persönliche Anrede
  assert.match(abfrageText({ name: "Haustechnik Müller GmbH" }), /^Guten Tag,/);
});

test("Antwort mit Nummern: was da ist, was fehlt, „weiß ich nicht“ zählt als erledigt", () => {
  const text = `Hallo Herr Eisbach,

hier meine Angaben:
1. Lindenweg 4, 42929 Wermelskirchen
2. Einfamilienhaus
3. 1972
4. ca. 145 m²
5. Keller unbeheizt, EG und OG beheizt, Räume 2,50 m hoch
7. 2008 getauscht, Kunststoff, zweifach
8. weiß ich nicht
11. Gaskessel von 1998, geplant ist eine Wärmepumpe

Viele Grüße
Max Muster
Tel. 0171 1234567`;
  const s = grundinfosPruefen([{ text }], ["Grundriss EG.pdf", "IMG_2041.jpg"]);
  assert.equal(punkt(s, "adresse").status, "da");
  assert.match(punkt(s, "adresse").wert, /42929 Wermelskirchen/);
  assert.equal(punkt(s, "baujahr").wert, "1972");
  assert.equal(punkt(s, "flaeche").status, "da");
  assert.equal(punkt(s, "plaene").status, "da");
  assert.equal(punkt(s, "waende").status, "unbekannt");
  assert.equal(punkt(s, "fotos").status, "da");
  assert.equal(punkt(s, "heizung").status, "da");
  assert.deepEqual(s.fehlt, ["Dach oder oberste Decke", "Keller oder Bodenplatte", "Heizkörper oder Fußbodenheizung"]);
  assert.equal(s.vollstaendig, false);
  assert.equal(s.pflicht_da, s.pflicht_gesamt - 3);
});

test("Antwort direkt unter den zitierten Fragen wird der richtigen Nummer zugeordnet, die zitierte Mail selbst zählt nicht", () => {
  const frage = abfrageText({ name: "Max", signatur: "Viele Grüße\nMoritz Eisbach\nheizlast-profi.de" }).split("\n");
  // Kunde antwortet inline: unter Frage 3 und 9
  const zeilen = [];
  for (const z of frage) {
    zeilen.push("> " + z);
    if (z.startsWith(`${nr("baujahr")}. `)) zeilen.push("1965");
    if (z.startsWith(`${nr("dach")}. `)) zeilen.push("Ja, 2015 mit 20 cm Mineralwolle");
  }
  const text = "Am 20.12.2026 um 10:00 schrieb Moritz Eisbach:\n" + zeilen.join("\n");
  const a = antwortZeilen(text);
  assert.deepEqual(a.nummern[nr("baujahr")], ["1965"]);
  const s = grundinfosPruefen([{ text }]);
  assert.equal(punkt(s, "baujahr").wert, "1965");
  assert.equal(punkt(s, "dach").status, "da");
  // Die zitierten Fragen („Fenster: …“, „Heizung: …“) dürfen nicht als Antwort zählen
  assert.equal(punkt(s, "fenster").status, "fehlt");
  assert.equal(punkt(s, "heizung").status, "fehlt");
});

test("Freier Text ohne Nummern und Outlook-Zitat", () => {
  const text = `Guten Tag,
unser Haus (Doppelhaushälfte, Baujahr 1958, 120 qm) steht in 51373 Leverkusen.
Die Fenster sind von 1995, Holz, Isolierglas. Das Dach wurde 2012 gedämmt.
Wir haben Heizkörper und eine Ölheizung.
Grundrisse habe ich leider keine.
Viele Grüße
-----Ursprüngliche Nachricht-----
Von: Moritz Eisbach
Gesendet: Sonntag
5. Welche Geschosse gibt es`;
  const s = grundinfosPruefen([{ text }]);
  assert.equal(punkt(s, "gebaeude").status, "da");
  assert.equal(punkt(s, "baujahr").wert, "1958");
  assert.equal(punkt(s, "flaeche").wert, "120 m²");
  assert.equal(punkt(s, "fenster").status, "da");
  assert.equal(punkt(s, "dach").status, "da");
  assert.equal(punkt(s, "heizflaechen").status, "da");
  assert.equal(punkt(s, "heizung").status, "da");
  assert.equal(punkt(s, "plaene").status, "fehlt");        // „habe keine“: Pläne bleiben offen (Datei nötig)
  assert.equal(punkt(s, "geschosse").status, "fehlt");     // nur im Outlook-Zitat
  // Nur ein PDF ohne sprechenden Namen: „bitte ansehen“
  assert.equal(punkt(grundinfosPruefen([{ text: "anbei" }], ["scan0001.pdf"]), "plaene").status, "unklar");
  // „Fußbodenheizung“ ist keine Angabe zur Heizung selbst
  const f = grundinfosPruefen([{ text: "Wir haben überall Fußbodenheizung." }]);
  assert.equal(punkt(f, "heizflaechen").status, "da");
  assert.equal(punkt(f, "heizung").status, "fehlt");
  // „nicht gedämmt“ ist eine echte Antwort, keine Unkenntnis
  assert.equal(punkt(grundinfosPruefen([{ text: `${nr("dach")}. nicht gedämmt` }]), "dach").status, "da");
});

test("Leere Antwort: alles fehlt, nichts stürzt ab", () => {
  const s = grundinfosPruefen([], []);
  assert.equal(s.vollstaendig, false);
  assert.equal(s.pflicht_da, 0);
  assert.equal(s.fehlt.length, GRUNDINFOS.filter((g) => g.pflicht).length);
  assert.equal(grundinfosPruefen([{ text: null }], [null, ""]).da, 0);
});

test("Ablauf: Kunde anlegen → Entwurf → gesendet → Antwort per Mail wird zugeordnet → Nachfrage → vollständig", async () => {
  const env = db();
  // Fehler: ohne gültige Adresse
  await assert.rejects(abfrageAnlegen(env, { name: "X", mail: "kaputt" }), /gültige E-Mail/);

  env.roh.exec("INSERT INTO einstellungen VALUES ('kundenlink_an','1')"); // Mo hat den Kunden-Link eingeschaltet
  const r = await abfrageAnlegen(env, { name: "Erika Muster", mail: "Erika@Example.org", ort: "42929 Wermelskirchen" });
  assert.ok(r.projekt_id && r.anfrage_id);
  const e = env.roh.prepare("SELECT * FROM anfragen WHERE id=?").get(r.anfrage_id);
  assert.equal(e.status, "Entwurf bereit");      // wird NICHT gesendet
  assert.equal(e.quelle, "agent");
  assert.equal(e.von_mail, "erika@example.org");
  assert.equal(e.projekt_id, r.projekt_id);
  assert.match(e.entwurf_text, /Guten Tag Erika Muster/);
  assert.match(e.entwurf_text, /\/k\//);         // persönlicher Upload-Link
  assert.match(e.entwurf_text, /Moritz Eisbach/);
  const p = env.roh.prepare("SELECT * FROM heizlast_projekte WHERE id=?").get(r.projekt_id);
  assert.equal(p.kunde_mail, "erika@example.org");
  assert.equal(p.status, "Unterlagen");
  assert.equal(JSON.parse(p.daten).agent.phase, "unterlagen_fehlen");

  // Zweiter Klick: kein zweites Projekt
  const r2 = await abfrageAnlegen(env, { name: "Erika Muster", mail: "erika@example.org" });
  assert.equal(r2.schon, true);
  assert.equal(r2.projekt_id, r.projekt_id);
  assert.equal(env.roh.prepare("SELECT COUNT(*) AS n FROM heizlast_projekte").get().n, 1);

  let s = await abfrageStand(env, r.projekt_id);
  assert.equal(s.schritt, "entwurf");
  assert.equal(s.entwurf_id, r.anfrage_id);

  // Mo sendet (hier nur nachgestellt)
  env.roh.prepare("UPDATE anfragen SET status='Gesendet', gesendet_am=?, antwort_id='<neu@x>' WHERE id=?").run(new Date().toISOString(), r.anfrage_id);
  s = await abfrageStand(env, r.projekt_id);
  assert.equal(s.schritt, "warten");

  // Der Postfach-Abruf findet das Projekt über die Absenderadresse (Heizlast-Agent, mailZuordnen)
  assert.equal(await mailZuordnen(env, { inReplyTo: "", referenzen: [] }, "erika@example.org"), r.projekt_id);

  // Antwort kommt an (hier ohne Zuordnung, z. B. wenn der Agent aus ist): wird trotzdem gefunden
  await new Promise((ok) => setTimeout(ok, 5));
  env.roh.prepare(`INSERT INTO anfragen (id, quelle, eingang, von_mail, von_name, betreff, text, anhaenge, status, message_id, postfach)
      VALUES ('m:1:1','mail',?,'erika@example.org','Erika Muster','Re: Ihre Heizlastberechnung',?, '["Grundriss_EG.pdf","Grundriss_OG.pdf"]','Entwurf bereit','<antwort@kunde>','heizlast')`)
    .run(new Date().toISOString(), "1. Lindenweg 4, 42929 Wermelskirchen\n2. EFH\n3. 1972\n4. 140 m2\n5. EG, OG beheizt, Keller kalt, 2,45 m\n7. 2005, Kunststoff\n11. Gas, geplant Wärmepumpe\nViele Grüße");
  s = await abfrageStand(env, r.projekt_id);
  assert.equal(s.schritt, "antwort");
  assert.equal(s.antworten.length, 1);
  assert.equal(env.roh.prepare("SELECT projekt_id FROM anfragen WHERE id='m:1:1'").get().projekt_id, r.projekt_id); // jetzt zugeordnet
  assert.equal(punkt(s, "plaene").status, "da");
  assert.deepEqual(s.fehlt, ["Außenwände", "Dach oder oberste Decke", "Keller oder Bodenplatte", "Heizkörper oder Fußbodenheizung"]);

  // Fehlendes nachfragen: Entwurf hängt an der Kundenmail (gleicher Mailverlauf), nur die fehlenden Punkte
  const n = await nachfrageAnlegen(env, r.projekt_id);
  assert.equal(n.anfrage_id, "m:1:1");
  const nf = env.roh.prepare("SELECT * FROM anfragen WHERE id='m:1:1'").get();
  assert.equal(nf.status, "Entwurf bereit");
  assert.equal(nf.entwurf_betreff, "Re: Ihre Heizlastberechnung");
  assert.match(nf.entwurf_text, new RegExp(`${nr("waende")}\\. Außenwände`));
  assert.doesNotMatch(nf.entwurf_text, /Baujahr des Hauses/);
  assert.equal((await abfrageStand(env, r.projekt_id)).entwurf_id, "m:1:1");   // Karte zeigt „Nachfrage prüfen und senden“
  assert.equal((await nachfrageAnlegen(env, r.projekt_id)).schon, true);       // zweiter Klick: kein zweiter Entwurf
  // „Unterlagen nachfordern“ (PR 76) kennt jetzt die fehlenden Punkte
  const pd = JSON.parse(env.roh.prepare("SELECT daten FROM heizlast_projekte WHERE id=?").get(r.projekt_id).daten);
  assert.deepEqual(fehltAus({ projekt_id: r.projekt_id }, pd), s.fehlt);

  // Kunde ruft an: Rest von Hand eintragen → vollständig
  await assert.rejects(antwortEintragen(env, r.projekt_id, { text: " " }), /Antwort des Kunden/);
  const a = await antwortEintragen(env, r.projekt_id, { text: "8. Ziegel, ungedämmt\n9. Dach 2010 gedämmt\n10. Bodenplatte nicht gedämmt\n12. Heizkörper" });
  assert.equal(a.stand.vollstaendig, true);
  s = await abfrageStand(env, r.projekt_id);
  assert.equal(s.schritt, "vollstaendig");
  await assert.rejects(nachfrageAnlegen(env, r.projekt_id), /fehlt nichts mehr/);

  // Liste für den Kontakt, Groß-/Kleinschreibung egal; fremde Adresse: leer
  assert.equal((await abfragenListe(env, "ERIKA@example.org")).length, 1);
  assert.equal((await abfragenListe(env, "niemand@example.org")).length, 0);
});

test("API-Wege und unbekanntes Projekt", async () => {
  const env = db();
  const r = await grundinfosApi(env, "/grundinfos", "POST", { name: "Max", mail: "max@example.org" });
  assert.ok(r.anfrage_id);
  const l = await grundinfosApi(env, "/grundinfos", "GET", {}, new URL("https://x/api/grundinfos?mail=max@example.org"));
  assert.equal(l.abfragen[0].schritt, "entwurf");
  await assert.rejects(grundinfosApi(env, "/grundinfos/gibtsnicht", "GET", {}), /nicht gefunden/);
  assert.equal(await grundinfosApi(env, "/grundinfos/x/unbekannt", "POST", {}), null);
  // Nachfrage, bevor der Kunde geantwortet hat: es gibt schon einen offenen Entwurf
  const n = await nachfrageAnlegen(env, r.projekt_id);
  assert.equal(n.schon, true);
});
