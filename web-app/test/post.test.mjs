// Tests für Postfach-Hilfen: Anhänge in BODYSTRUCTURE finden, Mails mit Anhang bauen
import { test } from "node:test";
import assert from "node:assert/strict";
import { imapWerte, anhangTeile, baueMail } from "../src/post.js";
import { zerlegeMail } from "../src/mime.js";

test("anhangTeile findet PDF und Foto mit Teilnummern, ignoriert Text", () => {
  const bs = imapWerte(`(("TEXT" "PLAIN" ("CHARSET" "utf-8") NIL NIL "QUOTED-PRINTABLE" 120 4 NIL NIL NIL)("TEXT" "HTML" ("CHARSET" "utf-8") NIL NIL "QUOTED-PRINTABLE" 300 8 NIL NIL NIL) "ALTERNATIVE" ("BOUNDARY" "b2") NIL NIL)("APPLICATION" "PDF" ("NAME" "Grundriss EG.pdf") NIL NIL "BASE64" 140000 NIL ("ATTACHMENT" ("FILENAME" "Grundriss EG.pdf")) NIL)("IMAGE" "JPEG" ("NAME" "foto.jpg") NIL NIL "BASE64" 90000 NIL ("INLINE" ("FILENAME*" "UTF-8''Au%C3%9Fen.jpg")) NIL) "MIXED" ("BOUNDARY" "b1") NIL NIL`);
  const t = anhangTeile(bs);
  assert.deepEqual(t.map((x) => [x.teil, x.typ, x.kodierung, x.name]), [
    ["2", "application/pdf", "base64", "Grundriss EG.pdf"],
    ["3", "image/jpeg", "base64", "Außen.jpg"],
  ]);
  assert.equal(t[0].groesse, 140000);
});

test("baueMail mit Anhang ergibt multipart/mixed, Text bleibt lesbar", () => {
  const { nachricht } = baueMail({ von: "info@heizlast-profi.de", an: "kunde@example.org", betreff: "Ihre Heizlast",
    text: "Guten Tag,\nanbei die Berechnung.", anhaenge: [{ name: "Heizlast.xlsx", typ: "application/vnd.ms-excel", base64: btoa("x".repeat(200)) }] });
  assert.match(nachricht, /multipart\/mixed/);
  assert.match(nachricht, /filename="Heizlast.xlsx"/);
  assert.ok(nachricht.split("\r\n").every((z) => z.length <= 998));
});

test("zerlegeMail liest In-Reply-To und References", () => {
  const m = zerlegeMail("From: A <a@b.de>\r\nSubject: Re: x\r\nIn-Reply-To: <abc@heizlast-profi.de>\r\nReferences: <eins@x> <abc@heizlast-profi.de>\r\n\r\nHallo");
  assert.equal(m.inReplyTo, "<abc@heizlast-profi.de>");
  assert.deepEqual(m.referenzen, ["<eins@x>", "<abc@heizlast-profi.de>"]);
});
