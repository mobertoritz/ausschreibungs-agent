// Läuft in einem eigenen Thread: das echte Apps Script (google/projektablage.gs) mit nachgebautem
// Google Drive. Aufrufe an die App (UrlFetchApp) gehen blockierend an den Haupt-Thread, wie bei Google.
import { parentPort, workerData } from "node:worker_threads";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const sig = new Int32Array(workerData.sab, 0, 2);   // [Zustand, Länge]
const puffer = new Uint8Array(workerData.sab, 8);
const enc = new TextEncoder(), dec = new TextDecoder();

function appAufruf(anfrage) {
  Atomics.store(sig, 0, 0);
  parentPort.postMessage({ art: "app", anfrage });
  Atomics.wait(sig, 0, 0);
  return JSON.parse(dec.decode(puffer.slice(0, Atomics.load(sig, 1))));
}

// --- Google Drive im Kleinen ---
let nr = 0;
const alle = new Map();
const iter = (l) => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
class Datei {
  constructor(eltern, blob) { this.id = "f" + ++nr; this.eltern = eltern; this.blob = blob; this.beschr = ""; alle.set(this.id, this); }
  getId() { return this.id; } getName() { return this.blob.name; } getMimeType() { return this.blob.typ; }
  getSize() { return this.blob.bytes.length; } getUrl() { return "https://drive/" + this.id; }
  getBlob() { return { getBytes: () => this.blob.bytes }; }
  getDescription() { return this.beschr; } setDescription(t) { this.beschr = t; return this; }
  getParents() { return iter([this.eltern]); }
}
class Ordner {
  constructor(name, eltern) { this.id = "o" + ++nr; this.name = name; this.eltern = eltern; alle.set(this.id, this); }
  getId() { return this.id; } getName() { return this.name; } setName(n) { this.name = n; return this; } getUrl() { return "https://drive/" + this.id; }
  kinder() { return [...alle.values()].filter((x) => x.eltern === this); }
  getFolders() { return iter(this.kinder().filter((x) => x instanceof Ordner)); }
  getFoldersByName(n) { return iter(this.kinder().filter((x) => x instanceof Ordner && x.name === n)); }
  getFiles() { return iter(this.kinder().filter((x) => x instanceof Datei)); }
  getFilesByName(n) { return iter(this.kinder().filter((x) => x instanceof Datei && x.getName() === n)); }
  createFolder(n) { return new Ordner(n, this); }
  createFile(blob) { return new Datei(this, blob); }
}
const wurzel = new Ordner("Meine Ablage", null);
const bimcad = new Ordner("BIM und CAD", wurzel);
const tabelle = new Datei(bimcad, { name: "Projektliste BIM und CAD", typ: "sheet", bytes: new Uint8Array(1) });
const props = { ...workerData.props };
// Tabelle „Projektliste“ im Kleinen (Blätter mit Zeilen)
const blaetter = {};
const tabelleNachbau = {
  getId: () => tabelle.id, getName: () => "Projektliste BIM und CAD",
  getSheetByName: (n) => blaetter[n] || null,
  insertSheet: (n) => (blaetter[n] = blattNachbau()),
};
function blattNachbau() {
  const zeilen = [];
  return { zeilen, appendRow: (z) => zeilen.push(z), setFrozenRows() {}, getLastRow: () => zeilen.length,
    getRange: (r, c, nr, nc) => ({ getDisplayValues: () => zeilen.slice(r - 1, r - 1 + nr).map((z) => z.slice(c - 1, c - 1 + nc).map(String)),
      setValues: (w) => w.forEach((z, i) => z.forEach((v, j) => { zeilen[r - 1 + i][c - 1 + j] = v; })) }) };
}
const pfad = (x) => (x.eltern ? pfad(x.eltern) + "/" : "") + (x instanceof Ordner ? x.name : x.getName());

const ctx = {
  console, JSON, Math, Date, Object, String, Number, encodeURIComponent,
  DriveApp: {
    getFileById: (id) => alle.get(id),
    getFolderById: (id) => { const f = alle.get(id); if (!(f instanceof Ordner)) throw new Error("nicht gefunden"); return f; },
    getRootFolder: () => wurzel,
  },
  SpreadsheetApp: { getActive: () => tabelleNachbau },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (x) => props[x] ?? null, setProperty: (x, v) => { props[x] = v; } }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  ScriptApp: { getOAuthToken: () => "tok", getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() { props.__ausloeser = "ja"; } }) }) }) },
  Utilities: {
    base64Encode: (b) => Buffer.from(b).toString("base64"),
    base64Decode: (s) => new Uint8Array(Buffer.from(s, "base64")),
    newBlob: (bytes, typ, name) => ({ bytes, typ, name }),
  },
  ContentService: { createTextOutput: (t) => ({ setMimeType: () => t }), MimeType: { JSON: "json" } },
  Logger: { log() {} },
  UrlFetchApp: { fetch(url, opt = {}) {
    if (url.startsWith("https://www.googleapis.com/drive/v3/files/")) {
      const id = decodeURIComponent(url.split("/files/")[1].split("?")[0]);
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ thumbnailLink: "https://thumb/" + id + "=s220" }) };
    }
    if (url.startsWith("https://thumb/")) {
      if (!/=s2000$/.test(url)) throw new Error("kleine Vorschau angefordert");
      const png = new Uint8Array(30000).fill(7);
      return { getResponseCode: () => 200, getBlob: () => ({ getBytes: () => png, getContentType: () => "image/png" }) };
    }
    const r = appAufruf({ url, methode: (opt.method || "get").toUpperCase(), kopf: opt.headers || {}, body: opt.payload || "" });
    return { getResponseCode: () => r.code, getContentText: () => r.text };
  } },
};
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL("../../google/projektablage.gs", import.meta.url), "utf8"), ctx);

parentPort.on("message", (m) => {
  let aus;
  try {
    if (m.art === "abgleich") aus = ctx.abgleich(m.sekunden || 100);
    else if (m.art === "doPost") aus = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(m.daten) } }));
    else if (m.art === "datei") {
      const ordner = alle.get(m.ordner_id);
      const ziel = m.unterordner ? (ordner.getFoldersByName(m.unterordner).hasNext() ? ordner.getFoldersByName(m.unterordner).next() : ordner.createFolder(m.unterordner)) : ordner;
      aus = ziel.createFile({ name: m.name, typ: m.typ, bytes: new Uint8Array(Buffer.from(m.base64, "base64")) }).getId();
    } else if (m.art === "stand") {
      aus = { props, blaetter: Object.fromEntries(Object.entries(blaetter).map(([k, b]) => [k, b.zeilen])), eintraege: [...alle.values()].map((x) => ({ id: x.id, pfad: pfad(x), ordner: x instanceof Ordner,
        name: x instanceof Ordner ? x.name : x.getName(), beschr: x.beschr || "", base64: x instanceof Datei ? Buffer.from(x.blob.bytes).toString("base64") : "" })) };
    }
    parentPort.postMessage({ art: "fertig", aus });
  } catch (e) { parentPort.postMessage({ art: "fertig", fehler: e.message + "\n" + e.stack }); }
});
