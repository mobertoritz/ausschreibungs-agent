// BIM und CAD: Kamerafahrt von der Startseite zur Unterseite.
// Klick auf eine Leistung (Menü oder Liste): Das Modell wird bildfüllend, die Kamera fährt an die passende Stelle.
// Danach öffnet sich ganz normal die Unterseite. Dort geht dasselbe Bild in die Grafik im Seitenkopf über (landung.js).
// Das Schlussbild muss zu assets/img/halt-<name>.webp passen. Nach Änderungen an HALTE die Bilder neu aufnehmen:
// scripts/website/bimundcad-standbilder.js
import { lueftungsgeraet, arbeitsplatz, TISCH } from './requisiten3d.js?v=1';

const GEWERKE = ['heizung', 'sanitaer', 'abwasser', 'lueftung', 'sprinkler', 'medgas'];
// r Abstand, pol Neigung, az Drehung, z Blickpunkt, g sichtbare Gewerke, s Dauer in Sekunden
export const HALTE = {
  'tga-planung': { r: 112, pol: 1.12, az: .85, z: [5, 11, 12], g: GEWERKE, s: 1.3 },
  'bim-datenarbeit': { r: 62, pol: 1, az: .95, z: [22, 14, 28], g: ['heizung', 'sanitaer'], s: 1.4 },
  'bim-bauteile': { r: 27, pol: 1.08, az: .5, z: [7, 30.2, -3], g: ['lueftung'], s: 1.5 },
  'revit-plugins': { r: 2.4, pol: 1.4, az: .2, z: [TISCH[0], TISCH[1] + 1.2, TISCH[2] - .15], g: [], s: 1.9 },
  'entwaesserungsgesuche': { r: 122, pol: 1.36, az: 2.55, z: [2, 8, -10], g: ['abwasser'], s: 1.5 },
  'lueftungskonzept': { r: 122, pol: .92, az: -.62, z: [2, 12, 10], g: ['lueftung'], s: 1.4 },
};
const FOV = 32, REST = .06;
export const bildname = halt => `assets/img/halt-${halt}.webp?v=1`;
// Schmale Bilder zeigen einen größeren Ausschnitt, damit seitlich nichts fehlt. Gleiche Formel in landung.js.
const weite = a => a < 1.3 ? Math.min(1.5, 1.3 / a) : a > 1.8 ? 1.8 / a : 1;
const mix = (a, c, t) => a + (c - a) * t, sanft = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export function haltVon(adresse) {
  const u = new URL(adresse, location.href); if (u.origin !== location.origin) return null;
  const n = u.hash.slice(1) || u.pathname.split('/').pop().replace(/\.html$/, '');
  return Object.hasOwn(HALTE, n) ? n : null;
}

export function richteFahrtEin(k) {
  const { THREE, kamera, renderer, container, netze, labels } = k;
  let geraet, tisch, alte, schacht, laeuft = null;
  const heim = container.parentNode, danach = container.nextSibling;

  function requisiten() { // erst beim ersten Bedarf bauen
    if (geraet) return;
    geraet = lueftungsgeraet(THREE); tisch = arbeitsplatz(THREE, false); k.technik.add(geraet, tisch);
    alte = k.geraete.children.filter(o => o.position.y > 28);
    schacht = k.geraete.children.find(o => o.position.z < -30);
    netze.forEach(n => { n.userData.deckt = n.material.opacity; n.material.transparent = true; n.material.needsUpdate = true; n.frustumCulled = false; });
  }
  function stelle(p) { // Kamera und Sichtbarkeit setzen
    kamera.position.setFromSphericalCoords(p.r, p.pol, p.az); kamera.position.x += p.z[0]; kamera.position.y += p.z[1]; kamera.position.z += p.z[2];
    kamera.near = Math.min(1, p.r * .05); kamera.fov = p.fov; kamera.aspect = innerWidth / innerHeight;
    kamera.setViewOffset(innerWidth, innerHeight, p.vx * innerWidth, p.vy * innerHeight, innerWidth, innerHeight);
    kamera.lookAt(p.z[0], p.z[1], p.z[2]); kamera.updateProjectionMatrix();
    netze.forEach(n => { const o = p.g[n.userData.gruppe]; n.material.opacity = n.userData.deckt * o; n.material.depthWrite = o === 1 && n.userData.deckt === 1; });
    k.setzeTeil(p.teil);
  }
  function jetzt() {
    const c = k.controls.target, d = kamera.position.clone().sub(c), kugel = new THREE.Spherical().setFromVector3(d), v = kamera.view;
    return { r: kugel.radius, pol: kugel.phi, az: kugel.theta, z: c.toArray(), fov: kamera.fov, vx: v ? v.offsetX / v.fullWidth : 0, vy: v ? v.offsetY / v.fullHeight : 0, teil: k.teil(), g: Object.fromEntries(GEWERKE.map(g => [g, 1])) };
  }
  function schluss(halt, w = weite(innerWidth / innerHeight)) {
    const h = HALTE[halt];
    return { ...h, fov: 2 * Math.atan(Math.tan(FOV * Math.PI / 360) * w) * 180 / Math.PI, vx: 0, vy: 0, teil: 1, g: Object.fromEntries(GEWERKE.map(g => [g, h.g.includes(g) ? 1 : REST])) };
  }
  function mische(a, c, t) {
    return { r: Math.exp(mix(Math.log(a.r), Math.log(c.r), t)), pol: mix(a.pol, c.pol, t), az: mix(a.az, c.az, t), z: a.z.map((q, i) => mix(q, c.z[i], Math.min(1, t * 1.25))), fov: mix(a.fov, c.fov, t), vx: mix(a.vx, c.vx, t), vy: mix(a.vy, c.vy, t),
      teil: mix(a.teil, c.teil, Math.min(1, t * 2)), g: Object.fromEntries(GEWERKE.map(g => [g, mix(a.g[g], c.g[g], Math.min(1, t * 1.6))])) };
  }
  function vollbild(halt) {
    requisiten(); k.halte(true); heim.classList.add('fahrt-an');
    const h = document.createElement('div'); h.className = 'fahrt'; document.body.append(h); h.append(container);
    renderer.setSize(innerWidth, innerHeight, false); renderer.domElement.style.width = renderer.domElement.style.height = '100%'; k.groesse(innerWidth, innerHeight);
    labels.forEach(l => l.el.classList.remove('an'));
    netze.forEach(n => { n.count = n.userData.gesamt; });
    geraet.visible = halt !== 'tga-planung'; k.geraete.children.forEach(o => { o.visible = alte.includes(o) ? !geraet.visible : o === schacht ? HALTE[halt].g.includes('abwasser') : HALTE[halt].g.includes('heizung') || halt === 'entwaesserungsgesuche'; });
    tisch.visible = halt === 'revit-plugins'; k.fluss.visible = false;
    if (tisch.visible) tisch.userData.zeige(6);
    return h;
  }
  function zurueck() { // Fahrt abgebrochen oder mit „Zurück“ wieder auf der Startseite
    if (!laeuft) return;
    cancelAnimationFrame(laeuft.bild); clearTimeout(laeuft.uhr);
    heim.insertBefore(container, danach); laeuft.huelle.remove(); heim.classList.remove('fahrt-an'); document.body.classList.remove('faehrt');
    geraet.visible = tisch.visible = false; k.geraete.children.forEach(o => { o.visible = true; });
    stelle({ ...laeuft.von, g: Object.fromEntries(GEWERKE.map(g => [g, 1])) });
    const aus = [...document.querySelectorAll('#legende .aus')].map(b => b.dataset.gruppe); k.fluss.visible = !aus.includes('heizung');
    kamera.near = 1; k.halte(false); laeuft = null;
  }
  function fahre(adresse, halt) {
    const von = jetzt(), oben = scrollY < 8, huelle = vollbild(halt), nach = schluss(halt), dauer = nach.s * 1000;
    while (nach.az - von.az > Math.PI) nach.az -= 2 * Math.PI; while (von.az - nach.az > Math.PI) nach.az += 2 * Math.PI;
    if (!oben) huelle.classList.add('blende'); // Modell war nicht im Bild: weich einblenden
    document.body.classList.add('faehrt');
    const weiter = () => { if (laeuft && !laeuft.weg) { laeuft.weg = true; location.href = adresse; } };
    laeuft = { huelle, von, weiter, weg: false, t0: performance.now(), uhr: setTimeout(zurueck, 12000) };
    const lauf = zeit => {
      if (!laeuft) return;
      const t = Math.min(1, Math.max(0, (zeit - laeuft.t0) / dauer));
      stelle(mische(von, nach, sanft(t))); geraet.userData.dreh(.016); k.bild(); labels.forEach(l => l.el.classList.remove('an'));
      if (t < 1) laeuft.bild = requestAnimationFrame(lauf); else weiter();
    };
    laeuft.bild = requestAnimationFrame(lauf);
  }

  const geholt = new Set();
  function hole(adresse, halt) { // Schlussbild und Unterseite schon vorladen
    if (laeuft || geholt.has(halt)) return; geholt.add(halt);
    requisiten(); geraet.visible = tisch.visible = false; // Teile bauen, bevor geklickt wird
    new Image().src = bildname(halt);
    const l = document.createElement('link'); l.rel = 'prefetch'; l.href = adresse.split('#')[0]; document.head.append(l);
  }
  const link = e => { const a = e.target.closest?.('a[href]'); const h = a && !a.target && !a.hasAttribute('download') && haltVon(a.href); return h ? [a.href, h] : null; };
  ['pointerover', 'pointerdown', 'focusin'].forEach(n => addEventListener(n, e => { const l = link(e); if (l) hole(...l); }, { passive: true }));
  addEventListener('click', e => {
    if (laeuft) { e.preventDefault(); return laeuft.weiter(); } // nochmal tippen: sofort weiter
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const l = link(e); if (!l || (k.langsam() && !window.__fest) || navigator.connection?.saveData) return;
    e.preventDefault(); const s = document.getElementById('menue-schalter'); if (s) s.checked = false;
    hole(...l); fahre(...l);
  });
  addEventListener('keydown', e => { if (e.key === 'Escape') zurueck(); });
  addEventListener('pageshow', e => { if (e.persisted) zurueck(); });

  // Für die Standbilder: einen Halt fest einstellen
  window.__halt = (halt, w) => { if (!laeuft) { const von = jetzt(); laeuft = { von, huelle: vollbild(halt) }; } stelle(schluss(halt, w)); k.bild(); };
}
