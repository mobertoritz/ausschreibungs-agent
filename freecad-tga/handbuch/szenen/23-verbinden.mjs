// Kapitel Automatisch verbinden: Gegenstand, Raum, ganze Etage, eigene Leitung als Ziel, Festhalten. Braucht 01-beispiel (bsp-vor-verlegen).
import { bild, bis, fc, fensterVon, projekt, pruefe, seitenbild, warte } from "../helfer.mjs";

const wenn = async (was, zeit = 30) => { for (let i = 0; i < zeit * 5; i++) { if (await fc(`w = werkzeuge.aktiv; r = bool(w and w.name == "verbinden" and (${was}))`)) return true; await warte(200); } return false; };
const offen = `w.b.get("ringe") and not w.b.get("rechnet") and not w.b.get("belegt")`, vorschau = `w.b.get("wahl") and not w.b.get("rechnet")`;
export default async function () {
  await projekt("bsp-vor-verlegen");
  await fc(`geschoss("eg"); tafel._tafel.reiter.setCurrentIndex(0); zeig(4.4, 3.4, 11.6, 9.6)
def hier(t): return [e for e in elemente(t) if e["geschoss"] == s().geschoss]
def mitte(art):
    i = next(e["id"] for e in hier("gegenstand") if e["art"] == art); return next(((a + c) / 2, (b + d) / 2) for k, a, b, c, d in werkzeuge.aktiv.flaechen if k == i)`);
  const f = await fensterVon(await fc(`r = bruecke.automatisch_verbinden(s())`), [560, 860]);
  pruefe("Fenster offen, offene Anschlüsse haben Ringe", await wenn(offen));
  await fc(`x = mitte("wc"); m = maus(); m.hin(*x); m.klick(*x)`); pruefe("Klick auf das WC zeigt eine Vorschau", await wenn(vorschau)); await warte(2500);
  await bild("vb-vorschau", { ausschnitt: "zeichnung" });
  await fc(`maus().taste("Return")`); pruefe("Eingabe übernimmt", await wenn(offen) && await fc(`r = len(hier("leitung"))`) > 0);
  // Ganzer Raum, dann Rückgängig
  const vor = await fc(`r = len(hier("leitung"))`);
  await f.locator("[data-v-raum]", { hasText: "Küche" }).click(); pruefe("Raum für Raum: Küche", await wenn(vorschau)); await warte(2500); await seitenbild(f, "vb-fenster", { marken: ["[data-v=nehmen]", ".wahl button", "[data-v-medium]"] });
  await f.locator("[data-v=nehmen]").click(); pruefe("übernommen", await wenn(offen) && await fc(`r = len(hier("leitung"))`) > vor);
  await fc(`Gui.runCommand("Std_Undo")`); await warte(800); pruefe("Strg+Z nimmt den Raum in einem Schritt zurück", (await fc(`r = len(hier("leitung"))`)) === vor);
  // Leitung zuerst, dann festhalten
  await fc(`l = next(e for e in hier("leitung") if e["medium"] == "sw"); a, b = max(zip(l["punkte"], l["punkte"][1:]), key=lambda k: abs(k[0][0] - k[1][0]) + abs(k[0][1] - k[1][1])); w = werkzeuge.aktiv
q = next((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for t in (.5, .4, .6, .3, .7, .2, .8) if w.treffer((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) == l["id"]); maus().klick(*q)`);
  pruefe("Leitung gewählt, Festhalten angeboten", await wenn(`"fest" in w.leiste.knoepfe`));
  await fc(`x = mitte("waschtisch"); maus().klick(*x)`); pruefe("Waschtisch an die gewählte Leitung", await wenn(vorschau + ` and "Ziel" in w.leiste.text.text()`)); await fc(`maus().taste("Escape")`); await wenn(offen);
  await fc(`maus().klick(*q)`); await wenn(`"fest" in w.leiste.knoepfe`); await fc(`werkzeuge.aktiv.leiste.knoepfe["fest"].click()`); await warte(800);
  pruefe("Leitung ist festgehalten", await fc(`r = any(e.get("fest") for e in hier("leitung"))`));
  // Ganze Etage
  await wenn(offen); await f.locator("[data-v=etage]").click(); pruefe("ganze Etage: Vorschau", await wenn(vorschau, 60)); await fc(`zeig(-0.8, -0.8, 13.6, 10.3)`); await warte(1500); await bild("vb-etage", { ausschnitt: "zeichnung" });
  await f.locator("[data-v=nehmen]").click(); await bis(f, () => document.body.innerText.includes("ist alles verbunden")); pruefe("Danach ist alles verbunden", true);
  await f.close(); await fc(`werkzeuge.beenden()`);
}
