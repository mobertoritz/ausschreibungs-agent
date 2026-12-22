// =====================================================================
//  SHK-Partner: Heizungs- und Sanitärbetriebe aus OpenStreetMap übernehmen
//  Route POST /shk/osm { lat, lon, km, max } → holt Betriebe im Umkreis vom deutschen Overpass-Server
//  (FOSSGIS e. V., overpass-api.de), nächste zuerst, und legt bis zu max neue an (Doppelte werden nur ergänzt).
//  Dazu Energieberater-Büros (Heizlast) und über buerosUebernehmen() Planungsbüros (BIM und CAD, POST /bueros/osm).
//  Nur öffentliche Firmendaten: Name, Geschäftsadresse, Telefon, Firmen-Mail, Website.
//  Daten © OpenStreetMap-Mitwirkende, Lizenz ODbL (Quelle steht an jedem Eintrag).
// =====================================================================
import { shkId } from "./shk.js";

export const OSM_SERVER = ["https://overpass-api.de/api/interpreter", "https://z.overpass-api.de/api/interpreter"];
export const OSM_HANDWERK = ["hvac", "plumber", "heating_engineer"];
const SCHWERPUNKT = { hvac: "Heizung, Lüftung, Klima", plumber: "Sanitär", heating_engineer: "Heizungsbau" };

export function osmAbfrage(lat, lon, km) {
  const r = Math.round(Math.min(300, Math.max(1, km)) * 1000);
  return `[out:json][timeout:120];(nwr["craft"~"^(${OSM_HANDWERK.join("|")})$"]["name"](around:${r},${+lat},${+lon});`
    + `nwr["office"]["name"~"Energieberat",i](around:${r},${+lat},${+lon}););out center tags;`;
}

// Planungsbüros: Ingenieur- und Architekturbüros im Umkreis
export function osmAbfrageBueros(lat, lon, km) {
  const r = Math.round(Math.min(300, Math.max(1, km)) * 1000);
  return `[out:json][timeout:120];nwr["office"~"^(engineer|architect)$"]["name"](around:${r},${+lat},${+lon});out center tags;`;
}

function entfernung(a, b) {
  const r = Math.PI / 180, dla = (b[0] - a[0]) * r, dlo = (b[1] - a[1]) * r;
  const h = Math.sin(dla / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dlo / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

const t = (tags, ...k) => { for (const x of k) if (tags[x]) return String(tags[x]).split(";")[0].trim(); return ""; };

// Ein OSM-Element → Eintrag für shk_betriebe (oder null, wenn weder Telefon noch Anschrift da sind)
export function osmZuBetrieb(el, heimat) {
  const g = el.tags || {};
  const name = t(g, "name");
  if (!name || g.disused === "yes" || g["disused:craft"]) return null;
  const strasse = [t(g, "addr:street"), t(g, "addr:housenumber")].filter(Boolean).join(" ");
  const plz = t(g, "addr:postcode"), stadt = t(g, "addr:city");
  const ort = [/^\d{5}$/.test(plz) ? plz : "", stadt].filter(Boolean).join(" ");
  const telefon = t(g, "phone", "contact:phone", "contact:mobile", "mobile");
  if (!telefon && !(strasse && ort)) return null;
  let mail = t(g, "email", "contact:email");
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(mail)) mail = "";
  const web = t(g, "website", "contact:website", "url").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const lat = el.lat ?? (el.center && el.center.lat), lon = el.lon ?? (el.center && el.center.lon);
  const km = heimat && lat != null ? Math.round(entfernung(heimat, [lat, lon]) * 10) / 10 : null;
  const energie = !g.craft && /energieberat/i.test(name);
  const arten = String(g.craft || "").split(";").map((x) => SCHWERPUNKT[x.trim()]).filter(Boolean);
  return {
    name, art: energie ? "Energieberater" : "SHK-Betrieb", strasse, ort, telefon, mail, web,
    schwerpunkt: energie ? "Energieberatung" : arten.join(", "), quelle: "OpenStreetMap",
    quelle_url: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    notiz: "Aus OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL). Daten vor dem Brief kurz im Impressum prüfen. E-Mail erst nutzen, wenn der Betrieb zugestimmt hat.",
    km,
  };
}

// Overpass-Antwort → sortierte, doppelfreie Liste (nächste zuerst)
export function osmAuswerten(json, heimat) {
  const gesehen = new Set(), liste = [];
  for (const el of (json && json.elements) || []) {
    const b = osmZuBetrieb(el, heimat);
    if (!b) continue;
    const id = shkId(b.name);
    if (!id || gesehen.has(id)) continue;
    gesehen.add(id); liste.push(b);
  }
  return liste.sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9) || a.name.localeCompare(b.name));
}

export async function osmHolen(lat, lon, km, abruf = fetch, abfrage = osmAbfrage) {
  let fehler = "";
  for (const url of OSM_SERVER) {
    try {
      const r = await abruf(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "Auftragsmanager (Firmenliste)" },
        body: "data=" + encodeURIComponent(abfrage(lat, lon, km)),
      });
      if (r.ok) return await r.json();
      fehler = "Overpass antwortet " + r.status;
    } catch (e) { fehler = e.message; }
  }
  throw new Error("OpenStreetMap gerade nicht erreichbar (" + fehler + "). Bitte in ein paar Minuten noch einmal.");
}

// Neue Betriebe übernehmen: bereits vorhandene (auch gelöschte aus der Startliste nicht) zählen nicht gegen max
export async function osmUebernehmen(env, body, shkListe, abruf = fetch) {
  const lat = Number(body.lat) || 51.139, lon = Number(body.lon) || 7.217;
  const km = Math.min(300, Math.max(5, Number(body.km) || 80));
  const max = Math.min(1500, Math.max(1, parseInt(body.max, 10) || 1000));
  const alle = osmAuswerten(await osmHolen(lat, lon, km, abruf), [lat, lon]);
  const vorhanden = new Set((await env.DB.prepare("SELECT id FROM shk_betriebe").all()).results.map((r) => r.id));
  const neu = alle.filter((b) => !vorhanden.has(shkId(b.name))).slice(0, max);
  const r = neu.length ? await shkListe(env, neu.map(({ km: _, ...b }) => b)) : { neu: 0 };
  return {
    ok: true, gefunden: alle.length, neu: r.neu || 0, schon_da: alle.length - alle.filter((b) => !vorhanden.has(shkId(b.name))).length,
    mit_telefon: neu.filter((b) => b.telefon).length, bis_km: neu.length ? Math.round(neu[neu.length - 1].km || 0) : 0,
  };
}

// --- Planungsbüros (BIM und CAD) ---
const BUERO_TGA = /tga|haustechnik|gebäudetechnik|versorgungstechnik|technische gebäude|gebäudeausrüstung|energietechnik|klimatechnik/i;
// Fachrichtungen ohne Bedarf an BIM-Datenarbeit, TGA oder Entwässerung
const BUERO_RAUS = /vermess|geolog|geotechn|baugrund|statik|tragwerk|prüfstatik|sachverständig|gutachter|landschaft|garten|software|\bit\b|maschinenbau|elektro|fahrzeug|kfz|umwelt|akustik|brandschutz/i;

// Ein OSM-Element → Eintrag für bueros (oder null)
export function osmZuBuero(el, heimat) {
  const g = el.tags || {};
  if (!/^(engineer|architect)$/.test(g.office || "") || g["disused:office"]) return null;
  const b = osmZuBetrieb(el, heimat);
  const fach = [g.name, g.engineering, g["engineer:type"], g.description].filter(Boolean).join(" ");
  if (!b || (BUERO_RAUS.test(fach) && !BUERO_TGA.test(fach))) return null;
  const tga = BUERO_TGA.test(fach);
  const { art, schwerpunkt, ...rest } = b;
  return { ...rest, tga, bereich: "bim", leistung: tga ? "TGA-Planung" : g.office === "architect" ? "Architektur" : "Ingenieurbüro" };
}

// TGA-Büros zuerst (brauchen am ehesten Zuarbeit), dann nach Entfernung. idVon = bueroId aus index.js
export async function buerosUebernehmen(env, body, bueroListe, idVon, abruf = fetch) {
  const lat = Number(body.lat) || 51.139, lon = Number(body.lon) || 7.217;
  const km = Math.min(300, Math.max(5, Number(body.km) || 50));
  const max = Math.min(1000, Math.max(1, parseInt(body.max, 10) || 200));
  const daten = await osmHolen(lat, lon, km, abruf, osmAbfrageBueros);
  const alle = new Map();
  for (const el of (daten && daten.elements) || []) {
    const b = osmZuBuero(el, [lat, lon]);
    const id = b && idVon(b.name);
    if (id && !alle.has(id)) alle.set(id, b);
  }
  const vorhanden = new Set((await env.DB.prepare("SELECT id FROM bueros").all()).results.map((r) => r.id));
  const frei = [...alle].filter(([id]) => !vorhanden.has(id)).map(([, b]) => b)
    .sort((a, b) => b.tga - a.tga || (a.km ?? 1e9) - (b.km ?? 1e9));
  const neu = frei.slice(0, max);
  if (neu.length) await bueroListe(env, neu.map(({ km: _, tga: __, ...b }) => b));
  return {
    ok: true, gefunden: alle.size, neu: neu.length, schon_da: alle.size - frei.length, tga: neu.filter((b) => b.tga).length,
    mit_telefon: neu.filter((b) => b.telefon).length, bis_km: Math.round(Math.max(0, ...neu.map((b) => b.km || 0))),
  };
}
