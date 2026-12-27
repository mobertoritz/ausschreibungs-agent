// Prüft den fertigen Umwandler an einer echten Revit-Datei: node pruefen.mjs bin/rvt-nach-ifc.exe [Ordner mit weiteren *.rvt]
// Die Testdatei gehört uns nicht. Sie wird aus dem Netz geholt, geprüft und nach dem Lauf gelöscht, nie ins Repo gelegt.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gebaeudeAusIfc } from "../../web-app/public/cad/einlesen/ifc-gebaeude.js";
import { revitAnpassen } from "../../web-app/public/cad/einlesen/revit-haus.js";

const QUELLE = "https://raw.githubusercontent.com/hemanth1986/rvt-holdout-models/b9499a43a9b7d20bdad6111babedc4affe47b095/2027/rvt-holdout-2027.rvt";
const SUMME = "7d1301e1a924996ad56ace01ec30246cb8e26d355a38b2f70db526a01321ccca";
const exe = resolve(process.argv[2] || "bin/rvt-nach-ifc"), ordner = mkdtempSync(join(tmpdir(), "Prüfung Umwandler-")); // Umlaut und Leerzeichen mit Absicht

function wandeln(ein) {
  const aus = join(ordner, "aus.ifc"), t = Date.now(), r = spawnSync(exe, [ein, aus], { encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.error) throw r.error;
  const zeilen = r.stdout.trim().split(/\r?\n/); assert.equal(zeilen.length, 1, "Genau eine Zeile Antwort: " + r.stdout.slice(0, 300));
  const a = JSON.parse(zeilen[0]); assert.equal(r.status, a.fehler ? 1 : 0); return { a, s: (Date.now() - t) / 1000, ifc: a.fehler ? "" : readFileSync(aus, "utf8") };
}
const haus = ({ a, ifc }) => revitAnpassen(gebaeudeAusIfc(ifc), a);
try {
  const r = await fetch(QUELLE); if (!r.ok) throw new Error("Testdatei nicht erreichbar: " + r.status);
  const b = Buffer.from(await r.arrayBuffer()); assert.equal(createHash("sha256").update(b).digest("hex"), SUMME, "Testdatei hat sich geändert");
  const datei = join(ordner, "Häuschen 2027.rvt"); writeFileSync(datei, b);
  const u = wandeln(datei), h = haus(u), z = (f) => h.geschosse.reduce((s, g) => s + f(g), 0);
  assert.equal(u.a.revit, 2027); assert.deepEqual([h.geschosse.length, z((g) => g.waende.length), z((g) => g.oeffnungen.filter((o) => o.art === "fenster").length), z((g) => g.oeffnungen.filter((o) => o.art === "tuer").length)], [2, 10, 12, 3], "Geschosse, Wände, Fenster, Türen");
  const f = h.geschosse.flatMap((g) => g.raeume.map((x) => x.flaeche)).sort((x, y) => x - y); for (const soll of [21.66, 44.06, 89.08]) assert.ok(f.some((x) => Math.abs(x - soll) < 0.05), `Raum mit ${soll} m² fehlt: ${f}`); // Werte aus Revit selbst
  console.log(`Echte Datei aus Revit 2027: in Ordnung, ${u.s.toFixed(1)} s, Räume ${f.join(" / ")} m²`);

  const kaputt = (name, inhalt, art) => { const p = join(ordner, name); writeFileSync(p, inhalt); assert.equal(wandeln(p).a.fehler, art, name); };
  kaputt("leer.rvt", "", "leer"); kaputt("text.rvt", "Das ist keine Revit-Datei. ".repeat(99), "kein-revit"); kaputt("halb.rvt", b.subarray(0, b.length / 2), "beschaedigt");
  assert.equal(wandeln(join(ordner, "gibt-es-nicht.rvt")).a.fehler, "lesen"); assert.equal(spawnSync(exe, []).status, 2);
  console.log("Leere, falsche, halbe und fehlende Datei: richtig gemeldet");

  if (process.argv[3]) for (const d of readdirSync(process.argv[3], { recursive: true }).filter((x) => /\.rvt$/i.test(x)).sort()) {
    const u = wandeln(join(process.argv[3], d)); if (u.a.fehler) { console.log(d, JSON.stringify(u.a)); continue; }
    try { const h = haus(u), z = (f) => h.geschosse.reduce((s, g) => s + f(g), 0), r = h.geschosse.flatMap((g) => g.raeume);
      console.log(`${d}: Revit ${u.a.revit}, ${u.s.toFixed(1)} s, ${h.geschosse.length} Geschosse, ${z((g) => g.waende.length)} Wände, ${u.a.glas} Glas, ${z((g) => g.oeffnungen.length)} Öffnungen, ${r.length} Räume (${r.filter((x) => !/^Raum \d+$/.test(x.name)).length} mit Namen, ${r.filter((x) => x.unsicher).length} unsicher)`); if (process.env.MEHR) console.log(h.hinweise.map((x) => `   ${x.stufe}: ${x.text}`).join("\n"), "\n" + u.a.hinweise.map((x) => "   > " + x.slice(0, 200)).join("\n"));
    } catch (e) { console.log(`${d}: ${e.message}`); }
  }
} finally { rmSync(ordner, { recursive: true, force: true }); }
