// Kapitel Schnitt, Wandansichten, Pläne, Beschriftungsstile, Mengen. Braucht 02-beispiel-plaene (bsp-fertig).
import { fc, fenster, pdfbild, projekt, pruefe, seitenbild, speichert, text, warte } from "../helfer.mjs";

export default async function () {
  await projekt("bsp-fertig");
  // Wandansichten
  let f = await fenster("wandansicht"); await warte(700); await seitenbild(f, "fen-wandansicht", { marken: ["^#raum", "^#pdf", "^#ms"] });
  let l = await speichert(() => f.locator("#pdfalle").click()); pruefe("Alle Räume mit Sanitär als eine PDF", l.length === 1 && l[0][0].endsWith(".pdf") && l[0][1] > 5000, l); await f.close();
  // Schnitt: Blicktiefe, andere Seite, Ausgabe
  f = await fenster("schnitt"); await warte(700); const a = await text(f); await f.locator("#um").click(); await warte(800); pruefe("Andere Seite ansehen ändert das Bild", (await text(f)) !== a);
  await f.locator("#um").click(); await warte(600); l = await speichert(() => f.locator("#dxf").click()); pruefe("Schnitt als DXF", l[0][1] > 5000, l); await f.close();
  // Pläne: anderer Maßstab, Stile
  f = await fenster("plaene"); await warte(900); const li = f.locator(".pl-liste li").first();
  await f.locator("[data-tu=doppelt]").click(); await warte(900); pruefe("Plan verdoppelt", (await f.locator(".pl-liste li").count()) === 5);
  await f.locator("#f-massstab").selectOption({ label: "1:100" }); await warte(1200); await f.locator("#f-name").fill("Erdgeschoss 1:100"); await f.locator("#f-name").press("Tab"); await warte(1000);
  pruefe("Beschriftung passt sich dem Maßstab an", /Automatisch \(Entwurf 1:100\)/.test(await f.locator("#f-stil").innerText()), await f.locator("#f-stil").innerText()); await seitenbild(f, "pla-massstab", { marken: ["#f-massstab", "#f-stil"] });
  await f.locator("[data-tu=tab][data-w=stile]").click(); await warte(900); await seitenbild(f, "pla-stile"); console.log((await text(f)).slice(0, 1400)); await f.close();
  // Mengen: eigene Position
  f = await fenster("mengen"); await warte(700); await seitenbild(f, "men-fenster", { marken: ["^#x83", "^#excel", "^#neu", "^#zu"] });
  await f.locator("#neu").click(); await warte(400); await seitenbild(f, "men-position", { wo: ".cw >> nth=-1" }); await f.keyboard.press("Escape"); await warte(300);
  await f.locator("button.link.text").first().click(); await warte(400); await seitenbild(f, "men-text", { wo: ".cw >> nth=-1" }); await f.keyboard.press("Escape"); await warte(300);
  for (const [k, e] of [["#x83", ".X83"], ["#x81", ".X81"]]) { l = await speichert(() => f.locator(k).click()); pruefe("GAEB " + e, l[0][0].toUpperCase().endsWith(e) && l[0][1] > 5000, l); } await f.close();
}
