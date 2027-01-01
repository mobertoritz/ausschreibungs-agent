// Baut eine kleine Haustechnik-Datei (IFC4), so wie der Umwandler sie aus Revit liefert. Kein Test, nur Hilfe für cad-ifc-rohre und cad-ifc-geraete.
// rohre: [System, a, b, Durchmesser mm], teile: [Mitte, Kantenlänge]. Millimeter wie aus Revit, zwei Geschosse.
// geraete: [IFC-Klasse, Name, Bezugspunkt, Drehung in Grad, Breite, Tiefe, Höhe, { z: Unterkante über dem Bezugspunkt, art: Art in der Datei }]. Der Bezugspunkt sitzt hinten in der Mitte, vorne ist -y wie in Revit
export function haustechnik(rohre, teile = [], { dazu = "", ebenen = [0, 3], geraete = [] } = {}) {
  const z = []; let nr = 0; const e = (t) => (z.push(`#${++nr}=${t};`), `#${nr}`), f = (x) => { const s = String(Math.round(x * 1e7) / 1e7); return /[.]/.test(s) ? s : s + "."; }, mm = (q) => `(${q.map((x) => f(x * 1000)).join()})`;
  const pt = (q) => e(`IFCCARTESIANPOINT(${mm(q)})`), ri = (q) => e(`IFCDIRECTION((${q.map(f).join()}))`), ax = (q, n, x) => e(`IFCAXIS2PLACEMENT3D(${pt(q)},${n ? ri(n) : "$"},${x ? ri(x) : "$"})`), guid = (i) => "G" + String(i).padStart(21, "0");
  const ort = (q) => e(`IFCLOCALPLACEMENT($,${ax(q)})`), kontext = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,${ax([0, 0, 0])},$)`), einheit = e(`IFCUNITASSIGNMENT((${e("IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)")}))`);
  e(`IFCPROJECT('${guid(900)}',$,'Test',$,$,$,$,(${kontext}),${einheit})`); const geb = e(`IFCBUILDING('${guid(901)}',$,'Haus',$,$,${ort([0, 0, 0])},$,$,.ELEMENT.,$,$,$)`);
  const st = ebenen.map((h, i) => e(`IFCBUILDINGSTOREY('${guid(910 + i)}',$,'Ebene ${i + 1}',$,$,${ort([0, 0, h])},$,$,.ELEMENT.,${f(h * 1000)})`)); e(`IFCRELAGGREGATES('${guid(920)}',$,$,$,${geb},(${st.join()}))`);
  const form = (fl, a, n, x, l) => e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${kontext},'Body','SweptSolid',(${e(`IFCEXTRUDEDAREASOLID(${fl},${ax(a, n, x)},${ri([0, 0, 1])},${f(l * 1000)})`)}))`)}))`), ids = [], je = {};
  rohre.forEach(([system, a, b, d], i) => { const v = b.map((x, j) => x - a[j]), l = Math.hypot(...v), n = v.map((x) => x / l), x = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    const id = e(`IFCPIPESEGMENT('${guid(i + 1)}',$,'Pipe Types:Standard',$,$,${ort([0, 0, 0])},${form(e(`IFCCIRCLEPROFILEDEF(.AREA.,$,$,${f(d / 2)})`), a, n, x, l)},$,$)`); ids.push(id); if (system) (je[system] ||= []).push(id); });
  teile.forEach(([m, k], i) => ids.push(e(`IFCPIPEFITTING('${guid(i + 500)}',$,'Elbow',$,$,${ort(m)},${form(e(`IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${f(k * 1000)},${f(k * 1000)})`), [0, 0, -k / 2], [0, 0, 1], [1, 0, 0], k)},$,$)`)));
  geraete.forEach(([klasse, name, m, grad, b, t, h, { z: uk = 0, art = "" } = {}], i) => { const w = (grad * Math.PI) / 180;
    ids.push(e(`${klasse}('${guid(i + 700)}',$,'${name}',$,$,${e(`IFCLOCALPLACEMENT($,${ax(m, [0, 0, 1], [Math.cos(w), Math.sin(w), 0])})`)},${form(e(`IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${f(b * 1000)},${f(t * 1000)})`), [0, -t / 2, uk], [0, 0, 1], [1, 0, 0], h)},$,${art ? `.${art}.` : "$"})`)); });
  e(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(930)}',$,$,$,(${ids.join()}),${st[0]})`); Object.entries(je).forEach(([n, l], i) => e(`IFCRELASSIGNSTOGROUP('${guid(950 + i)}',$,$,$,(${l.join()}),$,${e(`IFCDISTRIBUTIONSYSTEM('${guid(940 + i)}',$,'${n}',$,$,$,$)`)})`));
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('','',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${z.join("\n")}\n${dazu}\nENDSEC;\nEND-ISO-10303-21;\n`;
}
