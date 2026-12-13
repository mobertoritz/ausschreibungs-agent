// =====================================================================
//  Auftragsmanager – Heizlast im Grundriss
//  Mo setzt je Raum einen Heizlast-Stempel in den Plan (ein Klick) oder
//  zeichnet den Umriss (Ecken anklicken). Ein Maßstab (zwei Punkte +
//  bekannte Länge, oder automatisch aus der Raumfläche) macht daraus
//  Meter für DXF und IFC. Die Pläne mit eingezeichneten Werten wandern in
//  den PDF-Bericht. Daten: HL.p.daten.zeichnungen (Bildpunkte je Blatt).
// =====================================================================
"use strict";

const HLZ = { cache: {}, z: null };
const HLZ_MAX = 2000;
const hlzFarbe = (w) => (w == null || !isFinite(w) ? "#9ca3af" : w < 50 ? "#16a34a" : w < 80 ? "#ca8a04" : w < 110 ? "#ea580c" : "#dc2626");

// Plan-Datei als Bytes (aus den gespeicherten Stücken)
async function hlzBytes(d) {
  let b64 = "";
  for (let i = 0; i < d.teile; i++) b64 += (await api(`/heizlast/datei/${encodeURIComponent(d.id)}/${i}`)).daten;
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
// Eine Seite (PDF) bzw. ein Bild als Canvas, längste Seite 2000 px
async function hlzSeite(dateiId, seite = 1) {
  const key = dateiId + ":" + seite;
  if (HLZ.cache[key]) return HLZ.cache[key];
  const d = HL.p.dateien.find((x) => x.id === dateiId);
  if (!d) throw new Error("Plan nicht gefunden");
  const bytes = await hlzBytes(d);
  const c = document.createElement("canvas");
  let seiten = 1;
  if (d.typ === "application/pdf") {
    const pdfjs = await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
    const doc = await pdfjs.getDocument({ data: bytes }).promise;
    seiten = doc.numPages;
    const s = await doc.getPage(Math.min(seite, seiten));
    const v0 = s.getViewport({ scale: 1 });
    const v = s.getViewport({ scale: HLZ_MAX / Math.max(v0.width, v0.height) });
    c.width = Math.round(v.width); c.height = Math.round(v.height);
    const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    await s.render({ canvasContext: ctx, viewport: v }).promise;
  } else {
    const bmp = await createImageBitmap(new Blob([bytes], { type: d.typ }));
    const f = Math.min(1, HLZ_MAX / Math.max(bmp.width, bmp.height));
    c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
  }
  return (HLZ.cache[key] = { canvas: c, b: c.width, h: c.height, seiten, name: d.name });
}

function hlzBlatt(dateiId, seite, b, h) {
  const d = HL.p.daten;
  d.zeichnungen = d.zeichnungen || [];
  const id = dateiId + ":" + seite;
  let z = d.zeichnungen.find((x) => x.id === id);
  if (!z) { z = { id, datei: dateiId, seite, b, h, m_pro_px: null, raeume: {} }; d.zeichnungen.push(z); }
  // anders gerendert (z. B. andere Bildgröße): Koordinaten mitskalieren
  if (b && z.b && Math.abs(z.b - b) > 1) {
    const f = b / z.b;
    for (const g of Object.values(z.raeume)) { if (g.p) g.p = g.p.map((v) => v * f); if (g.u) g.u = g.u.map((pt) => pt.map((v) => v * f)); }
    if (z.m_pro_px) z.m_pro_px /= f;
    z.b = b; z.h = h;
  }
  return z;
}
const hlzErg = () => Object.fromEntries(((HL.erg && HL.erg.raeume) || []).map((r) => [r.id, r]));
const hlzEsc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const hlzFlaeche = (u) => { let a = 0; for (let i = 0; i < u.length; i++) { const [x1, y1] = u[i], [x2, y2] = u[(i + 1) % u.length]; a += x1 * y2 - x2 * y1; } return Math.abs(a) / 2; };
const hlzMitte = (u) => [u.reduce((s, p) => s + p[0], 0) / u.length, u.reduce((s, p) => s + p[1], 0) / u.length];

// Überlagerung als SVG (gleiche Darstellung im Editor und im Bericht)
function hlzSvg(z, { aktiv = null, entwurf = null, eich = null } = {}) {
  const erg = hlzErg(), fs = Math.max(12, z.b / 72);
  const raeume = HL.p.daten.raeume || [];
  let s = "";
  for (const r of raeume) {
    const g = z.raeume[r.id]; if (!g) continue;
    const e = erg[r.id], c = hlzFarbe(e && e.w_m2);
    if (g.u && g.u.length >= 3) s += `<polygon points="${g.u.map((p) => p.join(",")).join(" ")}" fill="${c}" fill-opacity="${r.id === aktiv ? 0.32 : 0.2}" stroke="${c}" stroke-width="${fs / 5}"/>`;
  }
  for (const r of raeume) {
    const g = z.raeume[r.id]; if (!g) continue;
    const p = g.p || (g.u && g.u.length >= 3 ? hlzMitte(g.u) : null); if (!p) continue;
    const e = erg[r.id], c = hlzFarbe(e && e.w_m2);
    const zeilen = [r.name, e ? `${hlF(e.theta_int, 1)} °C · ${hlF(e.flaeche, 1)} m²` : "", e ? `${hlW(e.phi_HL)} W · ${hlF(e.w_m2, 0)} W/m²` : ""].filter(Boolean);
    const br = Math.max(...zeilen.map((t, i) => t.length * fs * (i === 0 ? 0.6 : 0.55))) + fs * 1.1;
    const ho = zeilen.length * fs * 1.25 + fs * 0.5;
    const x = p[0] - br / 2, y = p[1] - ho / 2;
    s += `<g><rect x="${x}" y="${y}" width="${br}" height="${ho}" rx="${fs * 0.35}" fill="#fff" fill-opacity="0.93" stroke="${r.id === aktiv ? "#2563eb" : c}" stroke-width="${r.id === aktiv ? fs / 4 : fs / 8}"/>
      <rect x="${x}" y="${y}" width="${fs * 0.35}" height="${ho}" fill="${c}"/>
      ${zeilen.map((t, i) => `<text x="${p[0] + fs * 0.15}" y="${y + fs * 0.25 + (i + 1) * fs * 1.22}" font-family="Arial,Helvetica,sans-serif" font-size="${i === 0 ? fs * 1.05 : fs * 0.95}" font-weight="${i !== 1 ? 700 : 400}" fill="${i === 2 ? c : "#111"}" text-anchor="middle">${hlzEsc(t)}</text>`).join("")}</g>`;
  }
  if (entwurf && entwurf.length) s += `<polyline points="${entwurf.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#2563eb" stroke-width="${fs / 4}" stroke-dasharray="${fs / 2} ${fs / 3}"/>${entwurf.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="${fs / 2.5}" fill="#2563eb"/>`).join("")}`;
  if (eich && eich.length) s += `${eich.length === 2 ? `<line x1="${eich[0][0]}" y1="${eich[0][1]}" x2="${eich[1][0]}" y2="${eich[1][1]}" stroke="#db2777" stroke-width="${fs / 4}"/>` : ""}${eich.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="${fs / 2.2}" fill="#db2777"/>`).join("")}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${z.b} ${z.h}" width="${z.b}" height="${z.h}">${s}</svg>`;
}

// ---------------------------------------------------------------------
//  Editor (Vollbild)
// ---------------------------------------------------------------------
async function hlZeichnen() {
  const p = HL.p;
  if (!p.dateien.length) return toast("Erst einen Grundriss hochladen.");
  if (!(p.daten.raeume || []).length) return toast("Erst Räume erfassen (KI, Beispiel oder von Hand).");
  if (!HL.erg) await hlRechnen();
  const Z = HLZ.z = { datei: HL.aktivPlan || p.dateien[0].id, seite: 1, modus: "stempel", raum: null, entwurf: [], eich: [], zoom: 1 };
  const hg = document.createElement("div");
  hg.className = "hlz-hg";
  hg.innerHTML = `<div class="hlz">
    <div class="hlz-leiste">
      <b>Heizlast im Grundriss</b>
      <select id="hlz-datei" title="Plan">${p.dateien.map((d) => `<option value="${hlzEsc(d.id)}" ${d.id === Z.datei ? "selected" : ""}>${hlzEsc(d.name)}</option>`).join("")}</select>
      <select id="hlz-seite" title="Seite"></select>
      <span class="hlz-modi">
        <button class="btn klein an" data-m="stempel" title="Raum links wählen, dann in den Raum klicken">📍 Stempel setzen</button>
        <button class="btn klein" data-m="umriss" title="Ecken des Raums nacheinander anklicken, zum Schließen auf den ersten Punkt klicken oder Enter">⬠ Umriss zeichnen</button>
        <button class="btn klein" data-m="eichen" title="Zwei Punkte einer bekannten Strecke anklicken (z. B. Maßkette)">📏 Maßstab</button>
      </span>
      <span class="meta" id="hlz-mass"></span>
      <span style="flex:1"></span>
      <button class="btn klein" id="hlz-minus" title="Verkleinern">−</button><button class="btn klein" id="hlz-plus" title="Vergrößern">＋</button>
      <button class="btn klein" id="hlz-bild" title="Plan mit Heizlast als Bild speichern">Bild ⤓</button>
      <button class="btn haupt" id="hlz-fertig">Fertig</button>
    </div>
    <div class="hlz-koerper">
      <div class="hlz-raeume" id="hlz-raeume"></div>
      <div class="hlz-flaeche" id="hlz-flaeche"><p class="laden">Lade Plan …</p></div>
    </div>
    <div class="hlz-hilfe meta" id="hlz-hilfe"></div>
  </div>`;
  document.body.appendChild(hg);
  const zu = async () => { document.removeEventListener("keydown", taste); hg.remove(); await hlSpeichernJetzt(); hlPlan(); };
  $("#hlz-fertig", hg).onclick = zu;
  const taste = (e) => {
    if (e.key === "Escape") { if (Z.entwurf.length || Z.eich.length) { Z.entwurf = []; Z.eich = []; zeichne(); } else zu(); }
    if (e.key === "Enter" && Z.modus === "umriss") umrissFertig();
    if ((e.key === "Backspace" || e.key === "z") && Z.modus === "umriss" && Z.entwurf.length && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { Z.entwurf.pop(); zeichne(); e.preventDefault(); }
  };
  document.addEventListener("keydown", taste);
  hg.querySelectorAll("[data-m]").forEach((b) => b.onclick = () => { Z.modus = b.dataset.m; Z.entwurf = []; Z.eich = []; hg.querySelectorAll("[data-m]").forEach((x) => x.classList.toggle("an", x === b)); hilfe(); zeichne(); });
  $("#hlz-plus", hg).onclick = () => { Z.zoom = Math.min(4, Z.zoom * 1.25); groesse(); };
  $("#hlz-minus", hg).onclick = () => { Z.zoom = Math.max(0.5, Z.zoom / 1.25); groesse(); };
  $("#hlz-datei", hg).onchange = (e) => { Z.datei = e.target.value; Z.seite = 1; laden(); };
  $("#hlz-seite", hg).onchange = (e) => { Z.seite = Number(e.target.value); laden(); };
  $("#hlz-bild", hg).onclick = async () => {
    const b = await hlzBildVon(Z.blatt, "image/png");
    const bin = atob(b.daten), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([u], { type: "image/png" }));
    a.download = `Heizlast ${HL.p.name} - ${Z.info.name.replace(/\.\w+$/, "")}.png`.replace(/[\\/:*?"<>|]/g, "_"); document.body.appendChild(a); a.click(); a.remove();
  };

  let S = null; // Seite (Canvas)
  async function laden() {
    $("#hlz-flaeche", hg).innerHTML = `<p class="laden">Lade Plan …</p>`;
    try { S = await hlzSeite(Z.datei, Z.seite); } catch (e) { $("#hlz-flaeche", hg).innerHTML = `<p class="laden">Plan nicht lesbar: ${hlzEsc(e.message)}</p>`; return; }
    Z.info = S;
    $("#hlz-seite", hg).innerHTML = Array.from({ length: S.seiten }, (_, i) => `<option value="${i + 1}" ${i + 1 === Z.seite ? "selected" : ""}>Seite ${i + 1}</option>`).join("");
    $("#hlz-seite", hg).style.display = S.seiten > 1 ? "" : "none";
    Z.blatt = hlzBlatt(Z.datei, Z.seite, S.b, S.h);
    const fl = $("#hlz-flaeche", hg);
    fl.innerHTML = `<div class="hlz-buehne" id="hlz-buehne"></div>`;
    const bu = $("#hlz-buehne", hg);
    S.canvas.className = "hlz-canvas"; bu.appendChild(S.canvas);
    const ov = document.createElement("div"); ov.className = "hlz-ov"; ov.id = "hlz-ov"; bu.appendChild(ov);
    ov.onclick = klick;
    groesse(); liste(); zeichne(); hilfe();
    if (!Z.raum) waehleNaechsten();
  }
  function groesse() {
    const bu = $("#hlz-buehne", hg); if (!bu || !S) return;
    const fl = $("#hlz-flaeche", hg);
    const passend = Math.min((fl.clientWidth - 8) / S.b, (fl.clientHeight - 8) / S.h);
    const w = S.b * passend * Z.zoom;
    bu.style.width = w + "px"; bu.style.height = (S.h * passend * Z.zoom) + "px";
  }
  function punkt(e) {
    const ov = $("#hlz-ov", hg), r = ov.getBoundingClientRect();
    return [Math.round((e.clientX - r.left) / r.width * S.b), Math.round((e.clientY - r.top) / r.height * S.h)];
  }
  function klick(e) {
    const pt = punkt(e), z = Z.blatt;
    if (Z.modus === "eichen") {
      Z.eich.push(pt); zeichne();
      if (Z.eich.length === 2) {
        const px = Math.hypot(Z.eich[1][0] - Z.eich[0][0], Z.eich[1][1] - Z.eich[0][1]);
        const t = prompt("Wie lang ist diese Strecke in Metern? (z. B. 4,26)");
        const m = Number(String(t || "").replace(",", "."));
        if (m > 0 && px > 5) { z.m_pro_px = m / px; z.eich_quelle = "Strecke"; toast(`Maßstab gesetzt: 1 m = ${Math.round(1 / z.m_pro_px)} Bildpunkte`); hlSpeichern(); }
        Z.eich = []; zeichne(); hilfe();
      }
      return;
    }
    if (!Z.raum) return toast("Links erst einen Raum wählen.");
    // Hinweis, wenn ein Raum aus einem anderen Geschoss in diesen Plan gesetzt wird
    const rr = HL.p.daten.raeume.find((x) => x.id === Z.raum);
    const gs = Object.keys(z.raeume).map((id) => (HL.p.daten.raeume.find((x) => x.id === id) || {}).geschoss).filter(Boolean);
    if (rr && rr.geschoss && gs.length && !gs.includes(rr.geschoss) && !z.raeume[Z.raum]) toast(`Hinweis: „${rr.name}“ ist im ${rr.geschoss}, auf diesem Blatt liegen bisher Räume aus ${[...new Set(gs)].join(", ")}.`, 5000);
    // Raum nur auf einem Blatt: von anderen Blättern entfernen
    for (const b of HL.p.daten.zeichnungen) if (b !== z && b.raeume[Z.raum]) delete b.raeume[Z.raum];
    if (Z.modus === "stempel") {
      z.raeume[Z.raum] = { ...(z.raeume[Z.raum] || {}), p: pt };
      hlSpeichern(); liste(); waehleNaechsten(); zeichne();
      return;
    }
    // Umriss: auf den ersten Punkt geklickt → schließen
    if (Z.entwurf.length >= 3) {
      const [x0, y0] = Z.entwurf[0], r = $("#hlz-ov", hg).getBoundingClientRect(), f = r.width / S.b;
      if (Math.hypot((pt[0] - x0) * f, (pt[1] - y0) * f) < 14) return umrissFertig();
    }
    Z.entwurf.push(pt); zeichne();
  }
  function umrissFertig() {
    if (Z.entwurf.length < 3) return toast("Mindestens drei Ecken anklicken.");
    const z = Z.blatt, u = Z.entwurf.slice();
    const alt = z.raeume[Z.raum] || {};
    z.raeume[Z.raum] = { u, p: alt.p || hlzMitte(u) };
    Z.entwurf = [];
    const r = HL.p.daten.raeume.find((x) => x.id === Z.raum);
    const apx = hlzFlaeche(u);
    if (!z.m_pro_px && r && Number(r.flaeche) > 0) {
      z.m_pro_px = Math.sqrt(Number(r.flaeche) / apx); z.eich_quelle = "Raum " + r.name;
      toast(`Maßstab aus der Fläche von „${r.name}“ übernommen. Für mehr Genauigkeit: 📏 Maßstab an einer Maßkette setzen.`, 6000);
    } else if (z.m_pro_px && r && Number(r.flaeche) > 0) {
      const a = apx * z.m_pro_px ** 2, abw = Math.abs(a - r.flaeche) / r.flaeche;
      toast(`Umriss ${hlF(a, 1)} m², Raum ${hlF(r.flaeche, 1)} m²${abw > 0.1 ? " – Abweichung über 10 %, bitte prüfen" : " ✓"}`, 5000);
    }
    hlSpeichern(); liste(); waehleNaechsten(); zeichne(); hilfe();
  }
  function waehleNaechsten() {
    const belegt = new Set(HL.p.daten.zeichnungen.flatMap((b) => Object.keys(b.raeume)));
    const n = HL.p.daten.raeume.find((r) => !belegt.has(r.id));
    Z.raum = n ? n.id : Z.raum || (HL.p.daten.raeume[0] && HL.p.daten.raeume[0].id); liste(); zeichne(); if ($("#hlz-hilfe")) hilfe();
  }
  function liste() {
    const erg = hlzErg();
    const wo = {};
    for (const b of HL.p.daten.zeichnungen || []) for (const id of Object.keys(b.raeume)) wo[id] = b;
    $("#hlz-raeume", hg).innerHTML = `<div class="meta" style="margin-bottom:6px">Raum wählen, dann im Plan klicken.</div>` + HL.p.daten.raeume.map((r) => {
      const b = wo[r.id], e = erg[r.id];
      const st = !b ? "" : b === Z.blatt ? (b.raeume[r.id].u ? "⬠" : "📍") : "↗";
      return `<div class="hlz-raum ${r.id === Z.raum ? "an" : ""}" data-r="${hlzEsc(r.id)}"><span class="hlz-punkt" style="background:${hlzFarbe(e && e.w_m2)}"></span>
        <span class="hlz-rn">${hlzEsc(r.name)} <span class="meta">${hlzEsc(r.geschoss || "")}</span></span><span class="meta">${e ? hlW(e.phi_HL) + " W" : ""}</span><span title="${b ? (b === Z.blatt ? "auf diesem Blatt" : "auf anderem Blatt") : "noch nicht eingezeichnet"}">${st || "○"}</span>
        ${b === Z.blatt ? `<button class="btn klein" data-weg="${hlzEsc(r.id)}" title="Aus dem Plan entfernen">✕</button>` : ""}</div>`;
    }).join("");
    $("#hlz-raeume", hg).querySelectorAll("[data-r]").forEach((d) => d.onclick = (e) => {
      if (e.target.dataset.weg) { delete Z.blatt.raeume[e.target.dataset.weg]; hlSpeichern(); liste(); zeichne(); return; }
      Z.raum = d.dataset.r; Z.entwurf = []; liste(); zeichne(); hilfe();
    });
  }
  function zeichne() {
    const ov = $("#hlz-ov", hg); if (!ov || !Z.blatt) return;
    ov.innerHTML = hlzSvg(Z.blatt, { aktiv: Z.raum, entwurf: Z.entwurf, eich: Z.eich });
    const m = Z.blatt.m_pro_px;
    $("#hlz-mass", hg).textContent = m ? `Maßstab: 1 m ≙ ${Math.round(1 / m)} px (${Z.blatt.eich_quelle || "gesetzt"})` : "Maßstab nicht gesetzt";
  }
  function hilfe() {
    const r = HL.p.daten.raeume.find((x) => x.id === Z.raum);
    $("#hlz-hilfe", hg).textContent = Z.modus === "eichen" ? "Maßstab: zwei Punkte einer bekannten Strecke anklicken (z. B. Anfang und Ende einer Maßkette), dann die Länge in Metern eingeben."
      : Z.modus === "umriss" ? `Umriss für „${r ? r.name : "…"}“: Ecken anklicken. Erster Punkt oder Enter schließt. Backspace nimmt den letzten Punkt zurück, Esc bricht ab. Für DXF/IFC in Originalgröße einmal den Maßstab setzen (oder er kommt aus der Raumfläche).`
      : `Stempel für „${r ? r.name : "…"}“: in den Raum klicken. Danach springt die Auswahl zum nächsten Raum. Ohne Umriss wird der Raum in DXF/IFC als Rechteck aus Länge × Breite gesetzt.`;
  }
  window.addEventListener("resize", groesse, { once: true });
  await laden();
}

// Ein Blatt mit eingezeichneten Werten als Bild (Base64, ohne Präfix)
async function hlzBildVon(z, typ = "image/jpeg") {
  const S = await hlzSeite(z.datei, z.seite);
  const c = document.createElement("canvas"); c.width = S.b; c.height = S.h;
  const ctx = c.getContext("2d"); ctx.drawImage(S.canvas, 0, 0);
  const svg = hlzSvg({ ...z, b: S.b, h: S.h });
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    await new Promise((ok, nein) => { img.onload = ok; img.onerror = nein; img.src = url; });
    ctx.drawImage(img, 0, 0, S.b, S.h);
  } finally { URL.revokeObjectURL(url); }
  return { daten: c.toDataURL(typ, 0.86).split(",")[1], b: S.b, h: S.h, name: S.name };
}

// Alle Blätter mit eingezeichneten Räumen für den PDF-Bericht
async function hlPlaeneFuerBericht() {
  const aus = [];
  const zs = ((HL.p.daten.zeichnungen) || []).filter((z) => Object.keys(z.raeume || {}).length && HL.p.dateien.some((d) => d.id === z.datei));
  for (const z of zs) {
    try {
      const b = await hlzBildVon(z);
      const gs = {};
      for (const id of Object.keys(z.raeume)) { const r = HL.p.daten.raeume.find((x) => x.id === id); if (r && r.geschoss) gs[r.geschoss] = (gs[r.geschoss] || 0) + 1; }
      const g = Object.entries(gs).sort((a, c) => c[1] - a[1]).map(([k]) => k)[0];
      aus.push({ daten: b.daten, titel: `Grundriss${g ? " " + g : ""} mit Raumheizlasten` });
    } catch (e) { console.warn("Plan für Bericht", e); }
  }
  return aus;
}
function hlzAnzahl() { return ((HL.p && HL.p.daten.zeichnungen) || []).reduce((s, z) => s + Object.keys(z.raeume || {}).length, 0); }

// PDF-Bericht vom Server holen (mit eingezeichneten Grundrissen) und anzeigen
async function hlBerichtPdf() {
  await hlSpeichernJetzt();
  if (!HL.erg) await hlRechnen();
  const fehler = HL.erg.hinweise.filter((h) => h.stufe === "fehler").length;
  if (fehler && !confirm(`Es fehlen noch ${fehler} Angaben. Bericht trotzdem als Entwurf erzeugen?`)) return;
  toast("Bericht wird erstellt …", 30000);
  const plaene = await hlPlaeneFuerBericht();
  const r = await fetch(`/api/heizlast/${encodeURIComponent(HL.p.id)}/bericht`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ plaene }) });
  if (!r.ok) { const j = await r.json().catch(() => ({})); return toast("Bericht: " + (j.fehler || r.status), 8000); }
  const url = URL.createObjectURL(await r.blob());
  const name = `Heizlast ${HL.p.name}.pdf`;
  toast("Bericht fertig.");
  dialog(`<h2>Heizlast-Bericht (PDF)</h2>
    <p>${plaene.length ? `Mit ${plaene.length} Grundriss${plaene.length > 1 ? "en" : ""} und eingezeichneten Raumheizlasten.` : `Ohne Grundriss. Tipp: „✏️ Im Grundriss“ setzt die Werte in den Plan, dann erscheinen sie auch im Bericht.`}</p>
    <iframe class="hlz-vorschau" src="${url}#view=FitH" title="Bericht"></iframe>
    <div class="knoepfe"><a class="btn haupt" href="${url}" download="${hlzEsc(name)}">Herunterladen</a><a class="btn" href="${url}" target="_blank" rel="noopener">In neuem Tab öffnen</a><button class="btn" id="zu">Schließen</button></div>`);
}

// Export-Menü: Bericht, Excel und Dateien für die Weiterplanung
function hlExportMenue(anker) {
  const id = encodeURIComponent(HL.p.id);
  const holen = (art) => hlSpeichernJetzt().then(() => { location.href = `/api/heizlast/${id}/${art}`; });
  kleinesMenue(anker, [
    ["PDF-Bericht", "", hlBerichtPdf],
    ["Excel-Tabelle (.xlsx)", "", () => holen("excel")],
    ["DXF für CAD (Raumumrisse + Stempel)", "", () => holen("dxf")],
    ["IFC für Rohrnetz-/BIM-Programme", "", () => holen("ifc")],
    ["Raumliste CSV (Tabellen-Import)", "", () => holen("csv")],
    ["Was ist was?", "", hlExportHilfe],
  ]);
}
function hlExportHilfe() {
  dialog(`<h2>Dateien für die Weiterplanung</h2>
    <p><b>DXF</b> – Raumumrisse und Heizlast-Stempel in Metern (Ebenen HL_RAUM, HL_STEMPEL, HL_LEISTUNG). Im CAD als Referenz über den Architektenplan legen und am Basispunkt ausrichten. Räume ohne gezeichneten Umriss erscheinen als graues Rechteck aus Länge × Breite (Ebene HL_SCHEMA).</p>
    <p><b>IFC 4</b> – ein Raum (IfcSpace) je Raum mit Fläche, Höhe, Volumen, Innentemperatur und Norm-Heizlast (Pset_SpaceThermalDesign → TotalHeatLoss), dazu der Satz „HL_Heizlast“ mit Φ_T, Φ_V, Φ_HL und W/m². Das ist das Standard-Format, das Rohrnetz- und TGA-Programme (z. B. Dendrit, liNear, Solar-Computer, Hottgenroth, mh-software) und Revit/BIM-Viewer einlesen. Mit gezeichneten Umrissen stimmt auch die Lage.</p>
    <p><b>CSV</b> – Raumliste mit allen Werten (Semikolon, deutsches Komma) für Programme, die Tabellen importieren, oder für Excel.</p>
    <p class="meta">Herstellereigene Formate der einzelnen Programme sind nicht offen dokumentiert. IFC ist dafür der neutrale Weg; wer ein bestimmtes Programm nutzt, sagt meist, welches Format er will.</p>
    <div class="knoepfe"><button class="btn" id="zu">Schließen</button></div>`);
}
