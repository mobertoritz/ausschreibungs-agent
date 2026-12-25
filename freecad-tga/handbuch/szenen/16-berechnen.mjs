// Kapitel Berechnen: Abwasser, Trinkwasser, Fußbodenheizung, Rechenwerte. Braucht 01-beispiel (bsp-verlegt, bsp-berechnet).
import { bis, fc, fenster, projekt, pruefe, seitenbild, text, warte } from "../helfer.mjs";

export default async function () {
  await projekt("bsp-berechnet");
  const f = await fenster("berechnen"); await warte(500);
  await f.locator("[data-tab=abwasser]").click(); await warte(300); await f.locator("summary").nth(5).click(); await warte(200);
  await seitenbild(f, "ber-abwasser", { marken: ["[data-e=nutzung]", "summary >> nth=5", "[data-eintragen]"] });
  // Eigener Wert für einen Gegenstand ändert die Rechnung
  const wert = f.locator("[data-wert]").first(), alt = await text(f); await wert.fill("3,0"); await wert.press("Tab"); await warte(700);
  pruefe("Eigener Abflusswert rechnet sofort neu", (await text(f)) !== alt && /3,00 l\/s/.test(await text(f)));
  await wert.fill(""); await wert.press("Tab"); await warte(700); pruefe("Leeres Feld nimmt wieder den Vorgabewert", (await text(f)) === alt);
  await f.locator("[data-tab=trinkwasser]").click(); await warte(400); await seitenbild(f, "ber-trinkwasser", { marken: ["[data-eintragen]"] });
  // Fußbodenheizung im Wohnzimmer
  await f.locator("[data-tab=fbh]").click(); await warte(400);
  const raum = f.locator(".cr-raum", { hasText: "Wohnen" }); await raum.locator("select").first().selectOption("fbh"); await warte(900);
  const r = f.locator(".cr-raum", { hasText: "Wohnen" }); pruefe("Fußbodenheizung ausgelegt", /Abstand \d+ cm, \d+ Heizkreis/.test(await r.innerText()), await r.innerText());
  await seitenbild(f, "ber-fussboden"); 
  await f.locator("[data-eintragen]").click(); await warte(900); pruefe("am Raum eingetragen", await fc(`r = any((e.get("heizflaeche") or {}).get("art") == "fbh" for e in elemente("raum"))`));
  await f.locator("[data-werte]").click(); await warte(500); await seitenbild(f, "ber-werte"); console.log((await text(f)).slice(0, 1500)); await f.close();
}
