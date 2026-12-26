// Ausdehnungsgefäße (Kapitel Berechnen) und Rohrschellen (Kapitel Mengen). Braucht 01-beispiel (bsp-berechnet).
import { bis, fc, fenster, projekt, pruefe, seitenbild, text, warte } from "../helfer.mjs";

export default async function () {
  await projekt("bsp-berechnet"); await fc(`geschoss("eg"); tafel._tafel.reiter.setCurrentIndex(1)`);
  const feld = async (f, sel, w) => { const e = f.locator(sel).first(); await e.fill(String(w)); await e.press("Tab"); await warte(700); };
  const hin = (f, was) => f.evaluate((t) => { const h = [...document.querySelectorAll("h3")].find((e) => e.textContent.trim().startsWith(t)); document.scrollingElement.scrollTop += h.getBoundingClientRect().top - 70; }, was);
  // Gefäß im Technikraum setzen, dann rechnen
  await fc(`werkzeuge.starten("gegenstand", {"art": "hz_mag"}); m = maus(); m.klick(6.2, 0.6); m.rechts(6, -0.5); werkzeuge.beenden(); ruhe(300)`);
  const mag = await fc(`r = next(e["id"] for e in elemente("gegenstand") if e["art"] == "hz_mag")`), sp = await fc(`r = next(e["id"] for e in elemente("gegenstand") if e["art"] == "speicher")`);
  let f = await fenster("berechnen"); await f.locator("[data-tab=heizung]").click(); await warte(500);
  pruefe("Heizung: Größe und Vordruck stehen da", /Gefäß\s+\d+ l/.test(await text(f)) && /Vordruck/.test(await text(f)));
  await f.locator("details[data-t='gefaess|heizung'] summary").click(); await warte(300); await hin(f, "Ausdehnungsgefäß"); await warte(200);
  await seitenbild(f, "ber-gefaess", { marken: ["[data-e=gefaess_temp]", "[data-e=gefaess_ventil]", `[data-wert="${mag}|liter"]`] });
  await feld(f, `[data-wert="${mag}|liter"]`, 8); pruefe("zu kleines vorhandenes Gefäß wird gemeldet", /Gefäß mit 8 l ist zu klein/.test(await text(f)), (await text(f)).slice(0, 2500)); await feld(f, `[data-wert="${mag}|liter"]`, "");
  await f.locator("[data-eintragen]").click(); await bis(f, () => /Teilstrecken eingetragen/.test(document.body.innerText)); await warte(1500);
  // Trinkwasser: ohne Speicherinhalt kein Ergebnis
  await f.locator("[data-tab=trinkwasser]").click(); await warte(500); pruefe("Trinkwasser: ohne Inhalt wird danach gefragt", /unten den Inhalt in Litern eintragen/.test(await text(f)), (await text(f)).slice(0, 2500));
  await feld(f, `[data-wert="${sp}|inhalt"]`, 300); pruefe("Trinkwasser: mit 300 l gibt es eine Größe", /nötig [\d,]+ l/.test(await text(f)) || /Gefäß\s+\d+ l/.test(await text(f)), (await text(f)).slice(0, 2000)); await f.close();
  // Mengen: Schellen
  f = await fenster("mengen"); await warte(700); const vor = await text(f);
  pruefe("Rohrschellen und Gefäß stehen in den Mengen", /Rohrschelle für Rohr/.test(vor) && /Ausdehnungsgefäß, \d+ l/.test(vor), vor.slice(0, 3000));
  await f.locator("#abst").click(); await warte(400); await f.locator("input[id^=a_]").first().fill("1"); await seitenbild(f, "men-schellen", { wo: ".cw >> nth=-1" });
  await f.locator("#ok").last().click(); await warte(900); pruefe("eigener Abstand ändert die Stückzahl", (await text(f)) !== vor);
  await f.locator("#sch").uncheck(); await warte(700); pruefe("Haken weg: keine Schellen in der Liste", !/Rohrschelle für Rohr/.test(await text(f))); await f.close();
}
