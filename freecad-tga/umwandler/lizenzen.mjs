// Schreibt bin/LIZENZEN.txt: alle Lizenztexte der Bausteine, die im Umwandler stecken. Aufruf: node lizenzen.mjs [Zielsystem]
// Bricht ab, wenn ein Baustein eine Lizenz hat, die hier nicht vorgesehen ist (z. B. GPL).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const hier = dirname(fileURLToPath(import.meta.url)), system = process.argv[2] || "x86_64-pc-windows-gnu";
const ERLAUBT = new Set(["MIT", "MIT-0", "Apache-2.0", "Apache-2.0 WITH LLVM-exception", "BSD-2-Clause", "BSD-3-Clause", "ISC", "Zlib", "Unlicense", "CC0-1.0", "0BSD", "BSL-1.0", "Unicode-3.0", "Unicode-DFS-2016", "IJG", "MPL-2.0", "MPL-2.0+"]);
// „A OR B“: eine erlaubte genügt. „A AND B“: alle müssen erlaubt sein.
const passt = (l) => { const t = l.replace(/[()]/g, " ").replace(/\//g, " OR "); return t.split(/\s+AND\s+/).every((u) => u.split(/\s+OR\s+/).some((x) => ERLAUBT.has(x.trim()))); };

const m = JSON.parse(execFileSync("cargo", ["metadata", "--format-version", "1", "--locked", "--filter-platform", system], { cwd: hier, maxBuffer: 1 << 28, encoding: "utf8" }));
const nach = new Map(m.packages.map((p) => [p.id, p])), knoten = new Map(m.resolve.nodes.map((n) => [n.id, n]));
// Nur was wirklich in das Programm kommt: ohne Bau- und Testhilfen
const drin = new Set(), offen = [m.resolve.root];
while (offen.length) { const id = offen.pop(); if (drin.has(id)) continue; drin.add(id); for (const d of knoten.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) offen.push(d.pkg); }
drin.delete(m.resolve.root);
const pakete = [...drin].map((id) => nach.get(id)).sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));

const falsch = pakete.filter((p) => !p.license || !passt(p.license));
if (falsch.length) { console.error("Lizenz nicht vorgesehen:\n" + falsch.map((p) => `  ${p.name} ${p.version}: ${p.license}`).join("\n")); process.exit(1); }

const texte = new Map(), ohne = [], notizen = [], strich = "=".repeat(78);
for (const p of pakete) {
  const ordner = dirname(p.manifest_path), wer = `${p.name} ${p.version}`;
  let l = readdirSync(ordner).filter((d) => /^(licen[sc]e|copying|unlicense|copyright)/i.test(d) && !/\.(rs|html)$/i.test(d));
  let wo = ordner;
  if (!l.length && p.source?.startsWith("git+")) { wo = join(ordner, "../.."); l = readdirSync(wo).filter((d) => /^licen[sc]e/i.test(d)); }
  let n = 0;
  for (const d of l) { let t; try { t = readFileSync(join(wo, d), "utf8").replace(/\r/g, "").trim(); } catch { continue; } n++; const k = t.replace(/\s+/g, " "); if (!texte.has(k)) texte.set(k, { t, wer: new Set() }); texte.get(k).wer.add(wer); }
  if (!n) ohne.push(p);
  if (p.name === "bimcraft-core") notizen.push(["BIMCraft", readFileSync(join(ordner, "../../NOTICE"), "utf8")]);
  else if (p.name !== "bimcraft-rvt" && existsSync(join(ordner, "NOTICE"))) notizen.push([wer, readFileSync(join(ordner, "NOTICE"), "utf8")]);
}
const quelle = (p) => p.source?.startsWith("git+") ? p.source.slice(4).replace(/\?rev=/, " Stand ").replace(/#.*/, "") : `https://crates.io/crates/${p.name}/${p.version}`;
const aus = `Revit-Umwandler für das TGA-CAD (rvt-nach-ifc)

Das Programm liest Revit-Dateien mit BIMCraft (https://github.com/ipedrax/bimcraft), unverändert eingebunden.
Es enthält keinen Code von Autodesk. „Autodesk“ und „Revit“ sind Marken der Autodesk, Inc.; es besteht keine Verbindung zu Autodesk.

Darin stecken ${pakete.length} freie Bausteine. Ihre Lizenztexte stehen darunter.
Dazu kommt die Standardbibliothek von Rust (MIT OR Apache-2.0, https://www.rust-lang.org).
Bausteine unter der MPL-2.0 sind unverändert; ihr Quelltext liegt unter der genannten Adresse.

${pakete.map((p) => `${p.name} ${p.version}  |  ${p.license}  |  ${quelle(p)}`).join("\n")}

${strich}\nHinweise der Bausteine (NOTICE)\n${strich}

${notizen.map(([w, t]) => `--- ${w} ---\n\n${t.replace(/\r/g, "").trim()}`).join("\n\n")}

${strich}\nLizenztexte\n${strich}

${[...texte.values()].map((x) => `--- gilt für: ${[...x.wer].join(", ")} ---\n\n${x.t}`).join("\n\n")}

${strich}\nOhne eigene Lizenzdatei im Paket (Text der genannten Lizenz siehe oben)\n${strich}

${ohne.map((p) => `${p.name} ${p.version}: ${p.license}${p.authors.length ? `, ${p.authors.map((a) => a.replace(/\s*<.*>/, "")).join(", ")}` : ""}`).join("\n")}
`;
mkdirSync(join(hier, "bin"), { recursive: true }); writeFileSync(join(hier, "bin/LIZENZEN.txt"), aus.replace(/\n/g, "\r\n"));
console.log(`bin/LIZENZEN.txt: ${pakete.length} Bausteine, ${texte.size} Lizenztexte, ${ohne.length} ohne eigene Datei`);
const fehlt = [...new Set(ohne.map((p) => p.license))]; if (fehlt.length) console.log("  ohne Datei: " + fehlt.join(" | "));
