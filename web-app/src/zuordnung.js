// =====================================================================
//  Zu welchem Heizlast-Projekt gehört eine Kundenmail?
//  Reihenfolge (sicherstes Merkmal zuerst):
//   1. Antwort im selben Mailverlauf
//   2. Angebotsnummer im Betreff („Re: Angebot AN-2026-012 …“), auch wenn von einer anderen Adresse geschrieben
//   3. Adresse, die Mo schon einmal einem Projekt zugeordnet hat (z. B. die Partnerin schickt die Pläne)
//   4. Gleiche Adresse mit laufendem Projekt; bei mehreren entscheidet die Anschrift im Text
//   5. Gleiche Adresse mit Angebot, aber noch ohne Heizlast-Projekt: das Projekt wird jetzt angelegt
//  Eine klar neue Anfrage (anderes Gebäude, SHK-Partner mit zweitem Auftrag) wird keinem alten Projekt untergeschoben.
//  Was nicht sicher ist, ordnet Mo mit einem Tipp zu (zuordnungVorschlaege, mailUmhaengen).
//  Außerdem: Mails, die nicht zugestellt werden konnten (ruecklaeufer).
// =====================================================================
import { jetzt, zeitDE } from "./anfragen.js";
import { mailIdMerken, standAnwenden, kundendatenUebernehmen } from "./agent.js";
import { folgeEntwurf, kundenFragen } from "./grundinfos.js";
import { heizlastFuerVorgang } from "./verknuepfung.js";
import { kundenAngaben, eigenerText } from "./kundendaten.js";
import { NutzerFehler } from "./fehler.js";

const js = (t, d) => { try { const v = t ? JSON.parse(t) : d; return v == null ? d : v; } catch (e) { return d; } };
const FERTIG = ["Geliefert", "Abgeschlossen", "Archiv"];
const klein = (t) => String(t || "").toLowerCase().trim();
const adresseSchluessel = (mail) => "adresse:" + klein(mail);

// Anschrift im neuen Text der Mail, Vergleich mit dem Projekt: 1 = gleich, -1 = anderes Gebäude, 0 = keine Aussage
function gebaeudeVergleich(text, p) {
  const g = kundenAngaben(text);
  const ag = (js(p.daten, {}).agent || {}).angaben || {};
  const da = klein([p.adresse, ag.strasse, ag.plz, ag.ort, p.name].filter(Boolean).join(" ")).replace(/straße|strasse/g, "str.");
  const plz = (da.match(/\b\d{5}\b/) || [])[0];
  const strasse = klein(g.strasse).replace(/straße|strasse/g, "str.");
  if (strasse && da.includes(strasse)) return 1;
  if (strasse && /str\.|weg|allee|platz|gasse/.test(da) && /\d/.test(da)) return -1;
  if (g.plz && plz) return g.plz === plz ? (strasse ? 0 : 1) : -1;
  return 0;
}
const NEUE_ANFRAGE = /\b(?:neue[sr]?|weitere[sr]?|andere[sr]?|zweite[sr]?|nächste[sr]?)\s+(?:objekt|haus|gebäude|projekt|bauvorhaben|anfrage|auftrag|kunde)|heizlast\w*\s+für\s+(?:ein|unser|mein|das|den|die)|\bbiete[nt]?\b.{0,20}\bangebot|\bangebot\s+für\b/i;

async function vorgangProjekt(env, v) {
  if (!v) return "";
  const r = await heizlastFuerVorgang(env, { ...v, kunde: js(v.kunde, {}), angebot: js(v.angebot, {}) });
  return r.id;
}

export async function mailZuordnung(env, mail, vonMail) {
  const text = eigenerText(mail.text || ""), betreff = mail.betreff || "";
  const ids = [mail.inReplyTo, ...(mail.referenzen || [])].filter(Boolean).slice(-20);
  if (ids.length) {
    const r = await env.DB.prepare(`SELECT projekt_id FROM agent_mailids WHERE projekt_id<>'' AND message_id IN (${ids.map(() => "?").join(",")}) LIMIT 1`).bind(...ids).first();
    if (r) return { pid: r.projekt_id, wie: "Antwort im Mailverlauf" };
  }
  const antwort = ids.length > 0 || /^\s*(?:re|aw|antw|wg|fwd?)\s*:/i.test(betreff);
  const vorgang = (sql, ...a) => env.DB.prepare(`SELECT * FROM vorgaenge WHERE marke='heizlast' AND ${sql} ORDER BY geaendert DESC LIMIT 1`).bind(...a).first().catch(() => null);
  const nr = (betreff.match(/\bAN-\d{4}-\d{3,}\b/) || [])[0];
  if (nr) {
    const v = await vorgang("json_extract(angebot,'$.nummer')=? AND status<>'Bezahlt'", nr);
    const pid = await vorgangProjekt(env, v);
    if (pid) return { pid, wie: `Angebot ${nr} im Betreff` };
  }
  const re = (betreff.match(/\bRE-\d{4}-\d{3,}\b/) || [])[0];
  if (re) {
    const pid = await vorgangProjekt(env, await vorgang("json_extract(rechnung,'$.nummer')=?", re));
    if (pid) return { pid, wie: `Rechnung ${re} im Betreff` };
  }
  const von = klein(vonMail);
  if (!von) return { pid: "", wie: "" };
  const bekannt = await env.DB.prepare(`SELECT m.projekt_id FROM agent_mailids m JOIN heizlast_projekte p ON p.id=m.projekt_id
      WHERE m.message_id=? AND p.status NOT IN ('Abgeschlossen','Archiv')`).bind(adresseSchluessel(von)).first();

  const grenze = new Date(Date.now() - 90 * 864e5).toISOString();
  const alle = (await env.DB.prepare(`SELECT id, name, adresse, daten, status FROM heizlast_projekte WHERE (lower(kunde_mail)=? OR id=?) AND geaendert>? AND status NOT IN ('Abgeschlossen','Archiv')
      ORDER BY geaendert DESC LIMIT 20`).bind(von, (bekannt && bekannt.projekt_id) || "-", grenze).all()).results.map((p) => ({ ...p, v: gebaeudeVergleich(betreff + "\n" + text, p) }));
  const offen = alle.filter((p) => !FERTIG.includes(p.status));
  let kand = offen.length ? offen : alle;
  // Nichts Laufendes, aber ein bezahlter Auftrag im letzten Jahr: Rückfragen zum Bericht gehören dorthin, kein neues Angebot.
  // Mit neuen Plänen oder klar neuer Anfrage bleibt es eine neue Anfrage.
  if (!kand.length && (antwort || !(mail.anhaenge || []).length)) {
    kand = (await env.DB.prepare(`SELECT id, name, adresse, daten, status FROM heizlast_projekte WHERE (lower(kunde_mail)=? OR id=(SELECT projekt_id FROM agent_mailids WHERE message_id=?)) AND geaendert>? AND status='Abgeschlossen'
        ORDER BY geaendert DESC LIMIT 5`).bind(von, adresseSchluessel(von), new Date(Date.now() - 365 * 864e5).toISOString()).all()).results.map((p) => ({ ...p, v: gebaeudeVergleich(betreff + "\n" + text, p) }));
    if (kand.length && !antwort && /\b(?:eine|neue|weitere|zweite|andere)\s+heizlast|baujahr|wohnfl(?:ä|ae)che/i.test(betreff + "\n" + text)) kand = [];
  }
  if (kand.length) {
    const gleich = kand.find((p) => p.v === 1);
    if (gleich) return { pid: gleich.id, wie: "gleiche Mail-Adresse und Anschrift" };
    // Keine Antwort auf eine Mail von uns und erkennbar ein anderes Gebäude oder ein neuer Auftrag: neue Anfrage
    const neu = !antwort && (kand.every((p) => p.v === -1) || NEUE_ANFRAGE.test(betreff + "\n" + text));
    if (neu) return { pid: "", wie: "", neu: true };
    const p = kand.find((x) => x.v === 0) || kand[0];
    return { pid: p.id, wie: "gleiche Mail-Adresse", unsicher: kand.length > 1 ? `Dieser Kunde hat ${kand.length} laufende Projekte.` : "" };
  }
  const v = await vorgang("lower(json_extract(kunde,'$.mail'))=? AND status IN ('Angebot gesendet','Beauftragt')", von);
  if (v && !(!antwort && NEUE_ANFRAGE.test(betreff + "\n" + text))) {
    const pid = await vorgangProjekt(env, v);
    if (pid) return { pid, wie: `Kunde aus Angebot ${js(v.angebot, {}).nummer || ""}`.trim() };
  }
  return { pid: "", wie: "" };
}

// ---------------------------------------------------------------------
//  Von Hand zuordnen
// ---------------------------------------------------------------------
const woerter = (t) => new Set(klein(t).split(/[^\p{L}]+/u).filter((x) => x.length > 3 && !/^(?:herr|frau|familie|heizlast\w*|haus|gmbh|info|mail|kontakt|gmail|googlemail|outlook|online|straße|strasse)$/.test(x)));

export async function zuordnungVorschlaege(env, anfrageId) {
  const a = await env.DB.prepare("SELECT id, von_mail, von_name, betreff, text, projekt_id FROM anfragen WHERE id=?").bind(anfrageId).first();
  if (!a) throw new NutzerFehler("Anfrage nicht gefunden.", 404);
  const l = (await env.DB.prepare(`SELECT id, name, kunde, adresse, daten, status, kunde_mail, geaendert FROM heizlast_projekte WHERE status NOT IN ('Abgeschlossen','Archiv') ORDER BY geaendert DESC LIMIT 100`).all()).results;
  const meine = woerter(`${a.von_name} ${String(a.von_mail).split("@")[0]}`);
  const projekte = l.map((p) => {
    const gruende = [];
    let punkte = 0;
    if (klein(p.kunde_mail) && klein(p.kunde_mail) === klein(a.von_mail)) { punkte += 3; gruende.push("gleiche Mail-Adresse"); }
    if ([...woerter(p.kunde)].some((w) => meine.has(w))) { punkte += 3; gruende.push("gleicher Name"); }
    if (gebaeudeVergleich(`${a.betreff}\n${eigenerText(a.text)}`, p) === 1) { punkte += 4; gruende.push("gleiche Anschrift"); }
    return { id: p.id, name: p.name, kunde: p.kunde, adresse: p.adresse, status: p.status, punkte, grund: gruende.join(", ") };
  }).sort((x, y) => y.punkte - x.punkte);
  return { projekt_id: a.projekt_id || "", projekte, vorschlag: projekte.find((p) => p.punkte >= 3 && p.id !== a.projekt_id) || null };
}

// Mail samt Anhängen in ein anderes Projekt legen ("" = zu keinem Projekt). Beide Projekte werden neu geprüft.
export async function mailUmhaengen(env, anfrageId, pid) {
  const a = await env.DB.prepare("SELECT * FROM anfragen WHERE id=?").bind(anfrageId).first();
  if (!a) throw new NutzerFehler("Anfrage nicht gefunden.", 404);
  if (a.quelle === "agent") throw new NutzerFehler("Das ist deine eigene Mail an den Kunden, sie bleibt bei ihrem Projekt.");
  const alt = a.projekt_id || "";
  if (alt === pid) return { ok: true, projekt_id: pid };
  const ziel = pid ? await env.DB.prepare("SELECT id, name, kunde_mail FROM heizlast_projekte WHERE id=?").bind(pid).first() : null;
  if (pid && !ziel) throw new NutzerFehler("Projekt nicht gefunden.", 404);
  const anh = (await env.DB.prepare("SELECT datei_id FROM agent_anhaenge WHERE anfrage_id=? AND datei_id<>''").bind(a.id).all()).results;
  await env.DB.batch([
    env.DB.prepare("UPDATE anfragen SET projekt_id=?, verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?")
      .bind(pid, JSON.stringify([zeitDE(), pid ? `Von Hand zugeordnet: ${ziel.name}` : "Vom Projekt gelöst"]), jetzt(), a.id),
    env.DB.prepare("UPDATE agent_anhaenge SET projekt_id=? WHERE anfrage_id=?").bind(pid, a.id),
    ...(pid ? anh.flatMap((d) => ["heizlast_dateien", "ablage_dateien"].map((t) => env.DB.prepare(`UPDATE ${t} SET projekt_id=? WHERE id=?`).bind(pid, d.datei_id))) : []),
    env.DB.prepare("DELETE FROM agent_mailids WHERE message_id IN (?,?)").bind(a.message_id || "-", adresseSchluessel(a.von_mail)),
  ]);
  if (pid) {
    await mailIdMerken(env, a.message_id, pid);
    // Weitere Mails von dieser Adresse findet der Abruf künftig von selbst
    if (klein(a.von_mail) && klein(a.von_mail) !== klein(ziel.kunde_mail) && !/noreply|no-reply|formspree/i.test(a.von_mail)) await mailIdMerken(env, adresseSchluessel(a.von_mail), pid);
    await standAnwenden(env, pid, `Mail von ${a.von_name || a.von_mail} zugeordnet`);
    await kundendatenUebernehmen(env, pid).catch(() => {});
    if (["Neu", "Entwurf bereit", "Passt nicht", "Aussortiert"].includes(a.status)) {
      const text = await folgeEntwurf(env, pid, { name: a.von_name, text: a.text });
      const p = js((await env.DB.prepare("SELECT daten FROM heizlast_projekte WHERE id=?").bind(pid).first()).daten, {});
      const pr = { ...js(a.pruefung, {}), art: "nachtrag", passt: "ja", grund: "", fehlt: (p.agent && p.agent.fehlt) || [], fragen: kundenFragen(a.text), auto_text: text };
      await env.DB.prepare("UPDATE anfragen SET status='Entwurf bereit', entwurf_text=?, entwurf_betreff=?, pruefung=? WHERE id=?")
        .bind(text, /^(re|aw):/i.test(a.betreff || "") ? a.betreff : "Re: " + (a.betreff || "Ihre Heizlastberechnung"), JSON.stringify(pr), a.id).run();
    }
  }
  if (alt) {
    // Projekt, das nur wegen dieser Mail entstanden ist und sonst leer ist: ins Archiv statt doppelt in der Liste
    const p = await env.DB.prepare("SELECT * FROM heizlast_projekte WHERE id=?").bind(alt).first();
    const rest = (await env.DB.prepare("SELECT (SELECT COUNT(*) FROM anfragen WHERE projekt_id=?) + (SELECT COUNT(*) FROM heizlast_dateien WHERE projekt_id=?) AS n").bind(alt, alt).first()).n;
    if (p && !rest && p.anfrage_id === a.id && !p.vorgang_id && !(js(p.daten, {}).raeume || []).length) await env.DB.prepare("UPDATE heizlast_projekte SET status='Archiv', geaendert=? WHERE id=?").bind(jetzt(), alt).run();
    else if (p) await standAnwenden(env, alt, `Mail von ${a.von_name || a.von_mail} gehört nicht hierher`);
  }
  return { ok: true, projekt_id: pid, name: ziel ? ziel.name : "" };
}

// ---------------------------------------------------------------------
//  „Mail konnte nicht zugestellt werden“: die eigene Antwort wieder aufmachen, statt die Meldung still auszusortieren
// ---------------------------------------------------------------------
export async function ruecklaeufer(env, mail, eigene = "") {
  const t = `${mail.betreff}\n${mail.text}`;
  if (/delayed|verzögert|will\s+(?:be\s+)?retr|weiterhin\s+versucht/i.test(t) && !/undeliver|unzustellbar|failure|failed|rejected|permanent/i.test(t)) return "";
  const adressen = [...new Set([...t.matchAll(/[^\s<>"'();:,\[\]]+@[^\s<>"'();:,\[\]]+\.[a-z]{2,}/gi)].map((m) => klein(m[0])))].filter((x) => x !== klein(eigene) && !/mailer-daemon|postmaster/.test(x)).slice(0, 10);
  const text = "Deine Mail kam nicht an: Die Adresse gibt es nicht oder das Postfach ist voll. Bitte Adresse prüfen und nochmal senden.";
  for (const an of adressen) {
    const seit = new Date(Date.now() - 7 * 864e5).toISOString();
    const a = await env.DB.prepare("SELECT id FROM anfragen WHERE lower(von_mail)=? AND status='Gesendet' AND gesendet_am>? ORDER BY gesendet_am DESC LIMIT 1").bind(an, seit).first();
    if (a) {
      await env.DB.prepare(`UPDATE anfragen SET status='Entwurf bereit', fehler=?, verlauf=json_insert(COALESCE(verlauf,'[]'), '$[#]', json(?)), geaendert=? WHERE id=?`)
        .bind(text, JSON.stringify([zeitDE(), `Nicht zugestellt an ${an}`]), jetzt(), a.id).run();
      // Das Angebot ist nie angekommen: nicht nachfassen, sondern mit richtiger Adresse noch einmal senden
      const v = await env.DB.prepare("SELECT id, angebot, verlauf FROM vorgaenge WHERE anfrage_id=? AND status='Angebot gesendet' ORDER BY geaendert DESC LIMIT 1").bind(a.id).first().catch(() => null);
      if (v) {
        const ang = js(v.angebot, {});
        delete ang.gesendet_am; delete ang.gesendet_an;
        await env.DB.prepare("UPDATE vorgaenge SET status='Angebot in Arbeit', angebot=?, verlauf=?, geaendert=? WHERE id=?")
          .bind(JSON.stringify(ang), JSON.stringify([...js(v.verlauf, []), [zeitDE(), `Angebot kam nicht an (${an}): Adresse prüfen und nochmal senden`]]), jetzt(), v.id).run();
      }
      return a.id;
    }
    const v = await env.DB.prepare("SELECT id, titel FROM vorgaenge WHERE lower(json_extract(kunde,'$.mail'))=? AND status NOT IN ('Bezahlt','Abgelehnt') ORDER BY geaendert DESC LIMIT 1").bind(an).first().catch(() => null);
    if (v) {
      const heute = jetzt().slice(0, 10);
      await env.DB.prepare(`INSERT INTO aufgaben (id, titel, notiz, projekt, faellig, prioritaet, bezug, reihenfolge, angelegt, geaendert) VALUES (?,?,?,?,?,?,?,?,?,?)`)
        .bind("a|" + crypto.randomUUID().slice(0, 13), `Mail an ${an} kam nicht an`, `${v.titel}: Adresse prüfen und nochmal senden.`, "Postfach", heute, 1, "v:" + v.id, Date.now(), jetzt(), jetzt()).run().catch(() => {});
      return v.id;
    }
  }
  return "";
}
