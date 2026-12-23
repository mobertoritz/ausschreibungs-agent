// Baut die FreeCAD-Erweiterung.
//   node bauen.mjs            → kern/kern.js (reicht zum Entwickeln und Testen)
//   node bauen.mjs --paket    → zusätzlich dist/TGA/ und dist/TGA.zip (so kommt es auf den PC)
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync, existsSync, readFileSync } from "node:fs";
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

if (process.argv.includes("--paket")) {
  const ziel = join(hier, "dist", "TGA");
  rmSync(join(hier, "dist"), { recursive: true, force: true }); mkdirSync(ziel, { recursive: true });
  const ohne = { recursive: true, filter: (q) => !/__pycache__|node_modules/.test(q) };
  for (const x of ["Init.py", "InitGui.py", "package.xml", "README.md", "tga", "kern", "seiten", "bilder", "cad-bausteine"]) if (existsSync(join(hier, x))) cpSync(join(hier, x), join(ziel, x), ohne);
  cpSync(join(web, "public/cad"), join(ziel, "web/public/cad"), ohne);
  cpSync(join(web, "public/style.css"), join(ziel, "web/public/style.css")); cpSync(join(web, "src/pdf.js"), join(ziel, "web/src/pdf.js"));
  mkdirSync(join(ziel, "web/src/heizlast"), { recursive: true });
  cpSync(join(web, "src/heizlast/heizflaechen.js"), join(ziel, "web/src/heizlast/heizflaechen.js"));
  // Windows bringt kein „zip“ mit, sein „tar“ kann aber ZIP schreiben
  const [befehl, werte] = process.platform === "win32" ? ["tar", ["-a", "-c", "-f", "TGA.zip", "TGA"]] : ["zip", ["-qr", "TGA.zip", "TGA"]];
  execFileSync(befehl, werte, { cwd: join(hier, "dist") });
  console.log("dist/TGA.zip fertig");
}
