// BIM und CAD – interaktives Krankenhaus-Modell mit Röntgen-Slider
// Alles lokal, keine externen Server.
import * as THREE from './three.module.min.js';
import { OrbitControls } from './OrbitControls.js';
import { RoomEnvironment } from './RoomEnvironment.js';

const GEWERKE = {
  heizung_vl: { name: 'Heizung Vorlauf', farbe: 0xff4d4d, r: 0.2, gruppe: 'heizung' },
  heizung_rl: { name: 'Heizung Rücklauf', farbe: 0x3d8bff, r: 0.2, gruppe: 'heizung' },
  trinkwasser: { name: 'Trinkwasser', farbe: 0x2ee59d, r: 0.14, gruppe: 'sanitaer' },
  abwasser: { name: 'Abwasser', farbe: 0xc8894a, r: 0.28, gruppe: 'abwasser' },
  sprinkler: { name: 'Sprinkler', farbe: 0xff2e7e, r: 0.12, gruppe: 'sprinkler' },
  medgas: { name: 'Medizinische Gase', farbe: 0xffd23d, r: 0.08, gruppe: 'medgas' },
};
const LUFT_FARBE = 0x6fa8ff;

export function starteKlinik(opts) {
  const { container, slider, griff, beiFertig, beiFortschritt, legende, labelsEl } = opts;
  const istTouch = matchMedia('(pointer: coarse)').matches;
  const klein = innerWidth < 760;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, klein ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const szene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  szene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const kamera = new THREE.PerspectiveCamera(32, 1, 1, 2000);
  const ziel = new THREE.Vector3(0, 7, 12);

  // ---------- Gruppen
  const massiv = new THREE.Group();   // Gebäude außen
  const roentgen = new THREE.Group(); // Kanten, Geschossdecken
  const technik = new THREE.Group();  // Rohre, Kanäle, Geräte
  const umfeld = new THREE.Group();   // Boden, Bäume (beide Ansichten)
  szene.add(massiv, roentgen, technik, umfeld);

  // Licht
  szene.add(new THREE.HemisphereLight(0xe8f0ff, 0x0b1626, 1.1));
  const sonne = new THREE.DirectionalLight(0xffffff, 2.2);
  sonne.position.set(60, 90, 50);
  szene.add(sonne);

  // ---------- Materialien
  const matBeton = new THREE.MeshStandardMaterial({ color: 0xf1f4f8, roughness: 0.75, metalness: 0.0 });
  const matBeton2 = new THREE.MeshStandardMaterial({ color: 0xd9e0e9, roughness: 0.8 });
  const matGlas = new THREE.MeshStandardMaterial({ color: 0x163252, roughness: 0.08, metalness: 0.6, envMapIntensity: 1.4 });
  const matFinne = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
  const matAkzent = new THREE.MeshStandardMaterial({ color: 0x0f8f80, roughness: 0.5 });
  const matDach = new THREE.MeshStandardMaterial({ color: 0x9aa7b8, roughness: 0.9 });
  const matKante = new THREE.LineBasicMaterial({ color: 0x5fd3c4, transparent: true, opacity: 0.55 });
  const matKanteFein = new THREE.LineBasicMaterial({ color: 0x5fd3c4, transparent: true, opacity: 0.18 });
  const matFuell = new THREE.MeshBasicMaterial({ color: 0x5fd3c4, transparent: true, opacity: 0.035, depthWrite: false, side: THREE.DoubleSide });

  // ---------- Baukörper
  const GH = 4; // Geschosshöhe
  const bloecke = [
    { name: 'Hauptbau', x0: -32, x1: 32, z0: -12, z1: 12, g: 7 },
    { name: 'Bettenflügel', x0: 12, x1: 32, z0: 12, z1: 40, g: 5 },
    { name: 'Notaufnahme', x0: -32, x1: -4, z0: 12, z1: 26, g: 2 },
  ];
  const finnenGeo = new THREE.BoxGeometry(0.35, 1, 0.6);
  const finnen = [];

  function block(b) {
    const w = b.x1 - b.x0, d = b.z1 - b.z0, h = b.g * GH;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    for (let i = 0; i <= b.g; i++) {
      const y = i * GH;
      const decke = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, i === b.g ? 0.9 : 0.55, d + 0.8), i === b.g ? matDach : matBeton);
      decke.position.set(cx, y + (i === b.g ? 0.45 : 0), cz);
      massiv.add(decke);
      if (i < b.g) {
        const glas = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, GH - 0.55, d - 0.3), matGlas);
        glas.position.set(cx, y + GH / 2, cz);
        massiv.add(glas);
        // Röntgen: Geschossdecken
        const plan = new THREE.Mesh(new THREE.PlaneGeometry(w, d), matFuell);
        plan.rotation.x = -Math.PI / 2; plan.position.set(cx, y + 0.01, cz);
        roentgen.add(plan);
        const rand = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.01, d)), i === 0 ? matKante : matKanteFein);
        rand.position.set(cx, y, cz);
        roentgen.add(rand);
      }
    }
    // Finnen
    const schritt = 2.4;
    for (let x = b.x0 + 1.2; x < b.x1 - 0.6; x += schritt) {
      finnen.push([x, cz - d / 2 - 0.35, h], [x, cz + d / 2 + 0.35, h]);
    }
    for (let z = b.z0 + 1.2; z < b.z1 - 0.6; z += schritt) {
      finnen.push([cx - w / 2 - 0.35, z, h, true], [cx + w / 2 + 0.35, z, h, true]);
    }
    // Röntgen: Außenkanten
    const aussen = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), matKante);
    aussen.position.set(cx, h / 2, cz);
    roentgen.add(aussen);
  }
  bloecke.forEach(block);

  const finnenMesh = new THREE.InstancedMesh(finnenGeo, matFinne, finnen.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3();
  finnen.forEach(([x, z, h, quer], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), quer ? Math.PI / 2 : 0);
    m4.compose(p3.set(x, h / 2, z), q, s3.set(1, h, 1));
    finnenMesh.setMatrixAt(i, m4);
  });
  massiv.add(finnenMesh);

  // Vordach Notaufnahme (Akzent)
  const vordach = new THREE.Mesh(new THREE.BoxGeometry(16, 0.6, 6), matAkzent);
  vordach.position.set(-18, 4.6, 29); massiv.add(vordach);
  [-25, -11].forEach(x => { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 4.4), matFinne); st.position.set(x, 2.2, 31.4); massiv.add(st); });

  // Technikaufbau Dach
  const dachH = 7 * GH;
  const aufbau = new THREE.Mesh(new THREE.BoxGeometry(18, 4, 10), matBeton2);
  aufbau.position.set(6, dachH + 2.9, -3); massiv.add(aufbau);
  const aufbauK = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(18, 4, 10)), matKante);
  aufbauK.position.copy(aufbau.position); roentgen.add(aufbauK);

  // Hubschrauberlandeplatz
  const hc = document.createElement('canvas'); hc.width = hc.height = 256;
  const hx = hc.getContext('2d');
  hx.fillStyle = '#2b3a4f'; hx.beginPath(); hx.arc(128, 128, 128, 0, 7); hx.fill();
  hx.strokeStyle = '#ffffff'; hx.lineWidth = 10; hx.beginPath(); hx.arc(128, 128, 104, 0, 7); hx.stroke();
  hx.fillStyle = '#ffffff'; hx.font = 'bold 130px Arial'; hx.textAlign = 'center'; hx.textBaseline = 'middle'; hx.fillText('H', 128, 136);
  const heli = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 0.6, 48), [
    new THREE.MeshStandardMaterial({ color: 0x2b3a4f, roughness: .8 }),
    new THREE.MeshStandardMaterial({ map: Object.assign(new THREE.CanvasTexture(hc), { colorSpace: THREE.SRGBColorSpace }), roughness: .7 }),
    new THREE.MeshStandardMaterial({ color: 0x2b3a4f })]);
  heli.position.set(-20, dachH + 1.4, 0); massiv.add(heli);
  const heliK = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CylinderGeometry(8, 8, 0.6, 24)), matKanteFein);
  heliK.position.copy(heli.position); roentgen.add(heliK);

  // Untergeschoss (nur Röntgen sichtbar, liegt unter dem Boden)
  const ug = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(64, 5, 24)), matKante);
  ug.position.set(0, -2.5, 0); roentgen.add(ug);
  const ugBoden = new THREE.Mesh(new THREE.PlaneGeometry(64, 24), matFuell);
  ugBoden.rotation.x = -Math.PI / 2; ugBoden.position.set(0, -5, 0); roentgen.add(ugBoden);

  // ---------- Umfeld
  const bodenTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
    const gr = g.createRadialGradient(256, 256, 40, 256, 256, 256);
    gr.addColorStop(0, '#22344c'); gr.addColorStop(0.55, '#16263a'); gr.addColorStop(1, 'rgba(10,20,34,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
  })();
  const boden = new THREE.Mesh(new THREE.CircleGeometry(110, 64), new THREE.MeshBasicMaterial({ map: bodenTex, transparent: true, depthWrite: false, toneMapped: false }));
  boden.rotation.x = -Math.PI / 2; boden.position.y = -0.3; massiv.add(boden);
  // Wege
  const weg = new THREE.Mesh(new THREE.PlaneGeometry(14, 60), new THREE.MeshBasicMaterial({ color: 0x2c3f58, toneMapped: false }));
  weg.rotation.x = -Math.PI / 2; weg.position.set(-18, -0.25, 52); massiv.add(weg);
  const raster = new THREE.GridHelper(200, 50, 0x2a6f8f, 0x1a3550);
  raster.material.transparent = true; raster.material.opacity = 0.45; raster.position.y = -0.2;
  roentgen.add(raster);
  // Bäume
  const baumKrone = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.4, 1), new THREE.MeshStandardMaterial({ color: 0x2f7d5c, roughness: 0.9, flatShading: true }), 40);
  const baumStamm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.3, 3), new THREE.MeshStandardMaterial({ color: 0x5a4636 }), 40);
  let bi = 0;
  const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  while (bi < 40) {
    const a = rnd() * Math.PI * 2, r = 50 + rnd() * 40;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (z > 30 && x > -30 && x < -6) continue;
    const sc = 0.8 + rnd() * 0.7;
    m4.compose(p3.set(x, 3 * sc + 1.8, z), q.identity(), s3.set(sc, sc * 1.15, sc)); baumKrone.setMatrixAt(bi, m4);
    m4.compose(p3.set(x, 1.5 * sc, z), q.identity(), s3.set(1, sc, 1)); baumStamm.setMatrixAt(bi, m4);
    bi++;
  }
  massiv.add(baumKrone, baumStamm);

  // ---------- TGA-Netz
  const segmente = { luft: [] };
  Object.keys(GEWERKE).forEach(k => segmente[k] = []);
  const seg = (k, a, b) => segmente[k].push([new THREE.Vector3(...a), new THREE.Vector3(...b)]);
  const off = { heizung_vl: -1.2, heizung_rl: -0.75, trinkwasser: -0.3, abwasser: 0.3, sprinkler: 0.85, medgas: 1.25 };
  const zentrale = new THREE.Vector3(-6, -3, 0);

  // Steigschächte
  const schaechte = [[-22, -7], [-2, -7], [20, -7], [22, 26], [-16, 20]];
  const etagen = (x, z) => {
    if (z > 12 && x > 10) return 5; if (z > 12) return 2; return 7;
  };
  schaechte.forEach(([sx, sz]) => {
    const g = etagen(sx, sz);
    Object.keys(off).forEach(k => {
      const o = off[k];
      seg(k, [sx + o, -3.5, sz], [sx + o, g * GH - 0.6, sz]);
      // Verteilung im UG zur Zentrale
      seg(k, [sx + o, -3.5, sz], [sx + o, -3.5, 2 + o * 0.6]);
    });
    segmente.luft.push([new THREE.Vector3(sx, 0, sz - 2.4), new THREE.Vector3(sx, g * GH + 0.5, sz - 2.4), 1.6, 1.0]);
  });
  // UG Sammelleitungen
  Object.keys(off).forEach(k => seg(k, [-23 + off[k], -3.5, 2 + off[k] * 0.6], [23 + off[k], -3.5, 2 + off[k] * 0.6]));

  // Geschossverteilung Hauptbau (Flur entlang x)
  for (let e = 0; e < 7; e++) {
    const y = e * GH + GH - 0.75;
    Object.keys(off).forEach(k => {
      const z = 0 + off[k] * 0.55;
      seg(k, [-29, y, z], [29, y, z]);
      seg(k, [schaechte[0][0] + off[k], y, -7], [schaechte[0][0] + off[k], y, z]);
      seg(k, [schaechte[1][0] + off[k], y, -7], [schaechte[1][0] + off[k], y, z]);
      seg(k, [schaechte[2][0] + off[k], y, -7], [schaechte[2][0] + off[k], y, z]);
    });
    for (let x = -26; x <= 26; x += 6.5) {
      seg('heizung_vl', [x, y, -0.66], [x, y, -10]);
      seg('heizung_rl', [x + 0.5, y, -0.41], [x + 0.5, y, -10]);
      seg('heizung_vl', [x, y, 0.66], [x, y, 10]);
      seg('heizung_rl', [x + 0.5, y, 0.41], [x + 0.5, y, 10]);
      seg('sprinkler', [x + 1.6, y + 0.2, 0.47], [x + 1.6, y + 0.2, 9]);
      if (e % 2 === 0) seg('medgas', [x + 2.2, y, 0.7], [x + 2.2, y, 8]);
    }
    segmente.luft.push([new THREE.Vector3(-30, y + 0.2, 3.2), new THREE.Vector3(30, y + 0.2, 3.2), 1.4, 0.6]);
    segmente.luft.push([new THREE.Vector3(-30, y + 0.2, -3.2), new THREE.Vector3(30, y + 0.2, -3.2), 1.0, 0.5]);
  }
  // Bettenflügel (Flur entlang z)
  for (let e = 0; e < 5; e++) {
    const y = e * GH + GH - 0.75;
    Object.keys(off).forEach(k => {
      const x = 22 + off[k] * 0.55;
      seg(k, [x, y, 12], [x, y, 39]);
      seg(k, [22 + off[k], y, 26], [x, y, 26]);
    });
    for (let z = 14; z <= 38; z += 5) {
      seg('heizung_vl', [21.3, y, z], [13, y, z]);
      seg('heizung_rl', [21.6, y, z + 0.5], [13, y, z + 0.5]);
      seg('heizung_vl', [22.7, y, z], [31, y, z]);
      seg('heizung_rl', [22.4, y, z + 0.5], [31, y, z + 0.5]);
      seg('trinkwasser', [21.8, y, z + 1.2], [16, y, z + 1.2]);
    }
    segmente.luft.push([new THREE.Vector3(25, y + 0.2, 12), new THREE.Vector3(25, y + 0.2, 39), 1.2, 0.6]);
  }
  // Notaufnahme
  for (let e = 0; e < 2; e++) {
    const y = e * GH + GH - 0.75;
    Object.keys(off).forEach(k => seg(k, [-31, y, 19 + off[k] * 0.55], [-5, y, 19 + off[k] * 0.55]));
    for (let x = -29; x <= -7; x += 5.5) { seg('medgas', [x, y, 19.7], [x, y, 25]); seg('heizung_vl', [x + 1, y, 18.3], [x + 1, y, 13]); }
    segmente.luft.push([new THREE.Vector3(-31, y + 0.2, 22.5), new THREE.Vector3(-5, y + 0.2, 22.5), 1.2, 0.6]);
  }
  // Grundleitung zum Kanal (Entwässerung)
  seg('abwasser', [0, -3.5, 2.18], [0, -4.5, -20]);
  seg('abwasser', [0, -4.5, -20], [0, -4.5, -34]);
  seg('abwasser', [-50, -5.2, -34], [50, -5.2, -34]);
  seg('abwasser', [-20, -1, 30], [-20, -4.5, 30]);
  seg('abwasser', [-20, -4.5, 30], [-20, -4.5, 2.6]);
  // Dach: Lüftungszentrale -> Schächte
  segmente.luft.push([new THREE.Vector3(-2, dachH + 1.6, -9.4), new THREE.Vector3(20, dachH + 1.6, -9.4), 1.6, 1.0]);
  segmente.luft.push([new THREE.Vector3(-22, dachH + 1.6, -9.4), new THREE.Vector3(-2, dachH + 1.6, -9.4), 1.6, 1.0]);

  // Instanzen bauen, sortiert nach Abstand zur Zentrale (für Wachstums-Animation)
  const zylGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1);
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const netze = [];
  const yAchse = new THREE.Vector3(0, 1, 0);
  function baueNetz(liste, geo, farbe, radiusFn, gruppe, istKanal) {
    liste.sort((a, b) => a[0].distanceTo(zentrale) + a[1].distanceTo(zentrale) - b[0].distanceTo(zentrale) - b[1].distanceTo(zentrale));
    const mat = new THREE.MeshStandardMaterial({ color: farbe, emissive: farbe, emissiveIntensity: istKanal ? 0.15 : 0.32, roughness: 0.3, metalness: 0.1, transparent: istKanal, opacity: istKanal ? 0.38 : 1, depthWrite: !istKanal, toneMapped: false });
    const mesh = new THREE.InstancedMesh(geo, mat, liste.length);
    liste.forEach((sgm, i) => {
      const [a, b] = sgm; const dir = b.clone().sub(a); const len = dir.length();
      const mid = a.clone().add(b).multiplyScalar(0.5);
      if (istKanal) {
        const w = sgm[2], h = sgm[3];
        const horiz = Math.abs(dir.y) < 0.01;
        q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), horiz ? dir.clone().normalize() : new THREE.Vector3(1, 0, 0));
        m4.compose(mid, q, horiz ? s3.set(len, h, w) : s3.set(w, len, h));
      } else {
        q.setFromUnitVectors(yAchse, dir.normalize());
        const r = radiusFn();
        m4.compose(mid, q, s3.set(r * 1.35, len + r * 0.9, r * 1.35));
      }
      mesh.setMatrixAt(i, m4);
    });
    mesh.userData = { gesamt: liste.length, gruppe };
    technik.add(mesh); netze.push(mesh);
    return mesh;
  }
  Object.entries(GEWERKE).forEach(([k, g]) => baueNetz(segmente[k], zylGeo, g.farbe, () => g.r, g.gruppe, false));
  baueNetz(segmente.luft, boxGeo, LUFT_FARBE, null, 'lueftung', true);

  // Geräte Technikzentrale + Dach
  const matGeraet = new THREE.MeshStandardMaterial({ color: 0x8fb3d9, emissive: 0x2b6cb0, emissiveIntensity: 0.35, roughness: 0.4, metalness: 0.5 });
  const geraete = new THREE.Group();
  [[-14, 0x3d8bff], [-9, 0x3d8bff], [-4, 0xff4d4d]].forEach(([x]) => { const sp = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 3.6, 24), matGeraet); sp.position.set(x, -3, -5); geraete.add(sp); });
  const wp = new THREE.Mesh(new THREE.BoxGeometry(6, 2.4, 3), matGeraet); wp.position.set(4, -3.6, -5); geraete.add(wp);
  const wp2 = wp.clone(); wp2.position.x = 12; geraete.add(wp2);
  [[-1, -3], [7, -3], [13, -3]].forEach(([x, z]) => { const rlt = new THREE.Mesh(new THREE.BoxGeometry(5, 2.6, 3.2), matGeraet); rlt.position.set(x, dachH + 2.2, z); geraete.add(rlt); });
  const schacht = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 1.2, 20), new THREE.MeshStandardMaterial({ color: 0xc8894a, emissive: 0xc8894a, emissiveIntensity: .5 }));
  schacht.position.set(0, -2.6, -34); geraete.add(schacht);
  technik.add(geraete);

  // ---------- Strömungspunkte (Heizung Vorlauf im Flur)
  const flussAnz = klein ? 160 : 320;
  const flussPos = new Float32Array(flussAnz * 3);
  const flussSeg = segmente.heizung_vl.filter(([a, b]) => a.distanceTo(b) > 6);
  const flussInfo = [];
  for (let i = 0; i < flussAnz; i++) flussInfo.push({ s: flussSeg[i % flussSeg.length], t: rnd() });
  const flussGeo = new THREE.BufferGeometry(); flussGeo.setAttribute('position', new THREE.BufferAttribute(flussPos, 3));
  const fluss = new THREE.Points(flussGeo, new THREE.PointsMaterial({ color: 0xffd0c0, size: 0.55, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  technik.add(fluss);

  // ---------- Labels (nur in der Röntgenansicht)
  const labels = [
    { text: 'Lüftungszentrale', p: new THREE.Vector3(7, dachH + 5, -3) },
    { text: 'Technikzentrale · Wärmepumpen', p: new THREE.Vector3(2, -2, -5) },
    { text: 'Steigschacht', p: new THREE.Vector3(-22, 18, -7) },
    { text: 'Grundleitung → Kanal', p: new THREE.Vector3(14, -5, -34) },
    { text: 'OP · Medizinische Gase', p: new THREE.Vector3(-20, 6, 22) },
  ].map(l => { const el = document.createElement('div'); el.className = 'k-label'; const sp = document.createElement('span'); sp.textContent = l.text; el.appendChild(sp); labelsEl.appendChild(el); return { ...l, el }; });

  // ---------- Steuerung
  const controls = new OrbitControls(kamera, renderer.domElement);
  controls.target.copy(ziel);
  controls.enableDamping = true; controls.dampingFactor = 0.06;
  controls.enableZoom = false; controls.enablePan = false;
  controls.minPolarAngle = 0.55; controls.maxPolarAngle = 1.38;
  controls.rotateSpeed = 0.5;
  controls.enabled = false;
  if (istTouch) renderer.domElement.style.touchAction = 'pan-y';

  // ---------- Größe
  let W = 1, H = 1, angehalten = false; // angehalten: die Kamerafahrt (fahrt.js) zeichnet selbst
  function groesse() {
    W = container.clientWidth; H = container.clientHeight;
    renderer.setSize(W, H, false);
    renderer.domElement.style.width = W + 'px'; renderer.domElement.style.height = H + 'px';
    kamera.aspect = W / H;
    kamera.fov = W / H < 0.9 ? 40 : 32;
    if (W / H > 1.25) kamera.setViewOffset(W, H, -W * 0.16, -H * 0.04, W, H); else kamera.setViewOffset(W, H, 0, -H * 0.2, W, H);
    kamera.updateProjectionMatrix();
  }
  addEventListener('resize', () => { if (!angehalten) groesse(); }); groesse();

  // ---------- Slider
  let teil = 0;          // Anteil Röntgen von links (0..1)
  let nutzerHatGezogen = false;
  function setzeTeil(v) {
    teil = Math.min(1, Math.max(0, v));
    slider.style.setProperty('--teil', (teil * 100).toFixed(2) + '%');
    griff.setAttribute('aria-valuenow', Math.round(teil * 100));
  }
  function ziehe(e) {
    const r = container.getBoundingClientRect();
    const x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
    setzeTeil(x / r.width);
  }
  let zieht = false;
  griff.addEventListener('pointerdown', e => { zieht = true; nutzerHatGezogen = true; griff.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation(); });
  griff.addEventListener('pointermove', e => { if (zieht) ziehe(e); });
  griff.addEventListener('pointerup', () => zieht = false);
  griff.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') { nutzerHatGezogen = true; setzeTeil(teil - 0.05); }
    if (e.key === 'ArrowRight') { nutzerHatGezogen = true; setzeTeil(teil + 0.05); }
  });

  // ---------- Legende: Gewerke ein/aus
  const aktiv = { heizung: true, sanitaer: true, abwasser: true, lueftung: true, sprinkler: true, medgas: true };
  legende?.querySelectorAll('[data-gruppe]').forEach(btn => {
    btn.addEventListener('click', () => {
      const g = btn.dataset.gruppe; aktiv[g] = !aktiv[g];
      btn.classList.toggle('aus', !aktiv[g]); btn.setAttribute('aria-pressed', aktiv[g]);
      netze.forEach(n => { if (n.userData.gruppe === g) n.visible = aktiv[g]; });
      if (g === 'heizung') fluss.visible = aktiv[g];
      if (!nutzerHatGezogen && teil < 0.5) { setzeTeil(0.62); }
    });
  });

  // ---------- Intro
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const radiusEnde = W / H < 0.9 ? 330 : 196;
  let endTeil = null;
  const start = { r: radiusEnde * 1.7, pol: 0.55, az: -0.6 };
  const ende = { r: radiusEnde, pol: 1.0, az: 0.62 };
  const INTRO = 7.2;
  let t0 = null, introFertig = false, gestartet = false;
  const kugel = new THREE.Spherical();
  function setzeKamera(r, pol, az) {
    kugel.set(r, pol, az);
    kamera.position.setFromSpherical(kugel).add(ziel);
    kamera.lookAt(ziel);
  }
  setzeKamera(start.r, start.pol, start.az);
  netze.forEach(n => n.count = 0);
  setzeTeil(0);

  const uhr = new THREE.Clock();
  const v = new THREE.Vector3();
  let sichtbar = true;
  new IntersectionObserver(([e]) => sichtbar = e.isIntersecting, { threshold: 0.01 }).observe(container);

  const zeiten = []; // Bildabstände, um langsame Geräte zu erkennen
  function zeichne() {
    const dt = Math.min(uhr.getDelta(), 0.05);
    const jetzt = uhr.elapsedTime;
    if (t0 === null || !gestartet) t0 = jetzt;
    const t = jetzt - t0;

    if (!introFertig) {
      const k = ease(Math.min(1, t / 4.2));
      setzeKamera(start.r + (ende.r - start.r) * k, start.pol + (ende.pol - start.pol) * k, start.az + (ende.az - start.az) * k);
      // Röntgen fährt durch: 0 -> 1 (1.2-3.6 s), halten, -> 0.5 (5.2-7.2 s)
      if (!nutzerHatGezogen) {
        if (t < 1.2) setzeTeil(0);
        else if (t < 3.6) setzeTeil(ease((t - 1.2) / 2.4));
        else if (t < 5.2) setzeTeil(1);
        else { if (endTeil === null) { const q = ziel.clone().project(kamera); endTeil = Math.min(0.8, Math.max(0.3, q.x * 0.5 + 0.5 + 0.02)); } setzeTeil(1 - (1 - endTeil) * ease(Math.min(1, (t - 5.2) / 2))); }
      }
      // Rohre wachsen
      const w = Math.min(1, Math.max(0, (t - 1.0) / 3.4));
      netze.forEach(n => n.count = Math.floor(n.userData.gesamt * ease(w)));
      fluss.material.opacity = 0.9 * Math.max(0, (t - 4) / 1.5);
      if (t > INTRO) {
        introFertig = true; netze.forEach(n => n.count = n.userData.gesamt);
        controls.enabled = !istTouch; controls.autoRotate = true; controls.autoRotateSpeed = 0.35;
        controls.update();
        beiFertig && beiFertig();
      }
    } else {
      controls.update();
    }

    // Strömung
    if (fluss.visible) {
      for (let i = 0; i < flussAnz; i++) {
        const f = flussInfo[i]; f.t += dt * 0.12 * (1 + (i % 5) * 0.15); if (f.t > 1) f.t -= 1;
        v.copy(f.s[0]).lerp(f.s[1], f.t);
        flussPos[i * 3] = v.x; flussPos[i * 3 + 1] = v.y; flussPos[i * 3 + 2] = v.z;
      }
      flussGeo.attributes.position.needsUpdate = true;
    }

    bild();
  }

  function bild() {
    // Rendern: links Röntgen, rechts massiv
    const xs = Math.round(W * teil);
    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, W, H);
    if (xs > 0) {
      renderer.setScissor(0, 0, xs, H);
      massiv.visible = false; roentgen.visible = true; technik.visible = true;
      renderer.setClearColor(0x06101d, 0.0); renderer.clear();
      renderer.render(szene, kamera);
    }
    if (xs < W) {
      renderer.setScissor(xs, 0, W - xs, H);
      massiv.visible = true; roentgen.visible = false; technik.visible = false;
      renderer.setClearColor(0x000000, 0); renderer.clear();
      renderer.render(szene, kamera);
    }
    renderer.setScissorTest(false);

    // Labels
    labels.forEach(l => {
      v.copy(l.p).project(kamera);
      const x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
      const an = v.z < 1 && x < xs - 10 && x > 10 && y > 10 && y < H - 10 && teil > 0.05;
      l.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      l.el.classList.toggle('an', an);
    });
  }

  let geladen = false;
  function schleife() {
    requestAnimationFrame(schleife);
    if (angehalten) return;
    if (gestartet && zeiten.length < 90) zeiten.push(performance.now());
    if (!sichtbar && introFertig) return;
    zeichne();
    if (!geladen) { geladen = true; beiFortschritt && beiFortschritt(1); }
  }
  // Shader vorkompilieren, dann starten
  beiFortschritt && beiFortschritt(0.6);
  renderer.compile(szene, kamera);
  uhr.start();
  schleife();
  return {
    setzeTeil, los: () => { gestartet = true; },
    // Für die Kamerafahrt zu den Unterseiten
    THREE, renderer, kamera, container, controls, technik, netze, geraete, fluss, labels, bild,
    teil: () => teil,
    groesse: (w, h) => { W = w; H = h; },
    langsam: () => { const d = zeiten.slice(1).map((t, i) => t - zeiten[i]).sort((a, b) => a - b); return d.length > 20 && d[d.length >> 1] > 70; },
    halte: an => { angehalten = an; if (!an) { groesse(); introFertig = true; controls.enabled = !istTouch; controls.autoRotate = true; controls.autoRotateSpeed = 0.35; uhr.getDelta(); } },
  };
}
