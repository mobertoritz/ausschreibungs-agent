// „Ganzes Haus“ verlegt so, wie ein Monteur es bauen würde (Wunsch 12-26): wenig Treppenwege und Kreuzungen, Vor- und Rücklauf nebeneinander,
// Zirkulation neben dem Warmwasser, Kaltwasser mit Abstand, Heizkörper sauber angeschlossen. Mehrfamilienhaus: cad-ganzes-haus-gross.test.mjs
import test from "node:test";
import { GRUNDRISSE } from "./hilfe/grundrisse.mjs";
import { ganzesHaus, wieEinMonteur } from "./hilfe/verlege-maengel.mjs";

test("Beispielhaus", async () => wieEinMonteur(await ganzesHaus(GRUNDRISSE.beispiel()), { kreuzungen: 15 }));
test("Wohnung", async () => wieEinMonteur(await ganzesHaus(GRUNDRISSE.wohnung()), { kreuzungen: 11 }));
test("Einfamilienhaus mit zwei Geschossen", async () => wieEinMonteur(await ganzesHaus(GRUNDRISSE.haus()), { treppen: 1, kreuzungen: 9 }));
