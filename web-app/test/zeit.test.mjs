// Zeiterfassung: Stundensatz 0, gemischte Sätze, Vorschlag der Rechnungsnummer (public/zeit.js, public/projekte.js, Server)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { umgebung } from "./hilfe/worker.mjs";

const quelle = (d) => fs.readFileSync(new URL("../public/" + d, import.meta.url), "utf8");
function seite(stundensatz) {
  const ctx = vm.createContext({ console, setInterval() {}, S: { einst: { stundensatz } }, window: {}, iso: (d) => d.toISOString().slice(0, 10), pjDe: (t) => t });
  const pos = quelle("projekte.js").match(/function pjStundenPositionen[\s\S]*?\n}\n/)[0];
  vm.runInContext(quelle("zeit.js") + pos + "\nObject.assign(globalThis, { zSatz, zAbrechnung, zNummerVorschlag, pjStundenPositionen });", ctx);
  return ctx;
}
const gleich = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
const z = (minuten, stundensatz, beschreibung = "") => ({ beginn: "2026-12-07T08:00:00Z", ende: "2026-12-07T12:00:00Z", minuten, stundensatz, beschreibung });

test("Stundensatz 0 kostet nichts, leer nimmt den Standardsatz", () => {
  const s = seite("65");
  assert.equal(s.zSatz(z(60, 0)), 0);
  assert.equal(s.zSatz(z(60, null)), 65);
  assert.equal(s.zSatz(z(60, 80)), 80);
  assert.equal(seite("").zSatz(z(60, null)), null);
  assert.equal(seite("").zSatz(z(60, 0)), 0);
});

test("Abrechnung: 0-Einträge zählen nicht zum Betrag, egal an welcher Stelle", () => {
  const s = seite("65");
  for (const l of [[z(60, 0), z(120, 65)], [z(120, 65), z(60, 0)]]) {
    const a = s.zAbrechnung(l);
    gleich([a.betrag, a.berechnet, a.frei, a.satz], [130, 120, 60, 65]);
  }
  const nurFrei = s.zAbrechnung([z(60, 0)]);
  gleich([nurFrei.betrag, nurFrei.berechnet, nurFrei.frei], [0, 0, 60]);
  const gemischt = s.zAbrechnung([z(60, 65), z(60, 80)]);
  gleich([gemischt.betrag, gemischt.satz], [145, null]);
  assert.equal(seite("").zAbrechnung([z(60, null)]).betrag, null); // kein Satz bekannt: nachfragen statt 0 €
});

test("Projekt-Rechnung aus Stunden: je Satz eine Position, 0 bleibt 0 €", () => {
  const l = seite("65").pjStundenPositionen([z(60, 0, "Anruf"), z(90, null, "Heizlast"), z(30, 80, "Eilig")], 65);
  gleich(l.map((p) => [p.menge, p.preis]), [[0.5, 80], [1.5, 65], [1, 0]]);
  assert.match(l[2].text, /ohne Berechnung: Anruf/);
});

test("Nummernvorschlag je Bereich", () => {
  const f = seite("65").zNummerVorschlag;
  const b = (nummer, datum, bereich = "planung") => ({ art: "einnahme", nummer, datum, bereich });
  const l = [b("2026-A17", "2026-11-01"), b("4711", "2026-10-01"), b("K-2026-01", "2026-10-31", "training"), b("K-2026-02", "2026-11-30", "training")];
  assert.equal(f(l, "planung", "RE-2026-003", 2026), "RE-2026-003"); // nicht 4712
  assert.equal(f(l, "training", "RE-2026-003", 2026), "K-2026-03");
  assert.equal(f(l, "training", "RE-2027-001", 2027), "K-2027-01");
  assert.equal(f([], "training", "RE-2026-003", 2026), "");
  assert.equal(f(l, "planung", "", 2026), ""); // Server nicht erreichbar: lieber leer als falsch
});

test("Server: nächste freie Nummer wird nur gezeigt, 0 und leer bleiben verschieden", async () => {
  const env = umgebung(), t = await env.anmelden();
  const jahr = new Date().getFullYear(), nr = async () => (await env.ruf("/api/vorgaenge/rechnungsnummer", "GET", undefined, t)).j.nummer;
  assert.equal(await nr(), `RE-${jahr}-001`);
  assert.equal(await nr(), `RE-${jahr}-001`); // Ansehen verbraucht keine Nummer
  const buchung = { art: "einnahme", bereich: "planung", datum: `${jahr}-01-02`, nummer: `RE-${jahr}-001`, partner: "A", betrag: 100, status: "offen" };
  await env.ruf("/api/buchungen", "POST", { buchungen: [buchung, { ...buchung, nummer: `${jahr}-A99` }] }, t);
  const vorher = env.roh.prepare("SELECT * FROM buchungen ORDER BY id").all();
  assert.equal(await nr(), `RE-${jahr}-002`);
  assert.deepEqual(env.roh.prepare("SELECT * FROM buchungen ORDER BY id").all(), vorher);

  const zeit = async (x) => (await env.ruf("/api/zeiten", "POST", { beginn: "2026-12-07T08:00:00Z", ...x }, t)).j.zeit;
  assert.equal((await zeit({ stundensatz: 0 })).stundensatz, 0);
  assert.equal((await zeit({ stundensatz: "" })).stundensatz, null);
  const ohne = await zeit({});
  assert.equal(ohne.stundensatz, null);
  assert.equal((await env.ruf("/api/zeit/" + encodeURIComponent(ohne.id), "PUT", { stundensatz: 0 }, t)).j.zeit.stundensatz, 0);
});
