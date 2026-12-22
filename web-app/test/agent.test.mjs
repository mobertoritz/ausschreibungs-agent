// Ablauf-Test für den Projekt-Agenten: Postfach (nachgebaut) → Projekt → Anhänge laden → Kundenantwort zuordnen
// Datenbank: SQLite im Speicher statt D1, KI: feste Antworten. Start: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { ANFRAGE_SCHEMA, postAbholen } from "../src/anfragen.js";
import { AGENT_SCHEMA, AGENT_SPALTEN, agentSchritt, agentApi, kundeHatNichtsMehr } from "../src/agent.js";
import { HEIZLAST_SCHEMA } from "../src/heizlast/api.js";
import { DRIVE_SCHEMA } from "../src/drive.js";

// --- D1 im Kleinen ---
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
  return { prepare: stmt, async batch(l) { for (const x of l) await x.run(); return []; } };
}

// --- IMAP-Server zum Testen ---
function imapServer(mails) {
  const enc = new TextEncoder();
  const bin = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
  return () => {
    let ctl;
    const readable = new ReadableStream({ start(c) { ctl = c; c.enqueue(enc.encode("* OK test\r\n")); } });
    const sende = (s) => ctl.enqueue(bin(s));
    let puffer = "";
    const writable = new WritableStream({ write(chunk) {
      puffer += String.fromCharCode(...chunk);
      let i;
      while ((i = puffer.indexOf("\r\n")) >= 0) {
        const z = puffer.slice(0, i); puffer = puffer.slice(i + 2);
        const [tag, ...rest] = z.split(" "); const cmd = rest.join(" ");
        if (/^LOGIN/.test(cmd)) sende(`${tag} OK\r\n`);
        else if (/^EXAMINE/.test(cmd)) sende(`* OK [UIDVALIDITY 7]\r\n${tag} OK\r\n`);
        else if (/^UID SEARCH UID (\d+):\*/.test(cmd)) { const ab = +cmd.match(/UID (\d+):/)[1]; sende(`* SEARCH ${mails.filter((m) => m.uid >= ab).map((m) => m.uid).join(" ")}\r\n${tag} OK\r\n`); }
        else if (/^UID SEARCH/.test(cmd)) sende(`* SEARCH ${mails.map((m) => m.uid).join(" ")}\r\n${tag} OK\r\n`);
        else if (/^UID FETCH \d+ \(UID RFC822/.test(cmd)) {
          const m = mails.find((x) => x.uid === +cmd.split(" ")[2]);
          const roh = m.roh.slice(0, 60000);
          sende(`* 1 FETCH (UID ${m.uid} RFC822.SIZE ${m.roh.length} BODYSTRUCTURE ${m.bs} BODY[]<0> {${roh.length}}\r\n${roh})\r\n${tag} OK\r\n`);
        } else if (/^UID FETCH \d+ \(UID BODY\.PEEK\[/.test(cmd)) {
          const [, uid, teil, pos, len] = cmd.match(/UID FETCH (\d+) \(UID BODY\.PEEK\[([\d.]+)\]<(\d+)\.(\d+)>/);
          const m = mails.find((x) => x.uid === +uid);
          const d = (m.teile[teil] || "").slice(+pos, +pos + +len);
          sende(`* 1 FETCH (UID ${uid} BODY[${teil}]<${pos}> {${d.length}}\r\n${d})\r\n${tag} OK\r\n`);
        } else sende(`${tag} OK\r\n`);
      }
    } });
    return { readable, writable, close() {} };
  };
}

// Eine Kundenmail mit PDF (Base64, Zeilen à 76 Zeichen)
const pdfB64 = Buffer.from("%PDF-1.4 " + "Grundriss ".repeat(120000)).toString("base64");
const pdfRoh = pdfB64.replace(/.{1,76}/g, "$&\r\n");
const mail1 = {
  uid: 1,
  roh: `From: Kunde <kunde@example.org>\r\nSubject: Heizlastberechnung EFH\r\nMessage-ID: <m1@example.org>\r\nDate: Thu, 10 Dec 2026 10:00:00 +0100\r\nContent-Type: multipart/mixed; boundary="b1"\r\n\r\n--b1\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nHallo, ich brauche eine Heizlast für unser Haus in 42929 Wermelskirchen. Grundriss anbei.\r\n--b1\r\nContent-Type: application/pdf; name="Grundriss.pdf"\r\nContent-Disposition: attachment; filename="Grundriss.pdf"\r\nContent-Transfer-Encoding: base64\r\n\r\n${pdfRoh}--b1--\r\n`,
  bs: `(("TEXT" "PLAIN" ("CHARSET" "utf-8") NIL NIL "7BIT" 90 1 NIL NIL NIL)("APPLICATION" "PDF" ("NAME" "Grundriss.pdf") NIL NIL "BASE64" ${pdfRoh.length} NIL ("ATTACHMENT" ("FILENAME" "Grundriss.pdf")) NIL) "MIXED" ("BOUNDARY" "b1") NIL NIL)`,
  teile: { 2: pdfRoh },
};
const mail2 = {
  uid: 2,
  roh: `From: Kunde <kunde@example.org>\r\nSubject: Re: Ihre Anfrage\r\nMessage-ID: <m2@example.org>\r\nIn-Reply-To: <m1@example.org>\r\nDate: Thu, 10 Dec 2026 12:00:00 +0100\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nDas Haus ist von 1965.\r\n`,
  bs: `("TEXT" "PLAIN" ("CHARSET" "utf-8") NIL NIL "7BIT" 25 1 NIL NIL NIL)`,
  teile: {},
};

function kiMock() {
  const aufrufe = [];
  return { aufrufe, async run(modell, { messages }) {
    const user = messages[1].content;
    aufrufe.push(user);
    const hatBaujahr = /1965/.test(user);
    return { response: {
      art: aufrufe.length === 1 ? "anfrage" : "nachtrag", passt: "ja", grund: "Heizlast EFH", zusammenfassung: "Heizlast für ein Einfamilienhaus",
      angaben: { plz: "42929", ort: "Wermelskirchen", ...(hatBaujahr ? { baujahr: 1965 } : {}) },
      unterlagen: [{ name: "Grundrisse", status: "vorhanden" }, { name: "Baujahr des Gebäudes", status: hatBaujahr ? "vorhanden" : "fehlt" },
        { name: "Gebäudeschnitt oder die Raumhöhen je Geschoss", status: "vorhanden" }, { name: "Angaben zu Außenwänden, Dach, Fenstern und Kellerdecke/Bodenplatte", status: "vorhanden" }],
      antwort_betreff: "Re: Heizlast", antwort_text: hatBaujahr ? "Guten Tag,\n\ndanke, alles da.\n\nViele Grüße" : "Guten Tag,\n\nmir fehlt noch:\n- Baujahr\n\nViele Grüße",
    } };
  } };
}

test("Anfrage mit Grundriss → Projekt, Anhang geladen, Antwort zugeordnet, danach bereit", async () => {
  const DB = d1();
  for (const s of [ANFRAGE_SCHEMA, ...HEIZLAST_SCHEMA, ...AGENT_SCHEMA, ...DRIVE_SCHEMA]) await DB.prepare(s).run();
  await DB.prepare("CREATE TABLE einstellungen (schluessel TEXT PRIMARY KEY, wert TEXT)").run();
  for (const s of ["ALTER TABLE anfragen ADD COLUMN freigabe_code TEXT DEFAULT ''", ...AGENT_SPALTEN]) await DB.prepare(s).run().catch(() => {});
  const mails = [mail1];
  const AI = kiMock();
  const env = { DB, AI, POST_BENUTZER: "info@heizlast-profi.de", POST_PASSWORT: "x" };
  const verbinde = imapServer(mails);

  // 1. Erste Mail: Projekt wird angelegt, Anhang vorgemerkt, Rückfrage als Entwurf (nicht gesendet)
  let r = await postAbholen(env, verbinde);
  assert.equal(r.neu, 1);
  const a1 = await DB.prepare("SELECT * FROM anfragen").first();
  assert.ok(a1.projekt_id, "Projekt verknüpft");
  assert.equal(a1.status, "Entwurf bereit");
  let info = await agentApi(env, verbinde, `/agent/projekt/${a1.projekt_id}`, "GET");
  assert.equal(info.agent.phase, "unterlagen_fehlen");
  assert.deepEqual(info.agent.fehlt, ["Baujahr des Gebäudes"]);
  assert.equal(info.anhaenge[0].status, "offen");

  // 2. Anhang in Stücken laden: Cron 2 Stücke, den Rest holt die App Stück für Stück
  await agentSchritt(env, verbinde);
  let lr;
  for (let i = 0; i < 10; i++) { lr = await agentApi(env, verbinde, `/agent/projekt/${a1.projekt_id}/laden`, "POST", {}); if (!lr.offen) break; }
  assert.equal(lr.offen, 0);
  info = await agentApi(env, verbinde, `/agent/projekt/${a1.projekt_id}`, "GET");
  assert.equal(info.anhaenge[0].status, "fertig");
  const d = await DB.prepare("SELECT * FROM heizlast_dateien").first();
  const teile = (await DB.prepare("SELECT daten FROM heizlast_teile WHERE datei_id=? ORDER BY nr").bind(d.id).all()).results;
  assert.equal(teile.map((t) => t.daten).join(""), pdfB64, "Datei unverändert angekommen");
  assert.equal(d.teile, teile.length);

  // 3. Kunde antwortet im selben Verlauf mit dem Baujahr → zugeordnet, neu geprüft, bereit zum Auslesen
  mails.push(mail2);
  r = await postAbholen(env, verbinde);
  assert.equal(r.neu, 1);
  const a2 = await DB.prepare("SELECT * FROM anfragen WHERE id LIKE '%:2'").first();
  assert.equal(a2.projekt_id, a1.projekt_id);
  assert.match(AI.aufrufe[1], /Grundriss\.pdf/, "KI sieht alle Anhänge des Projekts");
  info = await agentApi(env, verbinde, `/agent/projekt/${a1.projekt_id}`, "GET");
  assert.equal(info.agent.phase, "bereit");
  assert.deepEqual(info.agent.fehlt, []);
  const p = await DB.prepare("SELECT * FROM heizlast_projekte").first();
  assert.equal(JSON.parse(p.daten).gebaeude.baujahr, 1965);
  // Ohne Claude-Schlüssel nimmt der Agent das kostenlose Modell. Das liest keine
  // Vektor-PDFs (der Browser wandelt sie um), also Fehlversuch mit Hinweis; nichts gesendet.
  const s = await agentSchritt(env, verbinde);
  assert.equal(s.ausgelesen.ok, false);
  assert.match(s.ausgelesen.fehler, /PDF/);
  assert.equal((await DB.prepare("SELECT COUNT(*) AS n FROM anfragen WHERE status='Gesendet'").first()).n, 0);

  // 4. Mit Seitenbild aus Google Drive kann das kostenlose Modell den Plan ohne Browser lesen
  const png = Buffer.alloc(3000, 9).toString("base64");
  await DB.prepare("INSERT INTO drive_dateien (drive_id, projekt_id, datei_id, name, typ, herkunft, status, zeit) VALUES ('g1',?,?,?,'application/pdf','app','fertig','x')")
    .bind(a1.projekt_id, d.id, d.name).run();
  await DB.prepare("INSERT INTO drive_dateien (drive_id, projekt_id, datei_id, name, typ, herkunft, vorschau_von, status, zeit) VALUES ('vorschau-g1',?,'v1','Grundriss (Seite 1).png','image/png','vorschau','g1','fertig','y')")
    .bind(a1.projekt_id).run();
  await DB.prepare("INSERT INTO ablage_dateien VALUES ('v1',?,'Grundriss (Seite 1).png','image/png',2250,1,'y')").bind("vorschau:" + a1.projekt_id).run();
  await DB.prepare("INSERT INTO heizlast_teile VALUES ('v1',0,?)").bind(png).run();
  const gesehen = [];
  env.AI = { async run(modell, { messages }) {
    const bild = messages[1].content.find((c) => c.type === "image_url");
    gesehen.push(bild.image_url.url.slice(0, 40));
    return { response: JSON.stringify({ geschoss: { name: "EG", lage: "Erdgeschoss", raumhoehe: 2.5 },
      raeume: [{ name: "Wohnen", nutzung: "wohnen", flaeche: 20, laenge: 5, breite: 4, aussenwaende: [{ richtung: "S", laenge: 5, fenster: [{ breite: 2, hoehe: 1.4 }] }] }] }) };
  } };
  const aus = await agentApi(env, verbinde, `/agent/projekt/${a1.projekt_id}/auslesen`, "POST", {});
  assert.equal(aus.ok, true, aus.fehler);
  assert.deepEqual(gesehen, ["data:image/png;base64," + png.slice(0, 18)], "nur das Seitenbild, nicht das PDF");
  info = await agentApi(env, verbinde, `/agent/projekt/${a1.projekt_id}`, "GET");
  assert.equal(info.agent.phase, "ergebnis_pruefen");
  assert.equal((await DB.prepare("SELECT COUNT(*) AS n FROM anfragen WHERE status='Gesendet'").first()).n, 0, "Ergebnis geht nie automatisch raus");
});

test("Word-Datei und Handyfoto landen in der Ablage, Signatur nicht", async () => {
  const DB = d1();
  for (const s of [ANFRAGE_SCHEMA, ...HEIZLAST_SCHEMA, ...AGENT_SCHEMA, ...DRIVE_SCHEMA]) await DB.prepare(s).run();
  await DB.prepare("CREATE TABLE einstellungen (schluessel TEXT PRIMARY KEY, wert TEXT)").run();
  for (const s of ["ALTER TABLE anfragen ADD COLUMN freigabe_code TEXT DEFAULT ''", ...AGENT_SPALTEN]) await DB.prepare(s).run().catch(() => {});
  const docx = Buffer.from("PK Energieausweis ".repeat(3000)).toString("base64").replace(/.{1,76}/g, "$&\r\n");
  const heic = Buffer.alloc(60000, 5).toString("base64").replace(/.{1,76}/g, "$&\r\n");
  const sig = Buffer.from("signatur").toString("base64");
  const mail = { uid: 1,
    roh: `From: Kunde <k@example.org>\r\nSubject: Heizlast\r\nMessage-ID: <w1@example.org>\r\nContent-Type: multipart/mixed; boundary="b"\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nHeizlast bitte, 42929 Wermelskirchen, Baujahr 1965. Unterlagen anbei.\r\n--b--\r\n`,
    // Gmail-typischer Aufbau: Text als multipart/alternative, dann die Anhänge
    bs: `((("TEXT" "PLAIN" ("CHARSET" "UTF-8") NIL NIL "7BIT" 70 2 NIL NIL NIL NIL)("TEXT" "HTML" ("CHARSET" "UTF-8") NIL NIL "7BIT" 90 2 NIL NIL NIL NIL) "ALTERNATIVE" ("BOUNDARY" "x") NIL NIL NIL)` +
      `("APPLICATION" "VND.OPENXMLFORMATS-OFFICEDOCUMENT.WORDPROCESSINGML.DOCUMENT" ("NAME" "Energieausweis.docx") NIL NIL "BASE64" ${docx.length} NIL ("ATTACHMENT" ("FILENAME" "Energieausweis.docx")) NIL NIL)` +
      `("IMAGE" "HEIC" ("NAME" "IMG_0001.HEIC") NIL NIL "BASE64" ${heic.length} NIL ("ATTACHMENT" ("FILENAME" "IMG_0001.HEIC")) NIL NIL)` +
      `("APPLICATION" "PKCS7-SIGNATURE" ("NAME" "smime.p7s") NIL NIL "BASE64" ${sig.length} NIL ("ATTACHMENT" ("FILENAME" "smime.p7s")) NIL NIL) "MIXED" ("BOUNDARY" "b") NIL NIL NIL)`,
    teile: { 2: docx, 3: heic, 4: sig } };
  const env = { DB, AI: kiMock(), POST_BENUTZER: "info@heizlast-profi.de", POST_PASSWORT: "x" };
  const verbinde = imapServer([mail]);
  await postAbholen(env, verbinde);
  const a = await DB.prepare("SELECT * FROM anfragen").first();
  assert.ok(a.projekt_id);
  for (let i = 0; i < 10; i++) { const r = await agentApi(env, verbinde, `/agent/projekt/${a.projekt_id}/laden`, "POST", {}); if (!r.offen) break; }
  const anh = (await DB.prepare("SELECT name, status FROM agent_anhaenge ORDER BY teil").all()).results;
  assert.deepEqual(anh.map((x) => `${x.name}:${x.status}`), ["Energieausweis.docx:fertig", "IMG_0001.HEIC:fertig", "smime.p7s:übersprungen"]);
  const ablage = (await DB.prepare("SELECT name, teile, id FROM ablage_dateien ORDER BY name").all()).results;
  assert.deepEqual(ablage.map((x) => x.name), ["Energieausweis.docx", "IMG_0001.HEIC"]);
  const inhalt = (await DB.prepare("SELECT daten FROM heizlast_teile WHERE datei_id=? ORDER BY nr").bind(ablage[0].id).all()).results.map((x) => x.daten).join("");
  assert.equal(inhalt, docx.replace(/\r\n/g, ""));
  assert.equal((await DB.prepare("SELECT COUNT(*) AS n FROM heizlast_dateien").first()).n, 0, "keine Pläne: Word und HEIC werden nicht ausgelesen");
  const o = await DB.prepare("SELECT * FROM drive_ordner").first();
  assert.equal(o.projekt_id, a.projekt_id, "Drive-Ordner vorgemerkt");
});

test("Antwort „habe nichts weiter“ wird erkannt", () => {
  for (const t of ["Hallo, ich habe keine weiteren Unterlagen.", "Mehr habe ich leider nicht", "Das ist alles, was ich habe.",
    "Hab leider nichts anderes", "Keine Infos vorhanden\n\nAm 10.12. schrieb X: Bitte schicken Sie Pläne"]) assert.ok(kundeHatNichtsMehr(t), t);
  for (const t of ["Anbei die Pläne, Baujahr 1965.", "> Haben Sie keine weiteren Unterlagen?\nAnbei der Schnitt",
    // Eine einzelne Wissenslücke sagt nichts über den Rest (früher galt damit alles als erledigt)
    "Das Baujahr weiß ich leider nicht", "Die Fassade hat keine Dämmung", "Das Baujahr der Heizung ist nicht bekannt, Pläne schicke ich morgen.", "Ich habe keine Eile."]) assert.ok(!kundeHatNichtsMehr(t), t);
});

test("Formular-Mail: Kundendaten übernommen, Plan-Link heruntergeladen (in Stücken), WeTransfer als Hinweis", async (t) => {
  const DB = d1();
  for (const s of [ANFRAGE_SCHEMA, ...HEIZLAST_SCHEMA, ...AGENT_SCHEMA, ...DRIVE_SCHEMA]) await DB.prepare(s).run();
  await DB.prepare("CREATE TABLE einstellungen (schluessel TEXT PRIMARY KEY, wert TEXT)").run();
  for (const s of ["ALTER TABLE anfragen ADD COLUMN freigabe_code TEXT DEFAULT ''", ...AGENT_SPALTEN]) await DB.prepare(s).run().catch(() => {});
  const plan = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(600000, 65)]);
  const echt = globalThis.fetch;
  const abrufe = [];
  globalThis.fetch = async (url, opt = {}) => {
    abrufe.push(opt.headers.Range);
    const [, a, b] = opt.headers.Range.match(/bytes=(\d+)-(\d+)/);
    const teil = plan.subarray(+a, +b + 1);
    return new Response(teil, { status: 206, headers: { "content-type": "application/octet-stream", "content-range": `bytes ${a}-${+a + teil.length - 1}/${plan.length}`, "content-disposition": 'attachment; filename="Grundriss EG.pdf"' } });
  };
  t.after(() => { globalThis.fetch = echt; });
  const text = "vorname: Erika\\r\\nnachname: Musterfrau\\r\\nemail: erika@example.org\\r\\ntelefon: 0171 2345678\\r\\ngebaeudetyp: Einfamilienhaus\\r\\nnachricht: Heizlast fuer Lindenweg 4, 42929 Wermelskirchen, Baujahr 1965.\\r\\ndateien: https://formspree.io/f/abc/files/9f8e7d\\r\\nNoch mehr Plaene: https://we.tl/t-xyz";
  const mail = { uid: 1,
    roh: `From: Formspree <noreply@formspree.io>\r\nReply-To: Erika Musterfrau <erika@example.org>\r\nSubject: New submission\r\nMessage-ID: <f1@formspree.io>\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${text.replace(/\\r\\n/g, "\r\n")}\r\n`,
    bs: `("TEXT" "PLAIN" ("CHARSET" "utf-8") NIL NIL "7BIT" 300 8 NIL NIL NIL)`, teile: {} };
  const env = { DB, AI: kiMock(), POST_BENUTZER: "info@heizlast-profi.de", POST_PASSWORT: "x" };
  const verbinde = imapServer([mail]);
  await postAbholen(env, verbinde);
  const a = await DB.prepare("SELECT * FROM anfragen").first();
  assert.ok(a.projekt_id, "Projekt angelegt");
  let p = await DB.prepare("SELECT * FROM heizlast_projekte").first();
  assert.equal(p.kunde, "Erika Musterfrau");
  assert.equal(p.adresse, "Lindenweg 4, 42929 Wermelskirchen");
  let ag = JSON.parse(p.daten).agent;
  assert.equal(ag.angaben.telefon, "0171 2345678");
  assert.equal(ag.angaben.gebaeudetyp, "Einfamilienhaus");
  assert.deepEqual(ag.links, ["https://we.tl/t-xyz"]);
  for (let i = 0; i < 10; i++) { const r = await agentApi(env, verbinde, `/agent/projekt/${a.projekt_id}/laden`, "POST", {}); if (!r.offen) break; }
  assert.equal(abrufe.length, 3, "drei Stücke à 225 KB");
  const d = await DB.prepare("SELECT * FROM heizlast_dateien").first();
  assert.equal(d.name, "Grundriss EG.pdf");
  assert.equal(d.typ, "application/pdf");
  const inhalt = (await DB.prepare("SELECT daten FROM heizlast_teile WHERE datei_id=? ORDER BY nr").bind(d.id).all()).results.map((x) => x.daten).join("");
  assert.equal(inhalt, plan.toString("base64"));
});
