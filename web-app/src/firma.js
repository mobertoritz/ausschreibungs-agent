// =====================================================================
//  Firmen- und Absenderdaten an EINER Stelle (Einstellung "firma", JSON)
//  Gepflegt in der App unter ⋮ → Einstellungen → „Firma und Absender“.
//  Früher lagen die Angaben an drei Stellen: sig_* (Briefe, Signatur-Platzhalter),
//  beleg_absender (Angebot/Rechnung) und die Signatur der Anfragen-Regeln.
//  Lesen: firma → sonst die alten Felder (nichts geht verloren).
//  Speichern: firma + Spiegelung in die alten Felder, damit alle bisherigen Stellen dasselbe zeigen.
//  Leere Felder für Name, Anschrift und Telefon füllt FIRMA_STANDARD (Impressum). Alles andere (IBAN, Steuernummer …)
//  steht nur in der Datenbank, nie im Repo.
// =====================================================================

export const FIRMA_FELDER = ["name", "firma", "strasse", "ort", "tel", "mail", "web", "steuernummer", "iban", "bic", "bank",
  "kontoinhaber", "bewertung_link"];
// Alte Schlüssel für Briefe und Signatur-Platzhalter {sig_name} …
const SIG = { name: "sig_name", firma: "sig_firma", strasse: "sig_strasse", ort: "sig_ort", tel: "sig_tel", mail: "sig_mail", web: "sig_web" };
const BELEG = ["name", "strasse", "ort", "tel", "steuernummer", "iban", "bic", "bank"];

// Gilt, solange ein Feld in der App leer ist. Nur Angaben, die ohnehin öffentlich im Impressum von bimundcad.de stehen.
export const FIRMA_STANDARD = { name: "Moritz Eisbach", strasse: "Hasenpfad 63", ort: "42929 Wermelskirchen", tel: "01525 2190276" };

const js = (t, d) => { try { const v = t ? JSON.parse(t) : d; return v && typeof v === "object" ? v : d; } catch (e) { return d; } };
const nichtLeer = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v != null && String(v).trim() !== ""));

export async function firmaLaden(env) {
  const r = (await env.DB.prepare(`SELECT schluessel, wert FROM einstellungen WHERE schluessel IN
      ('firma','beleg_absender','bewertung_link','sig_name','sig_firma','sig_strasse','sig_ort','sig_tel','sig_mail','sig_web')`).all()).results;
  const e = Object.fromEntries(r.map((x) => [x.schluessel, x.wert]));
  const ausSig = Object.fromEntries(Object.entries(SIG).map(([k, s]) => [k, e[s] || ""]));
  const f = { ...Object.fromEntries(FIRMA_FELDER.map((k) => [k, ""])), ...FIRMA_STANDARD, ...nichtLeer(ausSig), ...nichtLeer(js(e.beleg_absender, {})),
    ...(e.bewertung_link ? { bewertung_link: e.bewertung_link } : {}), ...nichtLeer(js(e.firma, {})) };
  for (const k of Object.keys(f)) if (!FIRMA_FELDER.includes(k)) delete f[k];
  return f;
}

// Dieselben Angaben unter den alten Schlüsseln (sig_name, sig_tel …) für Signaturen, Oberfläche und Handy-App
export async function sigWerte(env) {
  const f = await firmaLaden(env);
  return Object.fromEntries(Object.entries(SIG).map(([k, s]) => [s, f[k]]));
}

// Teilweise speichern: nur übergebene Felder ändern
export async function firmaSpeichern(env, neu) {
  const alt = await firmaLaden(env);
  const f = { ...alt };
  for (const k of FIRMA_FELDER) if (neu && k in neu) f[k] = String(neu[k] ?? "").trim().slice(0, 300);
  if (f.iban) f.iban = f.iban.replace(/\s+/g, "").toUpperCase().replace(/(.{4})(?=.)/g, "$1 ");
  if (f.bewertung_link && !/^https:\/\//i.test(f.bewertung_link)) throw Object.assign(new Error("Der Bewertungs-Link muss mit https:// beginnen."), { status: 400 });
  const set = (k, v) => env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES (?,?)").bind(k, String(v ?? ""));
  const beleg = js((await env.DB.prepare("SELECT wert FROM einstellungen WHERE schluessel='beleg_absender'").first() || {}).wert, {});
  for (const k of BELEG) beleg[k] = f[k];
  await env.DB.batch([
    set("firma", JSON.stringify(f)),
    set("beleg_absender", JSON.stringify(beleg)),
    set("bewertung_link", f.bewertung_link),
    ...Object.entries(SIG).map(([k, s]) => set(s, f[k])),
  ]);
  return f;
}

// IBAN-Prüfsumme (ISO 13616, mod 97) – für den Hinweis in den Einstellungen und den GiroCode
export function ibanGueltig(iban) {
  const s = String(iban || "").replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  const n = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const z of n) rest = (rest * 10 + Number(z)) % 97;
  return rest === 1;
}
