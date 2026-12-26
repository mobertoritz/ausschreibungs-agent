// Kapitel Durchbrüche und Schlitze: Stand, Maße ändern, von Hand setzen, Größen. Braucht 02-beispiel-plaene (bsp-fertig).
import { bild, bis, fc, fenster, projekt, pruefe, seitenbild, speichert, text, warte } from "../helfer.mjs";

export default async function () {
  await projekt("bsp-fertig");
  const f = await fenster("durchbrueche"); await warte(600);
  await f.locator("select.st").nth(6).selectOption({ label: "freigegeben" }); await warte(600);
  await f.locator("tr", { hasText: "DD-EG-01" }).locator(".aend").click(); await warte(400);
  await seitenbild(f, "dur-aendern", { wo: ".cw >> nth=-1" });
  await f.locator("#b").last().fill("60"); await f.locator("#ok").click(); await warte(700);
  const z = await f.locator("tr", { hasText: "DD-EG-01" }).innerText(); pruefe("Breite von Hand geändert", z.includes("60 × 20 cm"), z);
  pruefe("Nach der Änderung steht der freigegebene Durchbruch auf „geändert, neu prüfen“", (await f.locator("tr", { hasText: "DD-EG-01" }).locator("select.st").evaluate((e) => e.selectedOptions[0].text)) === "geändert, neu prüfen");
  // von Hand
  const n = (await fc(`r = len(elemente("durchbruch"))`)); await fc(`geschoss("eg"); zeig(-0.8, 2, 8, 8)`);
  await f.locator("#hand").click(); await warte(400); await seitenbild(f, "dur-hand", { wo: ".cw >> nth=-1" });
  await f.locator("#ok").click(); await warte(600); await fc(`m = maus(); m.klick(2.0, 5.15); ruhe(300)`); await warte(900);
  pruefe("Durchbruch von Hand gesetzt", (await fc(`r = len(elemente("durchbruch"))`)) === n + 1); await fc(`maus().rechts(6, -0.5); werkzeuge.beenden()`);
  // Schlitz von Hand
  await f.locator("#hand").click(); await warte(400); await f.locator("#f").selectOption("waagerecht"); await warte(200); await seitenbild(f, "dur-schlitz", { wo: ".cw >> nth=-1" });
  await f.locator("#ok").click(); await warte(600); await fc(`m = maus(); m.klick(3.0, 5.06); ruhe(300)`); await warte(900); await fc(`maus().rechts(6, -0.5); werkzeuge.beenden()`);
  pruefe("Schlitz steht in der Liste", /SL-EG-01/.test(await text(f)), (await text(f)).slice(0, 600));
  // zwei senkrechte Schlitze in der dicken Außenwand oben: klein und groß, so zeigt die Liste alle drei Auskünfte
  await fc(`zeig(-0.8, 6, 8, 10)`);
  for (const [breite, tiefe, x] of [[10, 3, 3.1], [25, 11, 4.3]]) {
    await f.locator("#hand").click(); await warte(400); await f.locator("#f").selectOption("senkrecht"); await warte(200); await f.locator("#b").last().fill(String(breite)); await f.locator("#t").last().fill(String(tiefe));
    await f.locator("#ok").click(); await warte(600); await fc(`m = maus(); m.klick(${x}, 9.25); ruhe(300)`); await warte(900); await fc(`maus().rechts(6, 7); werkzeuge.beenden()`);
  }
  await f.locator("select").nth(1).selectOption({ label: "Schlitze" }); await warte(500); const urteil = await text(f);
  pruefe("Liste zeigt alle drei Auskünfte zu Schlitzen", /Darf gefräst werden/.test(urteil) && /Nur beim Mauern/.test(urteil) && /Statiker nötig/.test(urteil), urteil.slice(-1800));
  await f.evaluate(() => { document.querySelector("table").style.marginTop = "24px"; }); await seitenbild(f, "dur-schlitze", { wo: "table >> nth=0" }); await f.locator("select").nth(1).selectOption({ label: "alle" }); await warte(400);
  await fc(`zeig(0, 3.6, 5.2, 6.8)`); await bild("dur-plan", { ausschnitt: "zeichnung" });
  await f.locator("summary").click(); await warte(200); await f.evaluate(() => window.scrollTo(0, 1e6)); await warte(200); await seitenbild(f, "dur-groessen", { wo: "details" });
  const x = await speichert(() => f.locator("#excel").click()); pruefe("Liste als Excel", x[0][1] > 4000, x); await f.close();
}
