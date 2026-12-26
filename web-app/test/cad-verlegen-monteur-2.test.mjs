// Fortsetzung von cad-verlegen-monteur.test.mjs, eigene Datei, damit sie gleichzeitig laufen
import test from "node:test";
import { GRUNDRISSE } from "./hilfe/grundrisse.mjs";
import { einrichtungFrei, nichtsOffen, speicherUndDehnung } from "./hilfe/haus-pruefen.mjs";
import { ganzesHaus, wieEinMonteur } from "./hilfe/verlege-maengel.mjs";

const p = await ganzesHaus(GRUNDRISSE.bungalow()); // einmal rechnen, alle Prüfungen teilen es sich
test("Bungalow", () => wieEinMonteur(p, { treppen: 1, kreuzungen: 12, abwasser: 11, paar: 0.86 }));
test("Bungalow: nichts offen, kein Gegenstand zu nah an der Wand", () => { nichtsOffen(p); einrichtungFrei(p); });
test("Bungalow: Speicher und Gefäß gerechnet, Wärmedehnung geprüft", () => speicherUndDehnung(p, 1));
