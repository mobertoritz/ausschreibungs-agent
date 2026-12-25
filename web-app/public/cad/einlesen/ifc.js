// =====================================================================
//  Gebäude → IFC4-Datei (Meter), lesbar in FreeCAD, Revit, ArchiCAD und jedem IFC-Betrachter.
//  Enthalten: Geschosse mit Höhe, Wände, ausgeschnittene Öffnungen, Fenster, Türen, Räume
//  mit Fläche, dazu der eingelesene Grundriss als Linien auf der Höhe des Geschosses.
//  geschosse: [{ id, name, kurz, z, hoehe, waende, oeffnungen, raeume, hintergrund? }] (Meter), wie sie fuerZeichenflaeche() liefert.
// =====================================================================
import { abstand, flaeche, runden } from "./geometrie.js";
import { wandRichtung } from "./erkennen.js";

const ZEICHEN = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";
// Kennung aus dem Namen ableiten: Beim nächsten Export bleibt sie gleich, andere Programme erkennen das Bauteil wieder
function kennung(text) {
  let s = ""; let h = 0x811c9dc5;
  for (let i = 0; i < 22; i++) { for (const c of i + "|" + text) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } h ^= h >>> 15; s += ZEICHEN[i ? (h >>> 7) & 63 : h & 3]; }
  return s;
}
const f = (z) => { const r = runden(z, 4), t = String(Object.is(r, -0) ? 0 : r); return /[.e]/.test(t) ? t.replace("e", "E") : t + "."; };
export const ifcText = (t) => (t == null || t === "" ? "$" : `'${[...String(t).replace(/[\r\n]+/g, " ")].map((c) => (c === "'" ? "''" : c === "\\" ? "\\\\" : c >= " " && c <= "~" ? c : c.length > 1 ? "?" : `\\X2\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}\\X0\\`)).join("")}'`);

export function gebaeudeIfc(geschosse, { projekt = "Gebäude", nord = null, plan = true, mehr = null, ende = null, ursprung = null, zeit = new Date(), firma = "BIM und CAD" } = {}) {
  const alle = geschosse.filter((g) => g.waende.length || g.raeume.length || g.auch);
  if (!alle.length) throw new Error("Es gibt noch kein Gebäude zum Ausgeben.");
  const zeilen = []; let nr = 0;
  const e = (s) => { zeilen.push(`#${++nr}=${s};`); return "#" + nr; };
  const id = (t) => `'${kennung(projekt + "/" + t)}'`, liste = (l) => `(${l.join(",")})`;
  const P = (...z) => e(`IFCCARTESIANPOINT((${z.map(f).join(",")}))`), D = (...z) => e(`IFCDIRECTION((${z.map(f).join(",")}))`);
  const genau = (x, y) => e(`IFCDIRECTION((${[x, y, 0].map((v) => { const t = String(Number(v.toFixed(12))); return /[.e]/.test(t) ? t.replace("e", "E") : t + "."; }).join(",")}))`); // 4 Stellen wie sonst wären bei 100 m Länge schon 1 cm daneben
  const Z = D(0, 0, 1), X = D(1, 0, 0), O = P(0, 0, 0), lage = (p, x = X) => e(`IFCAXIS2PLACEMENT3D(${p},${Z},${x})`), NULLPUNKT = lage(O);
  const ort = (rel, p = NULLPUNKT) => e(`IFCLOCALPLACEMENT(${rel || "$"},${p})`);
  const norden = nord == null ? "$" : D(-Math.sin((nord * Math.PI) / 180), Math.cos((nord * Math.PI) / 180));
  const kontext = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${NULLPUNKT},${norden})`);
  const teil = (n, art) => e(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('${n}','Model',*,*,*,*,${kontext},$,.${art}.,$)`);
  const BODY = teil("Body", "MODEL_VIEW"), ACHSE = teil("Axis", "GRAPH_VIEW"), NOTIZ = teil("Annotation", "PLAN_VIEW");
  const einheiten = e(`IFCUNITASSIGNMENT((${[["LENGTHUNIT", "METRE"], ["AREAUNIT", "SQUARE_METRE"], ["VOLUMEUNIT", "CUBIC_METRE"], ["PLANEANGLEUNIT", "RADIAN"]].map(([a, b]) => e(`IFCSIUNIT(*,.${a}.,$,.${b}.)`)).join(",")}))`);
  const proj = e(`IFCPROJECT(${id("projekt")},$,${ifcText(projekt)},$,$,$,$,(${kontext}),${einheiten})`);
  // ursprung { x, y, z, drehung }: Lage im Modell des Architekten, wenn das Haus aus einer IFC-Datei kommt
  const dreh = ((ursprung ? ursprung.drehung : 0) * Math.PI) / 180, oGrund = ort(null, ursprung ? lage(P(ursprung.x, ursprung.y, ursprung.z || 0), genau(Math.cos(dreh), Math.sin(dreh))) : NULLPUNKT), grund = e(`IFCSITE(${id("grundstueck")},$,${ifcText("Grundstück")},$,$,${oGrund},$,$,.ELEMENT.,$,$,$,$,$)`);
  const oHaus = ort(oGrund), bau = e(`IFCBUILDING(${id("haus")},$,${ifcText(projekt)},$,$,${oHaus},$,$,.ELEMENT.,$,$,$)`);
  const gehoert = (n, ober, unter) => unter.length && e(`IFCRELAGGREGATES(${id("teil/" + n)},$,$,$,${ober},${liste(unter)})`);
  gehoert("p", proj, [grund]); gehoert("g", grund, [bau]);

  const form = (r) => e(`IFCPRODUCTDEFINITIONSHAPE($,$,${liste(r)})`), darst = (k, n, typ, x) => e(`IFCSHAPEREPRESENTATION(${k},'${n}','${typ}',${liste(x)})`);
  const zug = (pts) => e(`IFCPOLYLINE(${liste(pts.map((p) => P(...p)))})`);
  const rechteck = (x, y, b, d, z, h) => e(`IFCEXTRUDEDAREASOLID(${e(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${e(`IFCAXIS2PLACEMENT2D(${P(x, y)},$)`)},${f(b)},${f(d)})`)},${z ? lage(P(0, 0, z)) : NULLPUNKT},${Z},${f(h)})`);
  // Wand unter dem Dach: Ansicht von der Seite, über die Dicke gezogen. oben = [[Weg ab a, Höhe], …]
  const schraeg = (von, bis, oben, dicke) => {
    const l = oben.filter(([, z], i) => z >= 0.01 || i === 0 || i === oben.length - 1).map(([s, z]) => [s, Math.max(0.01, z)]); l[0][0] = Math.min(l[0][0], von); l[l.length - 1][0] = Math.max(l[l.length - 1][0], bis);
    const rand = [[l[0][0], 0], [l[l.length - 1][0], 0], ...l.reverse()];
    return e(`IFCEXTRUDEDAREASOLID(${e(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${zug([...rand, rand[0]])})`)},${e(`IFCAXIS2PLACEMENT3D(${P(0, dicke / 2, 0)},${D(0, -1, 0)},${X})`)},${Z},${f(dicke)})`);
  };
  const eigenschaften = (n, name, werte, objekt) => {
    const w = Object.entries(werte).filter(([, v]) => v != null).map(([k, v]) => e(`IFCPROPERTYSINGLEVALUE(${ifcText(k)},$,${typeof v === "boolean" ? `IFCBOOLEAN(.${v ? "T" : "F"}.)` : typeof v === "number" ? `IFCREAL(${f(v)})` : `IFCLABEL(${ifcText(v)})`},$)`));
    if (w.length) e(`IFCRELDEFINESBYPROPERTIES(${id("rel/" + name + n)},$,$,$,(${objekt}),${e(`IFCPROPERTYSET(${id(name + n)},$,'${name}',$,${liste(w)})`)})`);
  };
  const werkzeug = { e, id, liste, P, D, Z, lage, ort, form, darst, zug, rechteck, eigenschaften, f, ifcText, BODY, bau };
  const stock = [];
  for (const g of alle) {
    const k = g.id || g.name, H = g.hoehe || 2.5, oG = ort(oHaus, lage(P(0, 0, g.z || 0)));
    const s = e(`IFCBUILDINGSTOREY(${id(k)},$,${ifcText(g.name)},$,$,${oG},$,${ifcText(g.kurz)},.ELEMENT.,${f(g.z || 0)})`), drin = [], raeume = [];
    stock.push(s);
    for (const w of g.waende) {
      const len = abstand(w.a, w.b); if (len < 0.02) continue;
      const [c, sn] = wandRichtung(w), hw = w.hoehe || H, n = `${k}/${w.id}`;
      const ecke = (p) => { const x = g.waende.find((q) => q !== w && (abstand(q.a, p) < 0.06 || abstand(q.b, p) < 0.06)); return x ? x.dicke / 2 : 0; }, v = ecke(w.a), h = ecke(w.b);
      const oW = ort(oG, lage(P(w.a[0], w.a[1], 0), D(c, sn, 0)));
      const wand = e(`IFCWALL(${id(n)},$,${ifcText(`${w.art === "aussen" ? "Außenwand" : "Innenwand"} ${w.id}`)},${ifcText(w.unsicher && `Bitte prüfen: ${w.unsicher}`)},$,${oW},${form([darst(ACHSE, "Axis", "Curve2D", [zug([[-v, 0], [len + h, 0]])]), darst(BODY, "Body", "SweptSolid", [w.oben && w.oben.length > 1 ? schraeg(-v, len + h, w.oben, w.dicke) : rechteck((len + h - v) / 2, 0, len + h + v, w.dicke, 0, hw)])])},$,.STANDARD.)`);
      drin.push(wand); eigenschaften(n, "Pset_WallCommon", { IsExternal: w.art === "aussen" }, wand);
      for (const o of g.oeffnungen.filter((x) => x.wand === w.id)) {
        const br = Math.max(0, o.bruestung || 0), ho = Math.min(o.hoehe, hw - br), m = `${k}/${o.id}`; if (ho < 0.05 || o.breite < 0.05) continue;
        const oO = ort(oW, lage(P(o.abstand, 0, br)));
        const loch = e(`IFCOPENINGELEMENT(${id("loch/" + m)},$,${ifcText("Öffnung " + o.id)},$,$,${oO},${form([darst(BODY, "Body", "SweptSolid", [rechteck(0, 0, o.breite, w.dicke + 0.1, 0, ho)])])},$,.OPENING.)`);
        e(`IFCRELVOIDSELEMENT(${id("rv/" + m)},$,$,$,${wand},${loch})`);
        if (o.durchgang || o.art === "durchgang") continue;
        const fe = o.art === "fenster", koerper = form([darst(BODY, "Body", "SweptSolid", [rechteck(0, 0, o.breite, Math.min(0.07, w.dicke), 0, ho)])]);
        const el = e(`${fe ? "IFCWINDOW" : "IFCDOOR"}(${id(m)},$,${ifcText(`${fe ? "Fenster" : "Tür"} ${String(o.breite).replace(".", ",")}/${String(o.hoehe).replace(".", ",")}`)},${ifcText(o.unsicher && `Bitte prüfen: ${o.unsicher}`)},$,${ort(oO)},${koerper},$,${f(ho)},${f(o.breite)},${fe ? ".WINDOW.,.NOTDEFINED." : ".DOOR.,.NOTDEFINED."},$)`);
        e(`IFCRELFILLSELEMENT(${id("rf/" + m)},$,$,$,${loch},${el})`); drin.push(el);
        eigenschaften(m, fe ? "Pset_WindowCommon" : "Pset_DoorCommon", { IsExternal: w.art === "aussen" }, el);
      }
    }
    for (const r of g.raeume) {
      const p = r.umriss || r.polygon; if (!p || p.length < 3) continue;
      const rand = flaeche(p) < 0 ? [...p].reverse() : p, n = `${k}/${r.id}`, h = r.hoehe || H;
      const koerper = e(`IFCEXTRUDEDAREASOLID(${e(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${zug([...rand, rand[0]])})`)},${NULLPUNKT},${Z},${f(h)})`), A = Math.abs(flaeche(p));
      const raum = e(`IFCSPACE(${id(n)},$,${ifcText(r.id)},${ifcText(r.unsicher && `Bitte prüfen: ${r.unsicher}`)},$,${ort(oG)},${form([darst(BODY, "Body", "SweptSolid", [koerper])])},${ifcText(r.name)},.ELEMENT.,.INTERNAL.,$)`);
      raeume.push(raum);
      const menge = e(`IFCELEMENTQUANTITY(${id("menge/" + n)},$,'Qto_SpaceBaseQuantities',$,$,(${e(`IFCQUANTITYAREA('NetFloorArea',$,$,${f(A)},$)`)},${e(`IFCQUANTITYLENGTH('Height',$,$,${f(h)},$)`)},${e(`IFCQUANTITYVOLUME('NetVolume',$,$,${f(A * h)},$)`)}))`);
      e(`IFCRELDEFINESBYPROPERTIES(${id("rm/" + n)},$,$,$,(${raum}),${menge})`);
      eigenschaften(n, "BIMundCAD_Raum", { Nutzung: r.nutzung || null, Beheizt: r.beheizt !== false, FlaecheLautPlan: r.flaeche_plan ?? null }, raum);
    }
    if (plan && g.hintergrund && g.hintergrund.linien.length) {
      const l = g.hintergrund.linien.slice(0, 40000).filter((q) => Math.hypot(q[2] - q[0], q[3] - q[1]) > 0.002).map((q) => zug([[q[0], q[1], 0], [q[2], q[3], 0]]));
      if (l.length) drin.push(e(`IFCANNOTATION(${id("plan/" + k)},$,${ifcText("Grundriss " + g.name)},$,'Grundriss',${ort(oG)},${form([darst(NOTIZ, "Annotation", "GeometricCurveSet", [e(`IFCGEOMETRICCURVESET(${liste(l)})`)])])})`));
    }
    if (mehr) drin.push(...mehr({ ...werkzeug, g, k, oG })); // Leitungen, Gegenstände, Durchbrüche (../ifc-tga.js)
    gehoert("raum/" + k, s, raeume);
    if (drin.length) e(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${id("inhalt/" + k)},$,$,$,${liste(drin)},${s})`);
  }
  gehoert("stock", bau, stock);
  if (ende) ende(werkzeug);
  return ["ISO-10303-21;", "HEADER;", "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');", `FILE_NAME(${ifcText(projekt + ".ifc")},'${zeit.toISOString().slice(0, 19)}',(''),(${firma ? ifcText(firma) : "''"}),'Auftragsmanager','Auftragsmanager','');`, "FILE_SCHEMA(('IFC4'));", "ENDSEC;", "DATA;", ...zeilen, "ENDSEC;", "END-ISO-10303-21;", ""].join("\n");
}
