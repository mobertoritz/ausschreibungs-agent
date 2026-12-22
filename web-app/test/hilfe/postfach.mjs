// Nachgebautes Postfach (IMAP und SMTP) für Tests: nichts verlässt den Rechner.
const b64 = (t) => Buffer.from(t).toString("base64").replace(/.{1,76}/g, "$&\r\n");
const kopf = (t) => (/^[\x20-\x7e]*$/.test(t) ? t : `=?UTF-8?B?${Buffer.from(t).toString("base64")}?=`);
let zaehler = 0;

// teile: Reihenfolge von { text } und { datei, typ, groesse } wie im Mailprogramm. html: nur HTML statt reinem Text
export function mail({ von, name = "", betreff = "Re: x", text = "", dateien = [], teile, antwortAuf = "", antwortAn = "", kopfzeilen = [], html = false }) {
  const uid = ++zaehler, id = `<mail${uid}@kunde.example>`;
  const l = teile || [{ text }, ...dateien.map((d) => (typeof d === "string" ? { datei: d } : d))];
  const roh = {}, bs = [], koerper = [];
  l.forEach((t, i) => {
    if (t.text !== undefined) {
      const c = b64(t.text), art = html ? "HTML" : "PLAIN";
      roh[i + 1] = c;
      bs.push(`("TEXT" "${art}" ("CHARSET" "utf-8") NIL NIL "BASE64" ${c.length} 1 NIL NIL NIL)`);
      koerper.push(`Content-Type: text/${art.toLowerCase()}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${c}`);
    } else {
      const typ = t.typ || (/\.pdf$/i.test(t.datei) ? "application/pdf" : /\.png$/i.test(t.datei) ? "image/png" : "image/jpeg");
      const c = b64(/pdf/.test(typ) ? "%PDF-1.4 " + "x".repeat(t.groesse || 40000) : "\xff\xd8" + "x".repeat(t.groesse || 40000));
      const [a, b] = typ.toUpperCase().split("/");
      roh[i + 1] = c;
      bs.push(`("${a}" "${b}" ("NAME" "${t.datei}") NIL NIL "BASE64" ${c.length} NIL ("ATTACHMENT" ("FILENAME" "${t.datei}")) NIL)`);
      koerper.push(`Content-Type: ${typ}; name="${t.datei}"\r\nContent-Disposition: attachment; filename="${t.datei}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${c}`);
    }
  });
  return { uid, id, teile: roh, bs: `(${bs.join("")} "MIXED" ("BOUNDARY" "gr") NIL NIL)`,
    roh: [`From: ${name ? kopf(name) + " " : ""}<${von}>`, antwortAn ? `Reply-To: ${antwortAn}` : "", `Subject: ${kopf(betreff)}`, `Message-ID: ${id}`, antwortAuf ? `In-Reply-To: ${antwortAuf}` : "",
      `Date: ${new Date().toUTCString()}`, ...kopfzeilen, `Content-Type: multipart/mixed; boundary="gr"`].filter(Boolean).join("\r\n") + "\r\n\r\n" + koerper.map((k) => `--gr\r\n${k}\r\n`).join("") + "--gr--\r\n" };
}

export function postfachServer() {
  const mails = [], gesendet = [];
  const verbinde = ({ port }) => {
    let ctl, puffer = "", daten = false, warte = 0;
    const sende = (s) => ctl.enqueue(Uint8Array.from(s, (c) => c.charCodeAt(0) & 255));
    const readable = new ReadableStream({ start(c) { ctl = c; sende(port === 465 ? "220 test\r\n" : "* OK test\r\n"); } });
    const smtp = (z) => sende(/^EHLO/.test(z) ? "250 ok\r\n" : /^AUTH/.test(z) ? "235 ok\r\n" : /^DATA/.test(z) ? ((daten = true), "354 los\r\n") : "250 ok\r\n");
    const imap = (z) => {
      const [tag, ...rest] = z.split(" "), cmd = rest.join(" ");
      let m;
      if (/^EXAMINE/.test(cmd)) sende(`* OK [UIDVALIDITY 7]\r\n${tag} OK\r\n`);
      else if ((m = cmd.match(/^UID SEARCH UID (\d+):/))) sende(`* SEARCH ${mails.filter((x) => x.uid >= +m[1]).map((x) => x.uid).join(" ")}\r\n${tag} OK\r\n`);
      else if (/^UID SEARCH/.test(cmd)) sende(`* SEARCH ${mails.map((x) => x.uid).join(" ")}\r\n${tag} OK\r\n`);
      else if ((m = cmd.match(/^UID FETCH (\d+) \(UID RFC822.*<0\.(\d+)>/))) {
        const x = mails.find((y) => y.uid === +m[1]), roh = x.roh.slice(0, +m[2]);
        sende(`* 1 FETCH (UID ${x.uid} RFC822.SIZE ${x.roh.length} BODYSTRUCTURE ${x.bs} BODY[]<0> {${roh.length}}\r\n${roh})\r\n${tag} OK\r\n`);
      } else if ((m = cmd.match(/^UID FETCH (\d+) \(UID BODY\.PEEK\[([\d.]+)\]<(\d+)\.(\d+)>/))) {
        const d = (mails.find((y) => y.uid === +m[1]).teile[m[2]] || "").slice(+m[3], +m[3] + +m[4]);
        sende(`* 1 FETCH (UID ${m[1]} BODY[${m[2]}]<${m[3]}> {${d.length}}\r\n${d})\r\n${tag} OK\r\n`);
      } else if (/^LIST/.test(cmd)) sende(`* LIST (\\Sent) "/" "Sent"\r\n${tag} OK\r\n`);
      else if ((m = cmd.match(/^APPEND .*\{(\d+)\}$/))) { warte = +m[1] + 2; sende("+ los\r\n"); imap.tag = tag; }
      else sende(`${tag} OK\r\n`);
    };
    const writable = new WritableStream({ write(chunk) {
      puffer += Buffer.from(chunk).toString("latin1");
      for (;;) {
        if (warte) { if (puffer.length < warte) return; puffer = puffer.slice(warte); warte = 0; sende(`${imap.tag} OK\r\n`); continue; }
        const ende = daten ? puffer.indexOf("\r\n.\r\n") : puffer.indexOf("\r\n");
        if (ende < 0) return;
        const z = puffer.slice(0, ende);
        puffer = puffer.slice(ende + (daten ? 5 : 2));
        if (daten) { gesendet.push(z); daten = false; sende("250 ok\r\n"); } else (port === 465 ? smtp : imap)(z);
      }
    } });
    return { readable, writable, close() {} };
  };
  return { mails, gesendet, verbinde, kommt: (o) => { const m = mail(o); mails.push(m); return m; } };
}
