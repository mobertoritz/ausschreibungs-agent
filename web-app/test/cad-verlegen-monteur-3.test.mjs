// Fortsetzung von cad-verlegen-monteur.test.mjs, eigene Datei, damit sie gleichzeitig laufen
import test from "node:test";
import { readFileSync } from "node:fs";
import { ganzesHaus, wieEinMonteur } from "./hilfe/verlege-maengel.mjs";

test("Haus aus dem Handbuch", async () => wieEinMonteur(await ganzesHaus(JSON.parse(readFileSync(new URL("./hilfe/handbuch-haus.json", import.meta.url)))), { treppen: { eg: 3, sonst: 1 }, kreuzungen: 18, abwasser: 8, kaltEng: 1 }));
