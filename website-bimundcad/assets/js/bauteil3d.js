// BIM und CAD – Brandschutzklappe in 3D mit Detailstufen (LOD 100 bis 500).
// Alles lokal, keine externen Server. Einheit: 1 = 100 mm.
import * as THREE from './three.module.min.js';
import { OrbitControls } from './OrbitControls.js';

const B = 4, H = 2, L = 5;          // Nennmaß 400 × 200, Gehäuselänge 500
const T = 0.06;                     // Blechdicke (überzeichnet, damit sichtbar)
const F = 0.32, FT = 0.12;          // Flanschbreite, Flanschtiefe

export function starteBauteil({ container, beiStufe }) {
  const klein = innerWidth < 760;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, klein ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.appendChild(renderer.domElement);

  const szene = new THREE.Scene();
  szene.add(new THREE.HemisphereLight(0xe8f0ff, 0x0b1626, 1.6));
  const sonne = new THREE.DirectionalLight(0xffffff, 2.4); sonne.position.set(8, 14, 10); szene.add(sonne);
  const gegen = new THREE.DirectionalLight(0x9fe7dc, 0.7); gegen.position.set(-10, 4, -8); szene.add(gegen);

  const kamera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  kamera.position.set(13, 7.5, 15);

  // ---------- Materialien: "Modell" (LOD 100–400) und "echt" (LOD 500)
  const mModell = new THREE.MeshStandardMaterial({ color: 0x8ea3bd, roughness: 0.55, metalness: 0.15 });
  const mInnen = new THREE.MeshStandardMaterial({ color: 0x4f6582, roughness: 0.7, side: THREE.DoubleSide });
  const mAkzent = new THREE.MeshStandardMaterial({ color: 0x0f8f80, roughness: 0.45 });
  const mDunkel = new THREE.MeshStandardMaterial({ color: 0x1b2a3f, roughness: 0.6 });
  const mRot = new THREE.MeshStandardMaterial({ color: 0xe5484d, roughness: 0.5 });
  const mStahl = new THREE.MeshStandardMaterial({ color: 0xb9c3cf, roughness: 0.35, metalness: 0.8 });
  const mKante = new THREE.LineBasicMaterial({ color: 0x5fd3c4, transparent: true, opacity: 0.7 });
  const mHuelle = new THREE.MeshBasicMaterial({ color: 0x5fd3c4, transparent: true, opacity: 0.08, depthWrite: false });
  const mFrei = new THREE.LineDashedMaterial({ color: 0xffd23d, dashSize: 0.25, gapSize: 0.18 });
  const mFreiFl = new THREE.MeshBasicMaterial({ color: 0xffd23d, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.DoubleSide });

  // verzinktes Blech: Zinkblumen als kleine Canvas-Textur
  function zinkTextur() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#aab4c0'; g.fillRect(0, 0, 256, 256);
    let s = 7; const zufall = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 140; i++) {
      const x = zufall() * 256, y = zufall() * 256, r = 6 + zufall() * 22, h = 150 + zufall() * 70;
      g.fillStyle = `rgba(${h},${h + 6},${h + 14},.35)`; g.beginPath();
      for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2 + zufall(); g.lineTo(x + Math.cos(a) * r * (0.6 + zufall() * 0.5), y + Math.sin(a) * r * (0.6 + zufall() * 0.5)); }
      g.fill();
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const mZink = new THREE.MeshStandardMaterial({ map: zinkTextur(), roughness: 0.38, metalness: 0.75, side: THREE.DoubleSide });
  const mAntriebEcht = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.6 });
  function schildTextur() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#e9edf1'; g.fillRect(0, 0, 512, 256); g.strokeStyle = '#1b2a3f'; g.lineWidth = 6; g.strokeRect(8, 8, 496, 240);
    g.fillStyle = '#1b2a3f'; g.font = 'bold 34px ui-monospace,Consolas,monospace'; g.fillText('BSK-K90  400 × 200', 28, 62);
    g.font = '26px ui-monospace,Consolas,monospace';
    ['EI 90 (ve-ho i↔o) S', 'Antrieb 24 V · Federrücklauf', 'Serien-Nr. 2026-0417', 'Einbau 11/2026 · geprüft 12/2026'].forEach((t, i) => g.fillText(t, 28, 110 + i * 36));
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  const modell = new THREE.Group(); szene.add(modell);
  const stufen = {};                         // Gruppe je Detailstufe
  [100, 200, 300, 350, 400, 500].forEach(s => { stufen[s] = new THREE.Group(); modell.add(stufen[s]); });
  const echt = [];                           // Meshes, die bei LOD 500 das echte Material bekommen
  const kanten = [];
  function box(w, h, d, mat, x, y, z, gruppe, mitKante = true, echtMat = null) {
    const geo = new THREE.BoxGeometry(w, h, d), m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); gruppe.add(m);
    if (mitKante) { const k = new THREE.LineSegments(new THREE.EdgesGeometry(geo), mKante); k.position.copy(m.position); gruppe.add(k); kanten.push(k); }
    if (echtMat) echt.push([m, mat, echtMat]);
    return m;
  }
  function zyl(r, l, mat, x, y, z, achse, gruppe, seg = 16, echtMat = null) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, seg), mat); m.position.set(x, y, z);
    if (achse === 'x') m.rotation.z = Math.PI / 2; if (achse === 'z') m.rotation.x = Math.PI / 2;
    gruppe.add(m); if (echtMat) echt.push([m, mat, echtMat]); return m;
  }

  // ---------- LOD 100: Platzhalter-Volumen (inkl. Antrieb)
  const huelle = new THREE.BoxGeometry(B + 2 * F + 1.1, H + 2 * F + 0.4, L);
  const h100 = new THREE.Mesh(huelle, mHuelle); h100.position.set(0.55, 0.2, 0); stufen[100].add(h100);
  const k100 = new THREE.LineSegments(new THREE.EdgesGeometry(huelle), mKante); k100.position.copy(h100.position); stufen[100].add(k100);

  // ---------- LOD 200: generischer Kanal-Körper mit Anschlüssen
  box(B + 2 * F, H + 2 * F, L, mModell, 0, 0, 0, stufen[200]);
  function anschluss(z, richtung) {
    const g = new THREE.Group(); g.position.set(0, 0, z);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 8, 32), mAkzent); g.add(ring);
    const pfeil = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 20), mAkzent); pfeil.rotation.x = richtung * Math.PI / 2; pfeil.position.z = richtung * 0.55; g.add(pfeil);
    return g;
  }
  const an1 = anschluss(L / 2 + 0.25, 1), an2 = anschluss(-L / 2 - 0.25, -1);
  const anschluesse = new THREE.Group(); anschluesse.add(an1, an2); modell.add(anschluesse);

  // ---------- LOD 300: genaue Geometrie
  const g3 = stufen[300];
  box(B + 2 * T, T, L - 2 * FT, mModell, 0, H / 2 + T / 2, 0, g3, true, mZink);          // oben
  box(B + 2 * T, T, L - 2 * FT, mModell, 0, -H / 2 - T / 2, 0, g3, true, mZink);         // unten
  box(T, H, L - 2 * FT, mModell, B / 2 + T / 2, 0, 0, g3, true, mZink);                  // rechts
  box(T, H, L - 2 * FT, mModell, -B / 2 - T / 2, 0, 0, g3, true, mZink);                 // links
  const loecher = [];
  [L / 2 - FT / 2, -L / 2 + FT / 2].forEach(z => {
    box(B + 2 * F, F, FT, mModell, 0, H / 2 + F / 2, z, g3, true, mZink); box(B + 2 * F, F, FT, mModell, 0, -H / 2 - F / 2, z, g3, true, mZink);
    box(F, H, FT, mModell, B / 2 + F / 2, 0, z, g3, true, mZink); box(F, H, FT, mModell, -B / 2 - F / 2, 0, z, g3, true, mZink);
    // Bohrungen im Flansch
    const p = [];
    for (let i = 0; i < 4; i++) { const x = -B / 2 + B * (i + 0.5) / 4; p.push([x, H / 2 + F / 2], [x, -H / 2 - F / 2]); }
    p.push([B / 2 + F / 2, 0], [-B / 2 - F / 2, 0], [B / 2 + F / 2, H / 2 + F / 2], [-B / 2 - F / 2, H / 2 + F / 2], [B / 2 + F / 2, -H / 2 - F / 2], [-B / 2 - F / 2, -H / 2 - F / 2]);
    p.forEach(([x, y]) => loecher.push([x, y, z]));
  });
  const lochGeo = new THREE.CylinderGeometry(0.07, 0.07, FT + 0.02, 10);
  const lochMesh = new THREE.InstancedMesh(lochGeo, mDunkel, loecher.length);
  const d = new THREE.Object3D();
  loecher.forEach(([x, y, z], i) => { d.position.set(x, y, z); d.rotation.set(Math.PI / 2, 0, 0); d.updateMatrix(); lochMesh.setMatrixAt(i, d.matrix); });
  g3.add(lochMesh);
  // Klappenblatt (dreht sich um die x-Achse)
  const blatt = new THREE.Group(); g3.add(blatt);
  const bm = new THREE.Mesh(new THREE.BoxGeometry(B - 0.08, H - 0.1, 0.08), mInnen); blatt.add(bm);
  const bk = new THREE.LineSegments(new THREE.EdgesGeometry(bm.geometry), mKante); blatt.add(bk); kanten.push(bk);
  zyl(0.06, B + 0.5, mStahl, 0, 0, 0, 'x', g3);                                              // Welle
  // Antrieb rechts außen
  const ax = B / 2 + F + 0.55;
  box(1.0, 1.3, 1.9, mAkzent, ax, 0.15, 0.2, g3, true, mAntriebEcht);
  box(0.5, 0.5, 0.3, mDunkel, ax - 0.75, 0, 0, g3, false);                                    // Kupplung zur Welle
  // thermische Auslöseeinrichtung 72 °C und Revisionsöffnung oben
  zyl(0.16, 0.45, mRot, ax, -0.75, -0.8, 'y', g3);
  box(2.2, 0.08, 1.5, mDunkel, -0.4, H / 2 + T + 0.04, -0.6, g3, true, mZink);
  [[-1.3, -1.2], [0.5, -1.2], [-1.3, 0], [0.5, 0]].forEach(([x, z]) => zyl(0.09, 0.14, mStahl, x, H / 2 + T + 0.12, z, 'y', g3));

  // ---------- LOD 350: Schnittstellen zu anderen Gewerken (Abhängung, Freiraum)
  const g35 = stufen[350];
  const unten = -H / 2 - F - 0.18;
  [L / 2 - 0.9, -L / 2 + 0.9].forEach(z => {
    box(B + 2 * F + 1.0, 0.18, 0.35, mStahl, 0, unten, z, g35, true);                        // Traverse
    [-(B / 2 + F + 0.3), B / 2 + F + 0.3].forEach(x => zyl(0.05, 4.4, mStahl, x, unten + 2.2, z, 'y', g35, 8));  // Gewindestange M10
  });
  const decke = new THREE.Mesh(new THREE.PlaneGeometry(10, 8), new THREE.MeshBasicMaterial({ color: 0x5fd3c4, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false }));
  decke.rotation.x = Math.PI / 2; decke.position.y = unten + 4.4; g35.add(decke);
  const freiGeo = new THREE.BoxGeometry(3.0, 3.0, 3.0);
  const frei = new THREE.LineSegments(new THREE.EdgesGeometry(freiGeo), mFrei); frei.computeLineDistances(); frei.position.set(ax + 2.0, 0.15, 0.2); g35.add(frei);
  const freiF = new THREE.Mesh(freiGeo, mFreiFl); freiF.position.copy(frei.position); g35.add(freiF);

  // ---------- LOD 400: Montage (Schrauben, Muttern, Dichtung, Kabel, Endschalter)
  const g4 = stufen[400];
  const schraube = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 6), mStahl, loecher.length * 2);
  loecher.forEach(([x, y, z], i) => {
    [1, -1].forEach((s, j) => { d.position.set(x, y, z + s * (FT / 2 + 0.05)); d.rotation.set(Math.PI / 2, 0, 0); d.updateMatrix(); schraube.setMatrixAt(i * 2 + j, d.matrix); });
  });
  g4.add(schraube);
  [L / 2 + 0.03, -L / 2 - 0.03].forEach(z => {                                              // Dichtung am Flansch
    box(B + 0.1, 0.07, 0.05, mDunkel, 0, H / 2 + 0.05, z, g4, false); box(B + 0.1, 0.07, 0.05, mDunkel, 0, -H / 2 - 0.05, z, g4, false);
    box(0.07, H + 0.1, 0.05, mDunkel, B / 2 + 0.05, 0, z, g4, false); box(0.07, H + 0.1, 0.05, mDunkel, -B / 2 - 0.05, 0, z, g4, false);
  });
  [L / 2 - 0.9, -L / 2 + 0.9].forEach(z => [-(B / 2 + F + 0.3), B / 2 + F + 0.3].forEach(x => { zyl(0.1, 0.12, mStahl, x, unten - 0.15, z, 'y', g4, 6); zyl(0.1, 0.12, mStahl, x, unten + 0.15, z, 'y', g4, 6); }));
  box(0.35, 0.45, 0.6, mDunkel, ax, 0.95, -0.9, g4, true);                                   // Endschalter
  box(0.35, 0.45, 0.6, mDunkel, ax, 0.95, 1.4, g4, true);
  const kabel = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(ax + 0.3, 0.8, 1.15), new THREE.Vector3(ax + 0.9, 1.4, 1.6), new THREE.Vector3(ax + 0.9, 2.4, 2.0), new THREE.Vector3(ax + 0.5, unten + 4.35, 2.3)]), 40, 0.06, 8), mDunkel);
  g4.add(kabel);

  // ---------- LOD 500: Typschild (wie eingebaut, geprüft)
  const schild = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.75), new THREE.MeshStandardMaterial({ map: schildTextur(), roughness: 0.5 }));
  schild.rotation.y = Math.PI / 2; schild.position.set(ax + 0.51, 0.15, 0.2); stufen[500].add(schild);

  // ---------- Steuerung
  const controls = new OrbitControls(kamera, renderer.domElement);
  controls.target.set(0.6, 0.3, 0);
  controls.enableDamping = true; controls.dampingFactor = 0.07;
  controls.enableZoom = false; controls.enablePan = false;
  controls.minPolarAngle = 0.35; controls.maxPolarAngle = 2.2;
  controls.autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches; controls.autoRotateSpeed = 0.9;
  renderer.domElement.style.touchAction = 'pan-y';
  let ruhe;
  controls.addEventListener('start', () => { controls.autoRotate = false; clearTimeout(ruhe); container.classList.add('gedreht'); });
  controls.addEventListener('end', () => { clearTimeout(ruhe); ruhe = setTimeout(() => controls.autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches, 7000); });

  function groesse() {
    const W = container.clientWidth, Hh = container.clientHeight;
    renderer.setSize(W, Hh, false); renderer.domElement.style.width = W + 'px'; renderer.domElement.style.height = Hh + 'px';
    kamera.aspect = W / Hh; kamera.fov = 30; kamera.updateProjectionMatrix(); einpassen(true);
  }
  // Kamera so weit zurück, dass das sichtbare Modell ganz ins Bild passt (auch im Hochformat)
  const zielPunkt = new THREE.Vector3(0.6, 0.3, 0); let zielAbstand = 20;
  function einpassen(sofort) {
    const kasten = new THREE.Box3(), teil = new THREE.Box3();
    modell.updateMatrixWorld(true);
    modell.traverseVisible(o => { if ((o.isMesh || o.isLineSegments) && o.geometry && o.geometry !== decke.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); kasten.union(teil.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); } });
    const kugel = kasten.getBoundingSphere(new THREE.Sphere());
    if (!isFinite(kugel.radius) || kugel.radius === 0) return;
    const vfov = kamera.fov * Math.PI / 180, hfov = 2 * Math.atan(Math.tan(vfov / 2) * kamera.aspect);
    zielAbstand = kugel.radius / Math.sin(Math.min(vfov, hfov) / 2) * 0.92;
    zielPunkt.copy(kugel.center);
    if (sofort) { controls.target.copy(zielPunkt); kamera.position.sub(controls.target).setLength(zielAbstand).add(controls.target); }
  }
  addEventListener('resize', groesse); groesse();

  // ---------- Detailstufe setzen
  let lod = 300, klappeZu = false, blattWinkel = Math.PI / 2, puls = 0;
  function setzeLod(n) {
    lod = n;
    stufen[100].visible = n === 100;
    stufen[200].visible = n === 200;
    stufen[300].visible = n >= 300; stufen[350].visible = n >= 350; stufen[400].visible = n >= 400; stufen[500].visible = n >= 500;
    anschluesse.visible = n >= 200 && n < 500;
    echt.forEach(([m, a, b]) => m.material = n >= 500 ? b : a);
    kanten.forEach(k => k.visible = n < 500);
    puls = 1;
    let dreiecke = 0;
    modell.traverseVisible(o => { if (o.isMesh && o.geometry.index) dreiecke += o.geometry.index.count / 3 * (o.isInstancedMesh ? o.count : 1); });
    beiStufe && beiStufe(n, Math.round(dreiecke));
    einpassen(false);
  }
  setzeLod(300);

  let sichtbar = true, laeuft = true;
  new IntersectionObserver(([e]) => sichtbar = e.isIntersecting, { threshold: 0.01 }).observe(container);
  document.addEventListener('visibilitychange', () => laeuft = !document.hidden);
  const uhr = new THREE.Clock();
  (function schleife() {
    requestAnimationFrame(schleife);
    const dt = Math.min(uhr.getDelta(), 0.05);
    if (!sichtbar || !laeuft) return;
    const ziel = klappeZu ? 0 : Math.PI / 2;   // offen: Blatt liegt in Strömungsrichtung
    blattWinkel += (ziel - blattWinkel) * Math.min(1, dt * 4); blatt.rotation.x = blattWinkel;
    if (puls > 0) { puls = Math.max(0, puls - dt * 1.6); mKante.opacity = 0.7 + puls * 0.3; modell.scale.setScalar(1 + Math.sin(puls * Math.PI) * 0.015); }
    const t = performance.now() / 1000; [an1, an2].forEach((a, i) => a.children[1].position.z = (i ? -1 : 1) * (0.55 + Math.sin(t * 3) * 0.08));
    controls.target.lerp(zielPunkt, Math.min(1, dt * 3));
    const v = kamera.position.clone().sub(controls.target); v.setLength(v.length() + (zielAbstand - v.length()) * Math.min(1, dt * 3)); kamera.position.copy(controls.target).add(v);
    controls.update(); renderer.render(szene, kamera);
  })();

  return { setzeLod, klappe(zu) { klappeZu = zu; } };
}
