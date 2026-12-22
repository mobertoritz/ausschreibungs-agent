// =====================================================================
//  Heizlast-Anfrage an einen neuen Kunden: Grundinfos per Mail abfragen
//
//  Ablauf:
//  1. Mo legt im Reiter „Kontakte“ einen Kunden mit E-Mail an (gibt es schon, kontakte.js).
//  2. Knopf „Heizlast-Anfrage: Grundinfos abfragen“ → hier entsteht ein Heizlast-Projekt
//     (Kunde + kunde_mail) und ein fertiger Mail-Entwurf im Reiter „Anfragen“ (quelle 'agent').
//     Mo prüft ihn dort und sendet selbst („Freigeben und senden“ oder „Im Mailprogramm öffnen“).
//  3. Die Antwort des Kunden landet wie jede Mail im Postfach-Abruf (src/anfragen.js). Der
//     Heizlast-Agent ordnet sie über den Mailverlauf oder die Absenderadresse dem Projekt zu
//     (src/agent.js, mailZuordnen). Zur Sicherheit zählt hier auch jede Mail mit derselben
//     Absenderadresse seit der Abfrage.
//  4. grundinfosPruefen liest (fester Code, ohne KI) aus allen Antworten und Dateien, was da ist
//     und was fehlt. Für Fehlendes gibt es einen zweiten Entwurf „Fehlendes nachfragen“.
//  Gesendet wird NIE automatisch.
// =====================================================================
import { regelnLaden, signaturText, jetzt, zeitDE, postfachEingerichtet, angabenErgaenzen } from "./anfragen.js";
import { uploadAbsatz } from "./kundenlink.js";
import { KATALOG_STANDARD } from "./heizlast/erfassen.js";
import { NutzerFehler } from "./fehler.js";

// Die Fragen. Reihenfolge = Nummer in der Mail (der Kunde kann einfach „3. 1965“ antworten).
// pflicht: ohne diese Angabe kann nicht sinnvoll gerechnet werden. wort: woran die Antwort im Text erkannt wird.
export const GRUNDINFOS = [
  { id: "adresse", name: "Adresse des Hauses", pflicht: true,
    frage: "Adresse des Hauses (Straße, Postleitzahl, Ort)" },
  { id: "gebaeude", name: "Art des Hauses", pflicht: true,
    frage: "Art des Hauses: Einfamilienhaus, Doppelhaushälfte, Reihenhaus oder Mehrfamilienhaus (wie viele Wohnungen?)",
    wort: /einfamilienhaus|zweifamilienhaus|mehrfamilienhaus|doppelhaus|reihen(?:end|mittel|eck)?haus|bungalow|\b(?:efh|zfh|mfh|dhh|rmh|reh)\b|wohnungen|stadtvilla|fachwerkhaus/i },
  { id: "baujahr", name: "Baujahr", pflicht: true, frage: "Baujahr des Hauses" },
  { id: "flaeche", name: "Wohnfläche", pflicht: true, frage: "Beheizte Wohnfläche in m² (ungefähr reicht)" },
  { id: "geschosse", name: "Geschosse und Raumhöhe", pflicht: true,
    frage: "Welche Geschosse gibt es (Keller, Erdgeschoss, Obergeschoss, Dachgeschoss) und welche davon sind beheizt? Wie hoch sind die Räume ungefähr?",
    wort: /keller(?!decke)|erdgeschoss|obergeschoss|dachgeschoss|\b(?:eg|og|dg|ug|kg)\b|geschoss|etage|stockwerk|raumh(?:ö|oe)he|deckenh(?:ö|oe)he|\b2[,.]\d{1,2}\s?m\b/i },
  { id: "plaene", name: "Grundrisse", pflicht: true, anhang: true,
    frage: "Grundrisse aller Geschosse mit Maßen (PDF, Scan oder Handyfoto genügt)",
    wort: /grundriss|grundriß|bauplan|baupläne|bauplaene|zeichnung/i },
  { id: "fenster", name: "Fenster", pflicht: true,
    frage: "Fenster: wann eingebaut oder getauscht, Zweifach- oder Dreifachverglasung, Rahmen aus Holz, Kunststoff oder Alu",
    wort: /fenster|verglas|isolierglas/i },
  { id: "waende", name: "Außenwände", pflicht: true,
    frage: "Außenwände: Material (z. B. Ziegel, Kalksandstein, Bims, Beton) und ob bzw. wie dick sie gedämmt sind",
    wort: /au(?:ß|ss)enw(?:a|ä)nd|\bw(?:a|ä)nde?\b|mauerwerk|ziegel|kalksand|bims|klinker|wdvs|porenbeton|ytong|fassade(?:ndämmung)?\s+(?:ist\s+)?gedämmt|hohlschicht/i },
  { id: "dach", name: "Dach oder oberste Decke", pflicht: true,
    frage: "Dach oder oberste Geschossdecke: gedämmt? Wenn ja, ungefähr wann und wie dick?",
    wort: /\bdach(?!geschoss)|dachdämm|oberste\s+(?:geschoss)?decke|geschossdecke|spitzboden|dachboden|speicher/i },
  { id: "keller", name: "Keller oder Bodenplatte", pflicht: true,
    frage: "Kellerdecke oder Bodenplatte: gedämmt? Ist der Keller beheizt oder gibt es keinen Keller?",
    wort: /kellerdecke|bodenplatte|keller\b.{0,40}(?:gedämmt|gedaemmt|dämmung|daemmung)|nicht\s+unterkellert|ohne\s+keller|kein(?:en)?\s+keller/i },
  { id: "heizung", name: "Heizung heute und geplant", pflicht: true,
    frage: "Heizung: Was ist heute eingebaut (z. B. Gaskessel, Baujahr) und was ist geplant (z. B. Wärmepumpe)?",
    wort: /(?<!fu(?:ß|ss)boden|flächen|wand)heizung|kessel|therme|\bgas|(?:^|[\s,(/])(?:öl|oel)|w(?:ä|ae)rmepumpe|fernw(?:ä|ae)rme|pellet|nachtspeicher|brennwert|\bwp\b/i },
  { id: "heizflaechen", name: "Heizkörper oder Fußbodenheizung", pflicht: true,
    frage: "Heizkörper oder Fußbodenheizung? Wenn gemischt: in welchen Räumen was?",
    wort: /heizk(?:ö|oe)rper|fu(?:ß|ss)bodenheizung|fl(?:ä|ae)chenheizung|radiator|\bfbh\b|wandheizung/i },
  { id: "energieausweis", name: "Energieausweis oder Sanierungen", pflicht: false,
    frage: "Falls vorhanden: Energieausweis oder Rechnungen bzw. Unterlagen zu Sanierungen",
    wort: /energieausweis|energiepass|saniert|sanierung|u-wert|geg-nachweis|wärmeschutznachweis|waermeschutznachweis/i },
  { id: "fotos", name: "Fotos der Hausseiten", pflicht: false, anhang: true,
    frage: "Wenn möglich: ein Foto von jeder Hausseite",
    wort: /fotos?\b|bilder\b/i },
];

// Antworten wie „weiß ich nicht“, „unbekannt“, „habe ich nicht“: Punkt ist erledigt, Mo rechnet mit Annahmen
const UNBEKANNT = /wei(?:ß|ss)\s+(?:ich|wir)\s+(?:leider\s+)?nicht|unbekannt|keine\s+ahnung|nicht\s+bekannt|habe?\s+(?:ich\s+|wir\s+)?(?:leider\s+)?(?:keine|nicht)|haben\s+wir\s+(?:leider\s+)?(?:keine|nicht)|liegt\s+(?:mir\s+|uns\s+)?nicht\s+vor|nicht\s+vorhanden|^\s*[-?–]+\s*$/i;
// Ein Wort wie „nicht gedämmt“ ist eine echte Antwort, keine Unkenntnis
const KEINE_UNKENNTNIS = /nicht\s+gedämmt|nicht\s+gedaemmt|ungedämmt|keine\s+dämmung|keine\s+daemmung|nicht\s+beheizt|nicht\s+unterkellert|kein(?:en)?\s+keller|keine\s+fußbodenheizung|nicht\s+saniert/i;

const PLAN_DATEI = /grundriss|grundriß|geschoss|\b(eg|og|dg|kg|ug)\b|erdgeschoss|obergeschoss|keller|dachgeschoss|zeichnung|bauplan|\bplan|plaene|pläne|schnitt|\.(dwg|dxf|ifc)$/i;
const DOK_DATEI = /\.(pdf|jpe?g|png|heic|webp|dwg|dxf|tiff?)$/i;
const BILD_DATEI = /\.(jpe?g|png|heic|webp)$/i;
const FOTO_NAME = /foto|ansicht|fassade|seite|haus|img[_-]?\d|dsc|pxl|whatsapp/i;

const kurz = (t, n = 140) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };

// Kundenmail in Zeilen zerlegen: eigene Zeilen des Kunden und Antworten unter zitierten Fragen („> 3. Baujahr …“)
export function antwortZeilen(text) {
  let t = String(text || "").replace(/\r\n/g, "\n");
  // Outlook hängt die alte Mail ohne „>“ an: ab dort abschneiden
  t = t.split(/\n\s*(?:-{2,}\s*(?:Original|Ursprüngliche)[^\n]*|Von:\s[^\n]+\n(?:Gesendet|Datum):)/)[0];
  const eigene = [];
  const nummern = {};
  let frage = 0;
  for (const roh of t.split("\n")) {
    const z = roh.trim();
    if (!z) continue;
    if (/^>/.test(z)) {
      const q = z.replace(/^(?:>\s*)+/, "").match(/^(\d{1,2})\s*[.)]\s+\S/);
      if (q) frage = +q[1];
      continue;
    }
    if (/^(?:Am|On)\s.{5,120}(?:schrieb|wrote).{0,80}:$/.test(z)) { frage = 0; continue; }
    if (/^(?:viele|beste|freundliche|liebe|herzliche)?\s*gr(?:ü|ue)(?:ß|ss)e\b|^(?:viele\s+)?gru(?:ß|ss)\b|^mit freundlichen/i.test(z)) { frage = -1; continue; } // Gruß: ab hier Signatur
    if (frage === -1) continue;
    eigene.push(z);
    // „3. 1965“, „3) 1965“, „Zu 3: 1965“, „Nr. 3: 1965“
    const n = z.match(/^(?:zu\s+|nr\.?\s*|punkt\s+|frage\s+)?(\d{1,2})\s*[.):]\s*(.+)$/i);
    if (n && +n[1] >= 1 && +n[1] <= GRUNDINFOS.length) { (nummern[+n[1]] = nummern[+n[1]] || []).push(n[2].trim()); continue; }
    if (frage > 0) (nummern[frage] = nummern[frage] || []).push(z);
  }
  return { eigene, nummern };
}

// Was ist da, was fehlt? mails: [{ text, eingang }], dateien: Dateinamen (Mail-Anhänge, Uploads über den Kunden-Link)
export function grundinfosPruefen(mails = [], dateien = []) {
  const zeilen = [], nummern = {};
  for (const m of mails) {
    const a = antwortZeilen(m.text);
    zeilen.push(...a.eigene);
    for (const [k, l] of Object.entries(a.nummern)) (nummern[k] = nummern[k] || []).push(...l);
  }
  const text = zeilen.join("\n");
  const namen = [...new Set((dateien || []).map((d) => String((d && d.name) || d || "")).filter(Boolean))];
  const lesbar = (n) => n.replace(/[_.-]/g, " ").replace(/ (dwg|dxf|ifc|pdf|jpe?g|png)$/i, ".$1");
  const angaben = angabenErgaenzen({}, text);
  const punkte = GRUNDINFOS.map((g, i) => {
    const p = { id: g.id, name: g.name, pflicht: g.pflicht, status: "fehlt", wert: "" };
    const antwort = (nummern[i + 1] || []).join(" ").trim();
    const zeile = g.wort ? zeilen.find((z) => g.wort.test(z)) : "";
    const setze = (status, wert) => { p.status = status; p.wert = kurz(wert); };
    // 1. Direkte Antwort auf die Nummer
    if (antwort) {
      if (UNBEKANNT.test(antwort) && !KEINE_UNKENNTNIS.test(antwort)) setze("unbekannt", antwort);
      else setze("da", antwort);
    }
    // 2. Dateien
    if (g.id === "plaene" && p.status !== "da") {
      const plan = namen.filter((n) => PLAN_DATEI.test(lesbar(n)));
      const dok = namen.filter((n) => DOK_DATEI.test(n) && !(BILD_DATEI.test(n) && FOTO_NAME.test(n) && !PLAN_DATEI.test(lesbar(n))));
      if (plan.length) setze("da", plan.join(", "));
      else if (dok.length) setze("unklar", dok.join(", ") + " (bitte ansehen, ob es Grundrisse sind)");
    }
    if (g.id === "fotos" && p.status !== "da") {
      const fotos = namen.filter((n) => BILD_DATEI.test(n) && !PLAN_DATEI.test(lesbar(n)));
      if (fotos.length) setze("da", `${fotos.length} Foto${fotos.length > 1 ? "s" : ""}`);
    }
    if (g.id === "energieausweis" && p.status !== "da") {
      const d = namen.filter((n) => /energieausweis|energiepass|sanier|rechnung|geg|wärmeschutz|waermeschutz/i.test(n));
      if (d.length) setze("da", d.join(", "));
    }
    if (p.status !== "fehlt") return p;
    // 3. Aus dem freien Text
    if (g.id === "baujahr" && angaben.baujahr) return setze("da", String(angaben.baujahr)), p;
    if (g.id === "flaeche" && angaben.flaeche_m2) return setze("da", String(angaben.flaeche_m2).replace(".", ",") + " m²"), p;
    if (g.id === "adresse") {
      const z = zeilen.find((x) => /\b\d{5}\s+[A-ZÄÖÜ][a-zäöüß]/.test(x) && !/tel|fon|mobil|fax/i.test(x));
      if (z) return setze("da", z), p;
      if (angaben.plz) return setze("da", "PLZ " + angaben.plz), p;
    }
    if (zeile) {
      if (UNBEKANNT.test(zeile) && !KEINE_UNKENNTNIS.test(zeile)) setze(g.anhang ? "fehlt" : "unbekannt", zeile);
      else if (g.anhang) setze("unklar", zeile + " (im Text erwähnt, Datei fehlt)");
      else setze("da", zeile);
    }
    return p;
  });
  const pflicht = punkte.filter((p) => p.pflicht);
  const offen = pflicht.filter((p) => p.status === "fehlt" || p.status === "unklar");
  return {
    punkte,
    da: punkte.filter((p) => p.status === "da").length,
    pflicht_gesamt: pflicht.length,
    pflicht_da: pflicht.filter((p) => p.status === "da" || p.status === "unbekannt").length,
    fehlt: offen.map((p) => p.name),
    unbekannt: punkte.filter((p) => p.status === "unbekannt").map((p) => p.name),
    vollstaendig: offen.length === 0,
  };
}

// ---------------------------------------------------------------------
//  Mail-Texte
// ---------------------------------------------------------------------
const istPerson = (n) => n && !/@/.test(n) && !/gmbh|\bag\b|\bkg\b|büro|buero|ingenieur|planung|architekt|\bgbr\b|\bug\b|haustechnik|sanitär|heizungsbau/i.test(n);

export function anrede(name) {
  return `Guten Tag${istPerson(name) ? " " + String(name).trim() : ""},`;
}

// Erste Mail: alle Fragen, nummeriert. upload = Absatz mit dem persönlichen Upload-Link (oder leer).
export function abfrageText({ name = "", signatur = "", upload = "" }) {
  const fragen = GRUNDINFOS.map((g, i) => `${i + 1}. ${g.frage}`).join("\n");
  return `${anrede(name)}

vielen Dank für Ihr Interesse an einer Heizlastberechnung. Damit ich Ihnen ein verbindliches Angebot machen und die Berechnung zügig erstellen kann, brauche ich ein paar Angaben zu Ihrem Haus:

${fragen}

Am einfachsten antworten Sie direkt auf diese Mail und schreiben die Antworten unter die Fragen, gern auch nur mit der Nummer (z. B. „3. 1965“). Pläne und Fotos können Sie einfach anhängen.${upload ? "\n\n" + upload : ""}

Wenn Sie etwas nicht wissen, schreiben Sie einfach „weiß ich nicht“. Dann treffe ich begründete Annahmen.

${signatur}`.replace(/\n{3,}/g, "\n\n").trim();
}

// Zweite Mail: nur das, was noch fehlt (Nummern wie in der ersten Mail, damit der Kunde sich zurechtfindet)
export function nachfrageText({ name = "", signatur = "", upload = "", stand }) {
  const offen = GRUNDINFOS.map((g, i) => ({ g, i, p: stand.punkte.find((x) => x.id === g.id) }))
    .filter(({ g, p }) => g.pflicht && p && (p.status === "fehlt" || p.status === "unklar"));
  const zeilen = offen.map(({ g, i, p }) => `${i + 1}. ${g.frage}${p.status === "unklar" && g.id === "plaene" ? " (in Ihrer Mail habe ich keine Grundrisse gefunden)" : ""}`).join("\n");
  return `${anrede(name)}

vielen Dank für Ihre Angaben. Damit ich mit der Berechnung starten kann, fehlt mir noch:

${zeilen}

Was Sie nicht wissen, ist kein Problem: Schreiben Sie kurz „weiß ich nicht“, dann treffe ich begründete Annahmen.${upload ? "\n\n" + upload : ""}

${signatur}`.replace(/\n{3,}/g, "\n\n").trim();
}

// ---------------------------------------------------------------------
//  Datenbank
// ---------------------------------------------------------------------
const js = (t, d) => { try { const v = t ? JSON.parse(t) : d; return v == null ? d : v; } catch (e) { return d; } };
const MAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const neueId = () => "h" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

async function entwurfAnlegen(env, { pid, an, name, betreff, text, unterlagen, antwortAuf = "", bezug = "", zusammenfassung }) {
  const id = "g:" + crypto.randomUUID();
  const z = jetzt();
  const pruefung = { art: "anfrage", passt: "ja", grund: "Von dir angelegt", zusammenfassung, grundinfos: true,
    angaben: {}, unterlagen, fehlt: unterlagen.filter((u) => u.status !== "vorhanden").map((u) => u.name), zeit: z };
  await env.DB.prepare(`INSERT INTO anfragen (id, quelle, eingang, von_mail, von_name, betreff, text, anhaenge, status, pruefung,
      entwurf_betreff, entwurf_text, verlauf, angelegt, geaendert, postfach, projekt_id, message_id, bezug)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, "agent", z, an, name, betreff, "", "[]", "Entwurf bereit", JSON.stringify(pruefung), betreff, text,
      JSON.stringify([[zeitDE(), zusammenfassung + " – Entwurf wartet auf deine Prüfung"]]), z, z, "heizlast", pid, antwortAuf, bezug).run();
  return id;
}

async function projektLaden(env, pid) {
  const p = await env.DB.prepare("SELECT * FROM heizlast_projekte WHERE id=?").bind(pid).first();
  if (!p) throw new NutzerFehler("Heizlast-Projekt nicht gefunden.", 404);
  p.daten = js(p.daten, {});
  return p;
}

// Schritt 2: Projekt + Mail-Entwurf. Gibt es zum Kunden schon eine offene Abfrage, wird kein zweites Projekt angelegt.
export async function abfrageAnlegen(env, body = {}) {
  const mail = String(body.mail || "").trim().toLowerCase();
  if (!MAIL.test(mail)) throw new NutzerFehler("Bitte zuerst eine gültige E-Mail-Adresse beim Kontakt eintragen.");
  const name = String(body.name || "").trim().slice(0, 120);
  const ort = String(body.ort || "").trim().slice(0, 120);
  const strasse = String(body.strasse || "").trim().slice(0, 120);
  const offen = (await env.DB.prepare(`SELECT id, daten FROM heizlast_projekte WHERE kunde_mail=? AND status NOT IN ('Abgeschlossen','Archiv','Geliefert') ORDER BY geaendert DESC`)
    .bind(mail).all()).results.find((p) => js(p.daten, {}).agent?.grundinfos);
  if (offen && !body.trotzdem) {
    const e = await env.DB.prepare("SELECT id, status FROM anfragen WHERE projekt_id=? AND quelle='agent' ORDER BY eingang DESC LIMIT 1").bind(offen.id).first();
    return { ok: true, schon: true, projekt_id: offen.id, anfrage_id: e ? e.id : "", status: e ? e.status : "" };
  }
  const pid = neueId();
  const fehlt = GRUNDINFOS.filter((g) => g.pflicht).map((g) => g.name);
  const daten = {
    gebaeude: { katalog: structuredClone(KATALOG_STANDARD), n50_art: "bestand", unten: "unbeheizt", oben: "unbeheizt" },
    raeume: [],
    agent: { phase: "unterlagen_fehlen", fehlt, log: [[zeitDE(), "Neuer Kunde: Grundinfos per Mail angefragt (Entwurf)"]], angaben: {},
      zusammenfassung: "Heizlast-Anfrage, Grundinfos beim Kunden angefragt", grundinfos: { angelegt: jetzt() } },
  };
  const adresse = [strasse, ort].filter(Boolean).join(", ");
  await env.DB.prepare(`INSERT INTO heizlast_projekte (id, name, kunde, adresse, anfrage_id, status, daten, angelegt, geaendert, kunde_mail)
      VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .bind(pid, `${name || mail}${ort ? " – " + ort : ""}`.slice(0, 120), name || mail, adresse, "", "Unterlagen", JSON.stringify(daten), jetzt(), jetzt(), mail).run();
  const signatur = await signaturText(env, await regelnLaden(env, "heizlast"));
  const upload = await uploadAbsatz(env, pid).catch(() => "");
  const id = await entwurfAnlegen(env, {
    pid, an: mail, name, betreff: "Ihre Heizlastberechnung: ein paar Angaben zu Ihrem Haus",
    text: abfrageText({ name, signatur, upload }),
    unterlagen: GRUNDINFOS.filter((g) => g.pflicht).map((g) => ({ name: g.name, status: "fehlt" })),
    zusammenfassung: "Grundinfo-Abfrage an einen neuen Kunden",
  });
  await env.DB.prepare("UPDATE heizlast_projekte SET anfrage_id=? WHERE id=?").bind(id, pid).run();
  return { ok: true, projekt_id: pid, anfrage_id: id, postfach_ok: postfachEingerichtet(env, "heizlast") };
}

// Alle Mails des Kunden zu dieser Abfrage: dem Projekt zugeordnet ODER gleiche Adresse seit der Abfrage
async function kundenMails(env, p) {
  const seit = (p.daten.agent?.grundinfos?.angelegt) || p.angelegt || "";
  const l = (await env.DB.prepare(`SELECT id, eingang, text, anhaenge, betreff, status, projekt_id FROM anfragen
      WHERE quelle<>'agent' AND status<>'Aussortiert' AND (projekt_id=? OR (lower(von_mail)=? AND eingang>=?)) ORDER BY eingang`)
    .bind(p.id, String(p.kunde_mail || "-").toLowerCase(), seit).all()).results;
  return l.map((m) => ({ ...m, anhaenge: js(m.anhaenge, []) }));
}

async function dateien(env, pid, mails) {
  const n = [];
  for (const m of mails) n.push(...m.anhaenge.map((a) => String((a && a.name) || a)));
  const f = await env.DB.prepare("SELECT name FROM heizlast_dateien WHERE projekt_id=?").bind(pid).all().catch(() => ({ results: [] }));
  n.push(...f.results.map((d) => d.name));
  const a = await env.DB.prepare("SELECT name FROM agent_anhaenge WHERE projekt_id=? AND status<>'übersprungen'").bind(pid).all().catch(() => ({ results: [] }));
  n.push(...a.results.map((d) => d.name));
  return [...new Set(n.filter(Boolean))];
}

// Stand einer Abfrage für die Oberfläche
// nurLesen: nichts zuordnen (Claude-Zugang, src/auftragslage.js)
export async function abfrageStand(env, pid, { nurLesen = false } = {}) {
  const p = await projektLaden(env, pid);
  const entwuerfe = (await env.DB.prepare(`SELECT id, status, gesendet_am, eingang, entwurf_betreff FROM anfragen WHERE projekt_id=? AND quelle='agent' ORDER BY eingang`)
    .bind(pid).all()).results;
  const mails = await kundenMails(env, p);
  // Antworten, die nur über die Adresse gefunden wurden, gleich dem Projekt zuordnen (dann sieht sie auch der Heizlast-Agent)
  if (!nurLesen) for (const m of mails) if (!m.projekt_id) await env.DB.prepare("UPDATE anfragen SET projekt_id=? WHERE id=? AND (projekt_id='' OR projekt_id IS NULL)").bind(pid, m.id).run();
  const files = await dateien(env, pid, mails);
  const stand = grundinfosPruefen(mails, files);
  const erste = entwuerfe[0] || null;
  const gesendet = entwuerfe.filter((e) => e.status === "Gesendet");
  // Offener Entwurf: eigene Abfrage/Nachfrage oder die Nachfrage, die an einer Kundenmail hängt
  const nfId = p.daten.agent?.grundinfos?.nachfrage_id || "";
  const nf = nfId ? await env.DB.prepare("SELECT id, status FROM anfragen WHERE id=?").bind(nfId).first() : null;
  const offenerEntwurf = [...entwuerfe].reverse().find((e) => e.status === "Entwurf bereit") || (nf && nf.status === "Entwurf bereit" ? nf : null);
  let schritt = "entwurf";
  if (mails.length) schritt = stand.vollstaendig ? "vollstaendig" : "antwort";
  else if (gesendet.length) schritt = "warten";
  return {
    projekt_id: pid, kunde: p.kunde, kunde_mail: p.kunde_mail, projekt_status: p.status, schritt,
    abfrage_id: erste ? erste.id : "", entwurf_id: offenerEntwurf ? offenerEntwurf.id : "",
    gesendet_am: gesendet.length ? gesendet[gesendet.length - 1].gesendet_am : "",
    antworten: mails.map((m) => ({ id: m.id, eingang: m.eingang, betreff: m.betreff, anhaenge: m.anhaenge.length })),
    dateien: files, ...stand,
  };
}

// Alle Abfragen (für Kontakte und Übersicht), optional nur zu einer Mail-Adresse
export async function abfragenListe(env, mail = "") {
  const l = (await env.DB.prepare(`SELECT id, daten, kunde_mail FROM heizlast_projekte WHERE json_extract(daten,'$.agent.grundinfos') IS NOT NULL
      ${mail ? "AND kunde_mail=?" : ""} ORDER BY geaendert DESC LIMIT 100`).bind(...(mail ? [String(mail).toLowerCase()] : [])).all()).results;
  const aus = [];
  for (const p of l) aus.push(await abfrageStand(env, p.id));
  return aus;
}

// Zweiter Entwurf mit nur dem, was noch fehlt
export async function nachfrageAnlegen(env, pid) {
  const s = await abfrageStand(env, pid);
  if (s.vollstaendig) throw new NutzerFehler("Es fehlt nichts mehr. Eine Nachfrage ist nicht nötig.");
  if (s.entwurf_id) return { ok: true, schon: true, anfrage_id: s.entwurf_id };
  const p = await projektLaden(env, pid);
  const letzte = s.antworten.length ? await env.DB.prepare("SELECT id, quelle, status, message_id, betreff, von_name, bezug FROM anfragen WHERE id=?").bind(s.antworten[s.antworten.length - 1].id).first() : null;
  const name = (letzte && letzte.von_name) || p.kunde || "";
  const signatur = await signaturText(env, await regelnLaden(env, "heizlast"));
  const upload = s.fehlt.includes("Grundrisse") ? await uploadAbsatz(env, pid).catch(() => "") : "";
  const betreff = letzte && letzte.betreff ? (/^re:/i.test(letzte.betreff) ? letzte.betreff : "Re: " + letzte.betreff) : "Ihre Heizlastberechnung: es fehlen noch ein paar Angaben";
  const text = nachfrageText({ name: istPerson(name) ? name : "", signatur, upload, stand: s });
  let id;
  if (letzte && letzte.quelle === "mail" && letzte.status !== "Gesendet") {
    // Antwort kam per Mail: Entwurf direkt an diese Mail hängen (ersetzt den Rückfrage-Entwurf der KI, damit es nur einen gibt,
    // und die Antwort bleibt im selben Mailverlauf)
    id = letzte.id;
    await env.DB.prepare(`UPDATE anfragen SET entwurf_betreff=?, entwurf_text=?, status='Entwurf bereit',
        verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?`)
      .bind(betreff.slice(0, 180), text, JSON.stringify([zeitDE(), "Nachfrage zu fehlenden Grundinfos als Entwurf"]), jetzt(), id).run();
  } else id = await entwurfAnlegen(env, {
    pid, an: p.kunde_mail, name: istPerson(name) ? name : p.kunde, betreff: betreff.slice(0, 180), text,
    unterlagen: s.punkte.filter((x) => x.pflicht).map((x) => ({ name: x.name, status: x.status === "da" || x.status === "unbekannt" ? "vorhanden" : "fehlt" })),
    antwortAuf: (letzte && letzte.message_id) || "", bezug: (letzte && letzte.bezug) || "",
    zusammenfassung: "Nachfrage zu fehlenden Grundinfos",
  });
  p.daten.agent = p.daten.agent || {};
  p.daten.agent.fehlt = s.fehlt;
  p.daten.agent.grundinfos = { ...(p.daten.agent.grundinfos || {}), nachfrage_id: id };
  (p.daten.agent.log = p.daten.agent.log || []).push([zeitDE(), "Nachfrage zu fehlenden Grundinfos als Entwurf angelegt: " + s.fehlt.join("; ")]);
  await env.DB.prepare("UPDATE heizlast_projekte SET daten=?, geaendert=? WHERE id=?").bind(JSON.stringify(p.daten), jetzt(), pid).run();
  return { ok: true, anfrage_id: id };
}

// Antwort von Hand eintragen (Kunde hat angerufen, per WhatsApp oder an eine andere Adresse geschrieben)
export async function antwortEintragen(env, pid, body = {}) {
  const p = await projektLaden(env, pid);
  const text = String(body.text || "").trim();
  const anhaenge = (Array.isArray(body.anhaenge) ? body.anhaenge : String(body.anhaenge || "").split(/[,\n]/)).map((x) => String(x).trim()).filter(Boolean).slice(0, 30);
  if (!text && !anhaenge.length) throw new NutzerFehler("Bitte die Antwort des Kunden eintragen.");
  const id = "a:" + crypto.randomUUID();
  const z = jetzt();
  await env.DB.prepare(`INSERT INTO anfragen (id, quelle, eingang, von_mail, von_name, betreff, text, anhaenge, status, verlauf, angelegt, geaendert, postfach, projekt_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, "manuell", z, p.kunde_mail, p.kunde, "Antwort mit Grundinfos (von Hand eingetragen)", text.slice(0, 20000), JSON.stringify(anhaenge),
      "Erledigt", JSON.stringify([[zeitDE(), "Antwort des Kunden von Hand eingetragen"]]), z, z, "heizlast", pid).run();
  const s = await abfrageStand(env, pid);
  p.daten = (await projektLaden(env, pid)).daten;
  (p.daten.agent.log = p.daten.agent.log || []).push([zeitDE(), `Antwort von Hand eingetragen: ${s.pflicht_da} von ${s.pflicht_gesamt} Pflichtangaben da`]);
  await env.DB.prepare("UPDATE heizlast_projekte SET daten=?, geaendert=? WHERE id=?").bind(JSON.stringify(p.daten), jetzt(), pid).run();
  return { ok: true, id, stand: s };
}

export async function grundinfosApi(env, pfad, m, body, url) {
  let r;
  if (pfad === "/grundinfos" && m === "GET") return { abfragen: await abfragenListe(env, url ? url.searchParams.get("mail") || "" : "") };
  if (pfad === "/grundinfos" && m === "POST") return await abfrageAnlegen(env, body || {});
  if ((r = pfad.match(/^\/grundinfos\/([^/]+)$/)) && m === "GET") return await abfrageStand(env, decodeURIComponent(r[1]));
  if ((r = pfad.match(/^\/grundinfos\/([^/]+)\/nachfragen$/)) && m === "POST") return await nachfrageAnlegen(env, decodeURIComponent(r[1]));
  if ((r = pfad.match(/^\/grundinfos\/([^/]+)\/antwort$/)) && m === "POST") return await antwortEintragen(env, decodeURIComponent(r[1]), body || {});
  return null;
}
