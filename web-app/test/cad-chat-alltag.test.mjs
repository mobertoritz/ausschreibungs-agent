// TGA-CAD: Chat mit alltäglichen Sätzen, so wie man sie spricht. Und: In welchem Raum steht ein Gegenstand?
import test from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { abstand, pruefen, raumVon } from "../public/cad/modell.js";
import { rechnen, verstehen } from "../public/cad/chat.js";
import { raumbuch } from "../public/cad/hilfen.js";
import { projektIfc } from "../public/cad/ifc-tga.js";
import { imRaum } from "../public/cad/verbinden.js";
import { stoesstAn } from "../public/cad/chat-platz.js";

const klon = (x) => JSON.parse(JSON.stringify(x)), C = (mehr) => ({ geschoss: "eg", auswahl: [], vorlieben: [], tag: "2026-12-27", ...mehr });
const ein = (p, art, gid) => p.elemente.find((e) => e.typ === "gegenstand" && e.art === art && (!gid || e.geschoss === gid)), raum = (p, e) => (raumVon(p, e) || {}).name || null;
function sag(p, t, ctx = C()) {
  const v = verstehen(t, p, ctx); assert.ok(v, "nicht verstanden: " + t); if (!v.befehle) return v;
  const r = rechnen(p, v.befehle, ctx); if (r.projekt) assert.deepEqual(pruefen(klon(r.projekt)).probleme, [], t);
  return { ...r, befehle: v.befehle, text: (r.zeilen || []).map((z) => z.text).join(" ") };
}

test("„Waschbecken in der Küche“ ist die Spüle", () => {
  const p = beispielProjekt(), vor = ein(p, "spuele").p, nah = (q, x, t) => assert.ok(Math.abs(q[0] - x) < 1e-6 && q[1] === vor[1], t);
  let r = sag(p, "versetze das Waschbecken in der Küche nach rechts"); assert.match(r.frage, /wie viel/); assert.ok(r.optionen.includes("ganz bis an die Wand"));
  r = sag(p, "20 cm", C({ offen: r.offen })); assert.match(r.text, /Küchenspüle 20 cm nach rechts/); assert.match(r.text, /Ein Waschbecken gibt es .* nicht, ich nehme: Küchenspüle/); nah(ein(r.projekt, "spuele").p, vor[0] + 0.2);
  for (const t of ["Ja, kannst du mal bitte das Waschbecken da in der Küche 20 cm nach rechts schieben", "das Waschbecken in der Küche soll 20 cm nach rechts", "Waschbecken Küche nach rechts 20", "ich hätte gerne das Spülbecken 20 Zentimeter weiter rechts", "die Spüle muss weiter nach rechts, so 20 Zentimeter", "rück die Spüle 20 cm nach rechts", "setz das Becken in der Küche 20 cm nach rechts"]) nah(ein(sag(p, t).projekt, "spuele").p, vor[0] + 0.2, t);
});

test("Nicht gefunden: sagen, was da ist, und das Naheliegende anbieten", () => {
  const p = beispielProjekt(); let r = sag(p, "schieb das Klo in der Küche 10 cm nach rechts"); assert.match(r.frage, /Ein WC finde ich in „Küche“ nicht. Dort steht: Küchenspüle und Heizkörper/); assert.deepEqual(r.optionen, ["Bad"]);
  r = sag(p, "Bad", C({ offen: r.offen })); assert.match(r.text, /WC 10 cm nach rechts/);
  r = sag(p, "dreh das Bidet in der Küche"); assert.deepEqual(r.optionen, ["Küchenspüle", "Heizkörper"]); r = sag(p, "Heizkörper", C({ offen: r.offen })); assert.match(r.text, /Heizkörper um 90° /);
  assert.match(sag(p, "schieb die Badewanne 10 cm nach links").text, /Im Obergeschoss schon/, "steht in einem anderen Geschoss");
  assert.match(sag(p, "Wie viele WCs gibt es in der Küche?").text, /Keine in „Küche“/, "beim Zählen wird nichts anderes genommen");
});

test("Wohin: ganz an die Wand, unter das Fenster, neben etwas, in die Ecke, in einen anderen Raum", () => {
  const p = beispielProjekt(), gut = (q, art, t) => { const e = ein(q, art); assert.deepEqual(stoesstAn(q, e).map((x) => x.art), [], t + ": steht frei"); assert.ok(raumVon(q, e), t + ": im Raum"); return e; };
  for (const [t, art, wort, wo] of [["schieb die Spüle ganz nach links", "spuele", /bis an die Wand/, "Küche"], ["schieb das Waschbecken in der Küche unter das Fenster", "spuele", /unter das Fenster/, "Küche"], ["stell die Waschmaschine neben den Speicher", "waschmaschine", /neben Warmwasserspeicher/, "Technik"], ["schieb das WC in die Ecke", "wc", /in die Ecke/, "Bad"],
    ["stell das WC im Bad an die gegenüberliegende Wand", "wc", /gegenüber/, "Bad"], ["setz das Waschbecken im Bad neben das WC", "waschtisch", /neben WC/, "Bad"], ["mach die Spüle in die Mitte der Wand", "spuele", /Mitte/, "Küche"], ["versetze die Waschmaschine in die Küche", "waschmaschine", /nach „Küche“/, "Küche"], ["bring die Waschmaschine ins Bad", "waschmaschine", /nach „Bad“/, "Bad"]]) {
    const r = sag(p, t); assert.match(r.text, wort, t); assert.equal(raum(r.projekt, gut(r.projekt, art, t)), wo, t);
  }
  const n = sag(p, "setz das Waschbecken im Bad neben das WC").projekt; assert.ok(abstand(ein(n, "waschtisch").p, ein(n, "wc").p) < 1.1);
  const weit = sag(p, "schieb die Spüle in der Küche 5 Meter nach rechts"); assert.match(weit.text, /Weiter geht es nicht, dort ist die Wand/); assert.equal(raum(weit.projekt, ein(weit.projekt, "spuele")), "Küche");
  const hk = sag(p, "schieb die Heizung im Wohnzimmer 20 cm nach links"); assert.equal(hk.befehle[0].wahl.art, "heizkoerper", "gemeint ist der Heizkörper"); assert.deepEqual(sag(p, "schieb die Heizungsleitung in der Küche 5 cm nach links").befehle[0].wahl.medien, ["hvl", "hrl"]);
});

test("Fragen: wo steht was, was steht im Raum, wie groß ist er", () => {
  const p = beispielProjekt(); for (const [t, wort] of [["Wo steht der Speicher?", /Warmwasserspeicher: „Technik“ \(Erdgeschoss\)/], ["In welchem Raum steht die Waschmaschine?", /Technik/], ["wo ist das WC", /Bad/], ["Was steht in der Küche?", /^Küche: Küchenspüle und Heizkörper\.$/], ["was ist im Bad alles drin", /Waschtisch, WC, Badewanne und Heizkörper/], ["wie groß ist die Küche", /15,9 m²/], ["Wie warm wird das Bad?", /24 °C/]]) assert.match(sag(p, t).text, wort, t);
});

test("Raum eines Gegenstands: auch in der Wand, gedreht und nach dem Verschieben, in Raumbuch, Verbinden und IFC gleich", () => {
  const p = beispielProjekt(), alle = p.elemente.filter((e) => e.typ === "gegenstand" && e.art !== "kanal"); for (const e of alle) assert.ok(raumVon(p, e), e.art);
  const soll = new Map(alle.map((e) => [e.id, raum(p, e)]));
  for (const d of [0.02, 0.05, 0.1, 0.18]) { const q = klon(p); for (const e of q.elemente.filter((x) => soll.has(x.id))) { const w = ((e.drehung || 0) * Math.PI) / 180; e.p = [e.p[0] + Math.sin(w) * d, e.p[1] - Math.cos(w) * d]; } // so tief steckt alles in der Wand
    for (const [id, name] of soll) assert.equal(raum(q, q.elemente.find((e) => e.id === id)), name, `${name}, ${d} m in der Wand`);
    const buch = raumbuch(q)[1][1].slice(1); assert.deepEqual(buch.filter((z) => z[2] === "außerhalb der Räume").map((z) => z[3]), ["Kanalanschluss"]); }
  assert.equal(raum(p, p.elemente.find((e) => e.art === "kanal")), null, "draußen bleibt draußen");
  assert.equal(raumVon(p, { typ: "gegenstand", art: "aussenzapfstelle", geschoss: "eg", p: [5, 8], drehung: 0 }), null, "Zapfstelle außen an der Wand gehört zu keinem Raum");
  const kueche = p.elemente.find((e) => e.typ === "raum" && e.name === "Küche"), sp = ein(p, "spuele"); assert.ok(imRaum(p, kueche.id).includes(sp.id));
  const q = sag(p, "versetze die Waschmaschine in die Küche").projekt; assert.ok(raumbuch(q)[0][1].find((z) => z[2] === "Küche").at(-1).includes("Waschmaschine")); assert.ok(!raumbuch(q)[0][1].find((z) => z[2] === "Technik").at(-1).includes("Waschmaschine"));
  assert.match(projektIfc(q).text, /'Raum',\$,IFC\w+\('K\S*che'\)/);
});

test("Nichts falsch verstehen: weit weg heißt nicht löschen, Fragen ändern nichts, das WC ist kein Rohr", () => {
  const p = beispielProjekt(), V = (t) => verstehen(t, p, { geschoss: "og", ki: true });
  for (const t of ["Setz in jedes Zimmer einen Heizkörper"]) assert.equal(V(t), null, t); // liest die KI
  for (const [t, was] of [["Wo ist die Leitung zu dicht an der anderen", "dicht"], ["Reicht der Heizkörper im Schlafzimmer für die Heizlast", "teil"]]) assert.equal(V(t).befehle[0].was, was, t);
  assert.equal(V("Die Warmwasserleitung soll möglichst weit weg vom Kaltwasser liegen").befehle[0].tun, "verlegen");
  const wc = V("Schieb das WC im Bad ganz an die Wand"); assert.equal(wc.offen.befehle[0].wahl.art, "wc"); assert.equal(wc.offen.befehle[0].tun, "verschieben"); assert.ok(wc.optionen.length === 4);
  assert.equal(V("Mach die Badewanne weg").befehle[0].tun, "loeschen");
  for (const [t, id] of [["Berechne die Rohre neu", "berechnen"], ["Zeichne einen Durchbruch für die Leitung im Flur", "durchbrueche"]]) assert.deepEqual(V(t).befehle, [{ tun: "fenster", id }], t);
  assert.match(V("Verschieb die Spüle neben den Kühlschrank").antwort, /Kühlschrank/); assert.match(V("Bau noch ein Dachgeschoss oben drauf").antwort, /noch nicht/);
  assert.equal(V("Alle Waschbecken 10 cm höher").befehle[0].feld, "lage"); assert.equal(V("Geh ins Obergeschoss").befehle[0].tun, "ansicht");
});
