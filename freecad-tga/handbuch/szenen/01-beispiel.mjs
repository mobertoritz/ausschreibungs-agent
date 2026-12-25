// Das durchgehende Beispiel (Kapitel 4): vom Grundriss bis zu Plan und Schema, mit den mitgelieferten Beispielplänen.
import { bild, bis, fc, fenster, pruefe, projekt, ruhig, seitenbild, sichern, text, warte } from "../helfer.mjs";

const HEIZLAST = { Wohnen: 950, Technik: 250, "Gäste": 600, Diele: 350, "Küche": 750, Schlafen: 820, Ankleide: 300, "Kind 1": 800, "Kind 2": 600, Flur: 250, Bad: 560 };

export default async function () {
  await projekt("leer");
  // Schritt 1: Erdgeschoss aus der DWG
  let f = await fenster("einlesen");
  await seitenbild(f, "bsp-einlesen-start", { wo: ".ge-start" });
  await f.locator("[data-bsp='beispiel-eg.dwg']").click(); await bis(f, () => document.body.innerText.includes("Erkannt"));
  pruefe("DWG: 6 Räume erkannt, Maßstab geprüft", /6 Räume/.test(await text(f)) && /geprüft/.test(await text(f)));
  await f.mouse.click(478, 517); await warte(400);
  pruefe("Raum Arbeiten angeklickt", await f.locator("[data-f=name]").inputValue() === "Arbeiten");
  await f.locator("[data-f=name]").fill("Technik"); await f.locator("[data-f=name]").press("Tab"); await warte(400);
  await seitenbild(f, "bsp-einlesen-eg", { marken: ["[data-f=name]", "[data-ziel]", "[data-rein]"] });
  await f.locator("[data-rein]").click(); await bis(f, () => document.body.innerText.includes("ist im Plan"));
  // Schritt 2: Obergeschoss aus der PDF
  await f.locator("[data-neu]").click(); await warte(500);
  await f.locator("[data-bsp='beispiel-og.pdf']").click(); await bis(f, () => document.body.innerText.includes("Erkannt"));
  pruefe("PDF: Maßstab 1:100 erkannt, neues Geschoss vorgeschlagen", /Maßstab 1:100/.test(await text(f)) && await f.locator("[data-ziel]").evaluate((e) => e.selectedOptions[0].text) === "neues Geschoss");
  await seitenbild(f, "bsp-einlesen-og", { marken: ["[data-ziel]", "[data-g=z]", "[data-rein]"] });
  await f.locator("[data-rein]").click(); await bis(f, () => document.body.innerText.includes("ist im Plan"));
  pruefe("Obergeschoss liegt passend über dem Erdgeschoss", (await text(f)).includes("Es liegt passend über"));
 await f.close();
  // Schritt 3: hinterlegten Plan ausblenden
  await fc(`tafel._tafel.reiter.setCurrentIndex(3); t = tafel._tafel.t_layer
z = next(i for i in range(t.rowCount()) if tafel._tafel._layer_id(i) == "plan"); t.item(z, 0).setCheckState(Qt.CheckState.Unchecked); ruhe(200); t.scrollToItem(t.item(z, 0)); r = t.item(z, 0).text()
geschoss("eg"); zeig(-0.8, -0.8, 13.6, 10.3)`);
  pruefe("hinterlegter Plan ausgeblendet", (await fc(`r = next(l["sichtbar"] for l in s().projekt["layer"] if l["id"] == "plan")`)) === false);
  await sichern("bsp-gebaeude");
  // Schritt 4: Gegenstände automatisch, dann Technik von Hand
  f = await fenster("routing");
  for (const g of ["eg", "og"]) {
    await fc(`geschoss("${g}")`); await warte(400);
    await f.locator("[data-tab=platzieren]").first().click(); await warte(300);
    if (g === "eg") await seitenbild(f, "bsp-setzen", { ausschnitt: [0, 0, 520, 500], marken: ["[data-setzen]"] });
    await f.locator("[data-setzen]").click(); await bis(f, () => /Gegenstände gesetzt/.test(document.body.innerText));
  }
  await f.close();
  await fc(`geschoss("eg"); tafel._tafel.reiter.setCurrentIndex(1)
for a, x, y in (("waermeerzeuger", 7.2, 1.6), ("speicher", 7.2, 0.75), ("hausanschluss", 4.85, 3.2), ("kanal", 12.6, 5)):
    li = tafel._tafel.findChildren(QtWidgets.QListWidget)[0]; i = next(li.item(k) for k in range(li.count()) if li.item(k).data(Qt.ItemDataRole.UserRole) == a); li.itemClicked.emit(i); ruhe(100)
    m = maus(); m.klick(x, y); m.rechts(6, -0.5)
werkzeuge.beenden(); Gui.Selection.clearSelection()`);
  const da = await fc(`r = [e["art"] for e in elemente("gegenstand")]`);
  pruefe("alle Gegenstände stehen", ["waermeerzeuger", "speicher", "hausanschluss", "kanal", "wanne", "spuele"].every((a) => da.includes(a)) && da.length === 21, da);
  await bild("bsp-gegenstaende", { ausschnitt: "arbeit", marken: ["lage_plan(6.6, 1.6)", "lage_plan(6.6, 0.75)", "lage_plan(5.3, 3.2)", "lage_plan(12.6, 5.5)"] });
  // Schritt 5: Schacht
  await fc(`tafel._tafel.reiter.setCurrentIndex(0); druecke("Schacht setzen …", tafel._tafel)`); await warte(500);
  await fc(`f = fenster(); f.findChild(QtWidgets.QSpinBox, "anzahl_hvl").setValue(1); f.findChild(QtWidgets.QSpinBox, "anzahl_hrl").setValue(1); ruhe(100)`);
  await bild("bsp-schacht-dialog", { marken: [`finde("anzahl_hvl")`, `finde("bis")`, `finde("groesse")`, `finde("Im Grundriss platzieren")`] });
  await fc(`druecke("Im Grundriss platzieren")`); await warte(300);
  await fc(`m = maus(); m.hin(7.0, 3.85); ruhe(100); m.klick(7.0, 3.85); m.rechts(6, -0.5); zeig(4.4, 0.2, 9.4, 4.6)`);
  pruefe("Schacht mit fünf Strängen in beiden Geschossen", (await fc(`r = [len(elemente("strang")), len([e for e in elemente("bereich") if e["art"] == "schacht"]), len(elemente("durchbruch"))]`)).join() === "10,2,2", await fc(`r = [len(elemente("strang")), len(elemente("bereich")), len(elemente("durchbruch"))]`));
  await bild("bsp-schacht", { ausschnitt: "zeichnung" });
  await sichern("bsp-schacht");
  // Schritt 6: Leitungen in 3D verlegen
  await fc(`zeig(-0.8, -0.8, 13.6, 10.3)`);
  f = await fenster("routing"); await f.locator("[data-tab=dreid]").first().click(); await warte(300); await f.locator("[data-ki]").first().uncheck();
  await f.locator("[data-d3-los]").click(); await bis(f, () => document.body.innerText.includes("Prüfung") && document.body.innerText.includes("angeschlossen"));
  const erg = await text(f); pruefe("alles angeschlossen, keine Zusammenstöße", !/Zusammenstoß,/.test(erg), erg); if (!erg.includes("Keine Zusammenstöße")) console.log("  !! Prüfung nennt einen Mangel: " + (erg.match(/(Lage|Gefälle|Durchbruch), .*/) || [])[0]);
  await seitenbild(f, "bsp-verlegen", { ganz: true, marken: ["input[value=haus]", "[data-d3-los]", "[data-ansicht=dreid]"] }); await f.close();
  await fc(`geschoss("eg"); zeig(-0.8, -0.8, 13.6, 10.3)`); await ruhig(true); await bild("bsp-leitungen-eg", { ausschnitt: "zeichnung" }); await ruhig(false);
  await fc(`Gui.runCommand("TGA_DreiD"); ruhe(500)`); await bild("bsp-3d", { ausschnitt: "zeichnung" }); await fc(`Gui.runCommand("TGA_Plan"); ruhe(200)`);
  await sichern("bsp-verlegt");
  // Schritt 7: Berechnen
  f = await fenster("berechnen"); await f.locator("[data-tab=heizung]").click(); await warte(300);
  const raeume = await fc(`r = [[e["id"], e["name"]] for e in elemente("raum")]`), sp = await fc(`r = next(e["id"] for e in elemente("gegenstand") if e["art"] == "speicher")`);
  const setze = async (sel, w) => { const e = f.locator(sel); await e.fill(String(w)); await e.press("Tab"); await warte(250); };
  await setze(`[data-wert^="${sp}|"]`, 10000);
  for (const [id, name] of raeume) { const feld = await f.locator(`[data-raum^="${id}|"]`).evaluateAll((l) => l.map((e) => [e.tagName, e.dataset.raum])); await setze(`[data-raum="${feld.find((x) => x[0] === "INPUT")[1]}"]`, HEIZLAST[name]); }
  await warte(400); pruefe("zu kleiner Heizkörper wird gemeldet", /Heizkörper \(Wohnen\) schafft/.test(await text(f)));
  await f.locator("[data-e=vorlauf]").scrollIntoViewIfNeeded(); await seitenbild(f, "bsp-berechnen-heizung", { marken: ["[data-tab=heizung]", "[data-e=vorlauf]", "[data-eintragen]"] });
  for (const g of ["abwasser", "trinkwasser", "heizung"]) { await f.locator(`[data-tab=${g}]`).click(); await warte(250); await f.locator("[data-eintragen]").click(); await bis(f, () => /Teilstrecken eingetragen/.test(document.body.innerText)); await warte(2800); }
  await f.close();
  pruefe("Dimensionen stehen an allen Leitungen", await fc(`r = all(e.get("abschnitte") for e in elemente("leitung"))`), await fc(`r = [[e["medium"], e.get("abschnitte")] for e in elemente("leitung") if not e.get("abschnitte")][:4]`));
  await sichern("bsp-berechnet");
}
