// Klickt alle Anleitungen des Handbuchs in der echten App nach (mit erfundenen Beispieldaten) und macht dabei die Bilder.
//   node handbuch/bilder.mjs            alle Szenen
//   node handbuch/bilder.mjs geld ki    nur diese
// Ergebnis: handbuch/bilder/*.webp und handbuch/pruefung.txt (jeder Schritt mit ✓ oder ✗)
import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { fuellen } from "./demo/beispiel.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url)), ROH = path.join(HIER, ".roh");
let playwright;
try { playwright = createRequire(import.meta.url)("playwright"); } catch { playwright = createRequire(execFileSync("npm", ["root", "-g"]).toString().trim() + "/x.js")("playwright"); }
const PDFJS = process.env.PDFJS || "";   // Ordner mit pdfjs-dist, falls das Netz cdn.jsdelivr.net sperrt
const EBENE = ".dialog-hg, .palette-hg, .menue, .glocke-panel, .hlz-hg, .druck-ebene, .mehr-hg, .an-hg";

export async function szene(name, tun, port) {
  const zeilen = [], fehler = [];
  const server = spawn(process.execPath, ["--no-warnings", path.join(HIER, "demo/server.mjs"), String(port)], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((ok) => server.stdout.once("data", ok));
  const basis = `http://127.0.0.1:${port}`;
  const browser = await playwright.chromium.launch({ args: ["--lang=de-DE"], env: { ...process.env, LANG: "de_DE.UTF-8", LANGUAGE: "de" } });
  try {
    const demo = async (x) => { const r = await (await fetch(basis + "/_demo", { method: "POST", body: JSON.stringify(x) })).json(); if (r.fehler) throw new Error(r.fehler); return r; };
    { // Musterplan als PDF, so wie ihn ein Kunde schicken würde
      const s = await browser.newPage(); const i = fs.readFileSync(path.join(HIER, "../public/heizlast-test/testplan-eg.png")).toString("base64");
      await s.setContent(`<img style="height:190mm;display:block;margin:auto" src="data:image/png;base64,${i}">`); await s.waitForTimeout(300);
      await demo({ plan: (await s.pdf({ format: "A4", landscape: true, margin: { top: "8mm" }, pageRanges: "1" })).toString("base64") }); await s.close();
    }
    const d = await fuellen(basis);
    const kontext = await browser.newContext({ viewport: { width: 1360, height: 850 }, deviceScaleFactor: 2, locale: "de-DE", timezoneId: "Europe/Berlin", acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
    const uhr = async () => kontext.clock.setFixedTime(new Date((await demo({})).jetzt));
    await uhr();
    if (PDFJS) await kontext.route("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/**", (r) => r.fulfill({ path: PDFJS + "/" + r.request().url().split("4.10.38/")[1], contentType: "text/javascript" }));
    const p = await kontext.newPage(); p.setDefaultTimeout(5000);
    let antwort = true, letzterDialog = "";
    p.on("dialog", (x) => { letzterDialog = x.message(); (antwort === false ? x.dismiss() : x.accept(typeof antwort === "string" ? antwort : undefined)).catch(() => {}); });
    p.on("pageerror", (e) => fehler.push("Fehler in der Seite: " + e.message));
    const pause = (ms = 350) => p.waitForTimeout(ms);
    // Der Browser ohne Fenster zeigt keine PDFs an: Seiten für das Bild selbst hineinmalen
    const pdfsMalen = async () => {
      const l = await p.evaluate(async () => { const aus = []; for (const f of [...document.querySelectorAll('iframe[src^="blob:"]')].filter((x) => x.closest(".dialog-hg") || !document.querySelector(".dialog-hg, .hlz-hg, .menue"))) { const r = f.getBoundingClientRect(); if (r.width < 10) continue;
        const b = new Uint8Array(await (await fetch(f.src.split("#")[0])).arrayBuffer()); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); aus.push({ x: r.x, y: r.y, w: r.width, h: r.height, d: btoa(s) }); } return aus; });
      for (const f of l) {
        const o = fs.mkdtempSync(path.join(ROH, "pdf-")); fs.writeFileSync(o + "/a.pdf", Buffer.from(f.d, "base64")); execFileSync("pdftoppm", ["-r", "130", "-l", "2", "-png", o + "/a.pdf", o + "/s"]);
        const seiten = fs.readdirSync(o).filter((x) => /png$/.test(x)).sort().map((x) => fs.readFileSync(o + "/" + x).toString("base64")); fs.rmSync(o, { recursive: true });
        await p.evaluate(async ({ f, seiten }) => { const e = document.createElement("div"); e.className = "hb-pdf"; e.style.cssText = `position:fixed;left:${f.x}px;top:${f.y}px;width:${f.w}px;height:${f.h}px;background:#e4e6ea;overflow:hidden;z-index:2147483646`;
          e.innerHTML = seiten.map((s) => `<img style="display:block;width:94%;margin:3% auto 0;box-shadow:0 1px 4px #0004" src="data:image/png;base64,${s}">`).join(""); document.body.append(e); await Promise.all([...e.querySelectorAll("img")].map((i) => i.decode())); }, { f, seiten });
      }
    };
    const oben = async () => ((await p.locator(EBENE).count()) ? p.locator(EBENE).last() : p.locator("body"));
    // Ziel: "Text", "css=…", { in: "css", text } oder fertiger Locator
    const finde = async (z) => {
      if (typeof z !== "string" && !(z instanceof RegExp)) return z.first ? z.first() : p.locator(z.in).getByText(z.text, { exact: !!z.genau }).locator("visible=true").first();
      const o = await oben();
      if (typeof z === "string" && z.startsWith("css=")) return p.locator(z.slice(4)).locator("visible=true").first();
      const knopf = o.locator("button, a, summary, label, [role=button], .chip, option").filter({ hasText: z }).locator("visible=true").first();
      return (await knopf.count()) ? knopf : o.getByText(z).locator("visible=true").first();
    };
    const h = {
      p, api: d.api, demo, mail: d.mail, basis, kontext, pause, finde, uhr,
      klick: async (z, ms) => { const e = await finde(z); await e.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {}); await e.click({ timeout: 5000 }); await pause(ms); },
      feld: async (z, wert) => {           // z: "css=…" oder Beschriftung des Feldes
        const o = await oben();
        let e = z.startsWith("css=") ? o.locator(z.slice(4)) : o.locator("label, .feld").filter({ hasText: z }).locator("xpath=descendant-or-self::*").locator("input, textarea, select");
        e = e.locator("visible=true").first();
        const art = await e.evaluate((x) => x.tagName + ":" + x.type, null, { timeout: 5000 });
        if (/^SELECT/.test(art)) await e.selectOption(typeof wert === "string" ? { label: wert } : wert); else if (/checkbox/.test(art)) await e.setChecked(wert); else await e.fill(wert);
        await e.dispatchEvent("change").catch(() => {}); await pause(200);
      },
      taste: async (t) => { await p.keyboard.press(t); await pause(); },
      geh: async (...r) => { for (const x of r) { await p.evaluate((k) => document.querySelector(`[data-r="${k}"]`).click(), x); await pause(700); } },
      neu: async () => { await uhr(); await p.goto(basis + "/"); await pause(1300); await p.evaluate(() => document.querySelector('[data-r="heute"]')?.click()); await pause(500); },
      menue: async (punkt) => { await p.locator("header button").last().click(); await pause(250); if (punkt) await h.klick(punkt); },
      plus: async (punkt) => { await p.locator("header button").nth(-2).click(); await pause(250); if (punkt) await h.klick(punkt); },
      zu: async () => { for (let i = 0; i < 4 && (await p.locator(EBENE).count()); i++) { await p.keyboard.press("Escape"); await pause(200); if (await p.locator(EBENE).count()) await p.evaluate((s) => [...document.querySelectorAll(s)].at(-1).remove(), EBENE); } },
      antworte: (a) => { antwort = a; }, gefragt: () => letzterDialog,
      da: async (t, ms = 5000) => { await (await oben()).getByText(t).locator("visible=true").first().waitFor({ timeout: ms }); },
      text: async (s) => p.locator(s).first().innerText(),
      // Ein Schritt aus dem Handbuch. Geht er nicht, steht er mit ✗ in pruefung.txt.
      schritt: async (t, f) => {
        try { await f(); zeilen.push(`  ✓ ${t}`); }
        catch (e) { zeilen.push(`  ✗ ${t}\n      ${String(e.message).split("\n")[0]}`); fehler.push(t); fs.mkdirSync(ROH, { recursive: true }); await p.screenshot({ path: path.join(ROH, `fehler-${name}-${fehler.length}.png`) }).catch(() => {}); }
      },
      // Bild: um = Ausschnitt um dieses Element (sonst ganze Seite), nr = Ziele für rote Nummern, hoehe = höchstens so hoch
      bild: async (datei, { um, nr = [], hoehe, breite, rand = nr.length ? 26 : 10, oben: ob = 0 } = {}) => {
        try {
          if (um) await (await finde(um)).evaluate((e, ebene) => { if (e.closest(ebene)) return; const y = e.getBoundingClientRect().top; if (y >= 70 && y <= innerHeight - 200) return; e.scrollIntoView({ block: "start", behavior: "instant" }); const j = e.getBoundingClientRect().top; if (j < 70) { let k = e.parentElement; while (k && !(k.scrollTop > 0 && /auto|scroll/.test(getComputedStyle(k).overflowY))) k = k.parentElement; (k || window).scrollBy({ top: j - 80, behavior: "instant" }); } }, EBENE);
          // Der zweite Geschäftsbereich heißt in den Bildern neutral (das Repo ist öffentlich)
          await p.evaluate(() => { const l = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (l.nextNode()) if (/Boulder/.test(l.currentNode.data)) l.currentNode.data = l.currentNode.data.replace(/Boulder-Training/g, "Training").replace(/Boulderhalle/g, "Sporthalle"); document.querySelectorAll("input").forEach((e) => { if (/Boulder/.test(e.value)) e.value = "Sporthalle"; if (/Boulder/.test(e.placeholder)) e.placeholder = "z. B. Sporthalle"; }); });
          await pause(150);
          const ziele = []; for (const z of nr) { const [q, dx = 0, dy = 0] = Array.isArray(z) ? z : [z]; const b = await (await finde(q)).boundingBox({ timeout: 4000 }); if (!b) throw new Error("Nummer findet nichts: " + q); ziele.push([Math.max(12, b.x + dx - 7), Math.max(12, b.y + dy - 3)]); }
          await p.evaluate((l) => l.forEach(([x, y], i) => { const e = document.createElement("div"); e.className = "hb-nr"; e.textContent = i + 1; e.style.cssText = `position:fixed;left:${Math.max(2, x - 20)}px;top:${Math.max(2, y - 13)}px;width:24px;height:24px;border-radius:50%;background:#c8201a;color:#fff;font:700 14px/24px Arial;text-align:center;z-index:2147483647;box-shadow:0 0 0 2px #fff`; document.body.append(e); }), ziele);
          await p.evaluate(() => document.querySelectorAll(".toast, #toast, .a-undo").forEach((t) => (t.style.visibility = "hidden")));
          let clip;
          if (um) { const b = await (await finde(um)).boundingBox({ timeout: 4000 }), v = p.viewportSize(); clip = { x: Math.max(0, b.x - rand), y: Math.max(0, b.y - rand + ob) }; clip.width = Math.min(v.width - clip.x, (breite || b.width) + 2 * rand); clip.height = Math.min(v.height - clip.y, Math.min(hoehe || 1e6, b.height + 2 * rand)); }
          else if (hoehe) clip = { x: 0, y: 0, width: p.viewportSize().width, height: hoehe };
          fs.mkdirSync(ROH, { recursive: true });
          await pdfsMalen();
          await p.screenshot({ path: path.join(ROH, datei + ".png"), clip });
        } catch (e) { fehler.push("Bild " + datei); zeilen.push(`  ✗ Bild ${datei}: ${e.message.split("\n")[0]}`); }
        await p.evaluate(() => { document.querySelectorAll(".hb-nr, .hb-pdf").forEach((e) => e.remove()); document.querySelectorAll(".toast, #toast, .a-undo").forEach((t) => (t.style.visibility = "")); });
      },
      hoch: async (y) => { const v = p.viewportSize(); await p.setViewportSize({ width: v.width, height: y || 850 }); await pause(250); },
      kasten: (text) => p.locator("#inhalt").getByText(text).first().locator('xpath=ancestor::*[self::details or contains(@class,"karte") or contains(@class,"pj-il") or contains(@class,"block")][1]'),
      titel: (t) => zeilen.push(`\n${t}`),
      anmelden: async () => { await p.fill("input[type=password]", "beispiel"); await p.keyboard.press("Enter"); await pause(1800); },
    };
    await h.neu(); if (!/start/.test(name)) await h.anmelden();
    await tun(h);
  } catch (e) { fehler.push("Abbruch: " + e.message); zeilen.push("  ✗ ABBRUCH " + e.stack.split("\n").slice(0, 3).join(" ")); }
  finally { await browser.close(); server.kill(); }
  return { name, zeilen, fehler };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const wahl = process.argv.slice(2);
  const alle = fs.readdirSync(path.join(HIER, "szenen")).filter((f) => f.endsWith(".mjs")).map((f) => f.slice(0, -4)).filter((n) => !wahl.length || wahl.some((w) => n.includes(w))).sort();
  const aus = []; let i = 0;
  await Promise.all([0, 1, 2].map(async (arbeiter) => { while (i < alle.length) { const n = alle[i++]; const m = await import(`./szenen/${n}.mjs`); const e = await szene(n, m.default, 8810 + arbeiter); aus.push(e); console.log(e.zeilen.filter((z) => z.startsWith("  ✗")).join("\n") + `\n${e.fehler.length ? "✗" : "✓"} ${n}: ${e.zeilen.filter((z) => z.startsWith("  ✓")).length} Schritte${e.fehler.length ? ", Fehler: " + e.fehler.join(" | ") : ""}`); } }));
  aus.sort((a, b) => a.name.localeCompare(b.name));
  if (!wahl.length) fs.writeFileSync(path.join(HIER, "pruefung.txt"), "Jede Anleitung aus dem Handbuch, in der App nachgeklickt (node handbuch/bilder.mjs).\n" + aus.map((e) => `\n== ${e.name}\n${e.zeilen.join("\n")}`).join("\n") + "\n");
  execFileSync("python3", [path.join(HIER, "webp.py")], { stdio: "inherit" });
  process.exit(aus.some((e) => e.fehler.length) ? 1 : 0);
}
