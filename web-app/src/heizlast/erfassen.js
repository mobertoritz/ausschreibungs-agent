// =====================================================================
//  Heizlast – Grundriss auslesen mit Claude (Bilderkennung)
//
//  Die KI rechnet NICHT. Sie liest nur ab, was im Plan steht: Räume,
//  Raumstempel (Name, Fläche, Höhe), Maßketten, Fenster- und Türmaße,
//  Außenwände und Nachbarräume. Was sie nicht sicher lesen kann, markiert
//  sie als unsicher; Mo prüft danach alles in der Web-App.
//
//  Schlüssel: Secret ANTHROPIC_API_KEY im Cloudflare-Worker „auftragsmanager“
//  (Settings → Variables and Secrets). Ohne Schlüssel meldet die App das
//  freundlich, alles andere (Eingabe von Hand, Rechnen, Bericht) geht trotzdem.
// =====================================================================

import Anthropic from "@anthropic-ai/sdk";

export const MODELL = "claude-opus-5-6";
// Preis in US-Dollar je Million Tokens (Eingabe, Ausgabe, aus dem Zwischenspeicher gelesen), Stand 12/2026. Hineinschreiben (5 Minuten) kostet das 1,25-Fache der Eingabe
const PREISE = { "claude-opus-5-6": [4, 20, 0.2], "claude-opus-5-5": [4, 20, 0.2] };
export function kostenDollar(modell, verbrauch) {
  const p = PREISE[modell];
  if (!p || !verbrauch) return null;
  return ((verbrauch.input_tokens || 0) * p[0] + (verbrauch.output_tokens || 0) * p[1]
    + (verbrauch.cache_creation_input_tokens || 0) * p[0] * 1.25 + (verbrauch.cache_read_input_tokens || 0) * p[2]) / 1e6;
}

const NUTZUNG_ENUM = ["wohnen", "schlafen", "kind", "kueche", "essen", "arbeiten", "flur", "bad", "dusche", "wc",
  "hauswirtschaft", "treppenhaus", "nebenraum", "sonstiges"];
const NACHBAR_ENUM = ["raum", "treppenhaus_unbeheizt", "unbeheizt", "nachbarwohnung", "nachbargebaeude"];
const RICHTUNG_ENUM = ["N", "NO", "O", "SO", "S", "SW", "W", "NW", "unbekannt"];

const zahlOderNull = { anyOf: [{ type: "number" }, { type: "null" }] };
const textOderNull = { anyOf: [{ type: "string" }, { type: "null" }] };
const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });

const OEFFNUNG = obj({
  breite: zahlOderNull, hoehe: zahlOderNull, anzahl: { type: "integer" },
  beschriftung: textOderNull,
  quelle: { type: "string", enum: ["bemassung", "geschaetzt"] },
  unsicher: textOderNull,
});

export const ERFASSUNG_SCHEMA = obj({
  massstab: textOderNull,
  nordpfeil_vorhanden: { type: "boolean" },
  plan_hinweise: { type: "string" },
  geschosse: {
    type: "array",
    items: obj({
      name: { type: "string" },
      lage: { type: "string", enum: ["keller", "erdgeschoss", "obergeschoss", "dachgeschoss", "unbekannt"] },
      raumhoehe: zahlOderNull,
      raeume: {
        type: "array",
        items: obj({
          nummer: textOderNull,
          name: { type: "string" },
          nutzung: { type: "string", enum: NUTZUNG_ENUM },
          beheizt: { type: "boolean" },
          flaeche_plan: zahlOderNull,
          laenge: zahlOderNull,
          breite: zahlOderNull,
          hoehe: zahlOderNull,
          rechteckig: { type: "boolean" },
          aussenwaende: {
            type: "array",
            items: obj({
              richtung: { type: "string", enum: RICHTUNG_ENUM },
              laenge: zahlOderNull,
              laenge_quelle: { type: "string", enum: ["bemassung", "geschaetzt"] },
              fenster: { type: "array", items: OEFFNUNG },
              tueren: { type: "array", items: OEFFNUNG },
            }),
          },
          nachbarn: {
            type: "array",
            items: obj({
              art: { type: "string", enum: NACHBAR_ENUM },
              raum_name: textOderNull,
              wandlaenge: zahlOderNull,
            }),
          },
          dachschraege: { type: "boolean" },
          unsicher: textOderNull,
        }),
      },
    }),
  },
  unklarheiten: { type: "array", items: { type: "string" } },
});

export const ANWEISUNG = `Du liest Grundrisse deutscher Wohngebäude für eine raumweise Heizlastberechnung aus.
Du rechnest nichts aus und erfindest keine Werte. Du überträgst, was im Plan steht.

So liest du deutsche Bauzeichnungen:
- Raumstempel: Raumname, oft Nummer, Fläche in m² (z. B. "Wohnen 24,35 m²"), manchmal Umfang U und lichte Höhe (LH, RH, h=2,50). Die gedruckte Fläche gehört nach flaeche_plan.
- Maßketten stehen in Metern mit Komma. Hochgestellte Ziffern sind Millimeter-Stellen: 3,76⁵ bedeutet 3,765 m. Maße unter 1 m stehen oft in cm (z. B. 24 oder 36⁵ = 36,5 cm Wanddicke).
- Fenster und Türen sind oft mit "Breite/Höhe" beschriftet, z. B. "1,01/1,385" oder "1,26 / 1,38 BRH 0,90". Die erste Zahl ist die Breite, die zweite die Höhe (Rohbaumaß). BRH ist die Brüstungshöhe, sie ist NICHT die Fensterhöhe.
- Länge und Breite eines Raums nimmst du aus den Innenmaßketten. Fehlen sie, lies sie aus Außenmaßketten minus Wanddicken ab und setze quelle/unsicher entsprechend. Nur wenn gar keine Maße lesbar sind, schätze über den Maßstab und schreibe "geschaetzt".
- Kontrolle: Gedruckte Fläche und Länge × Breite passen bei rechteckigen Räumen zusammen. Passen sie nicht, lies die Maße (vor allem hochgestellte Ziffern) noch einmal. Bleibt der Widerspruch, übernimm beide Werte wie gedruckt und beschreibe ihn im Feld unsicher.
- Ein Fenster ohne Beschriftung trotzdem aufnehmen: breite und hoehe null, unsicher "ohne Maß".
- Die Länge jeder Außenwand ist das Innenmaß im Raum (nicht die Außenmaßkette mit Wanddicken).
- Himmelsrichtung der Außenwände nur über einen Nordpfeil bestimmen. Ohne Nordpfeil: "unbekannt".
- Außenwand = Wand, die an Außenluft grenzt. Wand zu Treppenhaus, Garage, Nachbarhaus oder Nachbarwohnung ist KEINE Außenwand, sondern ein Nachbar.
- Für jeden Raum: Nachbarn mit Art und ungefährer gemeinsamer Wandlänge, besonders Bad/Dusche (wärmer) und unbeheizte Räume.
- Treppenhäuser, Abstellräume, Garagen, Heizungs- und Kellerräume: beheizt nur, wenn der Plan oder der Hinweis es sagt; sonst beheizt=false.

Regeln:
- Jede Zahl, die du nicht eindeutig lesen kannst: null, und im Feld unsicher kurz sagen, warum.
- Zahlen in Metern (Fläche in m²), Punkt als Dezimaltrennzeichen.
- Alle Räume aller Geschosse aufnehmen, auch unbeheizte.
- Unklarheiten (z. B. fehlender Schnitt, unlesbarer Bereich, fehlende Raumhöhe) in unklarheiten auflisten.`;

// Dateien: [{ name, typ (MIME), daten (Base64) }]
export function nachrichtBauen(dateien, vorgaben = {}) {
  const inhalt = [];
  for (const d of dateien) {
    if (d.typ === "application/pdf") inhalt.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: d.daten }, title: d.name });
    else if (/^image\/(png|jpeg|gif|webp)$/.test(d.typ)) inhalt.push({ type: "image", source: { type: "base64", media_type: d.typ, data: d.daten } });
    else throw new Error(`Dateityp ${d.typ} wird nicht unterstützt (PDF, PNG, JPG).`);
  }
  const zusatz = [
    vorgaben.baujahr ? `Baujahr: ${vorgaben.baujahr}` : "",
    vorgaben.hinweis ? `Hinweis vom Planer: ${vorgaben.hinweis}` : "",
  ].filter(Boolean).join("\n");
  inhalt.push({ type: "text", text: `Lies diese Grundrisse aus (${dateien.map((d) => d.name).join(", ")}).${zusatz ? "\n" + zusatz : ""}` });
  return [{ role: "user", content: inhalt }];
}

// Ruft Claude auf. `client` kann für Tests ersetzt werden.
export async function grundrissAuslesen(env, dateien, vorgaben = {}, client) {
  if (!client) {
    if (!env.ANTHROPIC_API_KEY) {
      const e = new Error("Noch kein Claude-Schlüssel hinterlegt. Bis dahin Räume von Hand anlegen oder das Beispiel laden.");
      e.code = "kein_schluessel";
      throw e;
    }
    client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  }
  const anfrage = {
    model: MODELL,
    max_tokens: 64000, // Denkschritte zählen mit; große Pläne brauchen Platz
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "high", format: { type: "json_schema", schema: ERFASSUNG_SCHEMA } },
    system: ANWEISUNG,
    messages: nachrichtBauen(dateien, vorgaben),
  };
  let antwort;
  try {
    antwort = await client.beta.messages.stream(anfrage).finalMessage();
    // Selten passt die Antwort nicht zum festen Format: genau einmal neu versuchen
    if (antwort.stop_reason === "schema_enforcement_failed") antwort = await client.beta.messages.stream(anfrage).finalMessage();
  } catch (e) { throw new Error(fehlerText(e), { cause: e }); }
  if (antwort.stop_reason === "schema_enforcement_failed") throw new Error("Claude hat zweimal keine brauchbare Liste geliefert. Bitte noch einmal versuchen oder die Geschosse einzeln hochladen.");
  if (antwort.stop_reason === "refusal") throw new Error("Claude hat die Auswertung abgelehnt. Bitte Räume von Hand erfassen.");
  if (antwort.stop_reason === "max_tokens") throw new Error("Die Antwort war zu lang (sehr großer Plan). Bitte Geschosse einzeln hochladen.");
  const text = antwort.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  let daten;
  try { daten = JSON.parse(text); } catch (e) { throw new Error("Antwort der KI war kein gültiges JSON."); }
  return { daten, modell: antwort.model, verbrauch: antwort.usage };
}

// Fehler der Claude-Schnittstelle in verständliche Worte fassen
export function fehlerText(e) {
  const text = String((e && e.message) || e);
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return "Der Claude-Schlüssel ist ungültig oder gesperrt. Bitte in Cloudflare neu hinterlegen.";
  if (e instanceof Anthropic.RateLimitError) return "Claude ist gerade ausgelastet (zu viele Anfragen). Bitte in ein paar Minuten noch einmal versuchen.";
  if (e instanceof Anthropic.BadRequestError && /credit|billing/i.test(text)) return "Das Guthaben bei Claude ist aufgebraucht. Bitte in der Claude-Konsole aufladen.";
  if (e instanceof Anthropic.BadRequestError && /image|pdf|document|too large|exceed/i.test(text)) return "Claude kann diese Datei nicht lesen (zu groß, geschützt oder beschädigt). Bitte als normales PDF oder als kleineres Bild hochladen.";
  if (e instanceof Anthropic.APIConnectionError) return "Keine Verbindung zu Claude. Bitte noch einmal versuchen.";
  if (e instanceof Anthropic.APIError && e.status >= 500) return "Claude ist gerade nicht erreichbar. Bitte in ein paar Minuten noch einmal versuchen.";
  return "Claude konnte den Plan nicht auslesen: " + text.slice(0, 300);
}

// ---------------------------------------------------------------------
//  Aus der KI-Erfassung einen Projektentwurf machen (fester Code)
// ---------------------------------------------------------------------
// Standard-Bauteilkatalog: Mo setzt die U-Werte je Projekt in den Gebäudedaten
export const KATALOG_STANDARD = {
  AW: { bezeichnung: "Außenwand", u: null },
  FE: { bezeichnung: "Fenster", u: null },
  TU: { bezeichnung: "Außentür", u: null },
  DE_OBEN: { bezeichnung: "Oberste Geschossdecke / Dach", u: null },
  FB_UNTEN: { bezeichnung: "Kellerdecke / Bodenplatte", u: null },
  IW: { bezeichnung: "Innenwand", u: null },
  IW_TH: { bezeichnung: "Wand zum Treppenhaus", u: null },
  IW_NB: { bezeichnung: "Wohnungstrennwand", u: null },
};

const ORDNUNG = { keller: 0, erdgeschoss: 1, obergeschoss: 2, dachgeschoss: 3, unbekannt: 1.5 };
// Reihenfolge der Geschosse. "1. OG" und "2. OG" haben dieselbe Lage, die Zahl im Namen entscheidet.
export function geschossRang(g) {
  const nr = Number((String(g.name || "").match(/(\d+)\s*\.?\s*(?:OG|Ober|Stock|Etage)/i) || [])[1] || 0);
  return (ORDNUNG[g.lage] ?? 1.5) + Math.min(nr, 90) / 100;
}
let zaehler = 0;
const neueId = (p) => `${p}${Date.now().toString(36)}${(zaehler++).toString(36)}`;

export function entwurfAusErfassung(ki, gebaeude = {}) {
  const geschosse = [...(ki.geschosse || [])];
  const beheizteGeschosse = geschosse.filter((g) => (g.raeume || []).some((r) => r.beheizt));
  const lagen = beheizteGeschosse.map(geschossRang);
  const unterstes = Math.min(...lagen), oberstes = Math.max(...lagen);
  const unten = gebaeude.unten || "unbeheizt";   // erdreich | unbeheizt | aussen
  const oben = gebaeude.oben || "unbeheizt";     // unbeheizt | aussen

  // Liegt direkt darunter/darüber ein Geschoss mit nennenswert unbeheizter Fläche (ohne Treppenhaus)?
  const teilsKalt = (rang, richtung) => {
    const alle = geschosse.map((g) => ({ g, rang: geschossRang(g) })).filter((x) => (richtung < 0 ? x.rang < rang : x.rang > rang));
    if (!alle.length) return false;
    const naechster = richtung < 0 ? Math.max(...alle.map((x) => x.rang)) : Math.min(...alle.map((x) => x.rang));
    const rs = alle.filter((x) => x.rang === naechster).flatMap((x) => x.g.raeume || []);
    const flaeche = (l) => l.reduce((s, r) => s + (r.flaeche_plan ?? (r.laenge && r.breite ? r.laenge * r.breite : 0)), 0);
    return flaeche(rs.filter((r) => !r.beheizt && r.nutzung !== "treppenhaus")) > 0.15 * flaeche(rs);
  };

  const raeume = [];
  const nachName = {};
  for (const g of geschosse) {
    for (const r of g.raeume || []) {
      const id = neueId("r");
      const hoehe = r.hoehe ?? g.raumhoehe ?? gebaeude.raumhoehe ?? null;
      const flaeche = r.flaeche_plan ?? (r.laenge && r.breite ? Math.round(r.laenge * r.breite * 100) / 100 : null);
      const raum = {
        id, name: r.nummer ? `${r.nummer} ${r.name}` : r.name, geschoss: g.name, nutzung: r.nutzung,
        beheizt: r.beheizt, flaeche, flaeche_plan: r.flaeche_plan, laenge: r.laenge, breite: r.breite,
        hoehe, unsicher: r.unsicher || (hoehe == null ? "Raumhöhe fehlt" : null) || (r.dachschraege ? "Dachschräge: Flächen prüfen" : null),
        bauteile: [],
        ...(r.cad_id ? { cad_id: r.cad_id } : {}), // nur aus dem CAD
        ...(r.temperatur != null ? { theta_int: r.temperatur } : {}),
      };
      const imKeller = g.lage === "keller";
      for (const w of r.aussenwaende || []) {
        const ri = w.richtung !== "unbekannt" ? w.richtung : "";
        raum.bauteile.push({
          id: neueId("b"), typ: imKeller ? "KW" : "AW", katalog: "AW", bezeichnung: `${imKeller ? "Kellerwand" : "Außenwand"} ${ri}`.trim(),
          gegen: imKeller ? "erdreich" : "aussen", orientierung: w.richtung, laenge: w.laenge,
          unsicher: imKeller ? "Kellerwand am Erdreich angenommen. Liegt sie frei (Hang), bitte „außen“ wählen" : w.laenge == null ? "Länge fehlt" : w.laenge_quelle === "geschaetzt" ? "Länge geschätzt" : null,
          oeffnungen: [
            ...(w.fenster || []).map((f) => oeffnung("FE", "FE", f)),
            ...(w.tueren || []).map((t) => oeffnung("TU", "TU", t)),
          ],
        });
      }
      const lage = geschossRang(g);
      if (r.beheizt && lage === unterstes && unten !== "beheizt") {
        const u = imKeller && unten === "unbeheizt" ? "erdreich" : unten; // unter einem beheizten Keller liegt Erdreich
        raum.bauteile.push({ id: neueId("b"), typ: "FB", katalog: "FB_UNTEN", bezeichnung: u === "erdreich" ? "Bodenplatte" : "Kellerdecke",
          gegen: u, b_u_art: u === "unbeheizt" ? "keller_ohne_fenster" : undefined, flaeche_wie_raum: true, oeffnungen: [] });
      } else if (r.beheizt && lage > unterstes && teilsKalt(lage, -1)) {
        raum.bauteile.push({ id: neueId("b"), typ: "FB", katalog: "FB_UNTEN", bezeichnung: "Decke zu unbeheiztem Raum darunter", gegen: "unbeheizt",
          b_u_art: "keller_ohne_fenster", flaeche_wie_raum: true, oeffnungen: [], unsicher: "Geschoss darunter ist nur teilweise beheizt. Liegt ein beheizter Raum darunter, dieses Bauteil löschen" });
      }
      if (r.beheizt && lage === oberstes && oben !== "beheizt") {
        raum.bauteile.push({ id: neueId("b"), typ: oben === "aussen" ? "DA" : "DE", katalog: "DE_OBEN",
          bezeichnung: oben === "aussen" ? "Dach" : "Oberste Geschossdecke", gegen: oben,
          b_u_art: oben === "unbeheizt" ? "dach_ungedaemmt" : undefined, flaeche_wie_raum: true, oeffnungen: [] });
      } else if (r.beheizt && lage < oberstes && teilsKalt(lage, 1)) {
        raum.bauteile.push({ id: neueId("b"), typ: "DE", katalog: "DE_OBEN", bezeichnung: "Decke zu unbeheiztem Raum darüber", gegen: "unbeheizt",
          b_u_art: "dach_ungedaemmt", flaeche_wie_raum: true, oeffnungen: [], unsicher: "Geschoss darüber ist nur teilweise beheizt. Liegt ein beheizter Raum darüber, dieses Bauteil löschen" });
      }
      raeume.push(raum);
      nachName[(g.name + "|" + r.name).toLowerCase()] = raum;
      nachName[r.name.toLowerCase()] = nachName[r.name.toLowerCase()] || raum;
      raum._nachbarn = (r.nachbarn || []).map((n) => ({ ...n, geschoss: g.name }));
    }
  }
  // Nachbarn: unbeheizte Räume, Treppenhaus, Nachbarwohnung und Räume mit anderer Nutzung (z. B. Bad)
  for (const raum of raeume) {
    for (const n of raum._nachbarn) {
      if (!raum.beheizt) continue;
      const laenge = n.wandlaenge;
      const basis = { id: neueId("b"), laenge, unsicher: laenge == null ? "Wandlänge fehlt" : null, oeffnungen: [] };
      if (n.art === "nachbarwohnung") raum.bauteile.push({ ...basis, typ: "IW", katalog: "IW_NB", bezeichnung: "Wand zur Nachbarwohnung", gegen: "nachbar_wohnung" });
      else if (n.art === "nachbargebaeude") raum.bauteile.push({ ...basis, typ: "IW", katalog: "IW_NB", bezeichnung: "Wand zum Nachbargebäude", gegen: "nachbar_gebaeude" });
      else if (n.art === "treppenhaus_unbeheizt") raum.bauteile.push({ ...basis, typ: "IW", katalog: "IW_TH", bezeichnung: "Wand zum Treppenhaus", gegen: "unbeheizt", b_u_art: "treppenhaus_unbeheizt" });
      else if (n.art === "unbeheizt") raum.bauteile.push({ ...basis, typ: "IW", katalog: "IW", bezeichnung: `Wand zu ${n.raum_name || "unbeheiztem Raum"}`, gegen: "unbeheizt", b_u_art: "raum_1_aussenwand" });
      else if (n.art === "raum" && n.raum_name) {
        const ziel = nachName[(n.geschoss + "|" + n.raum_name).toLowerCase()] || nachName[n.raum_name.toLowerCase()];
        if (!ziel) continue;
        if (!ziel.beheizt) raum.bauteile.push({ ...basis, typ: "IW", katalog: "IW", bezeichnung: `Wand zu ${ziel.name}`, gegen: "unbeheizt", b_u_art: "raum_1_aussenwand" });
        else if (ziel !== raum && ziel.nutzung !== raum.nutzung && (istWarm(ziel) || istWarm(raum) || istKalt(ziel) || istKalt(raum)))
          raum.bauteile.push({ ...basis, typ: "IW", katalog: "IW", bezeichnung: `Wand zu ${ziel.name}`, gegen: "beheizt", raum: ziel.id });
      }
    }
    delete raum._nachbarn;
  }
  // Eine Innenwand gehört zu beiden Räumen. Nennt die KI sie nur auf einer Seite, die andere Seite
  // ergänzen (sonst gibt das Bad Wärme ab, die nirgends ankommt). Verschiedene Längen markieren.
  for (const raum of raeume) {
    for (const b of raum.bauteile.filter((x) => x.gegen === "beheizt" && x.raum && !x._paar)) {
      const ziel = raeume.find((r) => r.id === b.raum);
      const gegen = ziel.bauteile.find((x) => x.gegen === "beheizt" && x.raum === raum.id && !x._paar);
      b._paar = true;
      if (!gegen) {
        ziel.bauteile.push({ ...b, id: neueId("b"), bezeichnung: `Wand zu ${raum.name}`, raum: raum.id, oeffnungen: [], _paar: true });
        continue;
      }
      gegen._paar = true;
      if (b.laenge == null && gegen.laenge != null) { b.laenge = gegen.laenge; b.unsicher = null; }
      else if (gegen.laenge == null && b.laenge != null) { gegen.laenge = b.laenge; gegen.unsicher = null; }
      else if (b.laenge != null && Math.abs(b.laenge - gegen.laenge) > 0.3) {
        const t = (x, y) => `Auf der anderen Seite mit ${String(y).replace(".", ",")} m gelesen, hier mit ${String(x).replace(".", ",")} m`;
        b.unsicher = t(b.laenge, gegen.laenge); gegen.unsicher = t(gegen.laenge, b.laenge);
      }
    }
  }
  for (const raum of raeume) for (const b of raum.bauteile) delete b._paar;
  return {
    raeume,
    hinweise_ki: [ki.plan_hinweise, ...(ki.unklarheiten || [])].filter(Boolean),
    massstab: ki.massstab, nordpfeil: ki.nordpfeil_vorhanden,
  };
}
const istWarm = (r) => r.nutzung === "bad" || r.nutzung === "dusche";
const istKalt = (r) => r.nutzung === "treppenhaus" || r.nutzung === "nebenraum";

function oeffnung(typ, katalog, f) {
  return {
    typ, katalog, bezeichnung: f.beschriftung ? `${typ === "FE" ? "Fenster" : "Tür"} ${f.beschriftung}` : typ === "FE" ? "Fenster" : "Tür",
    breite: f.breite, hoehe: f.hoehe, anzahl: f.anzahl || 1,
    unsicher: f.unsicher || (f.breite == null || f.hoehe == null ? "Maß fehlt" : f.quelle === "geschaetzt" ? "Maß geschätzt" : null),
  };
}
