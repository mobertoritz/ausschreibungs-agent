// Kapitel Die KI nutzen: Scan ablesen, Leitungen mit KI verlegen. Kostet nichts: Die Antworten in szenen/ki/ sind echte, einmal aufgezeichnete
// Antworten der KI (Dezember 2026) zu genau diesen Beispielen. Sie werden hier wieder abgespielt.
import { readFileSync } from "node:fs";
import { beispielProjekt } from "../../../web-app/public/cad/beispiel-routing.js";
import { bild, bis, fc, fenster, projekt, pruefe, seitenbild, text, warte } from "../helfer.mjs";

const antwort = (n) => JSON.parse(readFileSync(new URL(`./ki/${n}.json`, import.meta.url)));
const json = (r, d) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(d) });
export default async function () {
  // Scan ablesen
  await projekt("leer"); let f = await fenster("einlesen");
  // Aufgezeichnet wurde für das ganze Blatt, das Fenster schickt nur den Grundriss: Orte auf den geschickten Teil umrechnen
  await f.evaluate(() => { const alt = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function (...a) { if (a.length === 9 && this.canvas.width > 900) window.teil = { x: a[1], y: a[2], b: a[3], h: a[4], B: a[0].width, H: a[0].height, zb: a[7], zh: a[8] }; return alt.apply(this, a); }; });
  let gefragt = 0;
  await f.route(/\/cad-ki$/, (r) => json(r, { bereit: true }));
  await f.route(/\/cad-ki\/lesen$/, async (r) => {
    gefragt++; const a = antwort("ablesen"), t = await f.evaluate(() => window.teil), X = (x) => Math.round(((x / 2296) * t.B - t.x) * (t.zb / t.b)), Y = (y) => Math.round(((y / 1624) * t.H - t.y) * (t.zh / t.h));
    for (const l of [a.raeume, a.oeffnungen, a.masse]) for (const e of l) for (const k of Object.keys(e)) if (/^x\d?$/.test(k)) e[k] = X(e[k]); else if (/^y\d?$/.test(k)) e[k] = Y(e[k]);
    await json(r, a);
  });
  await f.locator("[data-bsp*=scan]").click(); await bis(f, () => document.body.innerText.includes("KI-Hilfe")); await warte(1500); if (await f.locator("[data-kineu]").count()) await f.locator("[data-kineu]").click(); await f.locator("[data-ki]").waitFor({ state: "attached", timeout: 9000 }) ;
  pruefe("Scan ohne KI: Maßstab unbekannt", /Maßstab ist nicht zu erkennen/.test(await text(f)));
  await f.locator("[data-ki]").scrollIntoViewIfNeeded(); await seitenbild(f, "ki-lesen-vorher", { marken: ["^[data-w=ausschnitt]", "[data-ki]"] });
  await f.locator("[data-ki]").click(); await bis(f, () => /Claude hat \d+ Räume/.test(document.body.innerText));
  const t = await text(f);
  pruefe("6 Räume, 10 Fenster und 8 Türen, Maßstab aus gelesenen Maßen", gefragt === 1 && /6 Räume, 11 Wände, 10 Fenster, 8 Türen/.test(t) && /Maßstab aus \d+ von der KI/.test(t));
  await seitenbild(f, "ki-lesen", { marken: ["section:has([data-ki])"] }); await f.close();
  // Leitungen verlegen
  await fc(`aufraeumen()
for n in list(App.listDocuments()): App.closeDocument(n)
ruhe(200); start.neues_projekt(json.loads(${JSON.stringify(JSON.stringify(beispielProjekt()))})); ruhe(700); s(); geschoss("eg"); Gui.runCommand("TGA_Plan"); ruhe(300)`);
  f = await fenster("routing"); await f.route(/\/cad\/routing-ki$/, (r) => json(r, antwort("verlegen")));
  await f.locator("[data-tab=verlegen]").first().click(); await f.locator("[data-ki]").first().check(); await f.locator("[data-mehrere]").check(); await warte(300);
  await seitenbild(f, "ki-verlegen", { marken: ["[data-gewerk=abwasser]", "[data-ki]", "[data-hinweis]", "[data-los]"], ausschnitt: [0, 0, 560, 720] });
  const los = f.locator("[data-los]").click();
  for (let i = 0; i < 12; i++) { // jedes Gewerk: den Vorschlag der KI nehmen, wo es einen gibt
    await bis(f, () => /Vorschlag \d+ von/.test(document.body.innerText) || /Ergebnis/.test(document.body.innerText)); const s = await text(f); if (/Ergebnis/.test(s)) break;
    if (/Trinkwasser: Vorschlag/.test(s)) { await seitenbild(f, "ki-vorschlag", { ausschnitt: [0, 0, 560, 640] }); await bild("ki-vorschlag-plan", { ausschnitt: "zeichnung" }); }
    await f.locator("[data-nehmen]").click(); await warte(700);
  }
  await los; const e = await text(f);
  pruefe("Trinkwasser nach dem Vorschlag der KI verlegt", /Die KI hat .*geplant/.test(e) && /Kosten der Anfrage: etwa 5,5 US-Cent/.test(e));
  await f.getByText("Kosten der Anfrage").scrollIntoViewIfNeeded(); await warte(300); await seitenbild(f, "ki-ergebnis"); await f.close();
}
