// Abschnitt „Ergebnis prüfen und enge Stellen lösen“. Braucht 26-ganzes-haus (gh-verschoben).
import { bis, fenster, projekt, pruefe, seitenbild, text, warte } from "../helfer.mjs";

const oeffne3d = async (f) => { await f.locator("[data-tab=dreid]").first().click(); await warte(500); const ki = f.locator("[data-ki]").first(); if (await ki.isChecked()) await ki.uncheck(); };
export default async function () {
  await projekt("gh-verschoben");
  let f = await fenster("routing"); await oeffne3d(f);
  await f.locator("[data-d3-los]").click(); await bis(f, () => /Ergebnis/.test(document.body.innerText) && /angeschlossen/.test(document.body.innerText), 120); await warte(2500);
  pruefe("„Neu in 3D verlegen“ räumt die enge Stelle weg", (await text(f)).includes("Keine Zusammenstöße")); await f.close();
  f = await fenster("berechnen");
  for (const g of ["abwasser", "trinkwasser", "heizung"]) { await f.locator(`[data-tab=${g}]`).click(); await warte(300); await f.locator("[data-eintragen]").click(); await bis(f, () => /Teilstrecken eingetragen/.test(document.body.innerText)); await warte(2800); }
  await f.close();
  f = await fenster("routing"); await oeffne3d(f); await f.locator("[data-d3-pruefen]").click(); await bis(f, () => document.body.innerText.includes("Noch einmal prüfen"));
  pruefe("nach dem Berechnen ist es eng, der Knopf erscheint", await f.locator("[data-d3-platz]").isVisible());
  // Bild: Überschrift „Prüfung“ mit den ersten Meldungen, darunter die Knöpfe. Die Hinweise dazwischen sind für das Bild ausgeblendet.
  await f.evaluate(() => { const li = [...document.querySelectorAll("li.fehler, li.warn")]; li.forEach((e, i) => { if (i > 2) e.style.display = "none"; }); const h = [...document.querySelectorAll("h3")].find((e) => e.textContent.trim() === "Prüfung"); document.scrollingElement.scrollTop += h.getBoundingClientRect().top - 20; }); await warte(300);
  await seitenbild(f, "ver-eng", { marken: ["[data-d3-pruefen]", "[data-d3-platz]"] });
  await f.locator("[data-d3-platz]").click(); await bis(f, () => /engen Stellen (sind|bl)|besseren Weg/.test(document.body.innerText), 120); await warte(1500);
  pruefe("„Enge Stellen lösen“ löst alle", (await text(f)).includes("Alle engen Stellen sind gelöst"), (await text(f)).slice(-900)); await f.close();
}
