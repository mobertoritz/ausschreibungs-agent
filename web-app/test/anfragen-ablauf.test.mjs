// Der ganze Weg einer Kundenmail: Mail rein → Projekt erkannt → fehlende Unterlagen → Antwort-Entwurf → Nachlieferung → vollständig.
// Alle Kunden sind erfunden. Postfach nachgebaut (test/hilfe/postfach.mjs), KI abgeschaltet oder mit fester Antwort.
import { test } from "node:test";
import assert from "node:assert/strict";
import { d1, EINSTELLUNGEN, BUCHUNGEN } from "./hilfe/d1.mjs";
import { postfachServer } from "./hilfe/postfach.mjs";
import { ANFRAGE_SCHEMA, anfragenApi, alleAbholen, postAbholen, anfrageSenden, angabenErgaenzen, STANDARD_REGELN } from "../src/anfragen.js";
import { AGENT_SCHEMA, AGENT_SPALTEN, agentApi, agentSchritt, anhaengeLaden } from "../src/agent.js";
import { HEIZLAST_SCHEMA } from "../src/heizlast/api.js";
import { DRIVE_SCHEMA } from "../src/drive.js";
import { KUNDENLINK_SCHEMA, kundenApi, linkFuer } from "../src/kundenlink.js";
import { VORGANG_SCHEMA } from "../src/vorgaenge.js";
import { ABLAUF_SPALTEN } from "../src/ablauf.js";
import { antwortDeuten } from "../src/autopilot.js";
import { unterlagenOffen } from "../src/unterlagen.js";
import { zuordnungVorschlaege, mailUmhaengen } from "../src/zuordnung.js";
import { GRUNDINFOS, grundinfosPruefen, abfrageText, abfrageAnlegen, abfrageStand, punktSetzen, nachfrageAnlegen, listeErsetzen, FRAGE_PLATZHALTER } from "../src/grundinfos.js";

const AUFGABEN = `CREATE TABLE aufgaben (id TEXT PRIMARY KEY, titel TEXT, notiz TEXT, projekt TEXT, faellig TEXT, prioritaet INTEGER, bezug TEXT, reihenfolge REAL, erledigt INTEGER DEFAULT 0, angelegt TEXT, geaendert TEXT)`;
function umgebung(AI) {
  const env = d1([EINSTELLUNGEN, BUCHUNGEN, AUFGABEN, ANFRAGE_SCHEMA, VORGANG_SCHEMA, ...HEIZLAST_SCHEMA, ...AGENT_SCHEMA, ...DRIVE_SCHEMA, KUNDENLINK_SCHEMA, ...AGENT_SPALTEN]);
  for (const s of ABLAUF_SPALTEN) { try { env.roh.exec(s); } catch (e) { /* da */ } }
  env.roh.exec("INSERT INTO einstellungen VALUES ('sig_name','Moritz Eisbach'),('sig_tel','01525 0000000')");
  Object.assign(env, { AI, POST_BENUTZER: "info@heizlast-profi.de", POST_PASSWORT: "x" });
  const post = postfachServer();
  return { env, post, holen: () => postAbholen(env, post.verbinde), eine: (sql, ...a) => env.roh.prepare(sql).get(...a),
    mailRein: async (o) => { const m = post.kommt(o); const r = await postAbholen(env, post.verbinde); assert.equal(r.ok, true, r.fehler); return env.roh.prepare("SELECT * FROM anfragen WHERE message_id=?").get(m.id); } };
}
const jetzt = () => new Date().toISOString();
const vor = (tage) => new Date(Date.now() - tage * 864e5).toISOString();
function angebot(env, { id = "v|1", nr = "AN-2026-007", mail = "erika@example.org", name = "Erika Muster", status = "Angebot gesendet", infoliste = null } = {}) {
  env.roh.prepare("INSERT INTO vorgaenge (id, marke, status, titel, kunde, angebot, rechnung, angelegt, geaendert) VALUES (?,?,?,?,?,?,?,?,?)")
    .run(id, "heizlast", status, "Heizlastberechnung", JSON.stringify({ name, mail }), JSON.stringify({ nummer: nr, gesendet_am: vor(1), positionen: [{ text: "Heizlast", menge: 1, preis: 199 }], infoliste }), "{}", vor(2), vor(1));
}
const punkt = (s, id) => s.punkte.find((p) => p.id === id);
const LISTE = "Damit ich nach Ihrer Beauftragung gleich loslegen kann, brauche ich noch folgende Angaben und Unterlagen:\n" + GRUNDINFOS.map((g) => "- " + g.frage).join("\n")
  + "\nAm einfachsten schicken Sie alles als Antwort auf meine Mail. Was Sie nicht wissen, ist kein Problem: Dann treffe ich begründete Annahmen.\n\nViele Grüße\nMoritz Eisbach";

test("Unsere eigenen Fragen zählen nie als Antwort, egal wie das Mailprogramm zitiert", () => {
  const frage = abfrageText({ name: "Erika", signatur: "Viele Grüße\nMoritz Eisbach" });
  const umbrochen = frage.replace(/(.{60}\S*) /g, "$1\n");
  for (const [wie, alt] of [["ohne Zeichen", frage], ["mit >", frage.replace(/^/gm, "> ")], ["umbrochen", umbrochen], ["umbrochen mit >", umbrochen.replace(/^/gm, "> ")], ["Liste aus dem Angebot", LISTE],
    ["Outlook", "Von: Moritz Eisbach\nGesendet: Montag\nAn: Erika\n\n" + frage], ["Gmail", "Am Mo., 21. Dez. 2026 um 10:00 Uhr schrieb Moritz Eisbach <\ninfo@heizlast-profi.de>:\n\n" + frage.replace(/^/gm, "> ")]]) {
    const s = grundinfosPruefen([{ text: "Hallo, ich melde mich nächste Woche.\n\n" + alt }], []);
    assert.equal(s.da, 0, `${wie}: ${s.punkte.filter((p) => p.status === "da").map((p) => p.id + "=" + p.wert)}`);
    assert.equal(s.pflicht_da, 0, wie);
  }
});

test("Antworten in der zitierten Mail werden gelesen: ohne „>“, in derselben Zeile, unter der Angebotsliste, alles in einer Zeile", () => {
  const mit = (alt, a) => alt.split("\n").flatMap((z) => { const k = Object.keys(a).find((x) => z.includes(GRUNDINFOS.find((g) => g.id === x).frage)); return k ? (a[k].startsWith("=") ? [z + " " + a[k].slice(1)] : [z, a[k]]) : [z]; }).join("\n");
  const frage = abfrageText({ name: "Erika", signatur: "Viele Grüße\nMoritz Eisbach" });
  const outlook = "siehe unten\n\nVon: Moritz Eisbach\nGesendet: Montag\nAn: Erika\n\n" + mit(frage, { baujahr: "1965", flaeche: "=130 m²", keller: "weiß ich nicht" });
  let s = grundinfosPruefen([{ text: outlook }]);
  assert.equal(punkt(s, "baujahr").wert, "1965");
  assert.equal(punkt(s, "flaeche").wert, "130 m²");
  assert.equal(punkt(s, "keller").status, "unbekannt");
  assert.equal(punkt(s, "fenster").status, "fehlt");
  s = grundinfosPruefen([{ text: mit(LISTE, { baujahr: "1958", heizung: "Ölkessel, geplant Wärmepumpe" }) }], [], { nummern: false });
  assert.equal(punkt(s, "baujahr").wert, "1958");
  assert.equal(punkt(s, "heizung").status, "da");
  assert.equal(punkt(s, "dach").status, "fehlt");
  s = grundinfosPruefen([{ text: "1. Lindenweg 4, 42929 Wermelskirchen 2. EFH 3. 1972 4. 140 qm" }]);
  assert.deepEqual(["adresse", "gebaeude", "baujahr", "flaeche"].map((x) => punkt(s, x).status), ["da", "da", "da", "da"]);
  assert.equal(punkt(s, "baujahr").wert, "1972");
});

test("Unklare Antworten: angekündigt ist nicht da, ungefähr ist da, Unsinn wird nicht geglaubt", () => {
  const st = (text, id, dateien = []) => punkt(grundinfosPruefen([{ text }], dateien), id);
  assert.equal(st("7. kommt noch", "fenster").status, "fehlt");
  assert.match(st("7. kommt noch", "fenster").wert, /angekündigt/);
  assert.equal(st("4. muss ich noch nachmessen", "flaeche").status, "fehlt");
  assert.equal(st("Die Pläne schicke ich morgen nach.", "plaene").status, "fehlt");
  assert.equal(st("3. weiß ich nicht genau, ca. 1965", "baujahr").status, "da");
  assert.equal(st("3. 60er Jahre", "baujahr").status, "da");
  assert.equal(st("3. alt", "baujahr").status, "unklar");
  assert.equal(st("3. ?", "baujahr").status, "unbekannt");
  assert.equal(st("6. siehe Anhang", "plaene").status, "unklar", "Anhang vergessen");
  assert.equal(st("6. siehe Anhang", "plaene", ["Grundriss EG.pdf"]).status, "da");
  const keine = st("6. habe ich leider keine", "plaene");
  assert.equal(keine.status, "fehlt"); assert.equal(keine.keine, true);
  // Ein Satz mit mehreren Themen: jedes für sich bewerten
  const s = grundinfosPruefen([{ text: "Die Fenster sind von 2010, das Dach weiß ich leider nicht. Brauchen Sie auch etwas zur Bodenplatte?" }]);
  assert.equal(punkt(s, "fenster").status, "da");
  assert.equal(punkt(s, "dach").status, "unbekannt");
  assert.equal(punkt(s, "keller").status, "fehlt", "Frage des Kunden ist keine Angabe");
  // Termine und Uhrzeiten sind keine Antwortnummern
  assert.equal(grundinfosPruefen([{ text: "Ich bin am\n14.12. erreichbar, ab\n10:30 Uhr" }]).da, 0);
  // Firmenlogo aus der Signatur ist weder Grundriss noch Foto, Handyfotos mit Ankündigung bitte ansehen
  assert.equal(grundinfosPruefen([{ text: "Hallo" }], ["image001.png", "logo.png"]).da, 0);
  assert.equal(st("anbei die Grundrisse", "plaene", ["IMG_2041.jpg"]).ansehen, true);
  assert.equal(st("anbei Bilder vom Haus", "plaene", ["IMG_2041.jpg"]).status, "fehlt");
});

test("Baujahr und Fläche: Heizung, Fenster und Grundstück werden nicht verwechselt", () => {
  const f = (t) => angabenErgaenzen({}, t);
  for (const [t, jahr] of [["Gasheizung von 2015, Haus 1965 gebaut", 1965], ["Fenster von 2010", undefined], ["Gaskessel Baujahr 1998, das Haus ist Baujahr 1972", 1972], ["EFH Bj. 1958 mit Ölheizung", 1958],
    ["Haus mit Gasheizung, Baujahr 1965", 1965], ["Gasheizung, Baujahr 1998", undefined], ["Das Haus ist aus dem Jahr 1936", 1936], ["Dach 2012 gedämmt, errichtet 1961", 1961]]) assert.equal(f(t).baujahr, jahr, t);
  for (const [t, m2] of [["Grundstück 800 m², Wohnfläche 140 m²", 140], ["Wohnfläche: ca. 1.250 qm", 1250], ["120 qm", 120], ["Grundstück 600 m²", undefined], ["Wohnfläche 132,5 m²", 132.5],
    ["140 m² Wohnfläche) steht in 42929 Wermelskirchen", 140], ["Wohnfläche weiß ich nicht, 42929 Wermelskirchen", undefined]]) assert.equal(f(t).flaeche_m2, m2, t);
});

test("Angebot ohne Anfrage: Kunde antwortet mit Unterlagen → Projekt entsteht, Anhang wird geladen, Rest wird erfragt, dann vollständig", async () => {
  const { env, post, mailRein, eine } = umgebung();
  angebot(env);
  const a = await mailRein({ von: "erika@example.org", name: "Erika Muster", betreff: "Re: Angebot AN-2026-007: Heizlastberechnung", dateien: ["Grundriss EG.pdf", "image001.png"],
    text: "Hallo Herr Eisbach,\nanbei die Pläne. Das Haus (EFH, Baujahr 1965, 140 m² Wohnfläche) steht in 42929 Wermelskirchen. Die Fenster sind von 2010.\nWas kostet eine zweite Variante?\nGrüße\nErika Muster\n\nVon: Moritz Eisbach\nGesendet: Montag\nAn: Erika\n\n" + LISTE });
  assert.ok(a.projekt_id, "zugeordnet, obwohl es noch kein Heizlast-Projekt gab");
  assert.equal(eine("SELECT vorgang_id FROM heizlast_projekte WHERE id=?", a.projekt_id).vorgang_id, "v|1");
  assert.equal(eine("SELECT projekt_id FROM agent_anhaenge WHERE name='Grundriss EG.pdf'").projekt_id, a.projekt_id);
  let s = await abfrageStand(env, a.projekt_id);
  assert.equal(s.liste, "angebot");
  assert.equal(s.schritt, "antwort");
  assert.deepEqual(s.fehlt, ["Geschosse und Raumhöhe", "Außenwände", "Dach oder oberste Decke", "Keller oder Bodenplatte", "Heizung heute und geplant", "Heizkörper oder Fußbodenheizung"]);
  assert.match(a.entwurf_text, /Guten Tag Erika Muster/);
  assert.match(a.entwurf_text, /Angekommen ist schon: .*Baujahr/);
  assert.match(a.entwurf_text, /- Außenwände/);
  assert.doesNotMatch(a.entwurf_text, /- Baujahr/);
  // Frage des Kunden: Platzhalter, und solange der drinsteht, geht nichts raus
  assert.ok(a.entwurf_text.includes(FRAGE_PLATZHALTER));
  assert.deepEqual(JSON.parse(a.pruefung).fragen, ["Was kostet eine zweite Variante?"]);
  await assert.rejects(anfrageSenden(env, post.verbinde, a.id, {}), /hier antworten/);
  await anfrageSenden(env, post.verbinde, a.id, { text: a.entwurf_text.replace("[hier antworten]", "49 €.") });
  assert.equal(post.gesendet.length, 1);

  const b = await mailRein({ von: "erika@example.org", name: "Erika Muster", betreff: "Re: Angebot AN-2026-007", text: "EG und OG beheizt, Raumhöhe 2,50 m. Außenwände Ziegel ungedämmt. Dach 2012 gedämmt. Kellerdecke weiß ich nicht. Gaskessel, geplant Wärmepumpe. Überall Heizkörper." });
  assert.equal(b.projekt_id, a.projekt_id);
  s = await abfrageStand(env, a.projekt_id);
  assert.deepEqual(s.fehlt, []);
  assert.equal(s.schritt, "vollstaendig");
  assert.match(b.entwurf_text, /vollständig/);
  assert.match(b.entwurf_text, /begründete Annahmen: Keller oder Bodenplatte/);
  assert.match(b.entwurf_text, /Sobald Sie mir den Auftrag kurz bestätigen/, "Angebot ist raus, aber noch nicht beauftragt");
  assert.equal(post.gesendet.length, 1, "nichts geht von selbst raus");
  for (let i = 0; i < 10; i++) { const r = await agentApi(env, post.verbinde, `/agent/projekt/${a.projekt_id}/laden`, "POST", {}); if (!r.offen) break; }
  assert.equal((await agentApi(env, post.verbinde, `/agent/projekt/${a.projekt_id}`, "GET")).agent.phase, "bereit");
});

test("Eigene Liste im Angebot: nur danach wird gefragt", async () => {
  const { env, mailRein } = umgebung();
  angebot(env, { infoliste: { punkte: [GRUNDINFOS.find((g) => g.id === "baujahr").frage, GRUNDINFOS.find((g) => g.id === "plaene").frage, "Schornsteinfeger-Protokoll"] } });
  const a = await mailRein({ von: "erika@example.org", betreff: "Pläne", text: "Baujahr 1965", dateien: ["Grundriss.pdf"] });
  const s = await abfrageStand(env, a.projekt_id);
  assert.equal(s.vollstaendig, true);
  assert.deepEqual(s.selbst_pruefen, ["Schornsteinfeger-Protokoll"]);
});

test("Andere Absenderadresse: über die Angebotsnummer erkannt, sonst mit einem Tipp zugeordnet und für später gemerkt", async () => {
  const { env, mailRein, eine } = umgebung();
  angebot(env);
  const a = await mailRein({ von: "max.privat@example.net", betreff: "WG: Angebot AN-2026-007", text: "Hier die Pläne für meine Frau", dateien: ["Grundriss EG.pdf"] });
  assert.equal(eine("SELECT vorgang_id FROM heizlast_projekte WHERE id=?", a.projekt_id).vorgang_id, "v|1");
  // Ganz ohne Merkmal: landet bei keinem Projekt, die App schlägt über den Namen eins vor
  const b = await mailRein({ von: "buero@firma-beispiel.example", name: "Jonas Muster", betreff: "Unterlagen", text: "Hallo, hier das Baujahr: 1965. Wände Ziegel.", dateien: ["Schnitt.pdf"] });
  const v = await zuordnungVorschlaege(env, b.id);
  assert.equal(v.vorschlag.id, a.projekt_id);
  assert.match(v.vorschlag.grund, /Name/);
  await mailUmhaengen(env, b.id, a.projekt_id);
  const b2 = eine("SELECT * FROM anfragen WHERE id=?", b.id);
  assert.equal(b2.projekt_id, a.projekt_id);
  assert.match(b2.entwurf_text, /fehlt mir noch/);
  assert.equal(eine("SELECT projekt_id FROM agent_anhaenge WHERE name='Schnitt.pdf'").projekt_id, a.projekt_id);
  assert.equal(punkt(await abfrageStand(env, a.projekt_id), "baujahr").wert, "1965");
  if (b.projekt_id) assert.equal(eine("SELECT status FROM heizlast_projekte WHERE id=?", b.projekt_id).status, "Archiv", "leeres Doppel-Projekt verschwindet");
  // Nächste Mail von dort kommt von selbst an
  const c = await mailRein({ von: "buero@firma-beispiel.example", betreff: "Nachtrag", text: "Dach ist ungedämmt." });
  assert.equal(c.projekt_id, a.projekt_id);
  // Wieder lösen geht auch
  await mailUmhaengen(env, c.id, "");
  assert.equal(eine("SELECT projekt_id FROM anfragen WHERE id=?", c.id).projekt_id, "");
});

test("Stammkunde mit zweitem Gebäude: neue Anfrage landet nicht im alten Projekt, Antwort im Verlauf schon", async () => {
  const { env, mailRein } = umgebung();
  const r = await abfrageAnlegen(env, { name: "SHK Beispiel", mail: "shk@example.org", strasse: "Lindenweg 4", ort: "42929 Wermelskirchen" });
  const neu = await mailRein({ von: "shk@example.org", betreff: "Neues Objekt", text: "Hallo, wir brauchen eine Heizlast für ein weiteres Haus: Birkenstraße 9, 51373 Leverkusen, Baujahr 1980." });
  assert.notEqual(neu.projekt_id, r.projekt_id);
  const alt = await mailRein({ von: "shk@example.org", betreff: "Lindenweg", text: "Zum Haus Lindenweg 4: Baujahr 1972." });
  assert.equal(alt.projekt_id, r.projekt_id);
});

test("Eine Prüfung für alles: Projekt wird erst bereit, wenn die Liste wirklich voll ist; Mo kann Punkte selbst setzen", async () => {
  // KI behauptet, es sei alles da
  const AI = { run: async () => ({ response: { art: "nachtrag", passt: "ja", grund: "", zusammenfassung: "x", angaben: {}, unterlagen: STANDARD_REGELN.pflicht.map((name) => ({ name, status: "vorhanden" })), antwort_betreff: "Re: x", antwort_text: "Alles da." } }) };
  const { env, mailRein, eine } = umgebung(AI);
  const r = await abfrageAnlegen(env, { name: "Erika Muster", mail: "erika@example.org" });
  const a = await mailRein({ von: "erika@example.org", name: "Erika Muster", betreff: "Re: Ihre Heizlastberechnung", text: "2. EFH\n4. 140 m²\n11. Gas\n12. Heizkörper", dateien: ["scan0001.pdf"] });
  const phase = () => JSON.parse(eine("SELECT daten FROM heizlast_projekte WHERE id=?", r.projekt_id).daten).agent;
  let s = await abfrageStand(env, r.projekt_id);
  assert.deepEqual(s.ansehen, ["Grundrisse"], "unklare Datei: Mo schaut nach, der Kunde wird nicht gefragt");
  assert.match(punkt(s, "baujahr").wert, /laut KI/);
  assert.equal(phase().phase, "unterlagen_fehlen");
  assert.match(a.entwurf_text, /sehe sie mir an/);
  await assert.rejects(nachfrageAnlegen(env, r.projekt_id), /zuerst ansehen/);
  await punktSetzen(env, r.projekt_id, { punkt: "plaene", wert: "da" });
  assert.equal(phase().phase, "dateien_laden");
  assert.match(eine("SELECT entwurf_text FROM anfragen WHERE id=?", a.id).entwurf_text, /vollständig/, "Entwurf zieht mit");
  // KI lag falsch: Mo setzt „fehlt“, der Entwurf fragt danach
  const g = await punktSetzen(env, r.projekt_id, { punkt: "baujahr", wert: "fehlt" });
  assert.deepEqual(g.stand.fehlt, ["Baujahr"]);
  assert.match(eine("SELECT entwurf_text FROM anfragen WHERE id=?", a.id).entwurf_text, /3\. Baujahr des Hauses/);
  // Von Mo geänderter Text bleibt unangetastet
  env.roh.prepare("UPDATE anfragen SET entwurf_text='Mein Text' WHERE id=?").run(a.id);
  await punktSetzen(env, r.projekt_id, { punkt: "baujahr", wert: "" });
  assert.equal(eine("SELECT entwurf_text FROM anfragen WHERE id=?", a.id).entwurf_text, "Mein Text");
  await assert.rejects(punktSetzen(env, r.projekt_id, { punkt: "quatsch", wert: "da" }), /Unbekannter Punkt/);
});

test("„Mehr habe ich nicht“: Rest wird angenommen, aber nach Grundrissen wird weiter gefragt (mit Ausweg)", async () => {
  const { env, mailRein } = umgebung();
  const r = await abfrageAnlegen(env, { name: "Erika Muster", mail: "erika@example.org" });
  const a = await mailRein({ von: "erika@example.org", text: "3. 1965\n6. habe ich keine\nMehr weiß ich leider nicht." });
  const s = await abfrageStand(env, r.projekt_id);
  assert.deepEqual(s.fehlt, ["Adresse des Hauses", "Grundrisse"], "ohne Ort kein Klima, ohne Plan keine Räume: beides lässt sich nicht annehmen");
  assert.match(a.entwurf_text, /Skizze je Geschoss/);
});

test("Kunden-Link: Text im Nachrichtenfeld zählt, ein Fassadenfoto ist kein Grundriss", async () => {
  const { env, eine } = umgebung();
  const r = await abfrageAnlegen(env, { name: "Erika Muster", mail: "erika@example.org" });
  const schl = (await linkFuer(env, "heizlast", r.projekt_id)).schluessel;
  const d = await kundenApi(env, `/kunde/${schl}/datei`, "POST", { name: "IMG_1.jpg", typ: "image/jpeg", groesse: 10, teile: 1 });
  await kundenApi(env, `/kunde/${schl}/datei/${d.id}/0`, "PUT", { daten: "AAAA" });
  await kundenApi(env, `/kunde/${schl}/fertig`, "POST", { notiz: "Baujahr 1965, Wohnfläche 140 m², überall Heizkörper" });
  const s = await abfrageStand(env, r.projekt_id);
  assert.equal(punkt(s, "baujahr").wert, "1965");
  assert.equal(punkt(s, "heizflaechen").status, "da");
  assert.equal(punkt(s, "plaene").status, "fehlt");
  const ag = JSON.parse(eine("SELECT daten FROM heizlast_projekte WHERE id=?", r.projekt_id).daten).agent;
  assert.ok(!ag.fehlt.includes("Baujahr") && ag.fehlt.includes("Grundrisse"), "Kunden-Seite zeigt den neuen Stand");
});

test("Postfach-Sonderfälle: Formular ohne Antwortadresse, Rückläufer, Abwesenheit, Text hinter Fotos, hängen gebliebene Mail", async () => {
  const { env, post, mailRein, eine } = umgebung();
  // Kontaktformular ohne Reply-To
  const f = await mailRein({ von: "noreply@formspree.io", name: "Formspree", betreff: "New submission", text: "vorname: Jonas\nnachname: Beispiel\nemail: jonas@example.org\nnachricht: Heizlast für unser Haus, Baujahr 1965" });
  assert.equal(f.von_mail, "jonas@example.org");
  assert.equal(f.von_name, "Jonas Beispiel");
  await assert.rejects(anfrageSenden(env, post.verbinde, f.id, { an: "noreply@formspree.io", text: "x" }), /Adresse des Formulars/);
  // Antwort gesendet, Adresse gibt es nicht → Anfrage geht wieder auf
  await anfrageSenden(env, post.verbinde, f.id, { text: "Hallo" });
  await mailRein({ von: "mailer-daemon@strato.example", betreff: "Undelivered Mail Returned to Sender", text: "<jonas@example.org>: 550 user unknown" });
  const f2 = eine("SELECT * FROM anfragen WHERE id=?", f.id);
  assert.equal(f2.status, "Entwurf bereit");
  assert.match(f2.fehler, /kam nicht an/);
  // Abwesenheitsnotiz stoppt die Erinnerung nicht, eine echte Antwort von anderer Adresse schon
  await anfrageSenden(env, post.verbinde, f.id, { text: "Hallo" });
  env.roh.prepare("UPDATE anfragen SET gesendet_am=? WHERE id=?").run(vor(5), f.id);
  const o = await mailRein({ von: "jonas@example.org", betreff: "Automatische Antwort: Re: x", text: "Ich bin im Urlaub" });
  assert.equal(o.status, "Aussortiert");
  assert.equal((await unterlagenOffen(env)).length, 1);
  env.roh.prepare("INSERT INTO anfragen (id, quelle, eingang, von_mail, status, projekt_id) VALUES ('x','mail',?,'andere@example.org','Erledigt',?)").run(jetzt(), f.projekt_id);
  assert.equal((await unterlagenOffen(env)).length, f.projekt_id ? 0 : 1);
  // iPhone: erst Fotos, dann der Text (hinter der 60-KB-Grenze)
  const h = await mailRein({ von: "lena@example.org", betreff: "Heizlast", teile: [{ text: "Hallo," }, { datei: "Plan EG.jpg", groesse: 90000 }, { text: "Das Haus ist Baujahr 1971." }] });
  assert.match(h.text, /Hallo,[\s\S]*Baujahr 1971/);
  // Prüfung beim letzten Lauf abgebrochen: wird nachgeholt
  env.roh.prepare("INSERT INTO anfragen (id, quelle, eingang, von_mail, betreff, text, status, postfach, angelegt) VALUES ('m:7:x','mail',?,'haenger@example.org','Heizlast','Bitte Angebot','Neu','heizlast',?)").run(jetzt(), new Date(Date.now() - 36e5).toISOString());
  await postAbholen(env, post.verbinde);
  assert.equal(eine("SELECT status FROM anfragen WHERE id='m:7:x'").status, "Entwurf bereit");
});

test("Nur ein offener Entwurf je Projekt, KI-Liste wird berichtigt, Unterlagen-Sätze sind keine Absage", async () => {
  const { env, mailRein, eine } = umgebung();
  await abfrageAnlegen(env, { name: "Erika Muster", mail: "erika@example.org" });
  const a = await mailRein({ von: "erika@example.org", text: "3. 1965" });
  await mailRein({ von: "erika@example.org", text: "4. 140 m²" });
  assert.equal(eine("SELECT status FROM anfragen WHERE id=?", a.id).status, "Erledigt");
  assert.equal(listeErsetzen("Hallo,\n\nmir fehlt noch:\n- Baujahr\n- Pläne\n\nGruß", ["Pläne"]), "Hallo,\n\nmir fehlt noch:\n- Pläne\n\nGruß");
  assert.equal(listeErsetzen("Hallo,\n\nmir fehlt noch:\n- Baujahr\n\nGruß", []), "Hallo,\n\nGruß");
  assert.equal(antwortDeuten("Anbei die Pläne. Einen Energieausweis habe ich leider nicht."), "frage");
  assert.equal(antwortDeuten("Hiermit erteilen wir Ihnen den Auftrag. Pläne anbei."), "zusage");
  assert.equal(antwortDeuten("Leider nicht so schnell, ich brauche noch eine Woche."), "frage");
  assert.equal(antwortDeuten("Wir haben leider keinen Bedarf mehr."), "absage");
});

test("Erste Anfrage mit vergessenem Anhang: der Entwurf sagt es dem Kunden", async () => {
  const { env, mailRein, eine } = umgebung();
  const a = await mailRein({ von: "lena@example.org", name: "Lena Beispiel", betreff: "Heizlast", text: "Guten Tag, ich brauche eine Heizlast für unser Haus. Anbei die Grundrisse." });
  assert.match(eine("SELECT entwurf_text FROM anfragen WHERE id=?", a.id).entwurf_text, /Grundrisse.*in Ihrer Mail war leider kein Anhang dabei/);
});

test("Postfach bimundcad.de: Anhänge werden geladen, ohne Postfach bleibt alles still, Löschen nimmt die Dateien mit", async () => {
  const { env, post: heizlast, eine, mailRein } = umgebung();
  // Zwei getrennte Postfächer
  const bim = postfachServer(), post = { kommt: bim.kommt, verbinde: (z) => (z.hostname === "imap.bim.example" ? bim : heizlast).verbinde(z) };
  const api = (pfad, m = "GET") => anfragenApi(env, post.verbinde, pfad, m, {});
  // Postfach noch nicht angelegt: Abruf und Laden laufen ohne Fehler
  assert.deepEqual(await alleAbholen(env, post.verbinde), { ok: true, neu: 0, fehler: "" });
  assert.equal((await agentSchritt(env, post.verbinde)).geladen.fehler, undefined);
  Object.assign(env, { BIM_POST_BENUTZER: "m@bimundcad.de", BIM_POST_PASSWORT: "x", BIM_POST_IMAP_HOST: "imap.bim.example" });
  const m = post.kommt({ von: "planer@example.org", name: "Büro Beispiel", betreff: "TGA-Planung", text: "Guten Tag, bitte ein Angebot. Unterlagen anbei.", dateien: ["Lageplan.pdf", { datei: "Modell.dwg", typ: "application/acad", groesse: 500000 }, { datei: "logo.png", groesse: 900 }] });
  assert.equal((await postAbholen(env, post.verbinde, { postfach: "bim" })).neu, 1);
  const a = eine("SELECT * FROM anfragen WHERE message_id=?", m.id), pfad = `/anfrage/${encodeURIComponent(a.id)}`;
  let r = await api(pfad + "/dateien");
  assert.deepEqual(r.dateien.map((d) => [d.name, d.status, d.ladbar]), [["Lageplan.pdf", "offen", true], ["Modell.dwg", "offen", true], ["logo.png", "übersprungen", false]]);
  // Postfach fällt weg: nichts wird geladen, kein Fehler
  const pw = env.BIM_POST_PASSWORT; env.BIM_POST_PASSWORT = "";
  assert.deepEqual(await anhaengeLaden(env, post.verbinde), { stuecke: 0 });
  env.BIM_POST_PASSWORT = pw;
  for (let i = 0; i < 20 && r.dateien.some((d) => d.status === "offen"); i++) r = await api(pfad + "/dateien", "POST");
  assert.deepEqual(r.dateien.map((d) => d.status), ["fertig", "fertig", "übersprungen"]);
  const inhalt = (d) => Buffer.from(env.roh.prepare("SELECT daten FROM heizlast_teile WHERE datei_id=? ORDER BY nr").all(d.datei_id).map((t) => t.daten).join(""), "base64");
  assert.equal(inhalt(r.dateien[0]).length, 40009);
  assert.ok(r.dateien[1].teile > 1 && inhalt(r.dateien[1]).length > 500000);
  assert.equal(eine("SELECT COUNT(*) AS n FROM heizlast_dateien").n, 0, "kein Heizlast-Plan daraus machen");
  await api(pfad, "DELETE");
  assert.equal(eine("SELECT (SELECT COUNT(*) FROM heizlast_teile)+(SELECT COUNT(*) FROM ablage_dateien)+(SELECT COUNT(*) FROM agent_anhaenge) AS n").n, 0);
  // Werbung lädt nichts; beide Postfächer in einem Lauf, auch wenn die Anmeldung bei einem nicht klappt
  post.kommt({ von: "news@example.org", betreff: "Rabatt", text: "Newsletter", dateien: ["Werbung.pdf"], kopfzeilen: ["List-Unsubscribe: <https://example.org>"] });
  post.kommt({ von: "planer@example.org", betreff: "Nachtrag", text: "Hier noch der Schnitt.", dateien: ["Schnitt.pdf"] });
  await postAbholen(env, post.verbinde, { postfach: "bim" });
  assert.equal(eine("SELECT COUNT(*) AS n FROM agent_anhaenge WHERE name='Werbung.pdf'").n, 0);
  await abfrageAnlegen(env, { name: "Erika Muster", mail: "erika@example.org" });
  await mailRein({ von: "erika@example.org", betreff: "Pläne", text: "anbei", dateien: ["Grundriss.pdf"] });
  env.roh.exec("UPDATE agent_anhaenge SET status='offen', datei_id='', pos=0, nr=0");
  const kaputt = (z) => { if (z.hostname === "imap.bim.example") throw new Error("Anmeldung fehlgeschlagen"); return post.verbinde(z); };
  const l = await anhaengeLaden(env, kaputt, 2);
  assert.match(l.fehler, /Anmeldung/);
  const stand = () => env.roh.prepare("SELECT name, status FROM agent_anhaenge ORDER BY name").all().map((x) => x.name + ":" + x.status);
  assert.deepEqual(stand(), ["Grundriss.pdf:fertig", "Schnitt.pdf:offen"], "das andere Postfach lädt trotzdem");
  await anhaengeLaden(env, post.verbinde, 2);
  assert.deepEqual(stand(), ["Grundriss.pdf:fertig", "Schnitt.pdf:fertig"]);
});
