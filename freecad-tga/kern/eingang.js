// =====================================================================
//  Eingang für Python: macht die JavaScript-Kerne aus web-app/public/cad in FreeCAD nutzbar.
//  Wird von bauen.mjs zu kern.js gebündelt (Qt kann nur ältere Schreibweisen) und in kern.py geladen.
//  Alles geht als JSON-Text hinein und heraus, damit Python und JavaScript nichts voneinander wissen müssen.
// =====================================================================
import * as modell from "../../web-app/public/cad/modell.js";
import * as katalog from "../../web-app/public/cad/katalog.js";
import * as szene from "../../web-app/public/cad/szene.js";
import * as reihenfolge from "../../web-app/public/cad/reihenfolge.js";
import * as bearbeiten from "../../web-app/public/cad/bearbeiten.js";
import * as ziehen from "../../web-app/public/cad/ziehen.js";
import * as ausgabe from "../../web-app/public/cad/ausgabe.js";
import * as massstab from "../../web-app/public/cad/massstab.js";
import * as stile from "../../web-app/public/cad/stile.js";
import * as material from "../../web-app/public/cad/material.js";
import * as rohre from "../../web-app/public/cad/rohre.js";
import * as boegen from "../../web-app/public/cad/abwasser-boegen.js";
import * as beispiel from "../../web-app/public/cad/beispiel.js";
import * as hoehen from "../../web-app/public/cad/hoehen.js";
import * as hilfen from "../../web-app/public/cad/hilfen.js";
import * as faerbung from "../../web-app/public/cad/faerbung.js";
import * as schacht from "../../web-app/public/cad/schacht.js";
import * as durchbrueche from "../../web-app/public/cad/durchbrueche.js";
import * as schnitt from "../../web-app/public/cad/schnitt.js";
import * as einbau from "../../web-app/public/cad/einbau.js";
import * as ifc from "../../web-app/public/cad/ifc-tga.js";
import * as routing from "../../web-app/public/cad/routing.js";
import * as platzieren from "../../web-app/public/cad/platzieren.js";
import * as gedaechtnis from "../../web-app/public/cad/gedaechtnis.js";
import * as bauteile from "../../web-app/public/cad/bauteile.js";
import * as eigenschaften from "../../web-app/public/cad/eigenschaften.js";
import * as chat from "../../web-app/public/cad/chat.js";
import * as heizflaechen from "../../web-app/src/heizlast/heizflaechen.js";
import { ERWEITERUNGEN } from "../../web-app/public/cad/erweiterungen.js";

chat.heizflaechenKern(heizflaechen); // Leistung der Heizkörper, für den Tausch gegen Fußbodenheizung und zurück
const MODULE = { bauteile, eigenschaften, modell, katalog, szene, bearbeiten, reihenfolge, ausgabe, material, rohre, beispiel, hoehen, hilfen, faerbung, durchbrueche, schacht, schnitt, ifc, massstab, stile, einbau, routing, platzieren, gedaechtnis, chat, ziehen };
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
// Senkrechte Stücke für die 3D-Ansicht: Leitungsende und Anschluss (oder Hauptleitung) liegen im Grundriss
// übereinander, aber auf verschiedener Höhe. { Leitung-Id: [[x, y, z0, z1]] }, z über ±0
export const senkrechte = (projekt) => mitFehler(() => {
  const p = JSON.parse(projekt), aus = {}, T = modell.TOLERANZ * 1.5, fertig = boegen.gebaut(p).wege; // bei gebauten Abwasserleitungen gehören die Stücke schon zur Leitung
  for (const g of p.geschosse) {
    const hier = p.elemente.filter((e) => e.geschoss === g.id), an = hier.flatMap((e) => (e.typ === "gegenstand" ? modell.anschluesse(e, p.massstab) : [])), rohre = hier.filter((e) => e.typ === "leitung");
    for (const e of rohre) if (!fertig.has(e.id)) for (const q of [e.punkte[0], e.punkte[e.punkte.length - 1]]) {
      const z = modell.punktZ(e, q), ziele = an.filter((a) => modell.passt(a.medium, e.medium) && modell.abstand(a.p, q) <= T).map((a) => a.p[2] || 0);
      for (const r of rohre) if (r !== e && modell.passt(r.medium, e.medium)) for (let i = 1; i < r.punkte.length; i++) {
        const l = modell.lot(r.punkte[i - 1], r.punkte[i], q); if (l.d > T) continue;
        ziele.push(modell.punktZ(r, r.punkte[i - 1]) + (modell.punktZ(r, r.punkte[i]) - modell.punktZ(r, r.punkte[i - 1])) * l.t); break;
      }
      for (const ziel of ziele) if (Math.abs(ziel - z) > 0.002) (aus[e.id] || (aus[e.id] = [])).push([q[0], q[1], modell.rund(g.z + Math.min(z, ziel)), modell.rund(g.z + Math.max(z, ziel))]);
    }
  }
  return aus;
});
