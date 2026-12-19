// =====================================================================
//  Kontakt-Mails der Agent-Treffer nicht öffentlich ins Repo schreiben.
//  Das Repo ist öffentlich. Der Agent (scripts/run.mjs) nimmt die Mail-Adressen aus jedem Treffer heraus
//  und legt sie nur verschlüsselt ab (Feld "geheim", AES-GCM). Die App entschlüsselt sie beim Übernehmen.
//  Schlüssel: Geheimnis TREFFER_SCHLUESSEL, gleich bei GitHub (Actions-Secrets) und im Cloudflare-Worker.
//  Ohne Schlüssel schreibt der Agent die Adressen gar nicht mehr ins Repo (dann fehlen sie bei neuen Treffern).
//  Läuft in Node 22 (Agent) und im Cloudflare-Worker (App), beide haben crypto.subtle.
// =====================================================================
export const MAIL_FELDER = ["mailAuftraggeber", "mailGewinner"];

const text = new TextEncoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function schluessel(geheimnis) {
  const roh = await crypto.subtle.digest("SHA-256", text.encode("treffer|" + String(geheimnis).trim()));
  return crypto.subtle.importKey("raw", roh, "AES-GCM", false, ["encrypt", "decrypt"]);
}

// Personenbezogene Felder herausnehmen. Gibt den bereinigten Treffer zurück (Original bleibt unverändert).
export async function trefferVerbergen(t, geheimnis) {
  const g = {};
  for (const f of MAIL_FELDER) if (t[f]) g[f] = t[f];
  if (t.entwurf && t.entwurf.an) g.entwurfAn = t.entwurf.an;
  const aus = { ...t };
  for (const f of MAIL_FELDER) delete aus[f];
  delete aus.geheim;
  if (aus.entwurf) aus.entwurf = { ...aus.entwurf, an: "" };
  // schon verschlüsselt und nichts Neues: alten Wert behalten
  if (!Object.keys(g).length) { if (t.geheim && geheimnis) aus.geheim = t.geheim; return aus; }
  if (!geheimnis) return aus;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const roh = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await schluessel(geheimnis), text.encode(JSON.stringify(g))));
  aus.geheim = b64(iv) + "." + b64(roh);
  return aus;
}

// Gegenstück in der App: Felder wieder einsetzen. Falscher oder fehlender Schlüssel = Treffer ohne Mails.
export async function trefferAufdecken(t, geheimnis) {
  if (!t.geheim || !geheimnis) return t;
  const aus = { ...t };
  delete aus.geheim;
  try {
    const [iv, roh] = String(t.geheim).split(".");
    const klar = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await schluessel(geheimnis), unb64(roh));
    const g = JSON.parse(new TextDecoder().decode(klar));
    for (const f of MAIL_FELDER) if (g[f]) aus[f] = g[f];
    if (g.entwurfAn && aus.entwurf) aus.entwurf = { ...aus.entwurf, an: g.entwurfAn };
  } catch (e) { /* falscher Schlüssel: ohne Mails weiter */ }
  return aus;
}

// Beim Übernehmen: fehlt eine Mail im neuen Treffer, die alte aus der App-Datenbank behalten
export function mailsBehalten(neu, alt) {
  if (!alt) return neu;
  const aus = { ...neu };
  for (const f of MAIL_FELDER) if (!aus[f] && alt[f]) aus[f] = alt[f];
  if (aus.entwurf && !aus.entwurf.an && alt.entwurf && alt.entwurf.an) aus.entwurf = { ...aus.entwurf, an: alt.entwurf.an };
  return aus;
}
