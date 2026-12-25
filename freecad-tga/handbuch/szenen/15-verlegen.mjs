// Kapitel Leitungen automatisch verlegen: Vorschläge, Sperrfläche, Einstellungen. Braucht 01-beispiel (bsp-schacht).
import { bild, bis, fc, fenster, projekt, pruefe, seitenbild, text, warte } from "../helfer.mjs";

export default async function () {
  await projekt("bsp-schacht"); await fc(`geschoss("eg"); zeig(-0.8, -0.8, 13.6, 10.3)`);
  const f = await fenster("routing"); await f.locator("[data-tab=verlegen]").first().click(); await warte(300); await f.locator("[data-ki]").first().uncheck();
  for (const g of ["trinkwasser", "heizung"]) await f.locator(`[data-gewerk=${g}]`).uncheck(); await warte(300);
  await seitenbild(f, "ver-fenster", { marken: ["[data-gewerk=abwasser]", "[data-bereich=trasse]", "[data-mehrere]", "[data-los]"] });
  // Vorschläge in der Zeichnung durchschalten und übernehmen
  const los = f.locator("[data-los]").click(); await bis(f, () => /Vorschlag 1 von/.test(document.body.innerText)); await los;
  await bild("ver-vorschlag", { ausschnitt: "zeichnung" }); await seitenbild(f, "ver-vorschlag-fenster", { ausschnitt: [0, 0, 520, 420] });
  await fc(`maus().taste("Tab"); ruhe(300)`); await bis(f, () => /Vorschlag 2 von/.test(document.body.innerText), 10); pruefe("Tab zeigt den nächsten Vorschlag", true);
  await fc(`maus().taste("Return"); ruhe(600)`); await bis(f, () => !/Vorschlag \d von/.test(document.body.innerText), 30);
  const n = await fc(`r = len([e for e in elemente("leitung", s().geschoss) if e["medium"] == "sw"])`); pruefe("Eingabe übernimmt den Vorschlag", n > 3, n);
  // Sperrfläche einzeichnen, neu verlegen
  const z = f.locator("[data-bereich=sperre]").click(); await warte(700);
  await fc(`m = maus(); m.klick(4.9, 5.4); ruhe(80); m.klick(6.9, 7.6); ruhe(80); m.rechts(8, 3); ruhe(300)`); await z; await warte(700);
  pruefe("Sperrfläche gezeichnet", (await fc(`r = len([e for e in elemente("bereich") if e["art"] == "sperre"])`)) === 1);
  const l2 = f.locator("[data-los]").click(); await bis(f, () => /Vorschlag 1 von/.test(document.body.innerText)); await l2; await bild("ver-sperre", { ausschnitt: "zeichnung" });
  await f.getByText("Diesen übernehmen").click(); await warte(1500);
  await f.locator("[data-tab=regeln]").first().click(); await warte(500); await seitenbild(f, "ver-einstellungen"); console.log((await text(f)).slice(0, 3000));
  await f.locator("[data-tab=dreid]").first().click(); await warte(500); await seitenbild(f, "ver-3d-fenster"); console.log((await text(f)).slice(0, 1500)); await f.close();
}
