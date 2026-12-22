// Infoliste zum Angebot (src/infoliste.js): was mit dem Angebot an den Kunden geht
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { d1, EINSTELLUNGEN, BUCHUNGEN } from "./hilfe/d1.mjs";
import { ANFRAGE_SCHEMA } from "../src/anfragen.js";
import { AGENT_SCHEMA, AGENT_SPALTEN } from "../src/agent.js";
import { HEIZLAST_SCHEMA } from "../src/heizlast/api.js";
import { KUNDENLINK_SCHEMA } from "../src/kundenlink.js";
import { VERKNUEPFUNG_SPALTEN } from "../src/verknuepfung.js";
import { VORGANG_SCHEMA, vorgaengeApi } from "../src/vorgaenge.js";
import { GRUNDINFOS } from "../src/grundinfos.js";
import { grundinfoFuer, bimPunkteWaehlen, infolistePruefen, infolisteMailAbsatz, standardListe } from "../src/infoliste.js";

async function aufbau() {
  const env = d1([EINSTELLUNGEN, BUCHUNGEN, ANFRAGE_SCHEMA, ...HEIZLAST_SCHEMA, ...AGENT_SCHEMA, ...AGENT_SPALTEN, KUNDENLINK_SCHEMA, ...VERKNUEPFUNG_SPALTEN, VORGANG_SCHEMA]);
  env.roh.exec(`INSERT INTO einstellungen VALUES ('sig_name','Moritz Eisbach'),('sig_tel','01525 2190276')`);
  const url = (p) => new URL("https://x" + p);
  const api = (p, m = "GET", body) => vorgaengeApi(env, null, p.split("?")[0], m, body, url(p));
  const pdfText = async (id) => Buffer.from(await (await api(`/vorgang/${encodeURIComponent(id)}/pdf`)).arrayBuffer()).toString("latin1");
  const mail = (id) => api(`/vorgang/${encodeURIComponent(id)}/mail?art=angebot`);
  const liste = (id) => api(`/vorgang/${encodeURIComponent(id)}/infoliste`);
  return { env, api, pdfText, mail, liste };
}
const anfrage = (env, id, { postfach = "heizlast", text = "", anhaenge = [], pruefung = {} } = {}) =>
  env.roh.prepare(`INSERT INTO anfragen (id, quelle, eingang, von_mail, von_name, betreff, text, anhaenge, status, pruefung, postfach)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, "mail", "2026-12-20T10:00:00Z", "erika@example.org", "Erika Muster", "Anfrage", text, JSON.stringify(anhaenge), "Neu", JSON.stringify(pruefung), postfach);
// PDF-Text: Umlaute stehen dort als WinAnsi-Zeichen, Klammern sind maskiert
const imPdf = (pdf, t) => pdf.includes(Buffer.from(t, "utf8").toString("latin1")) || pdf.includes(Buffer.from(t.replace(/[()]/g, "\\$&"), "latin1").toString("latin1"));

test("Heizlast-Angebot ohne Anfrage: ganze Grundinfo-Liste in Mail und PDF", async () => {
  const { api, pdfText, mail, liste } = await aufbau();
  const { vorgang: v } = await api("/vorgaenge", "POST", { marke: "heizlast", titel: "Heizlast EFH", kunde: { name: "Erika Muster", mail: "erika@example.org" } });
  const l = await liste(v.id);
  assert.equal(l.aus, false);
  assert.equal(l.offen.length, GRUNDINFOS.length);
  const m = await mail(v.id);
  assert.match(m.text, /Damit ich nach Ihrer Beauftragung gleich loslegen kann/);
  assert.match(m.text, /^- Baujahr des Hauses$/m);
  assert.match(m.text, /begründete Annahmen/);
  // Liste steht vor der Signatur, keine Nummern (sonst verwechselt die Grundinfo-Erkennung die Antworten)
  assert.ok(m.text.indexOf("- Baujahr") < m.text.indexOf("Moritz Eisbach"));
  assert.doesNotMatch(m.text, /^\d+\. /m);
  const pdf = await pdfText(v.id);
  assert.ok(pdf.startsWith("%PDF"));
  assert.ok(imPdf(pdf, "Baujahr des Hauses"), "Baujahr im PDF");
  assert.ok(pdf.includes("Was ich f"), "Überschrift im PDF");
});

test("Heizlast aus Anfrage: Geliefertes wird nicht noch einmal abgefragt", async () => {
  const { env, api, mail, liste } = await aufbau();
  anfrage(env, "a1", { text: "Guten Tag,\nunser Einfamilienhaus in 42929 Wermelskirchen, Baujahr 1965, ca. 140 m² Wohnfläche. Heute Gaskessel, geplant ist eine Wärmepumpe.\nViele Grüße", anhaenge: [{ name: "Grundriss_EG.pdf" }] });
  const { vorgang: v } = await api("/vorgaenge", "POST", { anfrage_id: "a1" });
  const l = await liste(v.id);
  const schon = l.punkte.filter((p) => p.schon).map((p) => grundinfoFuer(p.text));
  for (const id of ["baujahr", "flaeche", "plaene", "gebaeude", "heizung"]) assert.ok(schon.includes(id), id + " erkannt");
  assert.ok(l.punkte.find((p) => grundinfoFuer(p.text) === "baujahr").wert.includes("1965"));
  const m = await mail(v.id);
  assert.doesNotMatch(m.text, /- Baujahr/);
  assert.doesNotMatch(m.text, /- Grundrisse/);
  assert.match(m.text, /- Fenster/);
});

test("Alles schon da: keine Liste in Mail und PDF", () => {
  const liste = ["Baujahr des Hauses", "Grundrisse aller Geschosse"];
  const p = infolistePruefen({ marke: "heizlast", liste, mails: [{ text: "Baujahr 1970" }], dateien: ["Grundriss OG.pdf"] });
  assert.ok(p.every((x) => x.schon));
  assert.equal(infolisteMailAbsatz({ aus: false, offen: [], wo: "beides" }), "");
});

test("BIM und CAD: nur Punkte zur angebotenen Leistung, ohne Präfix", async () => {
  const { api, pdfText, mail, liste } = await aufbau();
  const { vorgang: v } = await api("/vorgaenge", "POST", { marke: "bim", titel: "Entwässerungsgesuch EFH", kunde: { name: "Bau GmbH", mail: "bau@example.org" } });
  const l = await liste(v.id);
  assert.ok(l.offen.length >= 3);
  assert.ok(l.offen.some((t) => /^Lageplan/.test(t)));
  assert.ok(!l.offen.some((t) => /Raumnutzung|Merkmalliste|Leistungsphasen/.test(t)), "keine fremden Leistungen");
  assert.ok(!l.offen.some((t) => /^Entwässerung:/.test(t)), "Präfix entfernt");
  assert.match((await mail(v.id)).text, /^- Lageplan$/m);
  assert.ok((await pdfText(v.id)).includes("Lageplan"));
  // Ohne erkennbare Leistung: alle Punkte
  assert.equal(bimPunkteWaehlen(standardListe("bim"), "Planung").length, standardListe("bim").length);
  assert.ok(bimPunkteWaehlen(standardListe("bim"), "Lüftungskonzept nach DIN 1946-6").every((t) => /^Lüftung:/.test(t)));
});

test("BIM: was die Anfrage-Prüfung als vorhanden kennt, fällt weg", async () => {
  const { env, api, liste } = await aufbau();
  anfrage(env, "b1", { postfach: "bim", text: "Entwässerungsgesuch für ein EFH in 42929 Wermelskirchen.", anhaenge: [],
    pruefung: { angaben: { leistungsart: "entwaesserung" }, unterlagen: [{ name: "Entwässerung: Grundrisse und Schnitte", status: "vorhanden" }] } });
  const { vorgang: v } = await api("/vorgaenge", "POST", { anfrage_id: "b1" });
  const l = await liste(v.id);
  const offen = l.offen.join("\n");
  assert.match(offen, /Lageplan/);
  assert.doesNotMatch(offen, /Grundrisse und Schnitte/);
  assert.doesNotMatch(offen, /Ort des Grundstücks/);
  assert.match(offen, /Dachflächen/);
});

test("Einstellungen: abschalten, nur Mail, nur PDF, eigene Liste und zurück zum Standard", async () => {
  const { api, pdfText, mail, liste } = await aufbau();
  const { vorgang: v } = await api("/vorgaenge", "POST", { marke: "heizlast", kunde: { mail: "k@example.org" } });
  const setze = (infoliste) => api("/vorgaenge/einstellungen", "PUT", { infoliste });

  let r = await setze({ aus: true });
  assert.equal(r.einstellungen.infoliste.aus, true);
  assert.doesNotMatch((await mail(v.id)).text, /loslegen/);
  assert.ok(!(await pdfText(v.id)).includes("Was ich f"));
  assert.match((await liste(v.id)).grund, /Einstellungen/);

  await setze({ aus: false, wo: "pdf" });
  assert.match((await mail(v.id)).text, /letzten Seite/);
  assert.doesNotMatch((await mail(v.id)).text, /- Baujahr/);
  assert.ok((await pdfText(v.id)).includes("Was ich f"));

  await setze({ wo: "mail" });
  assert.match((await mail(v.id)).text, /- Baujahr/);
  assert.ok(!(await pdfText(v.id)).includes("Was ich f"));

  r = await setze({ wo: "beides", heizlast: "- Grundrisse als PDF\n\nBaujahr\nZählerstand der Gasuhr", einleitung: "Bitte schicken Sie mir:" });
  assert.deepEqual(r.einstellungen.infoliste.heizlast, ["Grundrisse als PDF", "Baujahr", "Zählerstand der Gasuhr"]);
  const m = (await mail(v.id)).text;
  assert.match(m, /Bitte schicken Sie mir:\n- Grundrisse als PDF\n- Baujahr\n- Zählerstand der Gasuhr/);
  // Leere Liste = wieder Standard
  r = await setze({ heizlast: "", einleitung: "" });
  assert.equal(r.einstellungen.infoliste.heizlast.length, GRUNDINFOS.length);
  assert.match(r.einstellungen.infoliste.einleitung, /loslegen/);
});

test("Je Angebot: eigene Liste, abschalten, zurücksetzen", async () => {
  const { api, mail, liste } = await aufbau();
  const { vorgang: v } = await api("/vorgaenge", "POST", { marke: "heizlast", kunde: { mail: "k@example.org" } });
  await api(`/vorgang/${encodeURIComponent(v.id)}`, "PUT", { angebot: { infoliste: { punkte: ["Baujahr des Hauses", "Foto vom Heizungsraum"] } } });
  let l = await liste(v.id);
  assert.equal(l.eigene, true);
  assert.deepEqual(l.offen, ["Baujahr des Hauses", "Foto vom Heizungsraum"]);
  assert.ok(l.punkte.length > 2, "übrige Punkte bleiben zur Auswahl");
  assert.ok(l.punkte.slice(2).every((p) => !p.an));
  assert.match((await mail(v.id)).text, /- Foto vom Heizungsraum/);
  // Speichern des Angebots (ohne infoliste) behält die eigene Liste
  await api(`/vorgang/${encodeURIComponent(v.id)}`, "PUT", { angebot: { betreff: "Neu" } });
  assert.equal((await liste(v.id)).eigene, true);
  await api(`/vorgang/${encodeURIComponent(v.id)}`, "PUT", { angebot: { infoliste: { aus: true } } });
  l = await liste(v.id);
  assert.equal(l.aus, true); assert.deepEqual(l.offen, []);
  assert.doesNotMatch((await mail(v.id)).text, /loslegen/);
  await api(`/vorgang/${encodeURIComponent(v.id)}`, "PUT", { angebot: { infoliste: null } });
  l = await liste(v.id);
  assert.equal(l.aus, false); assert.equal(l.eigene, false); assert.equal(l.offen.length, GRUNDINFOS.length);
});

test("Eigene Texte finden die passende Grundinfo", () => {
  assert.equal(grundinfoFuer("Baujahr"), "baujahr");
  assert.equal(grundinfoFuer("Wohnfläche ungefähr"), "flaeche");
  assert.equal(grundinfoFuer("Grundrisse als PDF"), "plaene");
  assert.equal(grundinfoFuer("Heizkörper oder Fußbodenheizung?"), "heizflaechen");
  assert.equal(grundinfoFuer("Welche Heizung ist eingebaut?"), "heizung");
  assert.equal(grundinfoFuer("Fenster: Baujahr und Verglasung"), "fenster");
  assert.equal(grundinfoFuer("Wunschtermin"), "");
  for (const g of GRUNDINFOS) assert.equal(grundinfoFuer(g.frage), g.id);
});

test("Oberfläche: Infoliste im Angebot und in den Einstellungen eingebaut", () => {
  const q = fs.readFileSync(new URL("../public/projekte.js", import.meta.url), "utf8");
  assert.match(q, /\/infoliste/);
  assert.match(q, /pe-il-aus/);
  new Function(q); // Syntax ok
});

test("Nebenbei erwähntes Erdgeschoss zählt nicht als Angabe zu Geschossen und Raumhöhe", () => {
  const liste = GRUNDINFOS.map((g) => g.frage);
  const nebenbei = infolistePruefen({ marke: "heizlast", liste, mails: [{ text: "Einfamilienhaus, Baujahr 1965. Den Grundriss vom Erdgeschoss hänge ich an." }], dateien: [] });
  assert.equal(nebenbei.find((p) => grundinfoFuer(p.text) === "geschosse").schon, false);
  assert.equal(nebenbei.find((p) => grundinfoFuer(p.text) === "gebaeude").wert, "Einfamilienhaus, Baujahr 1965."); // nur der Satz, nicht die ganze Mail
  const echt = infolistePruefen({ marke: "heizlast", liste, mails: [{ text: "Keller, Erdgeschoss und Dachgeschoss, Raumhöhe 2,50 m" }], dateien: [] });
  assert.equal(echt.find((p) => grundinfoFuer(p.text) === "geschosse").schon, true);
});
