// Kapitel IFC-Gebäude laden: Beispielhaus als IFC ausgeben, in ein leeres Projekt laden, Leitung zeichnen, neue Fassung laden. Braucht 01-beispiel (bsp-gebaeude).
import { copyFileSync } from "node:fs";
import { bis, fc, fenster, projekt, pruefe, seitenbild, speichert, warte } from "../helfer.mjs";

const DATEI = "/tmp/tga-handbuch/Architekt.ifc";
export default async function () {
  await projekt("bsp-gebaeude"); const l = await speichert(() => fc(`befehl("TGA_IFC")`)); copyFileSync("/tmp/tga-handbuch/ausgabe/" + l[0][0], DATEI);
  await projekt("leer");
  const laden = async (f) => { await f.locator("input[type=file]").setInputFiles(DATEI); await bis(f, () => !!document.querySelector("[data-rein]")); };
  let f = await fenster("ifc_einlesen"); await laden(f); const wahl = await f.locator("[data-an]").count();
  pruefe("Zwei Geschosse erkannt", wahl === 2, wahl); await seitenbild(f, "ifc-pruefen", { marken: [".ig-reiter", "[data-an]", "[data-d=decke]", "[data-rein]"] });
  await f.locator("[data-rein]").click(); await bis(f, () => /im Plan/.test(document.body.innerText)); await f.close();
  pruefe("Gebäude ist im Plan", await fc(`r = len(elemente("wand")) > 15 and len(elemente("raum")) == 12`), await fc(`r = [len(elemente("wand")), len(elemente("raum"))]`));
  await fc(`g = s().geschoss; w = kern.ruf("modell", "neuesElement", "leitung", {"medium": "twk", "geschoss": g, "punkte": [[1, 1], [3, 1]]}); s().aendern("Leitung", lambda p: p["elemente"].append(w))`);
  f = await fenster("ifc_einlesen"); await laden(f); pruefe("Neue Fassung: Haus liegt wie beim letzten Mal, Geschosse werden ersetzt", /beim letzten Laden/.test(await f.evaluate(() => document.body.innerText)) && await f.locator("[data-ziel]").first().inputValue() !== "");
  await f.locator("[data-rein]").click(); await bis(f, () => /im Plan/.test(document.body.innerText)); await warte(500); await f.close();
  pruefe("Leitung liegt noch, nichts doppelt", await fc(`r = len(elemente("leitung")) == 1 and len(elemente("raum")) == 12`));
  // Rohre: Beispielhaus mit Leitungen ausgeben und in ein leeres Projekt laden
  await projekt(); const r = await speichert(() => fc(`befehl("TGA_IFC")`)); copyFileSync("/tmp/tga-handbuch/ausgabe/" + r[0][0], DATEI); await projekt("leer");
  f = await fenster("ifc_einlesen"); await laden(f); await f.evaluate(() => document.querySelector("[data-rohrteil]").scrollIntoView()); await seitenbild(f, "ifc-rohre", { marken: ["[data-rohre]", "[data-sys]"] });
  await f.evaluate(() => document.querySelector("[data-geraeteteil]").scrollIntoView()); await seitenbild(f, "ifc-geraete", { marken: ["[data-geraete]", "[data-ger]"] });
  await f.locator("[data-rein]").click(); await bis(f, () => /jetzt \d+ Leitungen/.test(document.body.innerText)); await f.close();
  pruefe("Rohre sind Leitungen und Steigstränge", await fc(`r = len(elemente("leitung")) > 20 and len(elemente("strang")) > 3`));
  pruefe("Gegenstände sind da", await fc(`r = len(elemente("gegenstand")) >= 14`));
}
