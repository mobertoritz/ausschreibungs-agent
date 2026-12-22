// Startseite: Ladebildschirm + 3D-Klinikmodell
const L = window.__lader || { ziel: 0, ist: 0 };
const lader = document.getElementById('lader');
const text = document.getElementById('lader-text');
const buehne = document.getElementById('buehne');
const t0 = performance.now();
let fertig = false, offen = false, modell = null;
function fortschritt(p) { L.ziel = Math.max(L.ziel, p); }
function aufdecken() {
  if (fertig) return; fertig = true;
  fortschritt(1);
  const rest = Math.max(0, 1300 - (performance.now() - t0));
  setTimeout(() => {
    L.ist = 1; L.fertig = true;
    document.getElementById('lader-zahl').textContent = '100 %';
    document.getElementById('lader-vl').style.strokeDashoffset = 0;
    document.getElementById('lader-rl').style.strokeDashoffset = 0;
    text.textContent = 'Bereit';
    setTimeout(() => {
      lader.classList.add('weg');
      buehne.classList.add('bereit');
      offen = true; modell && modell.los();
    }, 380);
  }, rest);
}
setTimeout(aufdecken, 3500); // Langsames Netz: Text und Knöpfe zeigen, das Modell kommt nach
try {
  text.textContent = 'Lade Geometrie';
  const { starteKlinik } = await import('./klinik3d.js?v=2');
  fortschritt(0.55); text.textContent = 'Baue Rohrnetze';
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
  const k = starteKlinik({
    container: document.getElementById('modell'),
    slider: document.getElementById('regler'),
    griff: document.getElementById('griff'),
    labelsEl: document.getElementById('labels'),
    legende: document.getElementById('legende'),
    beiFortschritt: fortschritt,
    beiFertig: () => document.getElementById('griff').classList.add('ruhig'),
  });
  if (!k) { buehne.classList.add('kein-webgl'); document.getElementById('regler').style.display = 'none'; document.getElementById('legende').style.display = 'none'; aufdecken(); }
  else { modell = k; if (offen) k.los(); aufdecken();
    // Klick auf eine Leistung: Kamerafahrt zur Unterseite. Ohne WebGL oder bei „Bewegung reduzieren“ bleiben es normale Links.
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) import('./fahrt.js?v=1').then(m => m.richteFahrtEin(k)).catch(e => console.warn(e)); }
} catch (e) {
  console.warn(e);
  buehne.classList.add('kein-webgl');
  document.getElementById('regler').style.display = 'none';
  document.getElementById('legende').style.display = 'none';
  aufdecken();
}
