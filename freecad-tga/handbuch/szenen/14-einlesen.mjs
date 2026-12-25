// Kapitel Grundriss einlesen: prüfen, korrigieren, speichern. Nutzt die mitgelieferten Beispielpläne.
import { bis, fenster, projekt, pruefe, seitenbild, speichert, text, warte } from "../helfer.mjs";

const erkannt = async (f) => (await text(f)).match(/\d+ Räume?, .*/)[0];
export default async function () {
  await projekt("leer");
  const f = await fenster("einlesen"); await f.locator("[data-bsp='beispiel-eg.dwg']").click(); await bis(f, () => document.body.innerText.includes("Erkannt"));
  const klick = async (x, y) => { await f.mouse.move(x, y); await f.mouse.click(x, y); await warte(300); };
  // Eine Wand durch die Küche ziehen, Tür und Fenster setzen
  const vorher = await erkannt(f);
  await f.locator("[data-w=wand]").click(); await klick(165, 299); await klick(398, 299);
  pruefe("Neue Wand teilt die Küche", /^7 Räume/.test(await erkannt(f)), await erkannt(f));
  await f.locator("[data-w=tuer]").click(); await klick(300, 299); await f.locator("[data-w=fenster]").click(); await klick(160, 330);
  pruefe("Tür und Fenster gesetzt", /11 Fenster, 9 Türen/.test(await erkannt(f)), await erkannt(f));
  await seitenbild(f, "ein-korrigieren", { marken: ["^[data-w=wand]", "[data-f=art]", "^[data-rueck]"] });
  for (let i = 0; i < 3; i++) await f.locator("[data-rueck]").click();
  pruefe("Dreimal zurück: alles wie vorher", (await erkannt(f)) === vorher);
  // Maß prüfen an der Außenwand unten
  await f.locator("[data-w=messen]").click(); await klick(150, 627); await klick(760, 627);
  const m = Number((await f.locator("[data-mass] input").inputValue()).replace(",", "."));
  pruefe("Maß prüfen zeigt die Außenwand mit 11,24 m", Math.abs(m - 11.24) < 0.06, m); await seitenbild(f, "ein-mass", { marken: ["^[data-w=messen]", "[data-mass] input"] });
  await f.locator("[data-w=waehlen]").click();
  await f.locator("[data-mehr] summary").click(); await warte(200);
  for (const art of ["dwg", "dxf", "ifc"]) { const l = await speichert(() => f.locator(`[data-aus=${art}]`).click()); pruefe(`als ${art.toUpperCase()} gespeichert`, l[0][0].endsWith(art) && l[0][1] > 3000, l); }
  await f.close();
}
