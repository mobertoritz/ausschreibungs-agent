// Baut die FreeCAD-Erweiterung.
//   node bauen.mjs            → kern/kern.js (reicht zum Entwickeln und Testen)
//   node bauen.mjs --paket    → zusätzlich dist/TGA/ und dist/TGA.zip (so kommt es auf den PC)
//   node bauen.mjs --buero    → dist/TGA-CAD-Buero.zip für andere Büros: ohne Auftragsmanager, mit KI-Zugang, Anleitung und Einrichter
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const hier = dirname(fileURLToPath(import.meta.url)), web = join(hier, "..", "web-app");
await build({ entryPoints: [join(hier, "kern/eingang.js")], outfile: join(hier, "kern/kern.js"), bundle: true, format: "iife", globalName: "TGA", target: "es2016", charset: "utf8", banner: { js: readFileSync(join(hier, "kern/nachruesten.js"), "utf8") }, logLevel: "warning" });
// DWG- und PDF-Leser (fremde Bausteine mit ihren Lizenzen) kommen aus web-app, sobald es sie dort gibt
if (existsSync(join(web, "cad-bausteine.mjs"))) {
  if (!existsSync(join(web, "node_modules"))) execFileSync("npm", ["ci", "--silent"], { cwd: web, stdio: "inherit", shell: process.platform === "win32" });
  execFileSync(process.execPath, ["cad-bausteine.mjs", join(hier, "cad-bausteine")], { cwd: web, stdio: "inherit" });
}

const buero = process.argv.includes("--buero");
if (buero || process.argv.includes("--paket")) {
  const dist = join(hier, "dist"), ordner = buero ? "TGA-CAD" : "TGA", ziel = join(dist, ...(buero ? [ordner, "TGA"] : [ordner])), name = buero ? "TGA-CAD-Buero.zip" : "TGA.zip";
  rmSync(join(dist, ordner), { recursive: true, force: true }); rmSync(join(dist, name), { force: true }); mkdirSync(ziel, { recursive: true });
  const ohne = { recursive: true, filter: (q) => !/__pycache__|node_modules/.test(q) };
  for (const x of ["Init.py", "InitGui.py", "package.xml", ...(buero ? [] : ["README.md"]), "tga", "kern", "seiten", "bilder", "cad-bausteine"]) if (existsSync(join(hier, x))) cpSync(join(hier, x), join(ziel, x), ohne);
  cpSync(join(web, "public/cad"), join(ziel, "web/public/cad"), ohne);
  mkdirSync(join(ziel, "web/public/ifc"), { recursive: true }); cpSync(join(web, "public/ifc/ifc-lesen.js"), join(ziel, "web/public/ifc/ifc-lesen.js"));
  mkdirSync(join(ziel, "web/src"), { recursive: true }); cpSync(join(web, "src/pdf.js"), join(ziel, "web/src/pdf.js"));
  mkdirSync(join(ziel, "web/src/heizlast"), { recursive: true });
  cpSync(join(web, "src/heizlast/heizflaechen.js"), join(ziel, "web/src/heizlast/heizflaechen.js"));
  // Umwandler für Revit-Dateien samt Lizenztexten (Bau: umwandler/README.md). Ohne ihn sagt das Fenster, dass er fehlt.
  const uw = join(hier, "umwandler/bin"), exe = "rvt-nach-ifc.exe", texte = "LIZENZEN.txt";
  if (!existsSync(join(uw, exe))) console.warn("Achtung: umwandler/bin/rvt-nach-ifc.exe fehlt, das Paket kann keine Revit-Dateien laden.");
  else if (!existsSync(join(uw, texte))) throw new Error("umwandler/bin/LIZENZEN.txt fehlt (node umwandler/lizenzen.mjs). Ohne die Lizenztexte darf der Umwandler nicht mit.");
  else for (const x of [exe, texte]) cpSync(join(uw, x), join(ziel, "umwandler/bin", x));
  if (buero) { // Windows braucht in beiden Dateien Zeilenenden mit CR
    writeFileSync(join(ziel, "buero.txt"), "Fassung für Büros: KI über den Knopf „KI-Zugang“.\n");
    const crlf = (q) => readFileSync(q, "utf8").replace(/\r?\n/g, "\r\n");
    writeFileSync(join(dist, ordner, "TGA einrichten.cmd"), crlf(join(hier, "paket/TGA einrichten.cmd")));
    writeFileSync(join(dist, ordner, "LIESMICH.txt"), "\ufeff" + crlf(join(hier, "paket/LIESMICH.txt")));
  }
  // Windows bringt kein „zip“ mit, sein „tar“ kann aber ZIP schreiben
  const [befehl, werte] = process.platform === "win32" ? ["tar", ["-a", "-c", "-f", name, ordner]] : ["zip", ["-qr", name, ordner]];
  execFileSync(befehl, werte, { cwd: dist });
  console.log(`dist/${name} fertig`);
}
