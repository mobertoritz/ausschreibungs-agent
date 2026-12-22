// Neue Quellen für Akquise: Vergabeplattform Berlin, Heizungsbauer/Generalunternehmer mit neuem Auftrag, Planungsbüros aus OpenStreetMap
import { test } from "node:test";
import assert from "node:assert/strict";
import { lauf, parseBerlin, bewerteMitGewerk, titelSchluessel, trefferFuerApp } from "../../src/worker.js";
import { osmAbfrage, osmAbfrageBueros, osmZuBetrieb, osmZuBuero, buerosUebernehmen } from "../src/shk-osm.js";
import { shkId as bueroId } from "../src/shk.js"; // index.js braucht cloudflare:sockets, gleiche Namensregel

// Aufbau wie im echten RSS (Stand 22.12.2026), Firmennamen erfunden
const item = (nr, titel, gegenstand, firma) => `<item><title><![CDATA[${titel}]]></title><description><![CDATA[
      Auftragsgegenstand: ${gegenstand}<br>
      Vergabestelle: Land Berlin (Sondervermögen Immobilien)<br>
      Beauftragtes Unternehmen: ${firma}<br>
      Online seit: 21.12.2026
    ]]></description><link>https://www.berlin.de/vergabeplattform/veroeffentlichungen/info-19-20/aut/${nr}</link>
    <guid>https://www.berlin.de/vergabeplattform/veroeffentlichungen/info-19-20/aut/${nr}</guid><pubDate>Mon, 21 Dec 2026 19:29:00</pubDate></item>`;
const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>Vergebene Aufträge</title>
${item(1, "Sanitär - Heizung", "", "Muster &amp; Sohn Heizung GmbH")}
${item(2, "Planung technische Gebäudeausrüstung", "Grundschule", "Ingenieurgesellschaft Beispiel mbH")}
${item(3, "Tischlerarbeiten", "Türen", "Holz Muster GmbH")}
${item(4, "Sanitär - Heizung", "Haus B", "Andere Heizung KG")}
${item(5, "Wartung Heizungsanlagen", "", "Service Muster GmbH")}</channel></rss>`;

test("Berlin: Felder werden gelesen, auch wenn der Gegenstand leer ist", () => {
  const l = parseBerlin(RSS);
  assert.equal(l.length, 5);
  assert.equal(l[0].gewinner, "Muster & Sohn Heizung GmbH");
  assert.equal(l[0].beschreibung, "");
  assert.equal(l[0].auftraggeber, "Land Berlin (Sondervermögen Immobilien)");
  assert.equal(l[0].quelle, "Vergabeplattform Berlin");
  assert.equal(l[0].veroeffentlicht, "2026-12-21");
  assert.deepEqual(l[0].ids, ["berlin:aut/1"]);
  assert.deepEqual(parseBerlin("<html>Wartung</html>"), []);
});

function mitAbruf(antwort, fn) {
  const alt = globalThis.fetch; globalThis.fetch = antwort;
  return fn().finally(() => { globalThis.fetch = alt; });
}

test("Lauf nur mit Berlin: Heizungsbauer und TGA-Büro kommen, Tischler und Wartung nicht; Quelle und Bereich stehen dran", () =>
  mitAbruf(async () => new Response(RSS), async () => {
    const r = await lauf({ QUELLEN: "berlin" }, { senden: false, speichern: false });
    const app = trefferFuerApp(r, "2026-12-22").filter((t) => t.fachgebiet === "heizlast");
    assert.deepEqual(app.map((t) => t.gewinner).sort(), ["Andere Heizung KG", "Ingenieurgesellschaft Beispiel mbH", "Muster & Sohn Heizung GmbH"]);
    for (const t of app) { assert.equal(t.bereich, "heizlast"); assert.equal(t.quelle, "Vergabeplattform Berlin"); assert.equal(t.art, "Zuschlag"); }
    assert.match(r.html, /Vergabeplattform Berlin/);
  }));

test("Quelle nicht erreichbar oder Aufbau geändert: Fehler steht im Protokoll, Lauf geht weiter", async () => {
  await mitAbruf(async () => new Response("weg", { status: 503 }), async () => {
    const r = await lauf({ QUELLEN: "berlin" }, { senden: false, speichern: false });
    assert.equal(r.anzahl, 0);
    assert.ok(r.protokoll.some((z) => /Vergabeplattform Berlin: FEHLER – HTTP 503/.test(z)));
  });
  await mitAbruf(async () => new Response("<rss></rss>"), async () => {
    const r = await lauf({ QUELLEN: "berlin" }, { senden: false, speichern: false });
    assert.ok(r.protokoll.some((z) => /FEHLER – RSS ohne lesbare/.test(z)));
  });
});

const REGEL = { GRUPPEN: [], BONUS: [], MINUS: { punkte: -4, woerter: [] }, CPV: [], CPV_PUNKTE: 0, CPV_MINUS: ["45"], CPV_MINUS_PUNKTE: -6, SCHWELLE_MAIL: 5 };
const heiz = { ...REGEL, GEWERK: (await import("../../src/regeln/heizlast.js")).default.gewerk };
const gu = { ...REGEL, GEWERK: (await import("../../src/regeln/bim.js")).default.gewerk };
const zuschlag = (x) => ({ art: "Zuschlag", titel: "Heizungsanlage Kita", gewinner: "Heiz GmbH", cpv: ["45331100"], ids: ["x"], ...x });

test("Heizungsbauer mit neuem Auftrag: passende Gewinner ja, unklare und fremde Gewerke nein", () => {
  const g = bewerteMitGewerk(zuschlag({ gewinnerOrt: "42929 Wermelskirchen" }), heiz);
  assert.equal(g.kategorie, "Heizungsbauer mit neuem Auftrag");
  assert.ok(g.gruende.includes("Gewinner in NRW"));
  assert.equal(bewerteMitGewerk(zuschlag({ titel: "Fachplanung HLS LPH 1-9" }), heiz).kategorie, "TGA-Planungsbüro mit neuem Auftrag");
  const nein = [{ gewinner: "" }, { gewinner: "A; B; C" }, { titel: "Dachdeckerarbeiten" }, { titel: "Wartung Heizung" },
    { gewinnerLand: "AUT" }, { gewinner: "Stadtwerke Köln" }, { art: "Ausschreibung" }];
  for (const x of nein) assert.ok(!bewerteMitGewerk(zuschlag(x), heiz).gewerk, JSON.stringify(x));
});

test("Generalunternehmer: Gebäude ja, Straßenbau nein", () => {
  assert.equal(bewerteMitGewerk(zuschlag({ titel: "Neubau Grundschule", beschreibung: "schlüsselfertige Errichtung", cpv: ["45214200"] }), gu).kategorie, "Generalunternehmer mit neuem Auftrag");
  assert.ok(!bewerteMitGewerk(zuschlag({ titel: "Ersatzneubau Campus / SiGeKo", beschreibung: "Generalübernehmer" }), gu).gewerk);
  assert.ok(!bewerteMitGewerk(zuschlag({ titel: "Straßenbau", beschreibung: "Generalunternehmer" }), gu).gewerk);
  // echte Fehltreffer vom 22.12.2026: Fahrzeug, Software, reine Steuerung
  assert.ok(!bewerteMitGewerk(zuschlag({ titel: "Wechselladerfahrzeug", beschreibung: "als Generalunternehmerleistung", cpv: ["34144210"] }), gu).gewerk);
  assert.ok(!bewerteMitGewerk(zuschlag({ titel: "Finanzbuchhaltungssystem", beschreibung: "Generalunternehmer", cpv: ["48440000"] }), gu).gewerk);
  assert.ok(!bewerteMitGewerk(zuschlag({ titel: "Unterstützende Projektleitung und GU-Steuerung", beschreibung: "Generalunternehmer", cpv: ["71541000"] }), gu).gewerk);
});

test("Gleicher Allerweltstitel, andere Firma: zählt als eigener Treffer", () => {
  const [a, , , d] = parseBerlin(RSS);
  assert.notEqual(titelSchluessel(a), titelSchluessel(d));
  assert.equal(titelSchluessel({ art: "Zuschlag", titel: "BIM Planung", quelle: "TED", gewinner: "X" }), "t:Zuschlag:bimplanung", "alte Merkliste bleibt gültig");
});

const el = (id, tags) => ({ type: "node", id, lat: 51.15, lon: 7.2, tags: { phone: "02196 1", ...tags } });

test("OpenStreetMap: Energieberater landen als solche in der Partnerliste", () => {
  assert.match(osmAbfrage(51, 7, 50), /\(nwr\["craft".*Energieberat.*\);out center tags;$/);
  const b = osmZuBetrieb(el(1, { office: "energy", name: "Energieberatung Muster" }), [51, 7]);
  assert.equal(b.art, "Energieberater");
  assert.equal(osmZuBetrieb(el(2, { craft: "hvac", name: "Heizung und Energieberatung" }), [51, 7]).art, "SHK-Betrieb");
});

test("Planungsbüros aus OpenStreetMap: TGA zuerst, unpassende raus, vorhandene nicht doppelt", async () => {
  assert.match(osmAbfrageBueros(51, 7, 50), /engineer\|architect.*around:50000,51,7/);
  assert.equal(osmZuBuero(el(1, { office: "engineer", name: "Vermessungsbüro X" })), null);
  assert.equal(osmZuBuero(el(1, { office: "company", name: "Firma X" })), null);
  const elements = [el(1, { office: "architect", name: "Architekten A" }), el(2, { office: "engineer", name: "Haustechnik Planung B GmbH" }),
    el(3, { office: "engineer", name: "Schon Da GmbH" }), el(4, { office: "engineer", name: "Statikbüro C" })];
  const env = { DB: { prepare: () => ({ all: async () => ({ results: [{ id: bueroId("Schon Da") }] }) }) } };
  let l;
  const r = await buerosUebernehmen(env, { lat: 51.139, lon: 7.217, km: 50 }, async (_, x) => { l = x; }, bueroId, async () => ({ ok: true, json: async () => ({ elements }) }));
  assert.deepEqual(l.map((b) => [b.name, b.leistung, b.bereich, b.quelle]), [
    ["Haustechnik Planung B GmbH", "TGA-Planung", "bim", "OpenStreetMap"], ["Architekten A", "Architektur", "bim", "OpenStreetMap"]]);
  assert.equal(r.neu, 2); assert.equal(r.schon_da, 1); assert.equal(r.tga, 1);
  assert.ok(!("km" in l[0]) && !("tga" in l[0]));
});
