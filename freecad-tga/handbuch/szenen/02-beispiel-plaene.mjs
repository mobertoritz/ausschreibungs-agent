// Zweiter Teil des durchgehenden Beispiels: beschriften, Pläne, Durchbrüche, Schemas, Schnitt, Mengen. Braucht 01-beispiel.
import { bild, bis, fc, fenster, pdfbild, projekt, pruefe, seitenbild, sichern, speichert, text, warte } from "../helfer.mjs";

const gross = (l, endung, kb) => l.length > 0 && l.every(([n, g]) => n.toLowerCase().endsWith(endung) && g > kb * 1000);
export default async function () {
  await projekt("bsp-berechnet");
  await fc(`befehl("TGA_Beschriften")`); await warte(600); await fc(`befehl("TGA_Massketten")`); await warte(600);
  await fc(`geschoss("eg"); zeig(-2.2, -2.4, 13.6, 11)`);
  pruefe("Leitungen beschriftet, Maßketten da", await fc(`r = len(elemente("text")) > 25 and len(elemente("mass")) >= 4`), await fc(`r = [len(elemente("text")), len(elemente("mass"))]`));
  await bild("bsp-beschriftet", { ausschnitt: "zeichnung" }); await sichern("bsp-beschriftet");
  let f = await fenster("plaene"); await f.locator("[data-tu=alle]").click(); await bis(f, () => document.querySelectorAll(".pl-liste li").length === 2); await warte(1200);
  await f.locator("#k-bauvorhaben").evaluate((e) => (e.closest("details").open = true));
  await f.locator("#k-bauvorhaben").fill("Neubau Einfamilienhaus (Beispiel)"); await f.locator("#k-bauvorhaben").press("Tab"); await warte(900);
  await seitenbild(f, "bsp-plaene", { marken: [".pl-liste .mit", "#k-bauvorhaben", "[data-tu=pdf]"] });
  const l = await speichert(() => f.locator("[data-tu=pdf]").click()); pruefe("Pläne als PDF gespeichert", gross(l, ".pdf", 20), l); pdfbild(l[0][0], "bsp-plan-pdf"); pdfbild(l[0][0], "titel", 0, 1960, [0.27, 0.16, 0.75, 0.76]); await f.close();
  f = await fenster("durchbrueche"); await f.locator("#suchen").click(); await bis(f, () => /Ergebnis: /.test(document.body.innerText)); await seitenbild(f, "bsp-durchbrueche", { marken: ["#suchen", "#dbplan", "#excel", "select.st"] });
  await f.locator("#dbplan").click(); await bis(f, () => !/Wird gesucht/.test(document.body.innerText)); await warte(1500); await f.close();
  f = await fenster("plaene"); await warte(800);
  pruefe("Durchbruchsplan je Geschoss angelegt", (await text(f)).includes("Durchbruchsplan Erdgeschoss") && (await text(f)).includes("Durchbruchsplan Obergeschoss"));
  for (const x of await f.locator(".pl-liste li").all()) if (!(await x.innerText()).includes("Durchbruchsplan Erd")) await x.locator(".mit").uncheck();
  const d = await speichert(() => f.locator("[data-tu=pdf]").click()); pruefe("Durchbruchsplan als PDF", gross(d, ".pdf", 15), d); pdfbild(d[0][0], "bsp-durchbruchsplan"); await f.close();
  for (const [id, name] of [["schema", "Abwasser"], ["schema_tw", "Trinkwasser"]]) {
    f = await fenster(id); await f.locator("[data-tu=ausPlan]").click(); await bis(f, () => !!document.querySelector("[data-tu=pdf]")); await warte(900);
    pruefe(`Schema ${name} ohne Auffälligkeiten`, (await text(f)).includes("Keine Auffälligkeiten")); await seitenbild(f, "bsp-" + id, { marken: ["[data-tu=pdf]"] });
    const s = await speichert(() => f.locator("[data-tu=pdf]").click()); pruefe(`Schema ${name} als PDF`, gross(s, ".pdf", 5), s); await f.close();
  }
  f = await fenster("schnitt"); await f.locator("#neu").click(); await warte(600);
  await fc(`geschoss("eg"); m = maus(); m.klick(7.8, -0.4); ruhe(80); m.klick(7.8, 7.0); ruhe(80); m.klick(9, 3); ruhe(300)`); await warte(1500);
  pruefe("Schnitt A liegt", (await text(f)).includes("A–A"), await text(f)); await seitenbild(f, "bsp-schnitt"); await f.close();
  f = await fenster("mengen"); await warte(500); const m = await speichert(() => f.locator("#excel").click()); pruefe("Mengen als Excel", gross(m, ".xlsx", 5), m); await f.close();
  await sichern("bsp-fertig");
}
