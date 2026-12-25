import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
const RECHNUNG = fileURLToPath(new URL("../demo/e-rechnung-beispiel.xml", import.meta.url));
export default async (h) => {
  const { schritt: s, bild } = h, L = (t) => ({ in: "#inhalt", text: t });
  let ifc;
  h.titel("Dateien einlesen");
  await s("Heizlast-Projekt als IFC ausgeben", async () => { await h.neu(); await h.geh("projekte", "heizlast"); await h.klick(L("Sabine Hartwig"), 1200); await h.klick("Export ▾", 300); const [d] = await Promise.all([h.p.waitForEvent("download"), h.klick("IFC für Rohrnetz")]); ifc = `${mkdtempSync(tmpdir() + "/handbuch-")}/wohnhaus.ifc`; await d.saveAs(ifc); });
  await s("Projekte: IFC-Datei wählen, Modell öffnen", async () => { await h.neu(); await h.geh("projekte"); await h.klick(L("Clara Weitblick"), 900); const d = h.p.locator("#pj-ifc"); if (!(await d.evaluate((x) => x.open))) await d.locator("summary").first().click(); await h.p.locator("#pj-ifc-datei").setInputFiles(ifc); await h.pause(3000); if (!(await h.p.locator("canvas").count())) await h.klick("css=[data-ifc-auf]", 1500); await h.pause(1200); if (!(await h.p.locator("button[data-kat=raum].an").count())) throw new Error("Räume sind beim Öffnen nicht eingeblendet"); await bild("ifc", { rand: 0 }); await h.zu(); });
  await s("Geld: 🧾 E-Rechnung einlesen, als Ausgabe buchen", async () => { await h.neu(); await h.geh("geld"); const [w] = await Promise.all([h.p.waitForEvent("filechooser"), h.klick("🧾 E-Rechnung einlesen")]); await w.setFiles(RECHNUNG); await h.pause(1500); await bild("e-rechnung", { um: "css=.dialog" }); await h.klick(/buchen/, 1200); });
  await s("Dieselbe E-Rechnung noch einmal: Die App erkennt es", async () => { const [w] = await Promise.all([h.p.waitForEvent("filechooser"), h.klick("🧾 E-Rechnung einlesen")]); await w.setFiles(RECHNUNG); await h.pause(1500); await h.da("schon gebucht"); await h.zu(); });
};
