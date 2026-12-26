// Kapitel Die KI nutzen: Scan ablesen, Leitungen mit KI verlegen. Kostet nichts: Die Antworten in szenen/ki/ sind echte, einmal aufgezeichnete
// Antworten der KI (Dezember 2026) zu genau diesen Beispielen. Sie werden hier wieder abgespielt.
import { readFileSync } from "node:fs";
import { beispielProjekt } from "../../../web-app/public/cad/beispiel-routing.js";
import { bild, bis, fc, fenster, projekt, pruefe, seitenbild, text, warte } from "../helfer.mjs";

const antwort = (n) => JSON.parse(readFileSync(new URL(`./ki/${n}.json`, import.meta.url)));
const json = (r, d) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(d) });
export default async function () {
  // Scan ablesen
  await projekt("leer"); let f = await fenster("einlesen");
  // Aufgezeichnet wurde für das ganze Blatt, das Fenster schickt nur den Grundriss: Orte auf den geschickten Teil umrechnen
  await f.evaluate(() => { const alt = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function (...a) { if (a.length === 9 && this.canvas.width > 900) window.teil = { x: a[1], y: a[2], b: a[3], h: a[4], B: a[0].width, H: a[0].height, zb: a[7], zh: a[8] }; return alt.apply(this, a); }; });
  let gefragt = 0;
  await f.route(/\/cad-ki$/, (r) => json(r, { bereit: true }));
  await f.route(/\/cad-ki\/lesen$/, async (r) => {
    gefragt++; const a = antwort("ablesen"), t = await f.evaluate(() => window.teil), X = (x) => Math.round(((x / 2296) * t.B - t.x) * (t.zb / t.b)), Y = (y) => Math.round(((y / 1624) * t.H - t.y) * (t.zh / t.h));
    for (const l of [a.raeume, a.oeffnungen, a.masse]) for (const e of l) for (const k of Object.keys(e)) if (/^x\d?$/.test(k)) e[k] = X(e[k]); else if (/^y\d?$/.test(k)) e[k] = Y(e[k]);
    await json(r, a);
  });
  await f.locator("[data-bsp*=scan]").click(); await bis(f, () => document.body.innerText.includes("KI-Hilfe")); await warte(1500); if (await f.locator("[data-kineu]").count()) await f.locator("[data-kineu]").click(); await f.locator("[data-ki]").waitFor({ state: "attached", timeout: 9000 }) ;
  pruefe("Scan ohne KI: Maßstab unbekannt", /Maßstab ist nicht zu erkennen/.test(await text(f)));
  await f.locator("[data-ki]").scrollIntoViewIfNeeded(); await seitenbild(f, "ki-lesen-vorher", { marken: ["^[data-w=ausschnitt]", "[data-ki]"] });
  await f.locator("[data-ki]").click(); await bis(f, () => /Claude hat \d+ Räume/.test(document.body.innerText));
  const t = await text(f);
  pruefe("6 Räume, 10 Fenster und 8 Türen, Maßstab aus gelesenen Maßen", gefragt === 1 && /6 Räume, 11 Wände, 10 Fenster, 8 Türen/.test(t) && /Maßstab aus \d+ von der KI/.test(t));
  await seitenbild(f, "ki-lesen", { marken: ["section:has([data-ki])"] }); await f.close();
  // Leitungen verlegen
  await fc(`aufraeumen()
for n in list(App.listDocuments()): App.closeDocument(n)
ruhe(200); start.neues_projekt(json.loads(${JSON.stringify(JSON.stringify(beispielProjekt()))})); ruhe(700); s(); geschoss("eg"); Gui.runCommand("TGA_Plan"); ruhe(300)`);
  f = await fenster("routing"); await f.route(/\/cad\/routing-ki$/, (r) => json(r, antwort("verlegen")));
  await f.locator("[data-tab=verlegen]").first().click(); await f.locator("[data-ki]").first().check(); await f.locator("[data-mehrere]").check(); await warte(300);
  await seitenbild(f, "ki-verlegen", { marken: ["[data-gewerk=abwasser]", "[data-ki]", "[data-hinweis]", "[data-los]"], ausschnitt: [0, 0, 560, 720] });
  const los = f.locator("[data-los]").click();
  for (let i = 0; i < 12; i++) { // jedes Gewerk: den ersten Vorschlag nehmen
    await bis(f, () => /Vorschlag \d+ von/.test(document.body.innerText) || /Ergebnis/.test(document.body.innerText)); const s = await text(f); if (/Ergebnis/.test(s)) break;
    await f.locator("[data-nehmen]").click(); await warte(700);
  }
  await los; const e = await text(f);
  // Die aufgezeichnete Antwort gehört zu einem früheren Stand der Wege, das Programm verlegt inzwischen besser und lehnt sie ab
  pruefe("schlechterer Weg der KI wird abgelehnt, Hinweise und Kosten stehen da", /Der Vorschlag der KI war schlechter/.test(e) && /Hinweis der KI: .*Badewanne/.test(e) && /Kosten der Anfrage: etwa 5,5 US-Cent/.test(e), e.slice(0, 2500));
  await f.getByText("Kosten der Anfrage").scrollIntoViewIfNeeded(); await warte(300); await seitenbild(f, "ki-ergebnis"); await f.close();
  // KI drüberschauen lassen: hier mit ausgedachter Antwort, nur um den Knopf zu prüfen. Deshalb kein Bild davon im Handbuch
  f = await fenster("routing"); await f.route(/\/cad\/routing-ki$/, (r) => json(r, { antwort: { befunde: [{ text: "Nur ein Testhinweis.", teile: ["G1"] }] }, kosten: 0 }));
  await f.locator("[data-tab=dreid]").first().click(); await warte(400); pruefe("ohne Zugang kein Knopf für die KI-Prüfung", await f.locator("[data-d3-blick]").count() === 0);
  await f.evaluate(() => { cad.verbunden = true; }); await f.locator("[data-d3-pruefen]").click(); await bis(f, () => document.body.innerText.includes("Noch einmal prüfen")); const zahlVor = await fc(`r = len(s().projekt["elemente"])`);
  await f.locator("[data-d3-blick]").click(); await bis(f, () => document.body.innerText.includes("Nur ein Testhinweis"));
  pruefe("KI-Prüfung zeigt Hinweise und ändert nichts", /Hinweise der KI, bitte selbst prüfen/.test(await text(f)) && await fc(`r = len(s().projekt["elemente"])`) === zahlVor); await f.close();
  // Freie Sätze im Chat: der Weg nach außen wird durch die aufgezeichneten Antworten ersetzt, danach wieder zurückgestellt
  await fc(`from tga import verbindung as _v; import tga.chat as _ch; _alt = (_v.holen, _v.verbunden); _ki = {x["satz"]: x for x in json.loads(${JSON.stringify(JSON.stringify(antwort("chat")))})}; _fragen = []
def _holen(pfad, *a):
    if pfad != "/cad/chat-ki": return _alt[0](pfad, *a)
    t = a[1]["text"]; _fragen.append(t); return next(x for q, x in _ki.items() if t.endswith(q))
_v.holen = _holen; _v.verbunden = lambda: True
(_ch._fenster and _ch._fenster.isVisible()) or befehl("TGA_Chat")`); await warte(900); await fc(`c = _ch._fenster`);
  const sag = async (s) => { await fc(`c.feld.setText(${JSON.stringify(s)}); QtCore.QTimer.singleShot(0, c.senden)`); await warte(700); for (let i = 0; i < 100 && await fc(`r = bool(c.auftrag or c.ki_lauf)`); i++) await warte(200); await warte(500); return fc(`r = " ".join(x.text() for x in c.findChildren(QtWidgets.QLabel) if x.isVisible())`); };
  try {
    const a = await sag("Was für ein Rohr nimmt man eigentlich beim WC?"); pruefe("Frage geht an die KI, die Antwort steht im Chat", /DN 100/.test(a) && await fc(`r = len(_fragen)`) === 1, a);
    await bild("ki-chat", { wo: "c" });
    pruefe("Projektname und Bauherr gehen nicht mit", await fc(`r = not any(w and w in _fragen[0] for w in (s().projekt.get("name"), s().projekt.get("bauherr")))`));
  } finally { await fc(`_v.holen, _v.verbunden = _alt; c.hide()`); }
}
