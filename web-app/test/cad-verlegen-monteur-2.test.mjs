// Fortsetzung von cad-verlegen-monteur.test.mjs, eigene Datei, damit beide gleichzeitig laufen
import test from "node:test";
import { readFileSync } from "node:fs";
import { GRUNDRISSE } from "./hilfe/grundrisse.mjs";
import { ganzesHaus, wieEinMonteur } from "./hilfe/verlege-maengel.mjs";

test("Bungalow", async () => wieEinMonteur(await ganzesHaus(GRUNDRISSE.bungalow()), { kreuzungen: 12 }));
test("Haus aus dem Handbuch", async () => wieEinMonteur(await ganzesHaus(JSON.parse(readFileSync(new URL("./hilfe/handbuch-haus.json", import.meta.url)))), { treppen: 1, kreuzungen: 20, kaltEng: 1.7 }));
