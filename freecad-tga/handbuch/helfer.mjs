// Werkzeugkasten der Szenen: bedient FreeCAD und die Fenster und macht die Bilder.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HIER = dirname(fileURLToPath(import.meta.url)), ORT = "/tmp/tga-handbuch", warte = (ms) => new Promise((r) => setTimeout(r, ms));
const require = createRequire(import.meta.url);
let browser, geprueft = 0;

/** Python in FreeCAD ausführen, liefert die Variable r */
export async function fc(code, zeit = 60) {
  rmSync(`${ORT}/antwort.json`, { force: true });
  writeFileSync(`${ORT}/auftrag.neu`, code); renameSync(`${ORT}/auftrag.neu`, `${ORT}/auftrag.py`);
  for (let i = 0; i < zeit * 40; i++) {
    if (existsSync(`${ORT}/antwort.json`)) {
      const a = JSON.parse(readFileSync(`${ORT}/antwort.json`, "utf8"));
      if (a.fehler) throw new Error(`FreeCAD: ${a.fehler}\n--- Auftrag ---\n${code}`);
      return a.r;
    }
    await warte(25);
  }
  throw new Error("FreeCAD antwortet nicht:\n" + code);
}
export function pruefe(was, ok, mehr = "") {
  if (!ok) throw new Error(`Anleitung stimmt nicht: ${was} ${typeof mehr === "string" ? mehr : JSON.stringify(mehr)}`);
  geprueft++; console.log("  ok  " + was);
}
/** Fenster der Erweiterung im Browser öffnen, in der Größe, die es am PC hat */
export async function fenster(id, groesse) {
  if (!browser) browser = await require("playwright").chromium.launch();
  const [url, g] = await fc(`r = [bruecke.server().adresse(${JSON.stringify(id)}), next(e.get("groesse") or [560, 860] for e in kern.erweiterungen() if e["id"] == ${JSON.stringify(id)})]`);
  return fensterVon(url, groesse || g, id);
}
/** Fenster zu einer Adresse, die FreeCAD selbst geöffnet hätte */
export async function fensterVon(url, groesse, id = "") {
  if (!browser) browser = await require("playwright").chromium.launch();
  const seite = await browser.newPage({ viewport: { width: groesse[0], height: groesse[1] }, deviceScaleFactor: 2 });
  seite.on("pageerror", (e) => console.log("  Fehler im Fenster " + id + ": " + e.message));
  await seite.goto(url); await warte(900);
  return seite;
}
/** Punkt im Fenster „Grundriss einlesen“ anklicken: Meter ab der unteren linken Hausecke (Beispiel-Erdgeschoss 11,24 × 9,49 m) */
export async function imPlan(seite, x, y, B = 11.24, H = 9.49) {
  const c = await seite.locator(".ge-bild canvas").boundingBox(), z = Math.min(c.width / (B * 1.24), (c.height - 70) / (H + B * 0.12));
  const px = c.x + c.width / 2 + (x - B / 2) * z, py = c.y + c.height / 2 + 25 - (y - H / 2) * z;
  await seite.mouse.move(px, py); await seite.mouse.click(px, py); await warte(300);
}
/** Warten, bis eine Bedingung im Fenster stimmt (z. B. eine Berechnung fertig ist) */
export async function bis(seite, was, zeit = 60) { await seite.waitForFunction(was, null, { timeout: zeit * 1000, polling: 150 }); await warte(350); }
export const text = (seite) => seite.evaluate(() => document.body.innerText);
/** Nummern auf ein Bild setzen: marken = [[x, y], …] in Bildpunkten des Bildes, ausschnitt = [x, y, b, h] */
function ablegen(name, { marken = [], ausschnitt, faktor = 1 } = {}) {
  execFileSync("python3", [join(HIER, "marken.py"), `${ORT}/${name}.png`, join(HIER, "bilder", `${name}.webp`), JSON.stringify({ marken, ausschnitt, faktor })], { stdio: "inherit" });
}
/** Bild aus FreeCAD. wo = Python-Ausdruck für das Bedienteil, marken = Python-Ausdrücke, die [x, y] oder ein Bedienteil liefern */
export async function bild(name, { wo = "None", marken = [], ausschnitt, faktor = 1 } = {}) {
  const m = await fc(`_wo = ${wo}
def _m(q):
    if isinstance(q, (list, tuple)): return list(q[:2])
    x, y, b, h = lage(q, _wo or fenster()); return [x - 6, y + h / 2]
r = [_m(q) for q in [${marken.join(", ")}]]
bild(${JSON.stringify(name)}, _wo)`);
  if (typeof ausschnitt === "string") ausschnitt = await fc(`r = ausschnitt("${ausschnitt}")`); // „zeichnung“ oder „arbeit“ (mit Tafel)
  ablegen(name, { marken: m, ausschnitt, faktor }); console.log("  Bild " + name);
}
/** Bild aus einem Fenster. wo = Auswahl (CSS) oder nichts, marken = Auswahlen (CSS) */
export async function seitenbild(seite, name, { wo, marken = [], ganz = false, ausschnitt } = {}) {
  const KOPF = 48; const ziel = wo ? seite.locator(wo).first() : null, LUFT = 14, null0 = ziel ? await ziel.boundingBox() : { x: 0, y: 0 };
  const ur = ziel ? { x: Math.max(0, null0.x - LUFT), y: Math.max(KOPF, null0.y - LUFT) } : null0, m = []; for (const s0 of marken) { // „^“ davor: Nummer unter das Teil statt links daneben (für Knopfleisten)
    const unten = s0[0] === "^", s = unten ? s0.slice(1) : s0, b = await seite.locator(s).first().boundingBox(); if (!b) throw new Error("nicht zu sehen: " + s);
    m.push(unten ? [(b.x - ur.x + b.width / 2) * 2, (b.y - ur.y + b.height + 11) * 2] : [(b.x - ur.x - 9) * 2, (b.y - ur.y + Math.min(b.height / 2, 16)) * 2]);
  }
  if (await seite.evaluate(() => { const m = document.querySelector("#meldung.an"); if (m) m.classList.remove("an"); return !!m; })) await warte(400); // kurze Meldung unten ausblenden
  const v = seite.viewportSize(), k = null0, x = Math.max(0, k.x - LUFT), y = Math.max(KOPF, k.y - LUFT);
  await seite.screenshot({ path: `${ORT}/${name}.png`, ...(ziel ? { clip: { x, y, width: Math.min(v.width, k.x + k.width + LUFT) - x, height: Math.min(v.height, k.y + k.height + LUFT) - y } } : { fullPage: ganz }) });
  ablegen(name, { marken: m, faktor: 2, ausschnitt: ausschnitt && ausschnitt.map((x) => x * 2) }); console.log("  Bild " + name);
}
/** Seite einer ausgegebenen PDF-Datei als Bild. teil = Ausschnitt [links, oben, rechts, unten] in Anteilen der Seite */
export function pdfbild(datei, name, seite = 0, breite = 1700, teil = [0, 0, 1, 1]) {
  execFileSync("python3", ["-c", "import sys, pymupdf as fitz; d = fitz.open(sys.argv[1]); s = d[int(sys.argv[3])]; r = s.rect; a = [float(x) for x in sys.argv[5:]]; c = fitz.Rect(r.width * a[0], r.height * a[1], r.width * a[2], r.height * a[3]); z = float(sys.argv[4]) / c.width; s.get_pixmap(matrix=fitz.Matrix(z, z), clip=c).save(sys.argv[2])", `${ORT}/ausgabe/${datei}`, `${ORT}/${name}.png`, String(seite), String(breite), ...teil.map(String)]);
  ablegen(name); console.log("  Bild " + name);
}
/** Knopf drücken, der eine Datei speichert. Liefert Name und Größe der neuen Dateien */
export async function speichert(tun, zeit = 40) {
  rmSync(ORT + "/ausgabe", { recursive: true, force: true }); mkdirSync(ORT + "/ausgabe"); await tun();
  for (let i = 0; i < zeit * 5; i++) { await warte(200); const l = readdirSync(ORT + "/ausgabe"); if (l.length) { await warte(500); return readdirSync(ORT + "/ausgabe").map((n) => [n, statSync(`${ORT}/ausgabe/${n}`).size]); } }
  throw new Error("Es wurde keine Datei gespeichert");
}
export { warte };
/** Neues Dokument aus Vorlage: "beispiel" (Beispielhaus), "leer" oder ein gespeicherter Zwischenstand */
export async function projekt(was = "beispiel") {
  await fc(`aufraeumen(); wuerfel(False)
for n in list(App.listDocuments()): App.closeDocument(n)
ruhe(200)
${was === "beispiel" ? 'start.neues_projekt(kern.ruf("beispiel", "beispielProjekt"))' : was === "leer" ? "start.neues_projekt(None)" : `App.openDocument("${ORT}/${was}.FCStd")`}
ruhe(700); s(); Gui.Selection.clearSelection(); Gui.runCommand("TGA_Plan"); ruhe(300)`);
}
/** Beschriftungen und Durchbrüche für ein ruhigeres Bild ausblenden, danach wieder zeigen */
export const ruhig = (an) => fc(`s().aendern("Bild", lambda p: [l.update(sichtbar=${an ? "False" : "True"}) for l in p["layer"] if l["id"] in ("text", "durchbruch")]) and None; ruhe(500)`);
export const sichern = (name) => fc(`s().doc.saveCopy("${ORT}/${name}.FCStd")`);
export const stand = () => geprueft;
export const ende = () => browser && browser.close();
