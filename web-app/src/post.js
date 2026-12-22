// =====================================================================
//  Postfach: Mails abholen (IMAP) und senden (SMTP) über Cloudflare-Sockets.
//  Ohne Fremdbibliothek, nur die Befehle, die der Auftragsmanager braucht.
//  `verbinde` ist connect() aus "cloudflare:sockets" (in Tests ein Ersatz).
// =====================================================================

export const binAus = (u8) => {
  let s = "";
  for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
  return s;
};
const binEin = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
export const utf8Bin = (t) => binAus(new TextEncoder().encode(String(t)));

class Leitung {
  constructor(sock) {
    this.sock = sock;
    this.r = sock.readable.getReader();
    this.w = sock.writable.getWriter();
    this.puffer = "";
  }
  async mehr() {
    const { value, done } = await this.r.read();
    if (done) throw new Error("Server hat die Verbindung beendet");
    this.puffer += binAus(value);
  }
  async zeile() {
    let i;
    while ((i = this.puffer.indexOf("\r\n")) < 0) await this.mehr();
    const z = this.puffer.slice(0, i);
    this.puffer = this.puffer.slice(i + 2);
    return z;
  }
  async bytes(n) {
    while (this.puffer.length < n) await this.mehr();
    const b = this.puffer.slice(0, n);
    this.puffer = this.puffer.slice(n);
    return b;
  }
  async schreibe(bin) { await this.w.write(binEin(bin)); }
  async zu() { try { await this.w.close(); } catch (e) { /* egal */ } try { this.sock.close(); } catch (e) { /* egal */ } }
}

function mitFrist(p, ms, was) {
  let t;
  return Promise.race([p, new Promise((_, nein) => { t = setTimeout(() => nein(new Error(was + ": Zeitüberschreitung")), ms); })])
    .finally(() => clearTimeout(t));
}

// ---------------------------------------------------------------------
//  IMAP
// ---------------------------------------------------------------------
const imapString = (t) => '"' + utf8Bin(t).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';

// Zerlegt IMAP-Werte: Atome, "Texte", {n}-Literale, NIL, (Listen)
export function imapWerte(s) {
  let i = 0;
  function wert() {
    while (s[i] === " ") i++;
    const c = s[i];
    if (c === "(") {
      i++; const l = [];
      while (i < s.length) { while (s[i] === " ") i++; if (s[i] === ")") { i++; break; } l.push(wert()); }
      return l;
    }
    if (c === '"') {
      i++; let t = "";
      while (i < s.length && s[i] !== '"') { if (s[i] === "\\") i++; t += s[i++]; }
      i++; return t;
    }
    if (c === "{") {
      const e = s.indexOf("}", i); const n = +s.slice(i + 1, e);
      i = e + 3; const t = s.slice(i, i + n); i += n; return t;
    }
    let t = "", tiefe = 0;
    while (i < s.length && (tiefe > 0 || (s[i] !== " " && s[i] !== "(" && s[i] !== ")"))) {
      if (s[i] === "[") tiefe++; else if (s[i] === "]") tiefe--;
      t += s[i++];
    }
    return t === "NIL" ? null : t;
  }
  const l = [];
  while (i < s.length) { const v = wert(); if (v === "" && i >= s.length) break; l.push(v); }
  return l;
}

export class Imap {
  constructor(verbinde, { host, port = 993, benutzer, passwort }) {
    this.verbinde = verbinde; this.host = host; this.port = port; this.benutzer = benutzer; this.passwort = passwort;
    this.nr = 0;
  }
  async oeffnen() {
    this.l = new Leitung(this.verbinde({ hostname: this.host, port: this.port }, { secureTransport: "on", allowHalfOpen: false }));
    const gruss = await this.l.zeile();
    if (!/^\* (OK|PREAUTH)/i.test(gruss)) throw new Error("IMAP: unerwartete Begrüßung");
    const r = await this.befehl(`LOGIN ${imapString(this.benutzer)} ${imapString(this.passwort)}`);
    if (!r.ok) throw new Error("IMAP-Anmeldung fehlgeschlagen (Benutzer/Passwort prüfen)");
  }
  // Liest eine logische Antwortzeile inkl. eingebetteter Literale
  async logischeZeile() {
    let z = await this.l.zeile();
    let m;
    while ((m = z.match(/\{(\d+)\}$/))) {
      z += "\r\n" + (await this.l.bytes(+m[1]));
      z += await this.l.zeile();
    }
    return z;
  }
  async befehl(cmd, literal) {
    const tag = "A" + String(++this.nr).padStart(3, "0");
    if (literal != null) {
      await this.l.schreibe(`${tag} ${cmd} {${literal.length}}\r\n`);
      const weiter = await this.l.zeile();
      if (!weiter.startsWith("+")) return { ok: false, zeilen: [weiter], status: weiter };
      await this.l.schreibe(literal + "\r\n");
    } else await this.l.schreibe(`${tag} ${cmd}\r\n`);
    const zeilen = [];
    for (;;) {
      const z = await this.logischeZeile();
      if (z.startsWith(tag + " ")) return { ok: /^\S+ OK/i.test(z), zeilen, status: z };
      zeilen.push(z);
    }
  }
  async ordnerWaehlen(ordner = "INBOX") {
    const r = await this.befehl(`EXAMINE ${imapString(ordner)}`); // nur lesen: nichts wird als gelesen markiert
    if (!r.ok) throw new Error("IMAP: Ordner nicht lesbar");
    const v = r.zeilen.map((z) => z.match(/UIDVALIDITY (\d+)/i)).find(Boolean);
    return { uidvalidity: v ? v[1] : "" };
  }
  async suche(kriterium) {
    const r = await this.befehl(`UID SEARCH ${kriterium}`);
    const z = r.zeilen.find((x) => /^\* SEARCH/i.test(x)) || "";
    return z.replace(/^\* SEARCH/i, "").trim().split(/\s+/).filter(Boolean).map(Number).sort((a, b) => a - b);
  }
  // Holt Größe, Aufbau (für Anhangnamen) und den Anfang der Mail (max. `max` Bytes)
  async holen(uid, max = 150000) {
    const r = await this.befehl(`UID FETCH ${uid} (UID RFC822.SIZE BODYSTRUCTURE BODY.PEEK[]<0.${max}>)`);
    for (const z of r.zeilen) {
      const m = z.match(/^\* \d+ FETCH (.*)$/s);
      if (!m) continue;
      const l = imapWerte(m[1])[0] || [];
      const d = {};
      for (let i = 0; i + 1 < l.length; i += 2) d[String(l[i]).toUpperCase().replace(/<.*$/, "")] = l[i + 1];
      if (String(d.UID) !== String(uid)) continue;
      return { uid, groesse: +d["RFC822.SIZE"] || 0, roh: d["BODY[]"] || "", anhaenge: anhangNamen(d.BODYSTRUCTURE), teile: anhangTeile(d.BODYSTRUCTURE), texte: textTeile(d.BODYSTRUCTURE) };
    }
    return null;
  }
  // Holt ein Stück (start, laenge in Bytes) eines Mailteils im Rohformat (bei Anhängen meist Base64-Text)
  async teilHolen(uid, teil, start, laenge) {
    const r = await this.befehl(`UID FETCH ${uid} (UID BODY.PEEK[${teil}]<${start}.${laenge}>)`);
    for (const z of r.zeilen) {
      const m = z.match(/^\* \d+ FETCH (.*)$/s);
      if (!m) continue;
      const l = imapWerte(m[1])[0] || [];
      for (let i = 0; i + 1 < l.length; i += 2) if (/^BODY\[/i.test(String(l[i]))) return l[i + 1] || "";
    }
    return null;
  }
  async gesendetOrdner() {
    const r = await this.befehl('LIST "" "*"');
    const ordner = r.zeilen.filter((z) => /^\* LIST/i.test(z)).map((z) => {
      const w = imapWerte(z.replace(/^\* LIST /i, ""));
      return { flags: (w[0] || []).join(" "), name: w[2] };
    });
    const f = ordner.find((o) => /\\Sent/i.test(o.flags))
      || ordner.find((o) => /^(INBOX[./])?(Gesendete Objekte|Gesendet|Sent|Sent Items|Sent Messages)$/i.test(o.name || ""));
    return f ? f.name : null;
  }
  async ablegen(ordner, nachricht) {
    return (await this.befehl(`APPEND ${imapString(ordner)} (\\Seen)`, nachricht)).ok;
  }
  async schliessen() {
    try { await mitFrist(this.befehl("LOGOUT"), 3000, "LOGOUT"); } catch (e) { /* egal */ }
    await this.l.zu();
  }
}

// Sucht in BODYSTRUCTURE alle Dateinamen (name=…, filename=…)
export function anhangNamen(bs) {
  const namen = [];
  (function lauf(x) {
    if (!Array.isArray(x)) return;
    for (let i = 0; i < x.length; i++) {
      const v = x[i];
      if (Array.isArray(v) && v.length % 2 === 0 && v.every((y) => typeof y === "string" || y === null)) {
        for (let k = 0; k + 1 < v.length; k += 2) {
          if (/^(name|filename)\*?$/i.test(String(v[k]))) namen.push(v[k + 1]);
        }
      } else lauf(v);
    }
  })(bs);
  return [...new Set(namen.filter(Boolean))];
}

// Alle Anhänge mit Teilnummer, Typ, Kodierung, Größe und Namen aus BODYSTRUCTURE
// (Teilnummern wie in IMAP: "2", "2.1" …; weitergeleitete Mails werden mit durchsucht)
export function anhangTeile(bs) {
  const aus = [];
  const paare = (l) => {
    const o = {};
    if (Array.isArray(l)) for (let k = 0; k + 1 < l.length; k += 2) o[String(l[k]).toLowerCase()] = l[k + 1];
    return o;
  };
  const nameAus = (o) => {
    if (o.filename || o.name) return String(o.filename || o.name);
    const n = o["filename*"] || o["name*"];
    if (!n) return "";
    const q = String(n).match(/^([^']*)'[^']*'(.*)$/);
    try { return decodeURIComponent(q ? q[2] : n); } catch (e) { return String(q ? q[2] : n); }
  };
  (function lauf(x, nr) {
    if (!Array.isArray(x) || !x.length) return;
    if (Array.isArray(x[0])) { // multipart: Kinder bis zum ersten Text-Eintrag
      let i = 0;
      for (; i < x.length && Array.isArray(x[i]); i++) lauf(x[i], nr ? `${nr}.${i + 1}` : String(i + 1));
      return;
    }
    const typ = `${String(x[0]).toLowerCase()}/${String(x[1]).toLowerCase()}`;
    const teil = nr || "1";
    if (typ === "message/rfc822" && Array.isArray(x[8])) { lauf(x[8], Array.isArray(x[8][0]) ? teil : teil + ".1"); return; }
    const p = paare(x[2]);
    const dispIdx = typ.startsWith("text/") ? 9 : 8;
    const disp = Array.isArray(x[dispIdx]) ? x[dispIdx] : null;
    const d = disp ? paare(disp[1]) : {};
    const name = nameAus(d) || nameAus(p);
    const anhang = disp && /attachment/i.test(String(disp[0]));
    if (!name && !anhang) return;
    aus.push({ teil, typ, kodierung: String(x[5] || "").toLowerCase(), groesse: +x[6] || 0, name: name || "(ohne Namen)",
      inline: !!disp && /inline/i.test(String(disp[0])) });
  })(bs, "");
  return aus;
}

// Textstücke einer Mail (ohne Anhänge). Gibt es reinen Text, reicht der, sonst die HTML-Fassung.
export function textTeile(bs) {
  const aus = [];
  (function lauf(x, nr) {
    if (!Array.isArray(x) || !x.length) return;
    if (Array.isArray(x[0])) { for (let i = 0; i < x.length && Array.isArray(x[i]); i++) lauf(x[i], nr ? `${nr}.${i + 1}` : String(i + 1)); return; }
    const typ = `${String(x[0]).toLowerCase()}/${String(x[1]).toLowerCase()}`;
    if (typ !== "text/plain" && typ !== "text/html") return;
    const p = {};
    if (Array.isArray(x[2])) for (let k = 0; k + 1 < x[2].length; k += 2) p[String(x[2][k]).toLowerCase()] = x[2][k + 1];
    if (p.name || (Array.isArray(x[9]) && /attachment/i.test(String(x[9][0])))) return;
    aus.push({ teil: nr || "1", typ, kodierung: String(x[5] || "").toLowerCase(), groesse: +x[6] || 0, zeichensatz: p.charset || "utf-8" });
  })(bs, "");
  const rein = aus.filter((t) => t.typ === "text/plain");
  return rein.length ? rein : aus;
}

// ---------------------------------------------------------------------
//  SMTP (Port 465, TLS von Anfang an)
// ---------------------------------------------------------------------
export async function smtpSenden(verbinde, { host, port = 465, benutzer, passwort }, { von, an, nachricht }) {
  const l = new Leitung(verbinde({ hostname: host, port }, { secureTransport: "on", allowHalfOpen: false }));
  async function antwort() {
    let z, alle = [];
    do { z = await l.zeile(); alle.push(z); } while (/^\d{3}-/.test(z));
    return { code: +z.slice(0, 3), text: alle.join(" ") };
  }
  async function schritt(cmd, erwartet, fehler) {
    if (cmd != null) await l.schreibe(cmd + "\r\n");
    const a = await antwort();
    if (!erwartet.includes(a.code)) throw new Error(`${fehler} (${a.code})`);
    return a;
  }
  const ablauf = async () => {
    await schritt(null, [220], "SMTP: keine Begrüßung");
    await schritt("EHLO auftragsmanager", [250], "SMTP: EHLO abgelehnt");
    await schritt("AUTH PLAIN " + btoa("\0" + utf8Bin(benutzer) + "\0" + utf8Bin(passwort)), [235], "SMTP-Anmeldung fehlgeschlagen");
    await schritt(`MAIL FROM:<${von}>`, [250], "SMTP: Absender abgelehnt");
    await schritt(`RCPT TO:<${an}>`, [250, 251], "SMTP: Empfänger abgelehnt");
    await schritt("DATA", [354], "SMTP: DATA abgelehnt");
    await l.schreibe(nachricht.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..") + "\r\n.\r\n");
    await schritt(null, [250], "SMTP: Mail nicht angenommen");
    try { await l.schreibe("QUIT\r\n"); } catch (e) { /* egal */ }
  };
  try { await mitFrist(ablauf(), 20000, "SMTP"); } finally { await l.zu(); }
}

// Baut eine einfache Text-Mail (UTF-8, quoted-printable), Rückgabe als Binär-String
export function baueMail({ vonName, von, an, betreff, text, antwortAuf, referenzen, anhaenge }) {
  const kopfWort = (t) => /^[\x20-\x7e]*$/.test(t) ? t : "=?UTF-8?B?" + btoa(utf8Bin(t)) + "?=";
  const qpKodiert = utf8Bin(String(text).replace(/\r?\n/g, "\n")).split("\n").map((zeile) => {
    let z = zeile.replace(/[=\x00-\x08\x0b-\x1f\x7f-\xff]/g, (c) => "=" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"));
    z = z.replace(/[ \t]$/, (c) => "=" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"));
    const teile = [];
    while (z.length > 75) {
      let p = 75; if (z[p - 1] === "=") p -= 1; else if (z[p - 2] === "=") p -= 2;
      teile.push(z.slice(0, p) + "="); z = z.slice(p);
    }
    teile.push(z);
    return teile.join("\r\n");
  }).join("\r\n");
  const domain = (von.split("@")[1] || "localhost");
  const id = `<${Date.now().toString(36)}.${Math.random().toString(36).slice(2)}@${domain}>`;
  const k = [
    `From: ${vonName ? kopfWort(vonName) + " " : ""}<${von}>`,
    `To: <${an}>`,
    `Subject: ${kopfWort(betreff)}`,
    `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: ${id}`,
    antwortAuf ? `In-Reply-To: ${antwortAuf}` : "",
    (referenzen || antwortAuf) ? `References: ${referenzen || antwortAuf}` : "",
    "MIME-Version: 1.0",
  ].filter(Boolean);
  if (!anhaenge || !anhaenge.length) {
    k.push("Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: quoted-printable");
    return { id, nachricht: k.join("\r\n") + "\r\n\r\n" + qpKodiert };
  }
  // Mit Anhängen: multipart/mixed, Anhänge als Base64 (Zeilen à 76 Zeichen)
  const grenze = "=_teil_" + Math.random().toString(36).slice(2);
  const dateiName = (n) => /^[\x20-\x7e]*$/.test(n) ? `"${n.replace(/"/g, "")}"` : `"${kopfWort(n)}"`;
  const teile = [
    `--${grenze}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n${qpKodiert}`,
    ...anhaenge.map((a) => `--${grenze}\r\nContent-Type: ${a.typ || "application/octet-stream"}; name=${dateiName(a.name)}\r\n` +
      `Content-Disposition: attachment; filename=${dateiName(a.name)}\r\nContent-Transfer-Encoding: base64\r\n\r\n` +
      String(a.base64).replace(/\s+/g, "").replace(/.{1,76}/g, "$&\r\n").replace(/\r\n$/, "")),
  ];
  k.push(`Content-Type: multipart/mixed; boundary="${grenze}"`);
  return { id, nachricht: k.join("\r\n") + "\r\n\r\n" + teile.join("\r\n") + `\r\n--${grenze}--` };
}
