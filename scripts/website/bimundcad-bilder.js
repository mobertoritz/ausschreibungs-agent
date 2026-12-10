// Erzeugt Favicons, App-Icons und das Vorschaubild (Open Graph) für bimundcad.de.
// Nur nötig, wenn sich Logo oder Startseite deutlich ändern. Die Ergebnisse liegen im Repo.
// Aufruf (Playwright nötig):
//   (cd website-bimundcad && python3 -m http.server 8765 &) ; node scripts/website/bimundcad-bilder.js website-bimundcad
//   python3 scripts/website/bimundcad-ico.py website-bimundcad
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ziel = path.resolve(process.argv[2] || 'website-bimundcad');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const svg = fs.readFileSync(path.join(ziel, 'favicon.svg'), 'utf8');
  // Icons: quadratisch, ohne Rundung für Apple (iOS rundet selbst), mit Innenabstand für "maskable"
  const icons = [
    ['assets/icons/icon-16.png', 16, 0], ['assets/icons/icon-32.png', 32, 0], ['assets/icons/icon-48.png', 48, 0],
    ['apple-touch-icon.png', 180, 0.12], ['assets/icons/icon-192.png', 192, 0], ['assets/icons/icon-512.png', 512, 0],
    ['assets/icons/icon-maskable-512.png', 512, 0.2],
  ];
  for (const [datei, g, rand] of icons) {
    const p = await b.newPage({ viewport: { width: g, height: g } });
    const innen = rand ? svg.replace('rx="4"', 'rx="0"') : svg;
    await p.setContent(`<html><body style="margin:0;background:${rand ? '#0a1220' : 'transparent'};display:grid;place-items:center;width:${g}px;height:${g}px">
      <div style="width:${g * (1 - 2 * rand)}px;height:${g * (1 - 2 * rand)}px">${innen.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body></html>`);
    await p.screenshot({ path: path.join(ziel, datei), omitBackground: !rand });
    await p.close();
  }
  // Vorschaubild 1200 x 630 aus der echten Startseite (3D-Modell), ohne Bedienelemente
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await p.goto('http://localhost:8765/index.html');
  await p.waitForTimeout(9000);
  await p.addStyleTag({ content: `.kopf nav,.menue-knopf,.knopfreihe,.legende,.modellinfo,#regler,#labels{display:none!important}
    .og-fuss{position:fixed;left:28px;bottom:26px;font:500 15px "JetBrains Mono",monospace;letter-spacing:.08em;color:#9fb4cc}
    .og-fuss b{color:#fff;font-weight:600}` });
  await p.evaluate(() => { const d = document.createElement('div'); d.className = 'og-fuss';
    d.innerHTML = '<b>bimundcad.de</b> · TGA-Planung · BIM-Daten · Entwässerung'; document.body.appendChild(d); });
  await p.waitForTimeout(600);
  await p.screenshot({ path: path.join(ziel, 'assets/img/vorschau.jpg'), type: 'jpeg', quality: 86 });
  await b.close();
})();
