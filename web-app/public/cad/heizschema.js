// =====================================================================
//  TGA-CAD – Anlagenschema der Heizung als Bild
//    heizschemaSvg(anlage(p))  → SVG-Text. Gezeigt wird, was gezeichnet und verbunden ist. Fehlendes steht gestrichelt da.
//    kettenText(anlage(p))     → Liste [{ ok, text }]: jedes Glied der Kette in einem Satz
// =====================================================================
const VL = "#c0392b", RL = "#2166a5", INK = "#26313b", FEHLT = "#8a949d";
const viele = (n, eins, mehr) => `${n} ${n === 1 ? eins : mehr}`;

export function kettenText(A) {
  if (!A) return [];
  const l = [], n = A.heizkoerper + A.verteiler, da = A.hkDa + A.fbDa, ende = [A.heizkoerper && viele(A.heizkoerper, "Heizkörper", "Heizkörper"), A.verteiler && viele(A.verteiler, "Verteiler", "Verteiler")].filter(Boolean).join(" und ");
  const an = (e) => (e ? (e.werte || {}).inhalt > 0 ? ` mit ${e.werte.inhalt} l` : "" : "");
  l.push({ ok: !!A.erzeuger, text: A.erzeuger ? (A.wp ? "Wärmepumpe draußen" : "Wärmeerzeuger") : "Der Wärmeerzeuger fehlt." });
  if (A.wp || A.puffer) l.push(A.puffer ? { ok: A.pufferDa, text: `Pufferspeicher${an(A.puffer)}, ${A.reihe ? "nur im Rücklauf (Reihenspeicher)" : "trennt Gerät und Heizkreise (Trennspeicher)"}${A.pufferDa ? "" : ". Noch nicht mit dem Wärmeerzeuger verbunden."}` } : { ok: false, text: "Der Pufferspeicher fehlt." });
  if (A.ww) l.push({ ok: A.wwVorne, text: A.wwVorne ? `Warmwasserspeicher${an(A.ww)} hängt direkt am ${A.wp ? "Gerät, vor dem Puffer" : "Wärmeerzeuger"}` : "Der Warmwasserspeicher hängt nicht mit Vorlauf und Rücklauf am Wärmeerzeuger." });
  if (A.wp && A.ww) l.push({ ok: A.umschalt, text: A.umschalt ? "Umschaltventil: lädt entweder Warmwasser oder heizt" : "Das Umschaltventil zwischen Warmwasser und Heizung ist nicht gezeichnet. Oft steckt es im Gerät." });
  if (A.puffer && !A.reihe) l.push({ ok: A.pumpe, text: A.pumpe ? "Pumpe für die Heizkreise" : "Die Pumpe hinter dem Pufferspeicher ist nicht gezeichnet. Ohne sie fließt nichts zu den Heizflächen." });
  if (A.puffer && A.reihe) l.push({ ok: null, text: "Überströmventil zwischen Vorlauf und Rücklauf einplanen, damit die Wärmepumpe immer genug Wasser bekommt. Es wird nicht mitgezeichnet." });
  l.push({ ok: A.gefaess, text: A.gefaess ? "Ausdehnungsgefäß am Rücklauf" : "Das Ausdehnungsgefäß ist nicht gezeichnet oder nicht angeschlossen. Oft steckt es im Gerät." });
  l.push(n ? { ok: da === n, text: da === n ? `${ende}, alle angeschlossen` : `${ende}, davon ${da} richtig mit Vorlauf und Rücklauf angeschlossen` } : { ok: false, text: "Es sind noch keine Heizkörper oder Verteiler gezeichnet." });
  if (A.mischer) l.push({ ok: true, text: `Eigener Heizkreis für die Fußbodenheizung: ${A.mischer === A.verteiler ? (A.mischer === 1 ? "Mischer und Pumpe am Verteiler" : "Mischer und Pumpe an jedem Verteiler") : `Mischer und Pumpe an ${A.mischer} von ${A.verteiler} Verteilern`}${A.fbVorlauf.length ? `, ${A.fbVorlauf.join(" und ")} °C im Vorlauf` : ""}` });
  return l;
}

export function heizschemaSvg(A) {
  if (!A) return "";
  const t = [], T = (x, y, s, mehr = "") => t.push(`<text x="${x}" y="${y}" ${mehr}>${s}</text>`), L = (d, farbe, da = true) => t.push(`<path d="${d}" fill="none" stroke="${da ? farbe : FEHLT}" stroke-width="${da ? 2.5 : 1.5}"${da ? "" : ' stroke-dasharray="5 4"'} stroke-linejoin="round"/>`);
  const form = (d, da) => t.push(`<path d="${d}" fill="#fff" stroke="${da ? INK : FEHLT}" stroke-width="1.6"${da ? "" : ' stroke-dasharray="5 4"'}/>`), M = 'text-anchor="middle"', G = `fill="${FEHLT}"`;
  const liter = (e) => (e && (e.werte || {}).inhalt > 0 ? `${e.werte.inhalt} l` : ""), kessel = (x, y, b, h) => `M${x} ${y + 12}Q${x + b / 2} ${y - 6} ${x + b} ${y + 12}V${y + h - 12}Q${x + b / 2} ${y + h + 6} ${x} ${y + h - 12}Z`;
  const V = 170, R = 270, mitP = A.puffer || A.wp, pV = A.puffer ? A.pufferDa : false, X = mitP ? 470 : 330, hkOk = A.hkDa + A.fbDa > 0;
  // Leitungen zuerst, Geräte darüber
  if (A.ww || A.wp) { L(`M220 ${V}V90H262`, VL, A.wwVorne); L(`M262 126H190V${R}`, RL, A.wwVorne); }
  if (mitP) {
    L(`M120 ${V}H${A.reihe ? X + 100 : 330}`, VL, A.reihe ? hkOk && !!A.erzeuger : pV); L(`M120 ${R}H330`, RL, pV);
    if (!A.reihe) L(`M410 ${V}H${X + 100}`, VL, hkOk); L(`M410 ${R}H${X + 100}`, RL, hkOk);
  } else { L(`M120 ${V}H${X + 100}`, VL, hkOk); L(`M120 ${R}H${X + 100}`, RL, hkOk); }
  L(`M150 ${R}V316`, RL, A.gefaess);
  form(`M20 140H120V300H20Z`, !!A.erzeuger); T(70, 214, A.wp || !A.erzeuger ? "Wärme-" : "Wärme-", M); T(70, 232, A.wp ? "pumpe" : "erzeuger", M);
  if (A.wp) { t.push(`<path d="M134 60V340" stroke="${FEHLT}" stroke-width="1.2" stroke-dasharray="10 4 2 4" fill="none"/>`); T(128, 74, "draußen", `text-anchor="end" ${G}`); }
  form(kessel(262, 40, 90, 104), !!A.ww); T(307, 86, "Warm-", M); T(307, 103, "wasser", M); if (liter(A.ww)) T(307, 121, liter(A.ww), M);
  if (mitP) { form(kessel(330, A.reihe ? 226 : 156, 80, A.reihe ? 88 : 128), !!A.puffer); const y = A.reihe ? 268 : 216; T(370, y, "Puffer", M); T(370, y + 18, A.puffer ? liter(A.puffer) : "fehlt", M); }
  if (A.wp && A.ww) { const da = A.umschalt; form(`M220 ${V}l-13 -8v16Z M220 ${V}l13 -8v16Z M220 ${V}l-8 -13h16Z`, da); T(236, V + 24, da ? "Umschaltventil" : "Umschaltventil?", da ? "" : G); }
  if (A.puffer && !A.reihe) { form(`M${X - 25} ${V}a13 13 0 1 0 26 0a13 13 0 1 0 -26 0Z M${X - 18} ${V - 9}L${X + 1} ${V}L${X - 18} ${V + 9}Z`, A.pumpe); T(X - 12, V - 22, A.pumpe ? "Pumpe" : "Pumpe?", M + (A.pumpe ? "" : " " + G)); }
  form(`M137 329a13 13 0 1 0 26 0a13 13 0 1 0 -26 0Z M137 329H163`, A.gefaess); T(172, 334, A.gefaess ? "Ausdehnungsgefäß" : "Ausdehnungsgefäß?", A.gefaess ? "" : G);
  // Heizflächen
  const l = [A.heizkoerper && [A.heizkoerper, "Heizkörper", A.hkDa], A.verteiler && [A.verteiler, "Verteiler Fußboden", A.fbDa]].filter(Boolean); if (!l.length) l.push([0, "keine Heizflächen", 0]);
  l.forEach(([n, name, da], i) => { const x = X + 100, y = l.length > 1 ? 130 + i * 100 : 180, h = 80; if (l.length > 1) { L(`M${x - 24} ${i ? V : V}V${y + 25}H${x}`, VL, da > 0); L(`M${x - 12} ${R}V${y + 55}H${x}`, RL, da > 0); } else { L(`M${x - 1} ${V}V195H${x}`, VL, da > 0); L(`M${x - 1} ${R}V245H${x}`, RL, da > 0); }
    form(`M${x} ${y}H${x + 150}V${y + h}H${x}Z`, n > 0); T(x + 75, y + 36, n ? `${n} ×` : "", M); T(x + 75, y + 54, name, M + (n ? "" : " " + G));
    if (name.startsWith("Verteiler") && A.mischer) { // eigener Heizkreis: Pumpe und Mischer im Vorlauf vor dem Verteiler
      form(`M${x + 18} ${y + 25}a10 10 0 1 0 -20 0a10 10 0 1 0 20 0Z M${x + 1} ${y + 18}L${x + 17} ${y + 25}L${x + 1} ${y + 32}Z`, true); form(`M${x + 34} ${y + 25}l-11 -7v14Z M${x + 34} ${y + 25}l11 -7v14Z M${x + 34} ${y + 25}l-7 -11h14Z`, true);
      T(x + 75, y + 72, `mit Mischer und Pumpe${A.fbVorlauf.length ? `, ${A.fbVorlauf.at(-1)} °C` : ""}`, M + ' font-size="11"'); } });
  return `<svg viewBox="0 0 ${X + 262} 356" role="img" aria-label="Anlagenschema der Heizung" style="width:100%;max-width:760px;background:#fff;display:block" font-family="inherit" font-size="13" fill="${INK}">${t.join("")}</svg>`;
}
