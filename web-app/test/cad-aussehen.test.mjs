// Aussehen des TGA-CAD: jede Farbe und jedes Symbol muss es hell und dunkel geben, sonst fehlt in FreeCAD ein Bild.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const TGA = new URL("../../freecad-tga/", import.meta.url), CAD = new URL("../public/cad/", import.meta.url);
const lies = (n, o = TGA) => readFileSync(new URL(n, o), "utf8");
const svg = (o) => readdirSync(new URL(o, TGA)).filter((n) => n.endsWith(".svg")).sort();
const namen = (t) => new Set([...t.matchAll(/^\s*--([\w-]+):/gm)].map((m) => m[1]));
const [hell, dunkel] = lies("seiten/werte.css").split('[data-thema="dunkel"]');

test("Symbole gibt es hell und dunkel", () => {
  assert.ok(svg("bilder/").length > 30);
  assert.deepEqual(svg("bilder/dunkel/"), svg("bilder/"));
  assert.deepEqual(svg("bilder/dunkel/teile/"), svg("bilder/teile/"));
});

test("Benutzte Farben stehen in werte.css", () => {
  const da = namen(hell);
  for (const n of namen(dunkel)) assert.ok(da.has(n), `${n} fehlt in der hellen Fassung`);
  const fenster = lies("seiten/fenster.css"), eigene = namen(fenster.replaceAll("; ", ";\n").replaceAll("{ ", "{\n"));
  const dateien = readdirSync(CAD).filter((n) => /\.(js|css)$/.test(n)).map((n) => [n, lies(n, CAD)]);
  for (const [n, t] of [["fenster.css", fenster], ...dateien]) for (const [, w] of t.matchAll(/var\(--([\w-]+)\)/g)) assert.ok(da.has(w) || eigene.has(w) || t.includes(`--${w}:`), `${n}: --${w} gibt es nicht`);
  const python = readdirSync(new URL("tga/", TGA)).filter((n) => n.endsWith(".py")).map((n) => [n, lies("tga/" + n)]);
  for (const [n, t] of python) for (const [, w] of t.matchAll(/stil\.farbe\("([\w-]+)"\)/g)) assert.ok(da.has(w), `${n}: ${w} gibt es nicht`);
  for (const [, w] of lies("tga/stil.py").matchAll(/\$([a-z][a-z0-9-]*[a-z0-9])/g)) assert.ok(da.has(w) || w === "teile", `stil.py: ${w} gibt es nicht`);
});
