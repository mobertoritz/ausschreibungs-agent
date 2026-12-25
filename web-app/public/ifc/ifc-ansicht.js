// =====================================================================
//  3D-Ansicht für IFC-Modelle (eigenständiger Baustein, WebGL, ohne Bibliothek)
//  Nimmt die Geometrie aus ifc-lesen.js ({ teile:[{id, kat, pos:Float32Array}] }).
//    const v = ifcAnsicht(canvas, modell.geometrie, { beiAuswahl: (id) => … });
//    v.zeigen({ kats: new Set(["wand", …]), geschoss: Set(ids) | null, markiert: Set(ids) });
//    v.einpassen(); v.zerstoeren();
//  Bedienung: ziehen = drehen, rechte Maustaste / Umschalt / zwei Finger = verschieben,
//  Mausrad / zwei Finger auseinander = zoomen, Doppelklick = alles zeigen, Tippen = Bauteil wählen.
// =====================================================================

export const FARBEN = {
  wand: [0.93, 0.91, 0.87, 1], decke: [0.72, 0.72, 0.74, 1], dach: [0.71, 0.33, 0.25, 1], fenster: [0.55, 0.78, 0.92, 0.55],
  tuer: [0.62, 0.45, 0.3, 1], tragwerk: [0.6, 0.62, 0.66, 1], treppe: [0.78, 0.72, 0.62, 1], tga: [0.88, 0.35, 0.2, 1],
  moebel: [0.8, 0.74, 0.6, 1], sonst: [0.75, 0.75, 0.75, 1], raum: [0.25, 0.55, 0.95, 0.22],
};
const MARKIERT = [1, 0.72, 0.1, 1];
// Räume liegen sonst nur als Hauch über den Bauteilen. Sind sie allein zu sehen, kräftig und in drei Tönen, damit man sie unterscheidet.
const RAUM_ALLEIN = [[0.2, 0.46, 0.82, 0.62], [0.3, 0.62, 0.78, 0.62], [0.42, 0.5, 0.85, 0.62]];
export function farbeFuer(kat, markiert, nurRaeume, i = 0) {
  if (kat === "raum") return markiert ? [1, 0.72, 0.1, nurRaeume ? 0.9 : 0.5] : nurRaeume ? RAUM_ALLEIN[i % 3] : FARBEN.raum;
  return markiert ? MARKIERT : FARBEN[kat] || FARBEN.sonst;
}

const VS = `attribute vec3 p; attribute vec3 n; attribute vec4 c; uniform mat4 mvp; uniform vec3 licht; varying vec4 vc;
void main(){ float h = 0.5 + 0.5 * abs(dot(normalize(n), licht)); vc = vec4(c.rgb * h, c.a); gl_Position = mvp * vec4(p, 1.0); }`;
const FS = `precision mediump float; varying vec4 vc; void main(){ gl_FragColor = vc; }`;
const VS_PICK = `attribute vec3 p; attribute vec3 k; uniform mat4 mvp; varying vec3 vk; void main(){ vk = k; gl_Position = mvp * vec4(p, 1.0); }`;
const FS_PICK = `precision mediump float; varying vec3 vk; void main(){ gl_FragColor = vec4(vk, 1.0); }`;

function programm(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [t, q] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, q); gl.compileShader(s); gl.attachShader(p, s); }
  gl.linkProgram(p);
  return p;
}
// 4×4-Matrizen (Spalten zuerst, wie WebGL)
function perspektive(fov, asp, nah, fern) { const f = 1 / Math.tan(fov / 2), d = nah - fern; return [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (fern + nah) / d, -1, 0, 0, 2 * fern * nah / d, 0]; }
function blick(auge, ziel, oben) {
  const z = norm3([auge[0] - ziel[0], auge[1] - ziel[1], auge[2] - ziel[2]]), x = norm3(kreuz3(oben, z)), y = kreuz3(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot3(x, auge), -dot3(y, auge), -dot3(z, auge), 1];
}
function mal4(a, b) { const m = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; m[c * 4 + r] = s; } return m; }
const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const kreuz3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function ifcAnsicht(canvas, geometrie, opt = {}) {
  // alpha: false, sonst scheint das Weiß der Seite durch alles Durchsichtige und macht es blass
  const gl = canvas.getContext("webgl", { alpha: false, antialias: true, preserveDrawingBuffer: true }) || canvas.getContext("experimental-webgl");
  if (!gl) throw new Error("Dieses Gerät oder dieser Browser kann keine 3D-Grafik (WebGL) anzeigen.");
  const teile = (geometrie && geometrie.teile) || [];
  const pr = programm(gl, VS, FS), pk = programm(gl, VS_PICK, FS_PICK);
  const L = { p: gl.getAttribLocation(pr, "p"), n: gl.getAttribLocation(pr, "n"), c: gl.getAttribLocation(pr, "c"), mvp: gl.getUniformLocation(pr, "mvp"), licht: gl.getUniformLocation(pr, "licht"),
    kp: gl.getAttribLocation(pk, "p"), kk: gl.getAttribLocation(pk, "k"), kmvp: gl.getUniformLocation(pk, "mvp") };
  const puffer = { fest: null, durch: null };
  const nachId = new Map(teile.map((t, i) => [i + 1, t.id]));
  let stand = { kats: null, geschoss: null, markiert: new Set() };
  const gr = (geometrie && geometrie.groesse) || [10, 10, 5];
  const kamera = { gier: -0.75, neig: 0.55, abst: 1, ziel: [0, 0, gr[2] / 2] };
  let zeichnenGeplant = false, weg = false;

  function aufbauen() {
    const fest = [], durch = [];
    const sichtbar = (t) => (!stand.kats || stand.kats.has(t.kat)) && (!stand.geschoss || stand.geschoss.has(t.id));
    const nurRaeume = !teile.some((t) => t.kat !== "raum" && sichtbar(t));
    teile.forEach((t, i) => {
      if (!sichtbar(t)) return;
      const farbe = farbeFuer(t.kat, stand.markiert.has(t.id), nurRaeume, i);
      (farbe[3] < 1 ? durch : fest).push([t, i + 1, farbe]);
    });
    puffer.fest = fuellen(fest); puffer.durch = fuellen(durch);
    planen();
  }
  function fuellen(liste) {
    let n = 0; for (const [t] of liste) n += t.pos.length / 3;
    if (!n) return null;
    const d = new Float32Array(n * 13); // p3 n3 c4 k3
    let o = 0;
    for (const [t, nr, f] of liste) {
      const p = t.pos, k = [(nr & 255) / 255, ((nr >> 8) & 255) / 255, ((nr >> 16) & 255) / 255];
      for (let i = 0; i + 8 < p.length; i += 9) {
        const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (let v = 0; v < 3; v++) {
          d[o++] = p[i + v * 3]; d[o++] = p[i + v * 3 + 1]; d[o++] = p[i + v * 3 + 2];
          d[o++] = nx; d[o++] = ny; d[o++] = nz; d[o++] = f[0]; d[o++] = f[1]; d[o++] = f[2]; d[o++] = f[3];
          d[o++] = k[0]; d[o++] = k[1]; d[o++] = k[2];
        }
      }
    }
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    return { b, n: o / 13 };
  }
  function matrix() {
    const w = canvas.width, h = canvas.height;
    const r = Math.hypot(gr[0], gr[1], gr[2]) || 10;
    const abst = r * 1.25 * kamera.abst;
    const auge = [kamera.ziel[0] + abst * Math.cos(kamera.neig) * Math.cos(kamera.gier), kamera.ziel[1] + abst * Math.cos(kamera.neig) * Math.sin(kamera.gier), kamera.ziel[2] + abst * Math.sin(kamera.neig)];
    return { mvp: mal4(perspektive(0.8, w / Math.max(1, h), Math.max(0.05, abst / 200), abst + r * 4), blick(auge, kamera.ziel, [0, 0, 1])), auge };
  }
  const attr = (loc, groesse, versatz) => { if (loc < 0) return; gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, groesse, gl.FLOAT, false, 52, versatz * 4); };
  function zeichnen() {
    zeichnenGeplant = false;
    if (weg) return;
    groesseAnpassen();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.97, 0.97, 0.98, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    const { mvp, auge } = matrix();
    gl.useProgram(pr); gl.uniformMatrix4fv(L.mvp, false, new Float32Array(mvp));
    const lr = norm3([auge[0] - kamera.ziel[0] + gr[0] * 0.3, auge[1] - kamera.ziel[1] - gr[1] * 0.4, auge[2] - kamera.ziel[2] + gr[2]]);
    gl.uniform3fv(L.licht, new Float32Array(lr));
    for (const [pf, durch] of [[puffer.fest, false], [puffer.durch, true]]) {
      if (!pf) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, pf.b); attr(L.p, 3, 0); attr(L.n, 3, 3); attr(L.c, 4, 6);
      if (durch) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
      gl.drawArrays(gl.TRIANGLES, 0, pf.n);
      if (durch) { gl.disable(gl.BLEND); gl.depthMask(true); }
    }
    if (L.n >= 0) gl.disableVertexAttribArray(L.n);
    if (L.c >= 0) gl.disableVertexAttribArray(L.c);
  }
  function planen() { if (!zeichnenGeplant) { zeichnenGeplant = true; requestAnimationFrame(zeichnen); } }
  function groesseAnpassen() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
  }
  // Auswahl: Bauteil-Nummer als Farbe zeichnen und das Pixel unter dem Finger lesen
  function waehlen(x, y) {
    const fb = gl.createFramebuffer(), tex = gl.createTexture(), rb = gl.createRenderbuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, canvas.width, canvas.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    gl.useProgram(pk); gl.uniformMatrix4fv(L.kmvp, false, new Float32Array(matrix().mvp));
    // Räume nur wählbar, wenn sonst nichts davor liegt: erst Festes, dann Räume
    for (const pf of [puffer.fest, puffer.durch]) {
      if (!pf) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, pf.b);
      gl.enableVertexAttribArray(L.kp); gl.vertexAttribPointer(L.kp, 3, gl.FLOAT, false, 52, 0);
      gl.enableVertexAttribArray(L.kk); gl.vertexAttribPointer(L.kk, 3, gl.FLOAT, false, 52, 40);
      gl.drawArrays(gl.TRIANGLES, 0, pf.n);
    }
    const px = new Uint8Array(4);
    gl.readPixels(Math.round(x), Math.round(canvas.height - y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.disableVertexAttribArray(L.kk);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(tex); gl.deleteRenderbuffer(rb);
    planen();
    const nr = px[0] + (px[1] << 8) + (px[2] << 16);
    return nr ? nachId.get(nr) ?? null : null;
  }

  // Bedienung mit Maus und Fingern
  const zeiger = new Map();
  let start = null, bewegt = false, pinch = null;
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const verschieben = (dx, dy) => {
    const s = (Math.hypot(gr[0], gr[1], gr[2]) || 10) * 1.25 * kamera.abst / Math.max(200, canvas.clientHeight) * 1.0;
    const g = kamera.gier;
    kamera.ziel[0] += (Math.sin(g) * dx - Math.cos(g) * Math.sin(kamera.neig) * dy) * s;
    kamera.ziel[1] += (-Math.cos(g) * dx - Math.sin(g) * Math.sin(kamera.neig) * dy) * s;
    kamera.ziel[2] += Math.cos(kamera.neig) * dy * s;
  };
  const ab = (e) => {
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    zeiger.set(e.pointerId, pos(e));
    start = { p: pos(e), knopf: e.button, umschalt: e.shiftKey }; bewegt = false;
    if (zeiger.size === 2) { const [a, b] = [...zeiger.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], abst: kamera.abst }; }
  };
  const zug = (e) => {
    if (!zeiger.has(e.pointerId)) return;
    const alt = zeiger.get(e.pointerId), neu = pos(e);
    zeiger.set(e.pointerId, neu);
    if (start && Math.hypot(neu[0] - start.p[0], neu[1] - start.p[1]) > 4) bewegt = true;
    if (zeiger.size === 2 && pinch) {
      const [a, b] = [...zeiger.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      kamera.abst = Math.min(8, Math.max(0.05, pinch.abst * pinch.d / Math.max(10, d)));
      verschieben(m[0] - pinch.m[0], m[1] - pinch.m[1]); pinch.m = m;
    } else if (start && (start.knopf === 2 || start.umschalt)) verschieben(neu[0] - alt[0], neu[1] - alt[1]);
    else { kamera.gier -= (neu[0] - alt[0]) * 0.008; kamera.neig = Math.min(1.5, Math.max(-1.2, kamera.neig + (neu[1] - alt[1]) * 0.008)); }
    planen();
  };
  const auf = (e) => {
    if (!zeiger.has(e.pointerId)) return;
    zeiger.delete(e.pointerId);
    if (zeiger.size < 2) pinch = null;
    if (!bewegt && start && start.knopf === 0 && !zeiger.size && opt.beiAuswahl) {
      const [x, y] = pos(e), dpr = canvas.width / Math.max(1, canvas.clientWidth);
      opt.beiAuswahl(waehlen(x * dpr, y * dpr));
    }
    if (!zeiger.size) start = null;
  };
  const rad = (e) => { e.preventDefault(); kamera.abst = Math.min(8, Math.max(0.05, kamera.abst * Math.exp(e.deltaY * 0.0012))); planen(); };
  const doppel = () => einpassen();
  const kontext = (e) => e.preventDefault();
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", ab); canvas.addEventListener("pointermove", zug);
  canvas.addEventListener("pointerup", auf); canvas.addEventListener("pointercancel", auf);
  canvas.addEventListener("wheel", rad, { passive: false }); canvas.addEventListener("dblclick", doppel); canvas.addEventListener("contextmenu", kontext);
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(planen) : null; ro && ro.observe(canvas);

  function einpassen() { kamera.gier = -0.75; kamera.neig = 0.55; kamera.abst = 1; kamera.ziel = [0, 0, gr[2] / 2]; planen(); }
  aufbauen();
  return {
    zeigen(neu) { stand = { ...stand, ...neu, markiert: neu.markiert || stand.markiert || new Set() }; aufbauen(); },
    // Kamera auf ein Teil richten (z. B. Raum aus der Liste)
    hinsehen(id) {
      const t = teile.find((x) => x.id === id); if (!t) return;
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < t.pos.length; i++) { const k = i % 3; if (t.pos[i] < min[k]) min[k] = t.pos[i]; if (t.pos[i] > max[k]) max[k] = t.pos[i]; }
      kamera.ziel = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
      kamera.abst = Math.min(1, Math.max(0.25, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / (Math.hypot(gr[0], gr[1], gr[2]) || 10) * 2.2));
      kamera.neig = Math.max(kamera.neig, 0.8);
      planen();
    },
    einpassen, neuZeichnen: planen,
    bild: () => canvas.toDataURL("image/png"),
    zerstoeren() {
      weg = true; ro && ro.disconnect();
      canvas.removeEventListener("pointerdown", ab); canvas.removeEventListener("pointermove", zug);
      canvas.removeEventListener("pointerup", auf); canvas.removeEventListener("pointercancel", auf);
      canvas.removeEventListener("wheel", rad); canvas.removeEventListener("dblclick", doppel); canvas.removeEventListener("contextmenu", kontext);
      for (const p of [puffer.fest, puffer.durch]) if (p) gl.deleteBuffer(p.b);
    },
  };
}
