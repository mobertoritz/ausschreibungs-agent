// =====================================================================
//  Kleine E-Mail-Zerlegung (MIME) ohne Fremdbibliothek.
//  Eingabe: Rohtext der Mail als "binary string" (1 Zeichen = 1 Byte).
//  Ausgabe: Absender, Antwortadresse, Betreff, Datum, Text, Anhänge (nur Namen).
// =====================================================================

const dekoder = (cs) => {
  cs = String(cs || "utf-8").toLowerCase().replace(/^"|"$/g, "");
  if (cs === "us-ascii" || cs === "ascii") cs = "utf-8";
  try { return new TextDecoder(cs); } catch (e) { return new TextDecoder("utf-8"); }
};
const bytes = (bin) => Uint8Array.from(bin, (c) => c.charCodeAt(0) & 255);
export const binZuText = (bin, cs) => dekoder(cs).decode(bytes(bin));

function qp(s, kopf = false) {
  if (kopf) s = s.replace(/_/g, " ");
  return s.replace(/=\r?\n/g, "").replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}
function b64(s) {
  try { return atob(s.replace(/[^A-Za-z0-9+/=]/g, "")); } catch (e) { return ""; }
}

// "=?utf-8?Q?Gr=C3=BC=C3=9Fe?=" -> "Grüße"
export function kopfText(s) {
  s = String(s || "").replace(/\?=\s+=\?/g, "?==?");
  return s.replace(/=\?([^?]+)\?([QqBb])\?([^?]*)\?=/g, (_, cs, art, t) =>
    binZuText(art.toUpperCase() === "B" ? b64(t) : qp(t, true), cs.split("*")[0]));
}

function teileKopf(roh) {
  const i = roh.search(/\r?\n\r?\n/);
  const kopf = i < 0 ? roh : roh.slice(0, i);
  const rumpf = i < 0 ? "" : roh.slice(i).replace(/^\r?\n\r?\n/, "");
  const felder = {};
  for (const z of kopf.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const m = z.match(/^([^:\s]+):\s*(.*)$/);
    if (m) { const k = m[1].toLowerCase(); if (!(k in felder)) felder[k] = m[2]; }
  }
  return { felder, rumpf };
}

// Content-Type: text/plain; charset="utf-8"; name*=UTF-8''Grundriss%20EG.pdf
export function parameter(wert) {
  const teile = String(wert || "").split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  const p = { _: teile.shift().trim().toLowerCase() };
  const fortsetzung = {};
  for (const t of teile) {
    const m = t.match(/^\s*([^=\s]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let k = m[1].toLowerCase(), v = m[2].trim().replace(/^"(.*)"$/, "$1");
    const f = k.match(/^(.+?)\*(\d+)?\*?$/);
    if (f) { // RFC 2231
      const kodiert = k.endsWith("*");
      if (kodiert) {
        const q = v.match(/^([^']*)'[^']*'(.*)$/);
        const roh = (q ? q[2] : v).replace(/%([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
        v = binZuText(roh, (q && q[1]) || "utf-8");
      }
      (fortsetzung[f[1]] = fortsetzung[f[1]] || []).push([+(f[2] || 0), v]);
    } else p[k] = kopfText(v);
  }
  for (const [k, l] of Object.entries(fortsetzung)) p[k] = l.sort((a, b) => a[0] - b[0]).map((x) => x[1]).join("");
  return p;
}

function inhalt(rumpf, cte) {
  cte = String(cte || "").toLowerCase();
  if (cte.includes("base64")) return b64(rumpf);
  if (cte.includes("quoted-printable")) return qp(rumpf);
  return rumpf;
}

export function htmlZuText(h) {
  return String(h)
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|li|h\d|table)>/gi, "\n").replace(/<td[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function teil(roh, erg, tiefe = 0) {
  const { felder, rumpf } = teileKopf(roh);
  const ct = parameter(felder["content-type"] || "text/plain");
  const cd = parameter(felder["content-disposition"] || "");
  const name = cd.filename || ct.name || "";
  if (ct._.startsWith("multipart/") && ct.boundary && tiefe < 8) {
    const grenze = "--" + ct.boundary;
    const stuecke = rumpf.split(grenze).slice(1);
    for (const s of stuecke) {
      if (s.startsWith("--")) break;
      teil(s.replace(/^[ \t]*\r?\n/, ""), erg, tiefe + 1);
    }
    return;
  }
  if (ct._ === "message/rfc822" && tiefe < 8) { teil(rumpf, erg, tiefe + 1); return; }
  if (name || cd._ === "attachment") {
    erg.anhaenge.push({ name: name || "(ohne Namen)", typ: ct._ });
    return;
  }
  // Handy-Mails bestehen oft aus mehreren Textstücken zwischen den Fotos: alle zusammen lesen
  if (ct._ === "text/plain") erg.text = [erg.text, binZuText(inhalt(rumpf, felder["content-transfer-encoding"]), ct.charset).trim()].filter(Boolean).join("\n\n");
  else if (ct._ === "text/html" && !erg.html) erg.html = binZuText(inhalt(rumpf, felder["content-transfer-encoding"]), ct.charset);
}

// Ein einzeln geladenes Textstück lesen (für lange Mails, deren Text hinter den Fotos steht)
export function textStueck(roh, { typ, kodierung, zeichensatz }) {
  const t = binZuText(inhalt(roh, kodierung), zeichensatz);
  return (typ === "text/html" ? htmlZuText(t) : t).replace(/\r\n/g, "\n").trim();
}

export function adresse(s) {
  const t = kopfText(s);
  const m = t.match(/<([^>]+@[^>]+)>/) || t.match(/([^\s<>"',;]+@[^\s<>"',;]+)/);
  const mail = m ? m[1].trim().toLowerCase() : "";
  const name = t.replace(/<[^>]*>/, "").replace(/"/g, "").trim();
  return { mail, name: name && !name.includes("@") ? name : "" };
}

function isoDatum(s) {
  const d = new Date(s || "");
  return isNaN(d) ? "" : d.toISOString();
}

export function zerlegeMail(roh) {
  const { felder } = teileKopf(roh);
  const erg = { text: "", html: "", anhaenge: [] };
  teil(roh, erg);
  const von = adresse(felder.from || "");
  const antwort = felder["reply-to"] ? adresse(felder["reply-to"]) : von;
  let text = erg.text || (erg.html ? htmlZuText(erg.html) : "");
  text = text.replace(/\r\n/g, "\n").trim();
  return {
    messageId: (felder["message-id"] || "").trim(),
    // Bezug auf frühere Mails (für die Zuordnung von Kundenantworten zum Projekt)
    inReplyTo: ((felder["in-reply-to"] || "").match(/<[^>]+>/) || [""])[0],
    referenzen: (felder.references || "").match(/<[^>]+>/g) || [],
    betreff: kopfText(felder.subject || "").trim(),
    datum: isoDatum(felder.date),
    von, antwort,
    listenmail: !!felder["list-unsubscribe"] || /bulk|list/i.test(felder.precedence || ""),
    automatisch: /auto-(replied|generated)/i.test(felder["auto-submitted"] || "") || /auto_reply|autoreply/i.test(felder.precedence || "") || "x-autoreply" in felder
      || /^\s*(?:automatische\s+antwort|abwesenheitsnotiz|automatic\s+reply|out\s+of\s+office|abwesend\b)/i.test(kopfText(felder.subject || "")),
    text, anhaenge: erg.anhaenge,
  };
}
