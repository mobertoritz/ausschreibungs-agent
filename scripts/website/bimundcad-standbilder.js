// Schlussbilder der Kamerafahrt neu aufnehmen (website-bimundcad/assets/img/halt-*.webp), nötig nach Änderungen an HALTE in fahrt.js.
// Aufruf:  python3 -m http.server 8123 -d website-bimundcad &
//          node scripts/website/bimundcad-standbilder.js /tmp/standbilder
// Danach mit Python Pillow nach WebP wandeln (Zeile steht am Ende der Ausgabe).
const { chromium } = require('playwright'), fs = require('fs');
const ziel = process.argv[2] || '/tmp/standbilder', seite = process.argv[3] || 'http://localhost:8123/';
(async () => {
  fs.mkdirSync(ziel, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1800, height: 1500 } }); p.on('pageerror', e => console.log(e.message));
  await p.goto(seite); await p.waitForFunction(() => window.__halt, null, { timeout: 90000 });
  await p.addStyleTag({ content: '.kopf,#labels,#lader{display:none!important}' });
  for (const h of ['tga-planung', 'bim-datenarbeit', 'bim-bauteile', 'revit-plugins', 'entwaesserungsgesuche', 'lueftungskonzept']) {
    // Beim Arbeitsplatz ist der Halt einzeln zu laden, weil die sichtbaren Dinge beim Start der Fahrt festgelegt werden
    await p.reload(); await p.waitForFunction(() => window.__halt, null, { timeout: 90000 });
    await p.addStyleTag({ content: '.kopf,#labels,#lader{display:none!important}' });
    await p.evaluate(h => window.__halt(h, 1.5), h); await p.waitForTimeout(700); await p.evaluate(h => window.__halt(h, 1.5), h);
    await p.screenshot({ path: `${ziel}/halt-${h}.png` });
  }
  await b.close();
  console.log(`python3 -c "from PIL import Image;import glob;[Image.open(f).convert('RGB').resize((1500,1250)).save('website-bimundcad/assets/img/'+f.split('/')[-1][:-4]+'.webp',quality=74,method=6) for f in glob.glob('${ziel}/halt-*.png')]"`);
})();
