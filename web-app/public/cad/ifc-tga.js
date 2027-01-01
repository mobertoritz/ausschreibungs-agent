// =====================================================================
//  TGA-CAD – ganzes Haus mit Leitungen als IFC4 (für Revit, ArchiCAD, Prüfprogramme)
//  Gebäude, Räume und Aufbau der Datei kommen aus einlesen/ifc.js. Hier kommen dazu:
//  Rohre und Bögen mit Außendurchmesser, Steigstränge, Gegenstände, Durchbrüche (als „ProvisionForVoid“) und je Medium ein System.
// =====================================================================
import { gebaut, gebauteLeitungen } from "./abwasser-boegen.js";
import { KATALOG } from "./katalog.js";
import { MEDIEN, abstand, dnBei, geschosseSortiert, inWand, insWelt, istSchlitz, punktZ, raumVon, strangVerlauf, vorwandHoehe } from "./modell.js";
import { bauAus } from "./hoehen.js";
import { bogenMass, rohrAussen, rohrName } from "./rohre.js";
import { gebaeudeIfc } from "./einlesen/ifc.js";
import { HEIZKOERPER, bauteilText, eintrag, groesseVon, hoeheVon, normleistung, typVon } from "./bauteile.js";
import { ARTEN, STATUS } from "./durchbrueche.js";

const SYSTEM = { sw: "WASTEWATER", rw: "STORMWATER", mw: "DRAINAGE", lu: "VENT", twk: "DOMESTICCOLDWATER", tww: "DOMESTICHOTWATER", twz: "DOMESTICHOTWATER", hvl: "HEATING", hrl: "HEATING" };
const S = (t) => ["IFCSANITARYTERMINAL", t];
const KLASSE = { wc: S("TOILETPAN"), waschtisch: S("WASHHANDBASIN"), doppelwaschtisch: S("WASHHANDBASIN"), handwaschbecken: S("WASHHANDBASIN"), dusche: S("SHOWER"), wanne: S("BATH"), bidet: S("BIDET"), urinal: S("URINAL"), spuele: S("SINK"), ausguss: S("SINK"),
  bodenablauf: ["IFCWASTETERMINAL", "FLOORTRAP"], hofablauf: ["IFCWASTETERMINAL", "GULLYTRAP"], dachablauf: ["IFCWASTETERMINAL", "ROOFDRAIN"], geschirrspueler: ["IFCELECTRICAPPLIANCE", "DISHWASHER"], waschmaschine: ["IFCELECTRICAPPLIANCE", "WASHINGMACHINE"],
  heizkoerper: ["IFCSPACEHEATER", "RADIATOR"], badheizkoerper: ["IFCSPACEHEATER", "RADIATOR"], roehrenheizkoerper: ["IFCSPACEHEATER", "RADIATOR"], speicher: ["IFCTANK", "STORAGE"], pufferspeicher: ["IFCTANK", "STORAGE"], hz_mag: ["IFCTANK", "EXPANSION"], tw_mag: ["IFCTANK", "EXPANSION"], waermeerzeuger: ["IFCBOILER", "WATER"], hausanschluss: ["IFCFLOWMETER", "WATERMETER"],
  tw_absperr: ["IFCVALVE", "ISOLATING"], hz_absperr: ["IFCVALVE", "ISOLATING"], hz_regulier: ["IFCVALVE", "REGULATING"], tw_rv: ["IFCVALVE", "CHECK"], tw_pumpe: ["IFCPUMP", "CIRCULATOR"], hz_umschalt: ["IFCVALVE", "DIVERTING"], hz_pumpe: ["IFCPUMP", "CIRCULATOR"], schacht: ["IFCDISTRIBUTIONCHAMBERELEMENT", "INSPECTIONCHAMBER"], hebeanlage: ["IFCPUMP", "SUMPPUMP"],
  wc45: S("TOILETPAN"), wc9: S("TOILETPAN"), wc_stand: S("TOILETPAN"), wc_barrierefrei: S("TOILETPAN"), waschtisch_barrierefrei: S("WASHHANDBASIN"), waschrinne: S("WASHHANDBASIN"), trinkbrunnen: S("SANITARYFOUNTAIN"), dusche_rinne: S("SHOWER"), dusche_stoepsel: S("SHOWER"),
  wanne_frei: S("BATH"), wanne_eck: S("BATH"), urinal_druck: S("URINAL"), urinal_trocken: S("URINAL"), urinalrinne: S("URINAL"), spuele_gs: S("SINK"), gewerbespuele: S("SINK"), steckbecken: S("NOTDEFINED"), waschmaschine12: ["IFCELECTRICAPPLIANCE", "WASHINGMACHINE"], trockner: ["IFCELECTRICAPPLIANCE", "TUMBLEDRYER"],
  ablauftrichter: ["IFCWASTETERMINAL", "WASTETRAP"], bodenablauf70: ["IFCWASTETERMINAL", "FLOORTRAP"], bodenablauf100: ["IFCWASTETERMINAL", "FLOORTRAP"], kellerablauf: ["IFCWASTETERMINAL", "FLOORTRAP"], bodenrinne: ["IFCWASTETERMINAL", "FLOORWASTE"], geruchverschluss: ["IFCWASTETERMINAL", "WASTETRAP"],
  attikaablauf: ["IFCWASTETERMINAL", "ROOFDRAIN"], dachrinne: ["IFCWASTETERMINAL", "ROOFDRAIN"], balkonablauf: ["IFCWASTETERMINAL", "GULLYTRAP"], entwaesserungsrinne: ["IFCWASTETERMINAL", "GULLYTRAP"], strassenablauf: ["IFCWASTETERMINAL", "GULLYTRAP"], lichtschachtablauf: ["IFCWASTETERMINAL", "GULLYTRAP"],
  schacht400: ["IFCDISTRIBUTIONCHAMBERELEMENT", "INSPECTIONCHAMBER"], absturzschacht: ["IFCDISTRIBUTIONCHAMBERELEMENT", "MANHOLE"], probenahme: ["IFCDISTRIBUTIONCHAMBERELEMENT", "INSPECTIONCHAMBER"], kleinhebeanlage: ["IFCPUMP", "SUMPPUMP"], pumpensumpf: ["IFCPUMP", "SUMPPUMP"],
  fettabscheider: ["IFCINTERCEPTOR", "GREASE"], leichtabscheider: ["IFCINTERCEPTOR", "OIL"], staerkeabscheider: ["IFCINTERCEPTOR", "NOTDEFINED"], schlammfang: ["IFCINTERCEPTOR", "NOTDEFINED"], heizoelsperre: ["IFCINTERCEPTOR", "OIL"], rueckstau: ["IFCVALVE", "CHECK"], absperrschieber: ["IFCVALVE", "ISOLATING"], belueftungsventil: ["IFCVALVE", "AIRRELEASE"],
  klaeranlage: ["IFCTANK", "NOTDEFINED"], sammelgrube: ["IFCTANK", "STORAGE"], zisterne: ["IFCTANK", "STORAGE"], sickerschacht: ["IFCDISTRIBUTIONCHAMBERELEMENT", "SUMP"], versickerung: ["IFCDISTRIBUTIONCHAMBERELEMENT", "SUMP"] };

// Freie Eigenschaften (Hersteller, Artikelnummer …) unter dem Namen, den der Nutzer vergeben hat
const merkmale = (x) => Object.fromEntries((x.merkmale || []).filter((m) => m.name && m.wert !== "").map((m) => [m.name, String(m.wert)]));
// Haus aus einer IFC-Datei: wieder an die Stelle des Architekten legen, dann liegen beide Modelle übereinander
function architekt(p) { const i = (p.einstellungen || {}).ifc; return i && i.lage ? { ursprung: i.lage, nord: i.nord == null ? null : i.nord + i.lage.drehung } : {}; }
export function projektIfc(p, opt = {}) {
  const von = (g, typ) => p.elemente.filter((e) => e.typ === typ && e.geschoss === g.id), bau = bauAus((p.einstellungen || {}).routing), systeme = new Map(), zahl = { rohre: 0, gegenstaende: 0, durchbrueche: 0 };
  const geschosse = geschosseSortiert(p).map((g) => { const waende = von(g, "wand"); return { ...g, waende, oeffnungen: waende.flatMap((w) => p.elemente.filter((o) => o.typ === "oeffnung" && o.wand === w.id)), raeume: von(g, "raum").map((r) => ({ ...r, beheizt: r.beheizt })), auch: ["leitung", "strang", "gegenstand", "durchbruch"].some((t) => von(g, t).length) }; });
  const mehr = ({ e, id, P, D, Z, lage, ort, form, darst, zug, rechteck, eigenschaften, f, ifcText, BODY, g, oG }) => {
    const drin = [], oT = ort(oG), rein = (medium, x) => { drin.push(x); if (medium) { if (!systeme.has(medium)) systeme.set(medium, []); systeme.get(medium).push(x); } return x; };
    const rohr = (a, b, r) => {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), u = d.map((x) => x / l), q = Math.abs(u[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], v = [u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]], n = Math.hypot(...v);
      return darst(BODY, "Body", "SweptSolid", [e(`IFCEXTRUDEDAREASOLID(${e(`IFCCIRCLEPROFILEDEF(.AREA.,$,$,${f(r)})`)},${e(`IFCAXIS2PLACEMENT3D(${P(...a)},${D(...u)},${D(...v.map((x) => x / n))})`)},${Z},${f(l)})`)]);
    };
    const bauteil = (klasse, n, name, art, koerper, typ) => e(`${klasse}(${id(n)},$,${ifcText(name)},$,${ifcText(art)},${oT},${form([koerper])},$,.${typ}.)`);
    const werte = (x, dn, r, mehrWerte) => ({ Medium: MEDIEN[x.medium].name, Nennweite: `DN ${dn}`, Aussendurchmesser: Math.round(r * 2000) / 1000, Material: x.material || rohrName(p, x), ...mehrWerte });

    for (const x of von(g, "leitung")) gebauteLeitungen(p, x).forEach((b, teil) => {
      const pts = b.punkte.map((q) => [q[0], q[1], punktZ(b, q)]).filter((q, i, a) => !i || Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1], q[2] - a[i - 1][2]) > 0.002); let s = 0;
      for (let i = 1; i < pts.length; i++) {
        const l = Math.hypot(abstand(pts[i - 1], pts[i]), pts[i][2] - pts[i - 1][2]), ab = !x.dnFest && (b.abschnitte || []).find((y) => s + l / 2 >= y.von && s + l / 2 <= y.bis), dn = dnBei(b, s + l / 2), r = rohrAussen(p, b, s + l / 2) / 2, n = `${x.id}/${teil ? `${teil + 1}/` : ""}${i}`;
        const t = rein(x.medium, bauteil("IFCPIPESEGMENT", n, `${MEDIEN[x.medium].kurz} DN ${dn}`, MEDIEN[x.medium].name, rohr(pts[i - 1], pts[i], r), "RIGIDSEGMENT")); zahl.rohre++;
        eigenschaften(n, "TGA_Leitung", werte(x, dn, r, { Rohr: (ab && ab.rohr) || null, Laenge: Math.round(l * 1000) / 1000, Gefaelle_Prozent: x.gefaelle || null, ...merkmale(x) }), t);
        if (i < pts.length - 1) { // Bogen: kurzes gebogenes Stück über den Stoß
          const a = pts[i - 1], b = pts[i], c = pts[i + 1], lc = Math.hypot(abstand(b, c), c[2] - b[2]), grad = (Math.acos(Math.max(-1, Math.min(1, [0, 1, 2].reduce((w, j) => w + (b[j] - a[j]) * (c[j] - b[j]), 0) / l / lc))) * 180) / Math.PI, k = Math.min(r * 1.5, l / 2, lc / 2), m = [0, 1, 2].map((j) => b[j] + ((a[j] - b[j]) / l) * k), o = [0, 1, 2].map((j) => b[j] + ((c[j] - b[j]) / lc) * k);
          rein(x.medium, bauteil("IFCPIPEFITTING", `${n}/bogen`, `Bogen ${bogenMass(grad)}° ${MEDIEN[x.medium].kurz} DN ${dn}`, "Bogen", darst(BODY, "Body", "AdvancedSweptSolid", [e(`IFCSWEPTDISKSOLID(${zug([m, b, o])},${f(r * 1.05)},$,$,$)`)]), "BEND"));
        }
        s += l;
      }
    });
    for (const x of von(g, "strang")) {
      const l = strangVerlauf(p, x.strang), i = l.findIndex((y) => y.id === x.id), darueber = l[i + 1], dn = x.dnFest ? x.dn : x.dnBerechnet || x.dn, r = rohrAussen(p, x) / 2, unten = gebaut(p).strang.get(x.id) ?? x.von ?? 0, hoch = Number.isFinite(x.bis) ? x.bis : darueber ? geschosse.find((y) => y.id === darueber.geschoss).z - g.z : p.elemente.length && ["ab_lueftung", "ende_lueftung", "durch_lueftung"].includes(x.pfeil) ? g.hoehe : 0.3;
      const t = rein(x.medium, bauteil("IFCPIPESEGMENT", x.id, `Strang ${x.strang} DN ${dn}`, "Steigstrang", rohr([x.p[0], x.p[1], unten], [x.p[0], x.p[1], hoch], r), "RIGIDSEGMENT")); zahl.rohre++;
      eigenschaften(x.id, "TGA_Leitung", werte(x, dn, r, { Strang: x.strang, Laenge: Math.round((hoch - unten) * 1000) / 1000 }), t);
    }
    // Körper als Quader: Mitte (x, y), Drehung, Maße, Unterkante
    const quader = (q, grad, b, t, z0, h, mx = 0, my = 0) => { const w = (grad * Math.PI) / 180; return [ort(oG, lage(P(q[0], q[1], z0), D(Math.cos(w), Math.sin(w), 0))), form([darst(BODY, "Body", "SweptSolid", [rechteck(mx, my, b, t, 0, h)])])]; };
    for (const x of von(g, "gegenstand")) {
      const k = eintrag(x), [z0, z1] = k.papier ? [-0.04, 0.04] : hoeheVon(x) || [0, 0.5], b = k.papier ? 0.12 : x.breite || k.breite || 0.3, ab = k.ab || 0, t = k.papier ? 0.08 : (k.tiefe || 0.3) - ab, [klasse, typ] = KLASSE[x.art] || ["IFCBUILDINGELEMENTPROXY", "NOTDEFINED"];
      const [o, koerper] = quader(insWelt(x, [0, 0]), x.drehung || 0, b, t, (x.z || 0) + z0, z1 - z0, 0, k.mittig || k.papier ? 0 : ab + t / 2), n = e(`${klasse}(${id(x.id)},$,${ifcText(x.name || k.name || x.art)},$,${ifcText(k.name || "")},${o},${koerper},$,.${typ}.)`); drin.push(n); zahl.gegenstaende++;
      if (x.vorwand) { const [o2, k2] = quader(x.p, x.drehung || 0, b, x.vorwand, 0, vorwandHoehe(x), 0, x.vorwand / 2); drin.push(e(`IFCWALL(${id(x.id + "-vorwand")},$,'Vorwand',$,'Vorwand',${o2},${k2},$,.PLUMBINGWALL.)`)); }
      const w = Object.fromEntries(Object.entries({ Raum: (raumVon(p, x) || {}).name || null, Leistung_W: x.werte && x.werte.leistung, Anschlusswert_DU: x.werte && x.werte.du, Durchfluss_kalt_l_s: x.werte && x.werte.vr_k, Durchfluss_warm_l_s: x.werte && x.werte.vr_w }).filter(([, y]) => typeof y === "number" || (typeof y === "string" && y))), q = normleistung(x), m = x.papier || k.papier ? null : groesseVon(x);
      if (q) Object.assign(w, { Normleistung_W: q.watt, Exponent: q.n, Quelle_Leistung: q.quelle, ...(x.art === "heizkoerper" ? { Typ: typVon(x) } : {}) });
      eigenschaften(x.id, "TGA_Gegenstand", { Bauteil: bauteilText(x), ...(m ? { Breite: m.breite, Tiefe: m.tiefe, Hoehe: m.hoehe } : {}), ...w, ...merkmale(x) }, n);
    }
    for (const x of von(g, "durchbruch")) if (!x.entfallen) {
      const h = x.form === "rund" ? x.breite : x.hoehe, wand = inWand(x), luft = istSchlitz(x) ? 0 : 0.02, dicke = x.tiefe + 2 * luft, unten = wand ? x.z - h / 2 : (x.art === "boden" ? -bau.aufbau - bau.decke : g.hoehe - bau.aufbau - bau.decke) - luft;
      let o, koerper;
      if (x.form === "rund") { const w = (x.winkel * Math.PI) / 180, a = wand ? [x.p[0] + Math.sin(w) * dicke / 2, x.p[1] - Math.cos(w) * dicke / 2, x.z] : [x.p[0], x.p[1], unten], c = wand ? [x.p[0] - Math.sin(w) * dicke / 2, x.p[1] + Math.cos(w) * dicke / 2, x.z] : [x.p[0], x.p[1], unten + dicke]; o = oT; koerper = form([rohr(a, c, x.breite / 2)]); }
      else [o, koerper] = quader(x.p, x.winkel || 0, x.breite, wand ? dicke : h, unten, wand ? h : dicke);
      const n = e(`IFCBUILDINGELEMENTPROXY(${id(x.id)},$,${ifcText(x.nr)},${ifcText(x.notiz)},${ifcText(ARTEN[x.art].name)},${o},${koerper},$,.PROVISIONFORVOID.)`); drin.push(n); zahl.durchbrueche++;
      eigenschaften(x.id, "Pset_ProvisionForVoid", { Shape: x.form === "rund" ? "Round" : "Rectangle", ...(x.form === "rund" ? { Diameter: x.breite } : { Width: x.breite, Height: h }), Depth: x.tiefe, System: [...new Set((x.medien || []).map((m) => MEDIEN[m].name))].join(", ") || null }, n);
      eigenschaften(x.id + "/s", "TGA_Durchbruch", { Stand: STATUS[x.status] || x.status }, n);
    }
    return drin;
  };
  const ende = ({ e, id, liste, ifcText, bau: haus }) => { for (const [m, l] of systeme) { const s = e(`IFCDISTRIBUTIONSYSTEM(${id("system/" + m)},$,${ifcText(MEDIEN[m].name)},$,$,${ifcText(MEDIEN[m].kurz)},.${SYSTEM[m]}.)`); e(`IFCRELASSIGNSTOGROUP(${id("gruppe/" + m)},$,$,$,${liste(l)},$,${s})`); e(`IFCRELSERVICESBUILDINGS(${id("dient/" + m)},$,$,$,${s},(${haus}))`); } };
  const text = gebaeudeIfc(geschosse, { projekt: p.name, plan: false, mehr, ende, ...architekt(p), ...opt });
  return { text, zahl };
}
