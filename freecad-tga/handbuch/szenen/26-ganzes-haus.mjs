// Kapitel Ganzes Haus zeichnen lassen: Fragen, Ablauf, Prüfliste, ab hier neu, zurücknehmen. Braucht 01-beispiel (bsp-gebaeude).
import { bild, bis, fc, fenster, projekt, pruefe, seitenbild, sichern, text, warte } from "../helfer.mjs";

const fertig = () => document.body.innerText.includes("Der Vorschlag ist fertig") && document.body.innerText.includes("Angenommen (");
const zahl = (typ) => fc(`r = len(elemente("${typ}"))`);
export default async function () {
  // Ohne Gebäude sagt das Fenster, was fehlt
  await projekt("leer"); let f = await fenster("ganzes_haus");
  pruefe("ohne Gebäude: Hinweis und Knöpfe zum Laden", (await text(f)).includes("Grundriss einlesen") && !(await text(f)).includes("Ganzes Haus zeichnen")); await f.close();
  await projekt("bsp-gebaeude"); f = await fenster("ganzes_haus");
  pruefe("Fragen mit Vorgaben", (await text(f)).includes("Wie wird geheizt") && await f.locator("#los").isVisible());
  pruefe("Technikraum ist vorgeschlagen", (await f.locator("[data-f=technikraum]").evaluate((e) => e.selectedOptions[0].text)).startsWith("Technik"));
  await seitenbild(f, "gh-fragen", { marken: ["[data-f=heizung]", "[data-f=erzeuger]", "[data-f=technikraum]", "[data-f=watt]", "#los"], ausschnitt: [0, 0, 640, 470] });
  // Abbrechen und weiter
  await f.locator("#los").click(); await bis(f, () => (document.querySelector("li.an .nr") || {}).textContent === "5", 120); await f.locator("#stopp").click(); await bis(f, () => document.body.innerText.includes("Abgebrochen"));
  pruefe("Abbrechen lässt fertige Schritte stehen", (await text(f)).includes("Weiter mit „Trinkwasser“") && await zahl("leitung") > 0);
  await f.locator("#weiter").click(); await bis(f, fertig, 240);
  const t = await text(f);
  pruefe("Vorschlag fertig, nichts fehlt", !t.includes("Fehlt oder stimmt nicht"));
  await seitenbild(f, "gh-schritte", { marken: ["#dreid", "#weg", "[data-ab=technik]"], ausschnitt: [0, 0, 640, 700] });
  await f.locator("details[data-s=angenommen]").first().scrollIntoViewIfNeeded(); await f.evaluate(() => { const h = [...document.querySelectorAll("h3")].find((e) => e.textContent === "Prüfliste"); document.scrollingElement.scrollTop += h.getBoundingClientRect().top - 60; }); await warte(300);
  const schacht = f.locator("[data-i]", { hasText: "Schacht 1" }).first(); await fc(`Gui.Selection.clearSelection()`); await schacht.click(); await warte(900);
  pruefe("Klick in der Prüfliste zeigt die Stelle", await fc(`r = len(Gui.Selection.getSelection())`) > 0);
  await seitenbild(f, "gh-pruefliste", { marken: ["[data-s=unsicher] summary", "[data-s=angenommen] summary"] });
  await fc(`Gui.Selection.clearSelection(); geschoss("eg"); zeig(-0.8, -0.8, 13.6, 10.3)`); await bild("gh-ergebnis", { ausschnitt: "zeichnung" });
  await f.locator("#dreid").click(); await warte(1200); await bild("gh-3d", { ausschnitt: "zeichnung" }); await fc(`befehl("TGA_Plan")`);
  // Von Hand ändern, ab dem passenden Schritt neu
  const neuAb = async (schritt) => { await f.locator(`[data-ab=${schritt}]`).click(); await bis(f, () => document.body.innerText.includes("Abbrechen")); await bis(f, fertig, 240); const t = await text(f); return !t.includes("Fehlt oder stimmt nicht") || /passt nicht unter den Estrich|es fehlen [\d,]+ cm|stoßen zusammen/.test(t); }; // eine enge Stelle darf bleiben, die löst 28
  await fc(`def _schieben(q, ids, dx, dy):
    neu, _ = kern.aendern(q, "bearbeiten", "verschieben", ids, dx, dy); q.clear(); q.update(neu)
schieben = lambda ids, dx, dy: (s().aendern("Schieben", lambda q: _schieben(q, ids, dx, dy)), ruhe(700)) and None
ort = lambda i: next(e.get("p") or e["umriss"][0] for e in elemente() if e["id"] == i)`);
  const id = await fc(`r = next(e["id"] for e in elemente("gegenstand") if e.get("art") == "heizkoerper" and e["geschoss"] == "eg")`);
  await fc(`schieben(["${id}"], 0.2, 0)`); const neu = await fc(`r = ort("${id}")`);
  pruefe("ab Heizung neu: verschobener Heizkörper bleibt und ist angeschlossen", await neuAb("heizung") && JSON.stringify(await fc(`r = ort("${id}")`)) === JSON.stringify(neu));
  const raum = await fc(`e = next(e for e in elemente("raum") if e["name"] == "Ankleide"); s().aendern("Name", lambda p: next(x for x in p["elemente"] if x["id"] == e["id"]).update(name="Schlafen")) and None; ruhe(600); r = e["id"]`), vor = await zahl("gegenstand");
  pruefe("Raum umbenannt, ab Gegenstände neu: Hinweis ist weg", await neuAb("gegenstaende") && !(await text(f)).includes("Leer geblieben"), `${raum} ${vor} ${await zahl("gegenstand")}`);
  const schacht2 = await fc(`r = [e["id"] for e in elemente("bereich") if e.get("art") == "schacht"]`), alt = await fc(`r = sorted(e["p"][0] for e in elemente("strang"))`);
  await fc(`schieben(${JSON.stringify(schacht2)}, -0.3, 0)`);
  pruefe("Schacht verschoben, ab Steigstränge neu: Stränge ziehen mit", await neuAb("straenge") && (await fc(`r = sorted(e["p"][0] for e in elemente("strang"))`)).every((x, n) => Math.abs(x - alt[n] + 0.3) < 0.06), JSON.stringify([alt, await fc(`r = sorted(e["p"][0] for e in elemente("strang"))`)]));
  pruefe("keine offenen Anschlüsse", !/bleibt offen|ohne Leitung|nicht angeschlossen/.test(await text(f))); await sichern("gh-verschoben"); // weiter in 28-enge-stellen
  // Andere Angaben
  await f.locator("details[data-s=angaben] summary").click(); await f.locator("[data-f=heizung][value=fbh]").check(); await warte(300);
  pruefe("Andere Angabe bietet neues Zeichnen an", await f.locator("#neu").isVisible());
  await f.locator("[data-f=heizung][value=heizkoerper]").check();
  await f.locator("#weg").click(); await bis(f, () => /entfernt/.test(document.body.innerText));
  pruefe("Alles zurücknehmen lässt nur Eigenes stehen", await zahl("leitung") === 0 && await fc(`r = [e["id"] for e in elemente("gegenstand")]`).then((l) => l.includes(id) && l.length === 1));
  await f.close();
}
