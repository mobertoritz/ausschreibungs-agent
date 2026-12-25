// Kapitel Schema: im Schema weiterzeichnen, Armaturen ergänzen, ausgeben. Braucht 02-beispiel-plaene (bsp-fertig).
import { fenster, projekt, pruefe, seitenbild, speichert, text, warte } from "../helfer.mjs";

export default async function () {
  await projekt("bsp-fertig");
  let f = await fenster("schema"); await warte(900);
  const v = f.viewportSize(); await f.locator("[data-werkzeug=waschmaschine]").click(); await f.mouse.move(v.width * 0.5, v.height * 0.6); await warte(300);
  await f.mouse.click(v.width * 0.5, v.height * 0.6); await warte(700);
  pruefe("Waschmaschine ins Schema gesetzt", /\nWM\n/.test(await text(f)), v); await seitenbild(f, "sch-abwasser", { marken: ["[data-werkzeug=waschmaschine]", "text=Gegenstand löschen", "^[data-tu=pdf]"] });
  await f.locator("[data-tu=zurueck]").click(); await warte(500); pruefe("Rückgängig nimmt sie wieder weg", !/\nWM\n/.test(await text(f)));
  const l = await speichert(() => f.locator("[data-tu=dxf]").click()); pruefe("Schema als DXF", l[0][1] > 5000, l); await f.close();
  f = await fenster("schema_tw"); await warte(900); await f.locator("[data-tu=armaturen]").click(); await warte(800); await seitenbild(f, "sch-armaturen", { marken: ["[data-tu=armaturen]"] });
  pruefe("Armaturen ergänzt", /Absperrventil/.test(await text(f))); await f.close();
}
