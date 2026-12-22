// BIM und CAD: zwei ausgearbeitete Dinge im Klinikmodell.
// lueftungsgeraet: Gerät auf dem Dach (Halt „BIM-Bauteile“). arbeitsplatz: Schreibtisch im 4. Geschoss,
// auf dem Bildschirm nummeriert ein Plugin einen Sprinklerplan (Halt „Revit-Plugins“). Maße in Metern.
const helfer = THREE => {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .55, ...o });
  const setze = (g, geo, m, x, y, z, rx = 0, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); g.add(o); return o; };
  return { M, setze, kiste: (g, w, h, d, m, x, y, z, rx, ry) => setze(g, new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry), rolle: (g, r, h, m, x, y, z, rx = 0, n = 24) => setze(g, new THREE.CylinderGeometry(r, r, h, n), m, x, y, z, rx) };
};

export function lueftungsgeraet(THREE) {
  const G = new THREE.Group(), { M, kiste, rolle } = helfer(THREE);
  const blech = M('#e4e8ea'), rahmen = M('#59646b'), dunkel = M('#22292d'), rot = M('#e5484d'), blau = M('#6fa8ff'), q = Math.PI / 2;
  for (let i = 0; i < 4; i++) {
    const x = -3.6 + i * 2.4; kiste(G, 2.3, 2.6, 3, blech, x, 1.6, 0);
    [-1.16, 1.16].forEach(d => kiste(G, .1, 2.72, 3.12, rahmen, x + d, 1.6, 0)); [.25, 3].forEach(y => kiste(G, 2.4, .1, 3.12, rahmen, x, y, 0));
  }
  kiste(G, 10, .3, 2.6, rahmen, 0, .05, 0);
  rolle(G, .95, .1, dunkel, -1.2, 1.65, 1.53, q, 40);
  const rad = new THREE.Group(); rad.position.set(-1.2, 1.65, 1.6); G.add(rad);
  for (let i = 0; i < 7; i++) { const f = kiste(rad, .8, .2, .05, blech, 0, 0, 0); f.rotation.z = i * Math.PI * 2 / 7; f.translateX(.45); }
  rolle(rad, .16, .14, rot, 0, 0, .02, q, 20);
  kiste(G, 1.8, 2.1, .08, M('#f4f6f7'), -3.6, 1.65, 1.54); kiste(G, .1, .5, .14, dunkel, -2.95, 1.65, 1.6);
  for (let i = 0; i < 9; i++) kiste(G, 1.9, .07, .12, rahmen, 1.2, .7 + i * .23, 1.55);
  [[1.1, rot], [2.1, blau]].forEach(([y, m]) => { rolle(G, .13, 1.6, m, 3.3, y, 2.1, q); rolle(G, .24, .12, rahmen, 3.3, y, 1.7, q); });
  kiste(G, 1.8, 1.3, 1.8, M('#6fa8ff', { transparent: true, opacity: .75 }), 5.7, 1.9, 0); kiste(G, .14, 1.6, 2.1, rahmen, 5, 1.9, 0);
  G.position.set(7, 28.5, -3); G.userData.dreh = dt => rad.rotation.z -= dt * 2.2;
  return G;
}

/* Bildschirminhalt: Grundriss mit Sprinklern, die nacheinander eine Nummer bekommen */
const B = 1280, H = 760, KOEPFE = [];
[[70, 150, 380, 190, 4, 2], [70, 380, 380, 270, 4, 3], [480, 150, 350, 190, 3, 2], [480, 380, 350, 270, 3, 3]].forEach(([x, y, w, h, nx, ny]) => { for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) KOEPFE.push([x + w * (i + .5) / nx, y + h * (j + .5) / ny]); });
const DAUER = 13, KLICK = 1.7, ENDE = 8.6;
function male(g, t) {
  const r = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, txt = (s, x, y, c, gr = 20, fett = 500, a = 'left') => { g.fillStyle = c; g.font = `${fett} ${gr}px Inter,Arial,sans-serif`; g.textAlign = a; g.fillText(s, x, y); };
  const linie = (p, c, d) => { g.strokeStyle = c; g.lineWidth = d; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); };
  const n = Math.max(0, Math.min(KOEPFE.length, Math.floor((t - KLICK - .5) / (ENDE - KLICK - .5) * (KOEPFE.length + 1)))), fertig = n >= KOEPFE.length;
  r(0, 0, B, H, '#0b1626'); r(0, 0, B, 104, '#1b3354');
  // Werkzeugleiste
  ['Nummerieren', 'Excel-Abgleich', 'Räume und OKS', 'Prüfen'].forEach((w, i) => {
    const x = 24 + i * 214, an = i === 0 && t > KLICK - .5; r(x, 20, 200, 64, an ? (t > KLICK && t < KLICK + .2 ? '#2f8f84' : '#5fd3c4') : '#26456b'); txt(w, x + 100, 60, an ? '#0a1220' : '#fff', 24, 600, 'center');
  });
  txt('Ebene 07', B - 28, 60, '#9fb4cc', 24, 500, 'right');
  // Grundriss
  r(24, 128, 852, 548, '#0e1b2e'); g.strokeStyle = '#9fb4cc'; g.lineWidth = 7; g.strokeRect(60, 140, 780, 520);
  [[[465, 140], [465, 300]], [[465, 420], [465, 660]], [[60, 360], [380, 360]], [[540, 360], [840, 360]]].forEach(p => linie(p, '#9fb4cc', 7));
  linie([[60, 360], [840, 360]], 'rgba(255,46,126,.5)', 5);
  KOEPFE.forEach(([x, y], i) => {
    const an = i < n, neu = i === n - 1 && !fertig;
    linie([[x, y], [x, 360]], 'rgba(255,46,126,.35)', 3);
    g.beginPath(); g.arc(x, y - 6, neu ? 15 : 10, 0, 7); g.fillStyle = an ? '#ff2e7e' : '#0e1b2e'; g.fill(); g.strokeStyle = '#ff2e7e'; g.lineWidth = 3.5; g.stroke();
    if (an) { r(x - 27, y + 12, 54, 29, neu ? '#5fd3c4' : '#0e1b2e'); txt(String(i + 1).padStart(3, '0'), x, y + 35, neu ? '#0a1220' : '#e8eef6', 25, 700, 'center'); }
  });
  // Liste rechts
  txt('Sprinkler nummerieren', 912, 164, '#e8eef6', 27, 700); txt('Reihenfolge: Raum, dann Leitung', 912, 196, '#8fa3bb', 20);
  r(912, 220, 340, 14, '#22344d'); r(912, 220, 340 * n / KOEPFE.length, 14, '#5fd3c4');
  txt(`${n} von ${KOEPFE.length}`, 912, 268, '#e8eef6', 24, 600);
  for (let k = 0; k < 9; k++) { const i = Math.max(0, n - 9) + k; if (i >= n) break; const y = 316 + k * 36; txt('SP-07-' + String(i + 1).padStart(3, '0'), 912, y, '#e8eef6', 21, 600); txt('Raum 7.0' + (i < 8 ? 1 : i < 20 ? 2 : i < 26 ? 3 : 4), 1070, y, '#8fa3bb', 21); linie([[912, y + 11], [1252, y + 11]], '#22344d', 1.5); }
  // Statuszeile
  r(0, 700, B, 60, fertig ? '#0f8f80' : '#13233a'); txt(fertig ? `Fertig. ${KOEPFE.length} Bauteile nummeriert, 0 doppelt.` : t > KLICK ? 'Nummern werden vergeben' : 'Bereit', 28, 739, '#e8eef6', 24, 600);
  // Mauszeiger
  const w = Math.min(1, Math.max(0, (t - .3) / 1.1)), e = w * w * (3 - 2 * w), z = Math.min(1, Math.max(0, (t - KLICK - .3) / .9)), mx = 620 + (150 - 620) * e + 900 * z * z, my = 520 + (62 - 520) * e + 500 * z;
  g.beginPath(); [[0, 0], [0, 34], [8, 27], [14, 40], [20, 37], [14, 25], [25, 25]].forEach(([a, b], i) => i ? g.lineTo(mx + a, my + b) : g.moveTo(mx + a, my + b)); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#e8eef6'; g.lineWidth = 2.5; g.stroke();
}

export const TISCH = [3.2, 16, 6]; // Lage im Gebäude: Fußboden 4. Geschoss
export function arbeitsplatz(THREE, ruhig) {
  const G = new THREE.Group(), { M, kiste, rolle, setze } = helfer(THREE);
  const holz = M('#5d4a37', { roughness: .7 }), dunkel = M('#23292d', { roughness: .45 }), alu = M('#c5cccf', { roughness: .35, metalness: .4 }), weiss = M('#e8eef6', { roughness: .8 }), rot = M('#5fd3c4'), stoff = M('#3b454b', { roughness: .95 });
  // Boden und Rückwand, damit der Platz im durchsichtigen Gebäude Halt hat
  kiste(G, 4.6, .06, 3.4, M('#0c1522', { roughness: 1 }), 0, .03, .2); kiste(G, 4.6, 2.7, .1, M('#0b1422', { roughness: 1 }), 0, 1.4, -1);
  // Schreibtisch
  kiste(G, 2, .04, .9, holz, 0, .75, 0); [-.9, .9].forEach(x => { kiste(G, .06, .72, .06, alu, x, .37, 0); kiste(G, .07, .04, .8, alu, x, .05, 0); });
  // Bildschirm
  const c = document.createElement('canvas'); c.width = B; c.height = H; const g = c.getContext('2d'); male(g, ruhig ? ENDE + 1 : 0);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true;
  kiste(G, .98, .6, .035, dunkel, 0, 1.24, -.2); setze(G, new THREE.PlaneGeometry(.945, .561), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), 0, 1.24, -.181);
  kiste(G, .07, .3, .03, alu, 0, .92, -.24); kiste(G, .3, .015, .2, alu, 0, .778, -.2);
  // Tastatur, Maus, Rechner
  kiste(G, .44, .015, .14, alu, -.04, .778, .16, .04);
  const tasten = new THREE.InstancedMesh(new THREE.BoxGeometry(.025, .008, .023), weiss, 60), m4 = new THREE.Matrix4(); for (let i = 0; i < 60; i++) tasten.setMatrixAt(i, m4.makeTranslation(-.24 + (i % 15) * .0285, .79 - Math.floor(i / 15) * .0012, .115 + Math.floor(i / 15) * .029)); G.add(tasten);
  const maus = setze(G, new THREE.SphereGeometry(.034, 20, 12), weiss, .3, .778, .17); maus.scale.set(.85, .7, 1.4);
  kiste(G, .2, .46, .44, dunkel, .66, .29, -.1); kiste(G, .012, .06, .006, rot, .6, .46, .123);
  // Tasse, Planrolle, Plan auf dem Tisch, Lampe
  rolle(G, .04, .095, rot, -.68, .818, .08); rolle(G, .033, .004, M('#4a2f1f'), -.68, .864, .08);
  kiste(G, .42, .003, .297, weiss, .68, .772, .16, 0, -.12); for (let i = 0; i < 4; i++) kiste(G, .3 - i * .05, .001, .004, i % 2 ? rot : dunkel, .66, .775, .07 + i * .05, 0, -.12);
  rolle(G, .1, .015, dunkel, -.78, .778, -.25); kiste(G, .018, .5, .018, dunkel, -.78, 1.02, -.25); kiste(G, .3, .02, .05, dunkel, -.65, 1.27, -.22);
  // Stuhl, zur Seite gedreht
  const S = new THREE.Group(); S.position.set(-1.15, 0, .85); S.rotation.y = .75; G.add(S);
  kiste(S, .48, .08, .46, stoff, 0, .48, 0); kiste(S, .44, .52, .06, stoff, 0, .86, .23, -.1); rolle(S, .03, .36, alu, 0, .27, 0);
  for (let i = 0; i < 5; i++) { const a = i * Math.PI * .4; kiste(S, .3, .03, .04, dunkel, Math.cos(a) * .15, .1, Math.sin(a) * .15, 0, -a); }
  G.position.set(...TISCH);
  let t = 0, zuletzt = -1;
  G.userData.start = () => { t = 0; zuletzt = -1; };
  G.userData.lauf = dt => { if (ruhig) return; t = (t + dt) % DAUER; const k = Math.floor(t * 20); if (k !== zuletzt) { zuletzt = k; male(g, t); tex.needsUpdate = true; } };
  G.userData.zeige = x => { male(g, x); tex.needsUpdate = true; };
  return G;
}
