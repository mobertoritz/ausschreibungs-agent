// =====================================================================
//  Eingang für Python: macht die JavaScript-Kerne aus web-app/public/cad in FreeCAD nutzbar.
//  Wird von bauen.mjs zu kern.js gebündelt (Qt kann nur ältere Schreibweisen) und in kern.py geladen.
//  Alles geht als JSON-Text hinein und heraus, damit Python und JavaScript nichts voneinander wissen müssen.
// =====================================================================
import * as modell from "../../web-app/public/cad/modell.js";
import * as katalog from "../../web-app/public/cad/katalog.js";
import * as szene from "../../web-app/public/cad/szene.js";
import * as bearbeiten from "../../web-app/public/cad/bearbeiten.js";
import * as ausgabe from "../../web-app/public/cad/ausgabe.js";
import * as beispiel from "../../web-app/public/cad/beispiel.js";
import { ERWEITERUNGEN } from "../../web-app/public/cad/erweiterungen.js";

const MODULE = { modell, katalog, szene, bearbeiten, ausgabe, beispiel };
const text = (x) => JSON.stringify(x === undefined ? null : x, (k, v) => (ArrayBuffer.isView(v) ? { bytes: Array.from(v) } : v)); // PDF kommt als Bytes
const mitFehler = (fn) => { try { return text({ ok: fn() }); } catch (e) { return text({ fehler: String((e && e.message) || e), stapel: String((e && e.stack) || "") }); } };

// Fester Wert (KATALOG, MEDIEN, …) oder Ergebnis einer Funktion: ruf("modell", "neuesElement", "[…]")
export const ruf = (modul, name, argumente) => mitFehler(() => {
  const x = MODULE[modul] && MODULE[modul][name];
  if (x === undefined) throw new Error(`${modul}.${name} gibt es nicht.`);
  return typeof x === "function" ? x(...JSON.parse(argumente || "[]")) : x;
});
// Funktion, die das Projekt ändert: liefert { projekt, ergebnis }
export const aendern = (projekt, modul, name, argumente) => mitFehler(() => {
  const p = JSON.parse(projekt), ergebnis = MODULE[modul][name](p, ...JSON.parse(argumente || "[]"));
  return { projekt: p, ergebnis };
});
export const pruefen = (projekt) => mitFehler(() => modell.pruefen(JSON.parse(projekt)));
export const erweiterungen = () => text({ ok: ERWEITERUNGEN });

// Planbild aller Elemente: { Element-Id: [Teile] } (Teile siehe szene.js)
export const plan = (projekt) => mitFehler(() => {
  const p = JSON.parse(projekt), aus = {};
  for (const g of p.geschosse) for (const t of szene.szene(p, g.id, { alleLayer: true })) (aus[t.e] || (aus[t.e] = [])).push(t);
  return aus;
});
// Fangpunkte eines Geschosses: Anschlüsse von Gegenständen und Strängen
export const anschluesse = (projekt, gid) => mitFehler(() => {
  const p = JSON.parse(projekt);
  return p.elemente.filter((e) => e.geschoss === gid).flatMap((e) => modell.anschluesse(e, p.massstab).map((a) => ({ ...a, el: e.id })));
});
