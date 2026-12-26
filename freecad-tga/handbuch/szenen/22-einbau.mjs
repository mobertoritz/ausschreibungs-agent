// Wandscheiben und Einbau an der Wand. Braucht 01-beispiel (bsp-verlegt).
import { bild, fc, projekt, pruefe, ruhig, warte } from "../helfer.mjs";

export default async function () {
  await projekt("bsp-verlegt"); await fc(`geschoss("eg"); zeig(6.7, 3.9, 11.1, 6.9)`);
  const einbau = `{e["art"]: e.get("einbau") for e in elemente("gegenstand", "eg")}`;
  console.log(await fc(`r = ${einbau}`));
  pruefe("WC sitzt von selbst vor einer Vorwand", (await fc(`r = ${einbau}`)).wc === "vorwand");
  await ruhig(true); await bild("ein-bau", { ausschnitt: "zeichnung" });
  await fc(`e = next(e for e in elemente("gegenstand", "eg") if e["art"] == "waschtisch"); waehle(e["id"]); o = Gui.Selection.getSelection()[0]; r = o.getEnumerationsOfProperty("Einbau"); o.Einbau = "vor der Wand (sichtbar)"; App.ActiveDocument.recompute()`); await warte(900);
  pruefe("Einbau von Hand umgestellt", (await fc(`r = ${einbau}`)).waschtisch === "putz");
}
