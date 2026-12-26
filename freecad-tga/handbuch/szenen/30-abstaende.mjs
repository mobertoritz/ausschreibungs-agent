// Seitenabstand von WC und Waschtisch, Wärmepumpe draußen mit Abstand und Geländehöhe. Braucht 01-beispiel (bsp-gebaeude).
import { bild, bis, fc, fenster, projekt, pruefe, seitenbild, sichern, text, warte } from "../helfer.mjs";

export default async function () {
  await projekt("bsp-gebaeude"); await fc(`geschoss("eg")`);
  let f = await fenster("routing"); await f.locator("[data-tab=platzieren]").first().click(); await warte(400);
  await f.locator("[data-abstaende] summary").click(); await warte(300); await f.locator("[data-abstand=wc]").fill("30"); await f.locator("[data-abstand=wc]").press("Tab"); await warte(700);
  pruefe("Seitenabstand gespeichert", (await fc(`r = s().projekt["einstellungen"]["seitenabstand"]["wc"]`)) === 0.3);
  await seitenbild(f, "geg-abstand", { wo: "[data-abstaende]" });
  await f.locator("[data-abstand-vorgabe]").click(); await warte(600); pruefe("Vorgaben wiederhergestellt", (await f.locator("[data-abstand=wc]").inputValue()) === "20"); await f.close();
  // Ganzes Haus mit Wärmepumpe draußen, Gelände 30 cm tiefer
  await projekt("bsp-gebaeude"); f = await fenster("ganzes_haus"); await f.locator("[data-f=erzeuger][value=aussen]").check(); await warte(400);
  const wahl = await f.locator("[data-f=gelaende] option").allInnerTexts(); await f.locator("[data-f=gelaende]").selectOption({ label: wahl.find((x) => /^30 cm tiefer/.test(x)) }); await warte(300);
  await f.locator("[data-f=schutzabstand]").selectOption({ label: "0,5 m" }); await warte(300); // mit 1 m ist an diesem Haus kein Platz frei
  await seitenbild(f, "gh-waermepumpe", { marken: ["[data-f=erzeuger][value=aussen]", "[data-f=puffer] >> nth=0", "[data-f=schutzabstand]", "[data-f=gelaende]"], ausschnitt: [0, 0, 640, 760] });
  await f.locator("#los").click(); await bis(f, () => document.body.innerText.includes("Angenommen ("), 240); const t = await text(f);
  pruefe("Wärmepumpe steht auf dem Gelände, 30 cm unter dem Fußboden", /30 cm unter dem Fußboden/.test(t) && !/Die Wärmepumpe ist nicht gesetzt/.test(t), t.slice(0, 2500));
  const wp = await fc(`e = next(e for e in elemente("gegenstand") if e["art"] == "waermepumpe"); r = [e["id"], e["p"]]`); console.log(wp);
  await fc(`Gui.Selection.clearSelection(); geschoss("eg"); zeig(${wp[1][0]} - 3.5, ${wp[1][1]} - 3, ${wp[1][0]} + 3.5, ${wp[1][1]} + 3)`); await bild("gh-waermepumpe-plan", { ausschnitt: "zeichnung" }); await f.close();
  await sichern("gh-waermepumpe"); // weiter in 31-pufferspeicher
  // Abstand später ändern
  f = await fenster("berechnen"); await f.locator("[data-tab=heizung]").click(); await warte(500); const a = f.locator(`[data-wert="${wp[0]}|schutzabstand"]`); await a.fill("4"); await a.press("Tab"); await warte(900); await f.close();
  f = await fenster("routing"); await f.locator("[data-tab=dreid]").first().click(); await warte(500); await f.locator("[data-d3-pruefen]").click(); await bis(f, () => document.body.innerText.includes("Noch einmal prüfen"));
  pruefe("größerer Abstand: Prüfung in 3D meldet die Wärmepumpe", /Wärmepumpe[^\n]*(Fenster|Tür)/.test(await text(f)), (await text(f)).slice(-2500)); await f.close();
}
