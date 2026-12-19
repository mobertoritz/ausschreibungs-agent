// Belegfotos zu Buchungen (src/belege.js): Typ am Dateikopf, Größe, Zuordnung, alter Beleg bleibt
import { test } from "node:test";
import assert from "node:assert/strict";
import { d1, BUCHUNGEN } from "./hilfe/d1.mjs";
import { BELEG_SCHEMA, belegeApi, belegTyp } from "../src/belege.js";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n");

test("Dateityp am Dateikopf erkennen", () => {
  assert.equal(belegTyp(JPEG), "image/jpeg");
  assert.equal(belegTyp(PDF), "application/pdf");
  assert.equal(belegTyp(Buffer.from("<html>")), "");
});

test("Beleg an Buchung hängen, ausliefern, zweiten Beleg dazu, Fehlerfälle", async () => {
  const env = d1([BUCHUNGEN, BELEG_SCHEMA]);
  await env.DB.prepare("INSERT INTO buchungen (id, art, betrag, beleg) VALUES ('b1','ausgabe',12.5,'Kassenbon.pdf')").run();
  const r = await belegeApi(env, "/belege", "POST", { buchung_id: "b1", name: "bon.jpg", base64: JPEG.toString("base64") });
  assert.match(r.url, /^\/api\/beleg\//);
  assert.equal((await env.DB.prepare("SELECT beleg FROM buchungen WHERE id='b1'").first()).beleg, r.url);
  const f = await belegeApi(env, decodeURIComponent(r.url.replace("/api", "")), "GET");
  assert.equal(f.headers.get("content-type"), "image/jpeg");
  assert.equal(Buffer.from(await f.arrayBuffer()).length, JPEG.length);
  // Zweiter Beleg: der erste bleibt der Hauptbeleg
  const r2 = await belegeApi(env, "/belege", "POST", { buchung_id: "b1", name: "rechnung.pdf", base64: PDF.toString("base64") });
  assert.equal((await env.DB.prepare("SELECT beleg FROM buchungen WHERE id='b1'").first()).beleg, r.url);
  const l = await belegeApi(env, "/belege/buchung/b1", "GET");
  assert.equal(l.belege.length, 2);
  // Ohne Buchung hochladen, später zuordnen
  const r3 = await belegeApi(env, "/belege", "POST", { name: "neu.jpg", base64: JPEG.toString("base64") });
  await belegeApi(env, `/beleg/${encodeURIComponent(r3.id)}/zuordnen`, "POST", { buchung_id: "b1" });
  assert.equal((await belegeApi(env, "/belege/buchung/b1", "GET")).belege.length, 3);
  await assert.rejects(belegeApi(env, "/belege", "POST", { base64: "" }), /leer/);
  await assert.rejects(belegeApi(env, "/belege", "POST", { base64: Buffer.from("<script>").toString("base64") }), /Fotos/);
  await assert.rejects(belegeApi(env, "/belege", "POST", { base64: Buffer.alloc(1_500_000, 0xff).toString("base64") }), /zu groß/);
  await assert.rejects(belegeApi(env, "/belege", "POST", { buchung_id: "gibtsnicht", base64: JPEG.toString("base64") }), /gibt es nicht/);
  await assert.rejects(belegeApi(env, "/beleg/xx", "GET"), /nicht gefunden/);
  assert.ok(r2.id);
});
