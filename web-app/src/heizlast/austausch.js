// =====================================================================
//  Heizlast – Austauschformate für CAD und Rohrnetz-Programme
//
//  dxf()  Grundriss-Overlay: Raumumrisse + Heizlast-Stempel in Metern
//         (DXF R12, läuft in AutoCAD, BricsCAD, Allplan, DraftSight,
//         LibreCAD). Als XRef/Einfügen über den Architektenplan legen.
//  ifc()  IFC4 mit IfcSpace je Raum: Fläche, Höhe, Volumen, Innentemperatur,
//         Norm-Heizlast (Pset_SpaceThermalDesign.TotalHeatLoss) und eigener
//         Satz „HL_Heizlast“ mit Φ_T, Φ_V, Φ_HL, W/m². Lesen z. B. Dendrit,
//         liNear, Solar-Computer, Hottgenroth, mh-software, Revit, BIMcollab.
//  csv()  Raumliste (Semikolon, deutsches Komma) für den Tabellen-Import.
//
//  Koordinaten: Mo zeichnet im Plan (Bildpunkte) und eicht den Maßstab
//  über eine bekannte Strecke. Ohne Zeichnung entsteht ein Schema aus
//  Länge × Breite (bzw. √Fläche), sauber nach Geschossen gereiht.
//  Läuft im Worker und im Browser (keine Abhängigkeiten).
// =====================================================================

const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const r3 = (x) => Math.round((Number(x) || 0) * 1000) / 1000;

// --- Geometrie je Raum in Metern ----------------------------------------------
// Ergebnis: [{ raum, erg, geschoss, poly:[[x,y]...] (m, y nach oben), mitte:[x,y], quelle:"plan"|"schema" }]
export function raumGeometrie(projekt, ergebnis) {
  const raeume = projekt.raeume || [];
  const ergById = Object.fromEntries(((ergebnis && ergebnis.raeume) || []).map((e) => [e.id, e]));
  const zeichnungen = projekt.zeichnungen || [];
  const aus = [];
  let versatzX = 0;
  const belegt = new Set();
  // 1) gezeichnete Räume, Blatt für Blatt nebeneinander
  for (const z of zeichnungen) {
    const m = Number(z.m_pro_px) > 0 ? Number(z.m_pro_px) : 0.01; // ohne Eichung: 100 px = 1 m (unmaßstäblich)
    let maxX = 0;
    for (const r of raeume) {
      const g = z.raeume && z.raeume[r.id];
      if (!g || belegt.has(r.id)) continue;
      const pts = (g.u || []).filter((p) => Array.isArray(p) && p.length === 2);
      let poly = null, mitte = null;
      if (pts.length >= 3) {
        poly = pts.map(([x, y]) => [r3(versatzX + x * m), r3(-y * m)]);
        mitte = g.p ? [r3(versatzX + g.p[0] * m), r3(-g.p[1] * m)] : schwerpunkt(poly);
      } else if (g.p) {
        mitte = [r3(versatzX + g.p[0] * m), r3(-g.p[1] * m)];
        poly = rechteckUm(mitte, r);
      } else continue;
      for (const [x] of poly) maxX = Math.max(maxX, x);
      belegt.add(r.id);
      aus.push({ raum: r, erg: ergById[r.id], geschoss: r.geschoss || "", poly, mitte, quelle: pts.length >= 3 ? "plan" : "stempel", geeicht: Number(z.m_pro_px) > 0 });
    }
    if (maxX > versatzX) versatzX = maxX + 5;
  }
  // 2) restliche Räume als Schema: je Geschoss eine Reihe
  const rest = raeume.filter((r) => !belegt.has(r.id));
  if (rest.length) {
    const geschosse = [...new Set(rest.map((r) => r.geschoss || ""))];
    let y0 = zeichnungen.length ? -Math.max(10, ...aus.map((a) => -Math.min(...a.poly.map((p) => p[1])))) - 6 : 0;
    for (const gs of geschosse) {
      let x = versatzX > 0 && !aus.length ? 0 : 0, hoeheReihe = 0;
      for (const r of rest.filter((q) => (q.geschoss || "") === gs)) {
        const [l, b] = masse(r);
        const poly = [[x, y0], [x + l, y0], [x + l, y0 - b], [x, y0 - b]].map(([a, c]) => [r3(a), r3(c)]);
        aus.push({ raum: r, erg: ergById[r.id], geschoss: gs, poly, mitte: [r3(x + l / 2), r3(y0 - b / 2)], quelle: "schema", geeicht: false });
        x += l + 0.5; hoeheReihe = Math.max(hoeheReihe, b);
      }
      y0 -= hoeheReihe + 3;
    }
  }
  return aus;
}
function masse(r) {
  const l = Number(r.laenge), b = Number(r.breite), a = Number(r.flaeche);
  if (l > 0 && b > 0) return [l, b];
  const s = a > 0 ? Math.sqrt(a) : 3;
  return [s, s];
}
function rechteckUm([mx, my], r) {
  const [l, b] = masse(r);
  return [[mx - l / 2, my + b / 2], [mx + l / 2, my + b / 2], [mx + l / 2, my - b / 2], [mx - l / 2, my - b / 2]].map(([x, y]) => [r3(x), r3(y)]);
}
export function schwerpunkt(poly) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
    const f = x1 * y2 - x2 * y1; a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f;
  }
  if (Math.abs(a) < 1e-9) { const n = poly.length; return [r3(poly.reduce((s, p) => s + p[0], 0) / n), r3(poly.reduce((s, p) => s + p[1], 0) / n)]; }
  return [r3(cx / (3 * a)), r3(cy / (3 * a))];
}
export function polyFlaeche(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length]; a += x1 * y2 - x2 * y1; }
  return Math.abs(a) / 2;
}

// Farbe nach spezifischer Heizlast (W/m²): grün → gelb → orange → rot
export function farbeWm2(w) {
  if (w == null || !isFinite(w)) return { aci: 8, hex: "#9ca3af" };
  if (w < 50) return { aci: 3, hex: "#16a34a" };
  if (w < 80) return { aci: 2, hex: "#ca8a04" };
  if (w < 110) return { aci: 30, hex: "#ea580c" };
  return { aci: 1, hex: "#dc2626" };
}

const zahlDe = (x, n = 0) => (x == null || !isFinite(x) ? "" : Number(x).toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n }));
export function stempelZeilen(r, e) {
  const z = [r.name || "Raum"];
  if (e) {
    z.push(`${zahlDe(e.theta_int)} °C · ${zahlDe(e.flaeche, 2)} m²`);
    z.push(`Φ_HL ${zahlDe(e.phi_HL)} W · ${zahlDe(e.w_m2)} W/m²`);
  }
  return z;
}

// --- DXF (R12, ANSI 1252) -------------------------------------------------------
export function dxf(projekt, ergebnis, meta = {}) {
  const geo = raumGeometrie(projekt, ergebnis);
  const L = [];
  const g = (code, wert) => { L.push(String(code), String(wert)); };
  const ebenen = [["HL_RAUM", 7], ["HL_STEMPEL", 7], ["HL_LEISTUNG", 1], ["HL_SCHEMA", 8], ["HL_INFO", 8]];
  // Kopf
  g(0, "SECTION"); g(2, "HEADER");
  g(9, "$ACADVER"); g(1, "AC1009");
  g(9, "$DWGCODEPAGE"); g(3, "ANSI_1252");
  g(9, "$INSUNITS"); g(70, 6); // Meter
  g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES");
  g(0, "TABLE"); g(2, "LAYER"); g(70, ebenen.length);
  for (const [n, f] of ebenen) { g(0, "LAYER"); g(2, n); g(70, 0); g(62, f); g(6, "CONTINUOUS"); }
  g(0, "ENDTAB");
  g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "ENTITIES");
  const text = (x, y, h, t, ebene, farbe, mitte = true) => {
    g(0, "TEXT"); g(8, ebene); if (farbe) g(62, farbe);
    g(10, r3(x)); g(20, r3(y)); g(30, 0); g(40, r3(h)); g(1, t);
    if (mitte) { g(72, 1); g(73, 2); g(11, r3(x)); g(21, r3(y)); g(31, 0); }
  };
  for (const a of geo) {
    const f = farbeWm2(a.erg && a.erg.w_m2);
    const ebene = a.quelle === "plan" ? "HL_RAUM" : "HL_SCHEMA";
    g(0, "POLYLINE"); g(8, ebene); g(62, f.aci); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, 1);
    for (const [x, y] of a.poly) { g(0, "VERTEX"); g(8, ebene); g(10, x); g(20, y); g(30, 0); }
    g(0, "SEQEND"); g(8, ebene);
    const z = stempelZeilen(a.raum, a.erg);
    const h = 0.18;
    z.forEach((t, i) => text(a.mitte[0], a.mitte[1] + (z.length - 1) * h * 0.85 - i * h * 1.7, i === 0 ? h * 1.1 : h, t, i === 2 ? "HL_LEISTUNG" : "HL_STEMPEL", i === 2 ? f.aci : 0));
  }
  // Info-Block links unten
  const minY = geo.length ? Math.min(...geo.flatMap((a) => a.poly.map((p) => p[1]))) : 0;
  const info = [
    `Raumweise Heizlast – ${meta.projekt || ""}`,
    meta.norm || "nach DIN EN 12831",
    ergebnis && ergebnis.gebaeude ? `Gebäudeheizlast ${zahlDe(ergebnis.gebaeude.phi_HL)} W · θ_e ${zahlDe(ergebnis.gebaeude.theta_e)} °C` : "",
    geo.some((a) => a.quelle !== "plan") ? "Graue Rechtecke (Ebene HL_SCHEMA): Räume ohne gezeichneten Umriss, nur schematisch aus Länge × Breite (bei Stempel an dessen Lage)." : "",
    geo.some((a) => a.quelle !== "schema" && !a.geeicht) ? "Achtung: Maßstab nicht geeicht, Zeichnung unmaßstäblich." : "Einheit Meter. Als Referenz über den Architektenplan legen und Basispunkt angleichen.",
    meta.absender || "",
  ].filter(Boolean);
  info.forEach((t, i) => text(0, minY - 2 - i * 0.45, 0.25, t, "HL_INFO", 0, false));
  g(0, "ENDSEC"); g(0, "EOF");
  return L.join("\r\n") + "\r\n";
}

// Text → Bytes in Windows-1252 (für DXF)
export function cp1252(t) {
  const CP = { 0x20ac: 128, 0x201a: 130, 0x201e: 132, 0x2026: 133, 0x2030: 137, 0x2018: 145, 0x2019: 146, 0x201c: 147, 0x201d: 148, 0x2022: 149, 0x2013: 150, 0x2014: 151, 0x2122: 153 };
  const GR = { "Φ": "Phi", "θ": "Theta", "Δ": "Delta", "ε": "eps", "²": "²", "³": "³" };
  const out = [];
  for (const ch of String(t)) {
    const s = GR[ch] && GR[ch].length > 1 ? GR[ch] : ch;
    for (const c of s) {
      const u = c.codePointAt(0);
      out.push(u < 128 ? u : u >= 160 && u <= 255 ? u : CP[u] || 63);
    }
  }
  return new Uint8Array(out);
}

// --- IFC4 -----------------------------------------------------------------------
const B64 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";
// deterministische IFC-GlobalId (22 Zeichen) aus einem Text
export function ifcGuid(text) {
  let h1 = 0x811c9dc5, h2 = 0x01000193, h3 = 0x12345678, h4 = 0x9e3779b9;
  for (const c of String(text)) {
    const k = c.codePointAt(0);
    h1 = Math.imul(h1 ^ k, 16777619) >>> 0; h2 = Math.imul(h2 ^ k, 2246822507) >>> 0;
    h3 = Math.imul(h3 ^ k, 3266489909) >>> 0; h4 = Math.imul(h4 ^ (k + h1), 668265263) >>> 0;
  }
  const bytes = [];
  for (const h of [h1, h2, h3, h4]) bytes.push(h >>> 24 & 255, h >>> 16 & 255, h >>> 8 & 255, h & 255);
  // 128 Bit → 22 Zeichen: erst 2 Bit, dann 21 × 6 Bit
  let bits = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  let s = B64[parseInt(bits.slice(0, 2), 2)];
  for (let i = 2; i < 128; i += 6) s += B64[parseInt(bits.slice(i, i + 6), 2)];
  return s;
}
const ifcStr = (t) => "'" + [...String(t ?? "")].map((c) => {
  const u = c.codePointAt(0);
  if (c === "'") return "''";
  if (c === "\\") return "\\\\";
  if (u >= 32 && u < 127) return c;
  return u > 0xffff ? "\\X4\\" + u.toString(16).toUpperCase().padStart(8, "0") + "\\X0\\" : "\\X2\\" + u.toString(16).toUpperCase().padStart(4, "0") + "\\X0\\";
}).join("") + "'";
const ifcZahl = (x) => { const s = String(r3(x)); return s.includes(".") || s.includes("E") ? s : s + "."; };

export function ifc(projekt, ergebnis, meta = {}) {
  const geo = raumGeometrie(projekt, ergebnis);
  const zeilen = [];
  let n = 0;
  const e = (s) => { n++; zeilen.push(`#${n}=${s};`); return `#${n}`; };
  const id = meta.id || projekt.id || "heizlast";
  const zeit = Math.floor((meta.zeit ? new Date(meta.zeit) : new Date()).getTime() / 1000);
  const person = e(`IFCPERSON($,${ifcStr(meta.autor || "")},$,$,$,$,$,$)`);
  const org = e(`IFCORGANIZATION($,${ifcStr(meta.firma || "heizlast-profi.de")},$,$,$)`);
  const po = e(`IFCPERSONANDORGANIZATION(${person},${org},$)`);
  const app = e(`IFCAPPLICATION(${org},'1.0','Auftragsmanager Heizlast','Auftragsmanager')`);
  const own = e(`IFCOWNERHISTORY(${po},${app},$,.ADDED.,${zeit},${po},${app},${zeit})`);
  const p0 = e("IFCCARTESIANPOINT((0.,0.,0.))");
  const dirZ = e("IFCDIRECTION((0.,0.,1.))"), dirX = e("IFCDIRECTION((1.,0.,0.))");
  const achse0 = e(`IFCAXIS2PLACEMENT3D(${p0},${dirZ},${dirX})`);
  const ctx = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${achse0},$)`);
  const sub = e(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx},$,.MODEL_VIEW.,$)`);
  const einheiten = [
    e("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)"), e("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)"), e("IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)"),
    e("IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)"), e("IFCSIUNIT(*,.POWERUNIT.,$,.WATT.)"),
    e("IFCSIUNIT(*,.THERMODYNAMICTEMPERATUREUNIT.,$,.DEGREE_CELSIUS.)"),
  ];
  const units = e(`IFCUNITASSIGNMENT((${einheiten.join(",")}))`);
  const proj = e(`IFCPROJECT('${ifcGuid(id + "/projekt")}',${own},${ifcStr(meta.projekt || projekt.name || "Heizlast")},${ifcStr(meta.norm || "Raumweise Heizlast")},$,$,$,(${ctx}),${units})`);
  const plSite = e(`IFCLOCALPLACEMENT($,${achse0})`);
  const site = e(`IFCSITE('${ifcGuid(id + "/site")}',${own},'Grundstück',$,$,${plSite},$,$,.ELEMENT.,$,$,$,${ifcStr(meta.adresse || "")},$)`);
  const plBau = e(`IFCLOCALPLACEMENT(${plSite},${achse0})`);
  const bau = e(`IFCBUILDING('${ifcGuid(id + "/gebaeude")}',${own},${ifcStr(meta.projekt || "Gebäude")},$,$,${plBau},$,$,.ELEMENT.,$,$,$)`);
  e(`IFCRELAGGREGATES('${ifcGuid(id + "/agg1")}',${own},$,$,${proj},(${site}))`);
  e(`IFCRELAGGREGATES('${ifcGuid(id + "/agg2")}',${own},$,$,${site},(${bau}))`);

  const geschosse = [...new Set(geo.map((a) => a.geschoss || ""))];
  const reihe = (gs) => { const k = String(gs).toUpperCase(); return /^K|^UG/.test(k) ? -1 : /^EG/.test(k) ? 0 : /^(\d+)\s*\.?\s*OG|^OG\s*(\d+)/.test(k) ? Number(k.match(/\d+/)[0]) : /^OG/.test(k) ? 1 : /^DG/.test(k) ? 9 : 0; };
  geschosse.sort((a, b) => reihe(a) - reihe(b));
  const stockwerke = [];
  geschosse.forEach((gs, i) => {
    const hoehe = (reihe(gs) === 9 ? geschosse.length - 1 : reihe(gs)) * 3;
    const pt = e(`IFCCARTESIANPOINT((0.,0.,${ifcZahl(hoehe)}))`);
    const pl = e(`IFCLOCALPLACEMENT(${plBau},${e(`IFCAXIS2PLACEMENT3D(${pt},$,$)`)})`);
    const st = e(`IFCBUILDINGSTOREY('${ifcGuid(id + "/gs/" + gs)}',${own},${ifcStr(gs || "Geschoss")},$,$,${pl},$,$,.ELEMENT.,${ifcZahl(hoehe)})`);
    stockwerke.push({ gs, st, pl, raeume: [] });
  });
  if (stockwerke.length) e(`IFCRELAGGREGATES('${ifcGuid(id + "/agg3")}',${own},$,$,${bau},(${stockwerke.map((s) => s.st).join(",")}))`);

  const tempE = ergebnis && ergebnis.gebaeude ? ergebnis.gebaeude.theta_e : null;
  for (const a of geo) {
    const s = stockwerke.find((x) => x.gs === (a.geschoss || ""));
    const r = a.raum, er = a.erg || {};
    const h = Number(er.hoehe || r.hoehe || (projekt.gebaeude || {}).raumhoehe || 2.5);
    const pts = a.poly.map(([x, y]) => e(`IFCCARTESIANPOINT((${ifcZahl(x)},${ifcZahl(y)}))`));
    const linie = e(`IFCPOLYLINE((${[...pts, pts[0]].join(",")}))`);
    const profil = e(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,${ifcStr(r.name)},${linie})`);
    const koerper = e(`IFCEXTRUDEDAREASOLID(${profil},${achse0},${dirZ},${ifcZahl(h)})`);
    const darst = e(`IFCSHAPEREPRESENTATION(${sub},'Body','SweptSolid',(${koerper}))`);
    const form = e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${darst}))`);
    const pl = e(`IFCLOCALPLACEMENT(${s.pl},${achse0})`);
    const raum = e(`IFCSPACE('${ifcGuid(id + "/raum/" + r.id)}',${own},${ifcStr(r.nummer || r.name)},${ifcStr(r.name)},$,${pl},${form},${ifcStr(r.name)},.ELEMENT.,.SPACE.,$)`);
    s.raeume.push(raum);
    const eig = (name, wert, typ) => e(`IFCPROPERTYSINGLEVALUE(${ifcStr(name)},$,${typ}(${typ === "IFCLABEL" || typ === "IFCTEXT" ? ifcStr(wert) : typ === "IFCBOOLEAN" ? (wert ? ".T." : ".F.") : ifcZahl(wert)}),$)`);
    const satz = (name, props) => { const ps = e(`IFCPROPERTYSET('${ifcGuid(id + "/" + name + "/" + r.id)}',${own},${ifcStr(name)},$,(${props.join(",")}))`); e(`IFCRELDEFINESBYPROPERTIES('${ifcGuid(id + "/rel/" + name + "/" + r.id)}',${own},$,$,(${raum}),${ps})`); };
    if (er.phi_HL != null) satz("Pset_SpaceThermalDesign", [eig("TotalHeatLoss", er.phi_HL, "IFCPOWERMEASURE"), ...(tempE != null ? [eig("HeatingDryBulb", er.theta_int, "IFCTHERMODYNAMICTEMPERATUREMEASURE")] : [])]);
    if (er.theta_int != null) satz("Pset_SpaceThermalRequirements", [eig("SpaceTemperatureWinterMin", er.theta_int, "IFCTHERMODYNAMICTEMPERATUREMEASURE")]);
    satz("HL_Heizlast", [
      eig("Norm", meta.norm || "DIN EN 12831", "IFCLABEL"),
      eig("Geschoss", r.geschoss || "", "IFCLABEL"),
      eig("Beheizt", r.beheizt !== false, "IFCBOOLEAN"),
      ...(er.theta_int != null ? [eig("Innentemperatur", er.theta_int, "IFCTHERMODYNAMICTEMPERATUREMEASURE")] : []),
      ...(tempE != null ? [eig("NormAussentemperatur", tempE, "IFCTHERMODYNAMICTEMPERATUREMEASURE")] : []),
      ...(er.phi_T != null ? [eig("Transmissionswaermeverlust", er.phi_T, "IFCPOWERMEASURE"), eig("Lueftungswaermeverlust", er.phi_V, "IFCPOWERMEASURE"), eig("NormHeizlast", er.phi_HL, "IFCPOWERMEASURE"), eig("SpezifischeHeizlast_W_m2", er.w_m2, "IFCREAL")] : []),
      ...(er.phi_RH ? [eig("Aufheizleistung", er.phi_RH, "IFCPOWERMEASURE"), eig("Auslegungsheizlast", er.phi_auslegung, "IFCPOWERMEASURE")] : []),
      ...(er.q_v != null ? [eig("Luftvolumenstrom_m3_h", er.q_v, "IFCREAL")] : []),
      eig("Geometrie", a.quelle === "schema" ? "schematisch (Länge × Breite)" : a.quelle === "stempel" ? "Lage aus Grundriss, Form schematisch (Länge × Breite)" : a.geeicht ? "aus Grundriss gezeichnet" : "aus Grundriss, Maßstab nicht geeicht", "IFCLABEL"),
    ]);
    const A = er.flaeche ?? r.flaeche, V = er.volumen;
    const q = [];
    if (A != null) q.push(e(`IFCQUANTITYAREA('NetFloorArea',$,$,${ifcZahl(A)},$)`));
    q.push(e(`IFCQUANTITYLENGTH('Height',$,$,${ifcZahl(h)},$)`));
    if (V != null) q.push(e(`IFCQUANTITYVOLUME('NetVolume',$,$,${ifcZahl(V)},$)`));
    const qs = e(`IFCELEMENTQUANTITY('${ifcGuid(id + "/qto/" + r.id)}',${own},'Qto_SpaceBaseQuantities',$,$,(${q.join(",")}))`);
    e(`IFCRELDEFINESBYPROPERTIES('${ifcGuid(id + "/relq/" + r.id)}',${own},$,$,(${raum}),${qs})`);
  }
  for (const s of stockwerke) if (s.raeume.length) e(`IFCRELAGGREGATES('${ifcGuid(id + "/aggr/" + s.gs)}',${own},$,$,${s.st},(${s.raeume.join(",")}))`);

  const kopfZeit = new Date(zeit * 1000).toISOString().slice(0, 19);
  return [
    "ISO-10303-21;", "HEADER;",
    "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');",
    `FILE_NAME(${ifcStr((meta.projekt || "Heizlast") + ".ifc")},'${kopfZeit}',(${ifcStr(meta.autor || "")}),(${ifcStr(meta.firma || "")}),'Auftragsmanager','Auftragsmanager Heizlast','');`,
    "FILE_SCHEMA(('IFC4'));", "ENDSEC;", "DATA;", ...zeilen, "ENDSEC;", "END-ISO-10303-21;", "",
  ].join("\n");
}

// --- CSV-Raumliste ----------------------------------------------------------------
const NUTZUNG_TEXT = { wohnen: "Wohnen", schlafen: "Schlafen", kind: "Kinderzimmer", kueche: "Küche", essen: "Essen", arbeiten: "Arbeiten", flur: "Flur/Diele",
  bad: "Bad", dusche: "Dusche", wc: "WC", hauswirtschaft: "Hauswirtschaft", treppenhaus: "Treppenhaus", nebenraum: "Nebenraum", sonstiges: "Sonstiges" };
export function csv(projekt, ergebnis) {
  const ergById = Object.fromEntries(((ergebnis && ergebnis.raeume) || []).map((e) => [e.id, e]));
  const k = (x, n = 2) => (x == null || x === "" || !isFinite(x) ? "" : (Math.round(x * 10 ** n) / 10 ** n).toString().replace(".", ","));
  const t = (x) => { const s = String(x ?? ""); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const kopf = ["Raumnummer", "Raum", "Geschoss", "Nutzung", "beheizt", "Innentemperatur °C", "Fläche m²", "Höhe m", "Volumen m³", "Phi_T Transmission W", "Phi_V Lüftung W", "Phi_HL Norm-Heizlast W", "W/m²", "Aufheizleistung W", "Luftvolumenstrom m³/h"];
  const zeilen = [kopf.join(";")];
  for (const r of projekt.raeume || []) {
    const e = ergById[r.id] || {};
    zeilen.push([t(r.nummer || ""), t(r.name), t(r.geschoss || ""), t(NUTZUNG_TEXT[r.nutzung] || r.nutzung || ""), r.beheizt === false ? "nein" : "ja", k(e.theta_int, 1), k(e.flaeche ?? r.flaeche), k(e.hoehe ?? r.hoehe), k(e.volumen), k(e.phi_T, 0), k(e.phi_V, 0), k(e.phi_HL, 0), k(e.w_m2, 0), k(e.phi_RH || 0, 0), k(e.q_v, 1)].join(";"));
  }
  if (ergebnis && ergebnis.gebaeude) {
    const g = ergebnis.gebaeude;
    zeilen.push("");
    zeilen.push(["", "Gebäudeheizlast", "", "", "", "", k(g.flaeche), "", k(g.volumen), k(g.phi_T, 0), k(g.phi_V, 0), k(g.phi_HL, 0), k(g.w_m2, 0), k(g.phi_RH || 0, 0), k(g.q_v, 1)].join(";"));
    zeilen.push(["", "Norm-Außentemperatur °C", "", "", "", k(g.theta_e, 1)].join(";"));
  }
  return "﻿" + zeilen.join("\r\n") + "\r\n";
}
