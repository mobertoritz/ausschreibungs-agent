// „Ganzes Haus“ verlegt so, wie ein Monteur es bauen würde (Wunsch 12-26): wenig Treppenwege und Kreuzungen, Vor- und Rücklauf nebeneinander,
// Zirkulation neben dem Warmwasser, Kaltwasser mit Abstand, Heizkörper sauber angeschlossen. Mehrfamilienhaus: cad-ganzes-haus-gross.test.mjs, Beispielhaus: cad-ganzes-haus.test.mjs
import test from "node:test";
import { GRUNDRISSE } from "./hilfe/grundrisse.mjs";
import { ganzesHaus, wieEinMonteur } from "./hilfe/verlege-maengel.mjs";

test("Wohnung", async () => wieEinMonteur(await ganzesHaus(GRUNDRISSE.wohnung()), { treppen: 1, kreuzungen: 11, abwasser: 4, kaltEng: 0.5 }));
test("Einfache Wohnung", async () => wieEinMonteur(await ganzesHaus(GRUNDRISSE.beispiel()), { kreuzungen: 15, abwasser: 10, kaltEng: 0.5 }));
