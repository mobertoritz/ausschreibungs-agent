// Anlagenschema, Pufferspeicher, Größe des Warmwasserspeichers und Wärmedehnung (Kapitel Berechnen). Braucht 30-abstaende (gh-waermepumpe).
import { fc, fenster, projekt, pruefe, seitenbild, text, warte } from "../helfer.mjs";

export default async function () {
  await projekt("gh-waermepumpe"); await fc(`geschoss("eg")`);
  const f = await fenster("berechnen"), feld = async (sel, w) => { const e = f.locator(sel).first(); await e.fill(String(w)); await e.press("Tab"); await warte(800); };
  const hin = async (was) => { await f.evaluate((t) => { const h = [...document.querySelectorAll("h3")].find((e) => e.textContent.trim().startsWith(t)); h.style.scrollMarginTop = "150px"; h.scrollIntoView({ block: "start" }); }, was); await warte(300); };
  await f.locator("[data-tab=heizung]").click(); await warte(600); let t = await text(f);
  pruefe("Anlagenschema: Puffer, Umschaltventil und Pumpe sind da, nichts fehlt", /✓ Pufferspeicher mit \d+ l/.test(t) && /✓ Umschaltventil/.test(t) && /✓ Pumpe/.test(t) && !/⚠ (Puffer|Umschalt|Pumpe|Wärmepumpe)/.test(t), t.slice(0, 3000));
  await hin("Anlagenschema"); await seitenbild(f, "ber-anlagenschema");
  // Sperrzeit macht den Speicher größer, übernehmen trägt ihn ein
  const inhalt = `r = next(e["werte"].get("inhalt") for e in elemente("gegenstand") if e["art"] == "pufferspeicher")`, vor = await fc(inhalt);
  await feld("[data-e=puffer_sperrzeit]", 1); await hin("Pufferspeicher");
  pruefe("Sperrzeit: größerer Vorschlag, noch nicht eingetragen", await f.locator("[data-puffer]").isEnabled(), await text(f));
  await seitenbild(f, "ber-puffer", { marken: ["[data-pufferart]", "[data-e=puffer_liter_kw]", "[data-e=puffer_sperrzeit]", "[data-puffer]"] });
  await f.locator("[data-puffer]").click(); await warte(900); const nach = await fc(inhalt); console.log(vor, nach); pruefe("größerer Inhalt steht am Speicher", nach > vor);
  // Warmwasserspeicher
  await f.locator("[data-tab=trinkwasser]").click(); await warte(600); const p = "[data-wohnung$='|personen']";
  await feld(p, 6); await feld("[data-e=tw_temp]", 50); await f.locator("[data-wohnung$='|bad']").selectOption({ label: "große Badewanne" }); await warte(800); await hin("Größe des Warmwasserspeichers"); pruefe("mehr Personen, große Wanne, 50 °C: größerer Speicher vorgeschlagen", await f.locator("[data-speicher]").isEnabled(), await text(f));
  await seitenbild(f, "ber-warmwasser", { marken: ["[data-e=tw_temp]", p, "[data-wohnung$='|bad']", "[data-speicher]"] });
  await f.locator("[data-speicher]").click(); await warte(900); pruefe("Vorschlag eingetragen", /Vorschlag ist eingetragen/.test(await text(f)));
  // Wärmedehnung: mit kleiner Grenze kommt die Meldung
  await warte(1500); await hin("Wärmedehnung"); await seitenbild(f, "ber-dehnung"); await feld("[data-e=dehn_grenze]", 1); t = await text(f);
  pruefe("lange gerade Strecke: Meldung nennt Bögen und Schenkel", /Dehnungsb/.test(t) && /Schenkel/.test(t), t.slice(0, 2500)); await f.close();
  // Fehlt der Pufferspeicher, zeigt es das Schema
  await fc(`i = next(e["id"] for e in elemente("gegenstand") if e["art"] == "pufferspeicher"); s().aendern("Puffer weg", lambda p, i=i: p.update(elemente=[e for e in p["elemente"] if e["id"] != i])) and None; ruhe(600)`);
  const g = await fenster("berechnen"); await g.locator("[data-tab=heizung]").click(); await warte(600); pruefe("ohne Pufferspeicher warnt das Schema", /⚠[^\n]*Puffer/.test(await text(g)), (await text(g)).slice(0, 2500)); await g.close();
}
