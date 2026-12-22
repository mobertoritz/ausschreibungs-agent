// Tests für den Heizlast-Rechenkern. Start: node --test web-app/test/
// Die Sollwerte sind von Hand nachgerechnet (Rechenweg steht im Kommentar).
import { test } from "node:test";
import assert from "node:assert/strict";
import { berechne, aussenmasse, uAequivBoden, pruefeErfassung } from "../src/heizlast/rechnen.js";
import { uPauschal, uNachDaemmung, baualterKlasse } from "../src/heizlast/parameter.js";

const nah = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

const einRaum = () => ({
  gebaeude: { theta_e: -12, theta_m_e: 9.5, n50: 4.5, e_z: 0.07, waermebruecke: "standard", lueftung_verfahren: "huelle" },
  raeume: [{
    id: "r1", name: "Wohnen", nutzung: "wohnen", flaeche: 20, hoehe: 2.5,
    bauteile: [
      { typ: "AW", bezeichnung: "AW Süd", u: 1.4, gegen: "aussen", laenge: 5, hoehe: 2.5,
        oeffnungen: [{ typ: "FE", bezeichnung: "Fenster", u: 2.7, breite: 1.2, hoehe: 1.3 }] },
      { typ: "FB", bezeichnung: "Kellerdecke", u: 1.0, gegen: "unbeheizt", b_u: 0.5, flaeche: 20 },
    ],
  }],
});

test("Ein Raum: Transmission, Lüftung, Summe von Hand nachgerechnet", () => {
  const e = berechne(einRaum());
  const r = e.raeume[0];
  // Wand netto 12,5 − 1,56 = 10,94 m² · (1,4 + 0,1) · 32 K = 525,12 W
  nah(r.posten[0].phi, 525.12);
  // Fenster 1,56 m² · (2,7 + 0,1) · 32 K = 139,776 W
  nah(r.posten[1].phi, 139.776);
  // Kellerdecke: θ_u = 20 − 0,5 · 32 = 4 °C → 20 m² · 1,1 · 16 K = 352 W
  nah(r.posten[2].phi, 352);
  nah(r.phi_T, 1016.896);
  // V = 50 m³, q_inf = 4,5 · 50 · 0,07 = 15,75; q_min = 0,5 · 50 = 25 → 0,34 · 25 · 32 = 272 W
  nah(r.q_inf, 15.75); nah(r.q_min, 25); nah(r.phi_V, 272);
  nah(r.phi_HL, 1288.896);
  // Gebäude: q_v = max(15,75; 0,25 · 50) = 15,75 → 0,34 · 15,75 · 32 = 171,36 W
  nah(e.gebaeude.phi_V, 171.36);
  nah(e.gebaeude.phi_HL, 1016.896 + 171.36);
  assert.equal(e.hinweise.filter((h) => h.stufe === "fehler").length, 0);
});

test("Bad mit 24 °C gibt Wärme an Flur (20 °C) ab, Flur bekommt negativen Posten", () => {
  const p = {
    gebaeude: { theta_e: -10, n50: 2, e_z: 0.07 },
    raeume: [
      { id: "b", name: "Bad", nutzung: "bad", flaeche: 6, hoehe: 2.5, bauteile: [
        { typ: "IW", u: 2.0, gegen: "beheizt", raum: "f", laenge: 2, hoehe: 2.5 }] },
      { id: "f", name: "Flur", nutzung: "flur", flaeche: 5, hoehe: 2.5, bauteile: [
        { typ: "IW", u: 2.0, gegen: "beheizt", raum: "b", laenge: 2, hoehe: 2.5 }] },
    ],
  };
  const e = berechne(p);
  nah(e.raeume[0].posten[0].phi, 5 * 2 * 4);   // 40 W, kein Wärmebrückenzuschlag innen
  nah(e.raeume[1].posten[0].phi, -40);
  nah(e.gebaeude.phi_T, 0);                    // innere Ströme zählen nicht fürs Gebäude
});

test("Erdreich: Faktoren f_g1 und Jahresmittel, U_äq nach EN ISO 13370", () => {
  // B' = 100 / (0,5 · 40) = 5 m; d_t = 0,3 + 2/1 = 2,3 → U_äq = 4/(5π + 2,3) · ln(5π/2,3 + 1)
  const uae = uAequivBoden({ u: 1.0, B: 5 });
  nah(uae, (4 / (5 * Math.PI + 2.3)) * Math.log((5 * Math.PI) / 2.3 + 1), 1e-9);
  const p = {
    gebaeude: { theta_e: -12, theta_m_e: 9.5, n50: 0, erdreich_verfahren: "jahresmittel", waermebruecke: "standard", bodenplatte: { flaeche: 100, umfang: 40 } },
    raeume: [{ id: "r", name: "Keller", nutzung: "wohnen", flaeche: 10, hoehe: 2.5, bauteile: [
      { typ: "FB", u: 1.0, gegen: "erdreich", flaeche: 10 }] }],
  };
  const e = berechne(p);
  // Φ = 10 · (U_äq + 0,1) · 1,45 · 1,0 · (20 − 9,5)
  nah(e.raeume[0].posten[0].phi, 10 * (uae + 0.1) * 1.45 * 10.5);
});

test("Fehlende Angaben werden gemeldet statt still falsch zu rechnen", () => {
  const p = einRaum();
  delete p.gebaeude.theta_e;
  p.raeume[0].bauteile[0].oeffnungen[0].u = "";
  const e = berechne(p);
  const t = e.hinweise.map((h) => h.text).join(" | ");
  assert.match(t, /Außentemperatur/);
  assert.match(t, /U-Wert fehlt/);
});

test("Pauschale U-Werte nach Baualter und Nachdämmung", () => {
  assert.equal(baualterKlasse(1965), 3);
  assert.equal(uPauschal("aw_hochlochziegel", 1965), 1.4);
  assert.equal(uPauschal("fe_kunststoff", 1998), 1.9);
  assert.equal(uPauschal("dach_holz", 1910), 2.6);
  // 1/(1/1,4 + 0,12/0,035) = 0,2414
  nah(uNachDaemmung(1.4, [{ d: 0.12, lambda: 0.035 }]), 1 / (1 / 1.4 + 0.12 / 0.035), 1e-9);
});

test("Prüfung erkennt Flächenabweichung zwischen Plan und Maßen", () => {
  const h = pruefeErfassung({ raeume: [{ name: "Kind", flaeche: 12, flaeche_plan: 12, laenge: 4, breite: 3.5, bauteile: [] }] });
  assert.ok(h.some((x) => /Abweichung/.test(x.text)));
});

test("Lüftung raumweise: V_inf = 2·V·n50·e·ε, Gebäude mit Gleichzeitigkeit 0,5", () => {
  const p = einRaum();
  p.gebaeude = { theta_e: -12, n50: 4, e: 0.03, epsilon: 1, waermebruecke: "standard" };
  const e = berechne(p);
  const r = e.raeume[0];
  // V = 50 m³: q_inf = 2 · 50 · 4 · 0,03 · 1 = 12; q_min = 25 → Φ_V = 0,34 · 25 · 32 = 272 W
  nah(r.q_inf, 12); nah(r.phi_V, 272);
  // Gebäude: max(0,5 · 0,34·12·32 ; 0,5 · 272) = 136 W
  nah(e.gebaeude.phi_V, 136);
});

test("Nachbarwohnung: fest, gleich (ΔT = 0) und Jahresmittel", () => {
  const mk = (modus) => ({
    gebaeude: { theta_e: -12, theta_m_e: 8, nachbar_modus: modus, n50: 0 },
    raeume: [{ id: "a", name: "Wohnen", nutzung: "wohnen", flaeche: 10, hoehe: 2.5, n_min: 0,
      bauteile: [{ typ: "IW", u: 1.0, gegen: "nachbar_wohnung", flaeche: 10 }] }],
  });
  nah(berechne(mk("fest")).raeume[0].phi_T, 10 * 1 * 5);      // 15 °C
  nah(berechne(mk("gleich")).raeume[0].phi_T, 0);
  nah(berechne(mk("jahresmittel")).raeume[0].phi_T, 10 * 6);  // (20 + 8)/2 = 14 °C
  // Gebäudeheizlast ohne Ströme zur Nachbarwohnung
  nah(berechne(mk("fest")).gebaeude.phi_T, 0);
});

test("Erdreich vereinfacht mit Temperaturfaktor b", () => {
  const p = {
    gebaeude: { theta_e: -12, erdreich_verfahren: "b_faktor", delta_u_wb: 0, n50: 0 },
    raeume: [{ id: "k", name: "Keller", nutzung: "wohnen", flaeche: 10, hoehe: 2.1, n_min: 0, bauteile: [
      { typ: "FB", u: 1.8, gegen: "erdreich", flaeche: 10 },
      { typ: "KW", u: 2.0, gegen: "erdreich", laenge: 4, hoehe: 2.1 }] }],
  };
  const r = berechne(p).raeume[0];
  // θ_a = 20 − 0,3·32 = 10,4 → ganzzahlig 10 °C ; Wand: 20 − 0,45·32 = 5,6 → 6 °C
  nah(r.posten[0].phi, 10 * 1.8 * 10);
  nah(r.posten[1].phi, 8.4 * 2.0 * 14);
});

test("Aufheizleistung wird getrennt ausgewiesen, nicht in der Norm-Heizlast", () => {
  const p = einRaum();
  p.gebaeude.aufheiz_w_m2 = 10;
  const e = berechne(p);
  nah(e.raeume[0].phi_HL, 1288.896);
  nah(e.raeume[0].phi_RH, 200);
  nah(e.raeume[0].phi_auslegung, 1488.896);
  nah(e.gebaeude.phi_auslegung, e.gebaeude.phi_HL + 200);
});

test("Erfahrungsformel für U_äq rechnet mit eingelesenen Koeffizienten", async () => {
  const { uAequivEmpirisch } = await import("../src/heizlast/rechnen.js");
  // Testkoeffizienten (keine Normwerte): C1 = 1, C2 = −0,5, C3 = 0 → U_äq = B'^−0,5
  nah(uAequivEmpirisch({ c1: [1, 0, 0, 0], c2: [0, 0, 0, -0.5], c3: 0 }, { u: 1, B: 4 }), 0.5, 1e-9);
  nah(uAequivEmpirisch({ art: "wand", c1: [1, 0], c2: [0, 0, 0] }, { u: 2, z: 1 }), 2, 1e-9);
});

test("Fenster ohne Maß wird gemeldet statt still mit 0 W gerechnet", () => {
  const p = einRaum();
  p.raeume[0].bauteile[0].oeffnungen[0].hoehe = null;
  const h = berechne(p).hinweise.find((x) => /Breite oder Höhe fehlt/.test(x.text));
  assert.equal(h.stufe, "fehler");
  assert.equal(h.rid, "r1");
});

test("Fehlende Raumhöhe wird gemeldet, eine Höhe fürs ganze Haus genügt", () => {
  const p = einRaum();
  delete p.raeume[0].hoehe;
  assert.ok(berechne(p).hinweise.some((h) => h.fehlt === "raumhoehe" && h.stufe === "warnung"));
  p.gebaeude.raumhoehe = 2.6;
  const e = berechne(p);
  assert.ok(!e.hinweise.some((h) => h.fehlt === "raumhoehe"));
  nah(e.raeume[0].volumen, 52);
});

test("Fehlende U-Werte und Außentemperatur tragen eine Kennung für „Kurz ergänzen“", () => {
  const p = einRaum();
  delete p.gebaeude.theta_e;
  p.gebaeude.katalog = { AW: { bezeichnung: "Außenwand", u: null } };
  Object.assign(p.raeume[0].bauteile[0], { u: null, katalog: "AW" });
  const h = berechne(p).hinweise;
  assert.ok(h.some((x) => x.fehlt === "theta_e"));
  assert.ok(h.some((x) => x.fehlt === "u" && x.katalog === "AW"));
});

test("Wand zu einem Raum, der inzwischen unbeheizt ist, wird als Fehler gemeldet", () => {
  const p = einRaum();
  p.raeume.push({ id: "r2", name: "Abstellraum", nutzung: "nebenraum", flaeche: 5, hoehe: 2.5, beheizt: false, bauteile: [] });
  p.raeume[0].bauteile.push({ typ: "IW", bezeichnung: "Wand zu Abstellraum", u: 2, gegen: "beheizt", raum: "r2", laenge: 3 });
  assert.ok(berechne(p).hinweise.some((h) => h.stufe === "fehler" && /Abstellraum/.test(h.text)));
});

test("Prüfung: gegenüberliegende Außenwände, zu lange Wand, geprüfter Raum", () => {
  const w = (orientierung, laenge, mehr = {}) => ({ typ: "AW", bezeichnung: "Außenwand " + orientierung, gegen: "aussen", orientierung, laenge, ...mehr });
  const p = { gebaeude: {}, raeume: [
    { id: "a", name: "A", geschoss: "EG", flaeche: 20, laenge: 5, breite: 4, hoehe: 2.5, bauteile: [w("N", 5), w("S", 5), w("W", 4), w("O", 4)] },
    { id: "b", name: "B", geschoss: "EG", flaeche: 20, laenge: 5, breite: 4, hoehe: 2.5, bauteile: [w("N", 5), w("S", 5, { unsicher: "geschätzt" })] },
  ] };
  const texte = () => pruefeErfassung(p).map((h) => h.text).join("\n");
  assert.doesNotMatch(texte(), /Fehlt dort eine Außenwand/);
  assert.match(texte(), /unsicher erkannt/);
  p.raeume[1].geprueft = true;
  assert.doesNotMatch(texte(), /unsicher erkannt/);
  p.raeume[1].bauteile.pop();
  assert.match(texte(), /Norden zusammen 10 m, nach Süden nur 5 m/);
  p.raeume[0].bauteile[2].laenge = 9;
  assert.match(texte(), /Außenwand W: 9 m lang/);
});

test("Außenmaße: Eckraum von Hand nachgerechnet, Innenmaße bleiben Standard", () => {
  const w = (orientierung, laenge) => ({ typ: "AW", u: 1, gegen: "aussen", orientierung, laenge });
  const p = { gebaeude: { theta_e: -12, dicke_aussen: 0.4, dicke_innen: 0.2, dicke_decke: 0.3 }, raeume: [
    { id: "a", name: "Eckraum", nutzung: "wohnen", flaeche: 20, laenge: 5, breite: 4, hoehe: 2.5,
      bauteile: [w("S", 5), w("O", 4), { typ: "FB", u: 1, gegen: "aussen", flaeche_wie_raum: true }] }] };
  const innen = berechne(p);
  assert.equal(innen.gebaeude.wandmasse, "innen");
  assert.deepEqual(innen.raeume[0].posten.map((x) => x.A), [12.5, 10, 20]);
  p.gebaeude.wandmasse = "aussen";
  const e = berechne(p);
  // Süd: 5 + 0,4 (Ecke) + 0,1 (halbe Innenwand) = 5,5 m · 2,8 m = 15,4 m²; Ost: 4,5 · 2,8 = 12,6 m²; Boden: 5,5 · 4,5 = 24,75 m²
  nah(e.raeume[0].posten[0].A, 15.4);
  nah(e.raeume[0].posten[1].A, 12.6);
  nah(e.raeume[0].posten[2].A, 24.75);
  assert.equal(e.raeume[0].volumen, 50); // Lüftung weiter mit Innenmaßen
  assert.equal(e.raeume[0].phi_V, innen.raeume[0].phi_V);
  assert.ok(!e.hinweise.some((h) => /Dicke fehlt/.test(h.text)));
});

test("Außenmaße: Lage im Haus, fehlende Himmelsrichtung, fehlende Dicken, feste Höhe", () => {
  const d = { aussen: 0.4, innen: 0.2 };
  const r = (...o) => ({ laenge: 5, breite: 4, bauteile: o.map((x) => ({ typ: "AW", orientierung: x, laenge: ["N", "S"].includes(x) ? 5 : 4 })) });
  const boden = (x) => aussenmasse(x, d).flaeche(20);
  nah(boden(r()), 5.2 * 4.2); // innen liegend
  nah(boden(r("S")), 5.2 * 4.5); // eine Außenwand
  nah(boden(r("N", "S")), 5.2 * 4.8); // durchgehender Raum
  nah(boden(r("N", "S", "O")), 5.5 * 4.8); // Giebel
  nah(boden(r("N", "O", "S", "W")), 5.8 * 4.8); // freistehend
  const ohne = r("S", "O"); ohne.bauteile.forEach((b) => { b.orientierung = "unbekannt"; });
  nah(aussenmasse(ohne, d).laenge(ohne.bauteile[0], 5), 5.5);
  nah(boden(ohne), 5.5 * 4.5);
  const p = einRaum();
  p.gebaeude.wandmasse = "aussen";
  delete p.raeume[0].bauteile[0].hoehe;
  p.gebaeude.wandhoehe = 2.8;
  const e = berechne(p);
  assert.ok(e.hinweise.some((h) => /Dicke fehlt.*36,5 cm/.test(h.text)));
  assert.equal(e.raeume[0].posten[0].geo.l, 2.8); // eingetragene Geschosshöhe gilt, Decke kommt nicht noch einmal dazu
});
