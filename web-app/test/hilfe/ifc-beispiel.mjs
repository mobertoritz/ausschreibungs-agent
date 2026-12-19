// Erzeugt eine kleine Beispiel-IFC (IFC4, Einheiten in mm): Einfamilienhaus mit EG und OG,
// Räume mit und ohne Mengen, Wände mit Schichtaufbau, Decken, Satteldach als Dreiecksnetz,
// Fenster als Mapped Item mit Brep, Türen, Heizkörper und Heizungsrohr.
// Aufruf zum Speichern: node test/hilfe/ifc-beispiel.mjs ziel.ifc
import fs from "node:fs";

export function beispielIfc() {
  const z = [];
  let n = 0;
  const e = (s) => { n++; z.push(`#${n}=${s};`); return `#${n}`; };
  const P = (x, y, zz = 0) => e(`IFCCARTESIANPOINT((${f(x)},${f(y)},${f(zz)}))`);
  const P2 = (x, y) => e(`IFCCARTESIANPOINT((${f(x)},${f(y)}))`);
  const f = (v) => (Number.isInteger(v) ? v + "." : String(v));
  let gid = 0;
  const G = () => "'" + ("1BeispielHaus" + String(++gid).padStart(9, "0")).slice(0, 22) + "'";
  const DZ = e("IFCDIRECTION((0.,0.,1.))"), DX = e("IFCDIRECTION((1.,0.,0.))");
  const ACHSE = (p) => e(`IFCAXIS2PLACEMENT3D(${p},${DZ},${DX})`);
  const ursprung = ACHSE(P(0, 0, 0));
  const ctx = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ursprung},$)`);
  const body = e(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx},$,.MODEL_VIEW.,$)`);
  const mm = e("IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)");
  const m2 = e("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)");
  const m3 = e("IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)");
  const units = e(`IFCUNITASSIGNMENT((${mm},${m2},${m3}))`);
  const projekt = e(`IFCPROJECT(${G()},$,'Beispielhaus Wermelskirchen','Einfamilienhaus, Testmodell',$,'EFH Beispiel',$,(${ctx}),${units})`);
  const plSite = e(`IFCLOCALPLACEMENT($,${ursprung})`);
  const site = e(`IFCSITE(${G()},$,'Grundst\\X2\\00FC\\X0\\ck',$,$,${plSite},$,$,.ELEMENT.,$,$,$,$,$)`);
  const plGeb = e(`IFCLOCALPLACEMENT(${plSite},${ursprung})`);
  const geb = e(`IFCBUILDING(${G()},$,'Haus',$,$,${plGeb},$,'Einfamilienhaus',.ELEMENT.,$,$,$)`);
  e(`IFCRELAGGREGATES(${G()},$,$,$,${projekt},(${site}))`);
  e(`IFCRELAGGREGATES(${G()},$,$,$,${site},(${geb}))`);

  const shape = (items, typ = "SweptSolid") => e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','${typ}',(${items.join(",")}))`)}))`);
  const polyline2 = (pts) => e(`IFCPOLYLINE((${pts.concat([pts[0]]).map(([x, y]) => P2(x, y)).join(",")}))`);
  const extrPoly = (pts, h) => e(`IFCEXTRUDEDAREASOLID(${e(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${polyline2(pts)})`)},${ACHSE(P(0, 0, 0))},${DZ},${f(h)})`);
  const extrRect = (x, y, w, d, h) => e(`IFCEXTRUDEDAREASOLID(${e(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${e(`IFCAXIS2PLACEMENT2D(${P2(x + w / 2, y + d / 2)},$)`)},${f(w)},${f(d)})`)},${ACHSE(P(0, 0, 0))},${DZ},${f(h)})`);
  const pset = (name, props, objs) => {
    const ps = Object.entries(props).map(([k, v]) => e(`IFCPROPERTYSINGLEVALUE('${k}',$,${typeof v === "boolean" ? `IFCBOOLEAN(.${v ? "T" : "F"}.)` : typeof v === "number" ? `IFCREAL(${f(v)})` : `IFCLABEL('${v}')`},$)`));
    e(`IFCRELDEFINESBYPROPERTIES(${G()},$,$,$,(${objs.join(",")}),${e(`IFCPROPERTYSET(${G()},$,'${name}',$,(${ps.join(",")}))`)})`);
  };
  const mengen = (obj, q) => {
    const qs = Object.entries(q).map(([k, v]) => e(`IFCQUANTITY${/Area/.test(k) ? "AREA" : /Volume/.test(k) ? "VOLUME" : "LENGTH"}('${k}',$,$,${f(v)},$)`));
    e(`IFCRELDEFINESBYPROPERTIES(${G()},$,$,$,(${obj}),${e(`IFCELEMENTQUANTITY(${G()},$,'BaseQuantities',$,$,(${qs.join(",")}))`)})`);
  };

  // Materialien
  const mat = (name) => e(`IFCMATERIAL('${name}',$,$)`);
  const aussenAufbau = e(`IFCMATERIALLAYERSET((${e(`IFCMATERIALLAYER(${mat("Kalksandstein")},175.,$,$,$,$,$)`)},${e(`IFCMATERIALLAYER(${mat("Mineralwolle WLG 035")},140.,$,$,$,$,$)`)},${e(`IFCMATERIALLAYER(${mat("Au\\X2\\00DF\\X0\\enputz")},15.,$,$,$,$,$)`)}),'Au\\X2\\00DF\\X0\\enwand 33 cm',$)`);
  const innenAufbau = e(`IFCMATERIALLAYERSET((${e(`IFCMATERIALLAYER(${mat("Porenbeton")},115.,$,$,$,$,$)`)}),'Innenwand 11,5 cm',$)`);
  const beton = mat("Stahlbeton C25/30");

  const geschosse = [["EG", 0], ["OG", 2750]];
  const raeumeProGeschoss = {
    EG: [["0.01", "Wohnzimmer", [[330, 330], [5330, 330], [5330, 5000], [330, 5000]]], ["0.02", "K\\X2\\00FC\\X0\\che", [[5450, 330], [9670, 330], [9670, 3200], [5450, 3200]]], ["0.03", "Flur", [[5450, 3320], [9670, 3320], [9670, 5000], [5450, 5000]]], ["0.04", "WC", [[5450, 5120], [7000, 5120], [7000, 7670], [5450, 7670]]], ["0.05", "Arbeitszimmer", [[330, 5120], [5330, 5120], [5330, 7670], [330, 7670]]]],
    OG: [["1.01", "Schlafzimmer", [[330, 330], [5330, 330], [5330, 5000], [330, 5000]]], ["1.02", "Kinderzimmer", [[5450, 330], [9670, 330], [9670, 4000], [5450, 4000]]], ["1.03", "Bad", [[5450, 4120], [9670, 4120], [9670, 7670], [5450, 7670]]], ["1.04", "Ankleide", [[330, 5120], [5330, 5120], [5330, 7670], [330, 7670]]]],
  };
  const fensterForm = (() => { // Fenster 1,2 × 1,4 m als Brep, über Mapped Item eingesetzt
    const q = (pts) => e(`IFCFACE((${e(`IFCFACEOUTERBOUND(${e(`IFCPOLYLOOP((${pts.map(([x, y, zz]) => P(x, y, zz)).join(",")}))`)},.T.)`)}))`);
    const w = 1200, d = 100, h = 1400;
    const faces = [
      q([[0, 0, 0], [0, d, 0], [w, d, 0], [w, 0, 0]]), q([[0, 0, h], [w, 0, h], [w, d, h], [0, d, h]]),
      q([[0, 0, 0], [w, 0, 0], [w, 0, h], [0, 0, h]]), q([[0, d, 0], [0, d, h], [w, d, h], [w, d, 0]]),
      q([[0, 0, 0], [0, 0, h], [0, d, h], [0, d, 0]]), q([[w, 0, 0], [w, d, 0], [w, d, h], [w, 0, h]]),
    ];
    const brep = e(`IFCFACETEDBREP(${e(`IFCCLOSEDSHELL((${faces.join(",")}))`)})`);
    return e(`IFCREPRESENTATIONMAP(${ACHSE(P(0, 0, 0))},${e(`IFCSHAPEREPRESENTATION(${body},'Body','Brep',(${brep}))`)})`);
  })();
  const fensterTyp = e(`IFCWINDOWTYPE(${G()},$,'Fenster 120/140 Uw 0,95',$,$,(${e(`IFCPROPERTYSET(${G()},$,'Pset_WindowCommon',$,(${e("IFCPROPERTYSINGLEVALUE('ThermalTransmittance',$,IFCTHERMALTRANSMITTANCEMEASURE(0.95),$)")},${e("IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.T.),$)")}))`)}),$,$,$,.WINDOW.,.SINGLE_PANEL.,$,$)`);
  const fenster = [];

  for (const [gName, hoehe] of geschosse) {
    const plG = e(`IFCLOCALPLACEMENT(${plGeb},${ACHSE(P(0, 0, hoehe))})`);
    const g = e(`IFCBUILDINGSTOREY(${G()},$,'${gName}',$,$,${plG},$,'${gName === "EG" ? "Erdgeschoss" : "Obergeschoss"}',.ELEMENT.,${f(hoehe)})`);
    e(`IFCRELAGGREGATES(${G()},$,$,$,${geb},(${g}))`);
    const inhalt = [];
    const pl = () => e(`IFCLOCALPLACEMENT(${plG},${ACHSE(P(0, 0, 0))})`);
    // Bodenplatte / Decke
    const decke = e(`IFCSLAB(${G()},$,'${gName === "EG" ? "Bodenplatte" : "Geschossdecke"}',$,$,${pl()},${shape([e(`IFCEXTRUDEDAREASOLID(${e(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${polyline2([[0, 0], [10000, 0], [10000, 8000], [0, 8000]])})`)},${ACHSE(P(0, 0, -250))},${DZ},250.)`)])},$,${gName === "EG" ? ".BASESLAB." : ".FLOOR."})`);
    inhalt.push(decke);
    e(`IFCRELASSOCIATESMATERIAL(${G()},$,$,$,(${decke}),${beton})`);
    mengen(decke, { Width: 250, GrossArea: 80, GrossVolume: 20 });
    // Außenwände
    const aw = [];
    for (const [x, y, w, d, name] of [[0, 0, 10000, 330, "AW S\\X2\\00FC\\X0\\d"], [0, 7670, 10000, 330, "AW Nord"], [0, 330, 330, 7340, "AW West"], [9670, 330, 330, 7340, "AW Ost"]]) {
      const wand = e(`IFCWALL(${G()},$,'${name}',$,$,${pl()},${shape([extrRect(x, y, w, d, 2750)])},$,.STANDARD.)`);
      aw.push(wand); inhalt.push(wand);
      mengen(wand, { Length: Math.max(w, d), Width: 330, Height: 2750, NetSideArea: Math.max(w, d) * 2.75 / 1000 });
    }
    e(`IFCRELASSOCIATESMATERIAL(${G()},$,$,$,(${aw.join(",")}),${e(`IFCMATERIALLAYERSETUSAGE(${aussenAufbau},.AXIS2.,.POSITIVE.,0.,$)`)})`);
    pset("Pset_WallCommon", { IsExternal: true, ThermalTransmittance: 0.21, LoadBearing: true }, aw);
    // Innenwände
    const iw = [];
    for (const [x, y, w, d] of [[5330, 330, 120, 7340], [5450, 3200, 4220, 120], [330, 5000, 5000, 120], [5450, 5000, 4220, 120]]) {
      const wand = e(`IFCWALL(${G()},$,'Innenwand',$,$,${pl()},${shape([extrRect(x, y, w, d, 2750)])},$,.PARTITIONING.)`);
      iw.push(wand); inhalt.push(wand);
    }
    e(`IFCRELASSOCIATESMATERIAL(${G()},$,$,$,(${iw.join(",")}),${e(`IFCMATERIALLAYERSETUSAGE(${innenAufbau},.AXIS2.,.POSITIVE.,0.,$)`)})`);
    pset("Pset_WallCommon", { IsExternal: false, LoadBearing: false }, iw);
    // Fenster in Süd- und Nordwand
    for (const [x, y] of [[1200, 115], [3500, 115], [6500, 115], [1200, 7785], [7500, 7785]]) {
      const tr = e(`IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,${P(0, 0, 0)},1.,$)`);
      const fe = e(`IFCWINDOW(${G()},$,'Fenster',$,$,${e(`IFCLOCALPLACEMENT(${plG},${ACHSE(P(x, y, 900))})`)},${shape([e(`IFCMAPPEDITEM(${fensterForm},${tr})`)], "MappedRepresentation")},$,1400.,1200.,.WINDOW.,.SINGLE_PANEL.,$)`);
      fenster.push(fe); inhalt.push(fe);
    }
    // Tür
    if (gName === "EG") {
      const tuer = e(`IFCDOOR(${G()},$,'Haust\\X2\\00FC\\X0\\r',$,$,${pl()},${shape([extrRect(8000, 7700, 1010, 60, 2135)])},$,2135.,1010.,.DOOR.,.SINGLE_SWING_LEFT.,$)`);
      inhalt.push(tuer);
      pset("Pset_DoorCommon", { IsExternal: true, ThermalTransmittance: 1.3 }, [tuer]);
    }
    // Heizkörper + Rohr (TGA)
    const hk = e(`IFCSPACEHEATER(${G()},$,'Heizk\\X2\\00F6\\X0\\rper Typ 22 600/1000',$,$,${pl()},${shape([extrRect(1300, 400, 1000, 100, 600)])},$,.RADIATOR.)`);
    inhalt.push(hk);
    pset("Pset_SpaceHeaterTypeCommon", { HeatOutput: 1240, Reference: "Typ 22" }, [hk]);
    const rohr = e(`IFCPIPESEGMENT(${G()},$,'Heizungsrohr 18x1',$,$,${pl()},${shape([e(`IFCSWEPTDISKSOLID(${e(`IFCPOLYLINE((${P(1300, 450, 150)},${P(400, 450, 150)},${P(400, 450, 2600)}))`)},9.,$,$,$)`)], "AdvancedSweptSolid")},$,.RIGIDSEGMENT.)`);
    inhalt.push(rohr);
    // Räume
    for (const [nr, name, pts] of raeumeProGeschoss[gName]) {
      const sp = e(`IFCSPACE(${G()},$,'${nr}',$,$,${e(`IFCLOCALPLACEMENT(${plG},${ACHSE(P(0, 0, 0))})`)},${shape([extrPoly(pts, 2500)])},'${name}',.ELEMENT.,.INTERNAL.,$)`);
      e(`IFCRELAGGREGATES(${G()},$,$,$,${g},(${sp}))`);
      const w = Math.abs(pts[1][0] - pts[0][0]) / 1000, d = Math.abs(pts[2][1] - pts[1][1]) / 1000;
      if (nr !== "0.04") mengen(sp, { NetFloorArea: Math.round(w * d * 100) / 100, NetVolume: Math.round(w * d * 2.5 * 100) / 100, FinishCeilingHeight: 2500 });
      pset("Pset_SpaceCommon", { Reference: name, IsExternal: false }, [sp]);
      if (nr === "0.01") {
        e(`IFCRELSPACEBOUNDARY(${G()},$,$,$,${sp},${aw[0]},$,.PHYSICAL.,.EXTERNAL.)`);
        e(`IFCRELSPACEBOUNDARY(${G()},$,$,$,${sp},${aw[2]},$,.PHYSICAL.,.EXTERNAL.)`);
        e(`IFCRELSPACEBOUNDARY(${G()},$,$,$,${sp},${iw[0]},$,.PHYSICAL.,.INTERNAL.)`);
      }
    }
    e(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},$,$,$,(${inhalt.join(",")}),${g})`);
  }
  e(`IFCRELDEFINESBYTYPE(${G()},$,$,$,(${fenster.join(",")}),${fensterTyp})`);

  // Satteldach als Dreiecksnetz (im Gebäude, ohne Geschoss)
  const k = [[-300, -300, 5500], [10300, -300, 5500], [10300, 8300, 5500], [-300, 8300, 5500], [-300, 4000, 8000], [10300, 4000, 8000]];
  const punkte = e(`IFCCARTESIANPOINTLIST3D((${k.map((p) => "(" + p.map(f).join(",") + ")").join(",")}))`);
  const dachNetz = e("IFCTRIANGULATEDFACESET(" + punkte + ",$,.T.,((1,2,6),(1,6,5),(3,4,5),(3,5,6),(1,5,4),(2,3,6),(1,4,3),(1,3,2)),$)");
  const dach = e(`IFCROOF(${G()},$,'Satteldach 35\\X2\\00B0\\X0\\',$,$,${e(`IFCLOCALPLACEMENT(${plGeb},${ursprung})`)},${shape([dachNetz], "Tessellation")},$,.GABLE_ROOF.)`);
  e(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},$,$,$,(${dach}),${geb})`);

  return `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');
FILE_NAME('beispielhaus.ifc','2026-12-14T12:00:00',('BIM und CAD'),('BIM und CAD'),'Testgenerator','Auftragsmanager Test','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
${z.join("\n")}
ENDSEC;
END-ISO-10303-21;
`;
}

if (process.argv[1] && process.argv[1].endsWith("ifc-beispiel.mjs") && process.argv[2]) {
  fs.writeFileSync(process.argv[2], beispielIfc());
  console.log("geschrieben:", process.argv[2]);
}
