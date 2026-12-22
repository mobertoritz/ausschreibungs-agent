// =====================================================================
//  Widerruf und AGB: Textentwurf für Verbraucher (Projekte → Einstellungen).
//  Kunden sehen die Texte erst, wenn Mo sie freigibt (recht_frei = "1"): letzte Seiten im Angebots-PDF
//  und auf der Kundenseite. Der Entwurf ist nicht anwaltlich geprüft.
//  Platzhalter: {name} {anschrift} {tel} {mail}
// =====================================================================
export const WIDERRUF_ENTWURF = `Diese Belehrung gilt, wenn Sie Verbraucher sind, den Auftrag also überwiegend privat erteilen.

Widerrufsrecht
Sie haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen. Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag des Vertragsabschlusses. Der Vertrag kommt mit meiner Auftragsbestätigung zustande.
Um Ihr Widerrufsrecht auszuüben, müssen Sie mich ({name}, {anschrift}, Telefon {tel}, E-Mail {mail}) mittels einer eindeutigen Erklärung (z. B. ein mit der Post versandter Brief oder eine E-Mail) über Ihren Entschluss, diesen Vertrag zu widerrufen, informieren. Sie können dafür das unten stehende Muster-Widerrufsformular verwenden, das jedoch nicht vorgeschrieben ist.
Zur Wahrung der Widerrufsfrist reicht es aus, dass Sie die Mitteilung über die Ausübung des Widerrufsrechts vor Ablauf der Widerrufsfrist absenden.

Folgen des Widerrufs
Wenn Sie diesen Vertrag widerrufen, habe ich Ihnen alle Zahlungen, die ich von Ihnen erhalten habe, unverzüglich und spätestens binnen vierzehn Tagen ab dem Tag zurückzuzahlen, an dem die Mitteilung über Ihren Widerruf dieses Vertrags bei mir eingegangen ist. Für diese Rückzahlung verwende ich dasselbe Zahlungsmittel, das Sie bei der ursprünglichen Transaktion eingesetzt haben, es sei denn, mit Ihnen wurde ausdrücklich etwas anderes vereinbart; in keinem Fall werden Ihnen wegen dieser Rückzahlung Entgelte berechnet.
Haben Sie verlangt, dass die Dienstleistung während der Widerrufsfrist beginnen soll, so haben Sie mir einen angemessenen Betrag zu zahlen, der dem Anteil der bis zu dem Zeitpunkt, zu dem Sie mich von der Ausübung des Widerrufsrechts hinsichtlich dieses Vertrags unterrichten, bereits erbrachten Dienstleistungen im Vergleich zum Gesamtumfang der im Vertrag vorgesehenen Dienstleistungen entspricht.

Wenn ich sofort beginnen soll
Ohne Ihren ausdrücklichen Wunsch beginne ich bei Verbrauchern erst nach Ablauf der Widerrufsfrist. Soll es schneller gehen, schreiben Sie bitte in Ihre Antwort: „Bitte beginnen Sie schon vor Ablauf der Widerrufsfrist. Mir ist bekannt, dass mein Widerrufsrecht erlischt, wenn Sie die Leistung vollständig erbracht haben.“

Muster-Widerrufsformular
(Wenn Sie den Vertrag widerrufen wollen, füllen Sie bitte dieses Formular aus und senden Sie es zurück.)
An {name}, {anschrift}, E-Mail {mail}:
Hiermit widerrufe(n) ich/wir (*) den von mir/uns (*) abgeschlossenen Vertrag über die Erbringung der folgenden Dienstleistung (*)
Bestellt am (*) / erhalten am (*)
Name des/der Verbraucher(s)
Anschrift des/der Verbraucher(s)
Unterschrift des/der Verbraucher(s) (nur bei Mitteilung auf Papier)
Datum
(*) Unzutreffendes streichen.`;

export const AGB_ENTWURF = `1. Geltung
Diese Bedingungen gelten für alle Aufträge an {name}, {anschrift}. Abweichende Bedingungen des Kunden gelten nur, wenn ich ihnen in Textform zustimme.

2. Auftrag
Mit Ihrer Antwort auf das Angebot oder Ihrem Wunsch auf der Angebotsseite teilen Sie mir mit, dass Sie beauftragen möchten. Ich prüfe das. Der Vertrag kommt erst zustande, wenn ich den Auftrag per E-Mail bestätige.

3. Unterlagen
Grundlage meiner Arbeit sind die Pläne und Angaben, die Sie mir geben. Fehlt etwas oder ist etwas unklar, frage ich nach. Annahmen, die ich treffen muss, nenne ich im Ergebnis. Lieferzeiten beginnen, wenn die Unterlagen vollständig sind.

4. Änderungen
Ändern Sie Pläne oder Angaben nach Beginn der Arbeit, rechne ich den Mehraufwand nur ab, wenn wir das vorher vereinbart haben.

5. Preise und Zahlung
Es gelten die Preise aus der Auftragsbestätigung. Als Kleinunternehmer nach § 19 UStG berechne ich keine Umsatzsteuer. Die Rechnung kommt nach der Lieferung und ist innerhalb der dort genannten Frist zu zahlen. Bei größeren Aufträgen kann ich Abschläge für erbrachte Leistungen berechnen.

6. Nutzung
Sie dürfen die Ergebnisse für das vereinbarte Bauvorhaben verwenden und dafür an Behörden, Förderstellen und beteiligte Firmen weitergeben.

7. Mängel und Haftung
Bei Mängeln gelten die gesetzlichen Rechte. Ich hafte unbeschränkt bei Vorsatz und grober Fahrlässigkeit sowie bei Schäden an Leben, Körper oder Gesundheit und nach dem Produkthaftungsgesetz. Bei einfacher Fahrlässigkeit hafte ich nur, wenn eine wesentliche Vertragspflicht verletzt ist, und nur für den vorhersehbaren, vertragstypischen Schaden. Wesentlich sind Pflichten, auf deren Erfüllung Sie regelmäßig vertrauen dürfen.

8. Widerruf
Verbraucher haben ein Widerrufsrecht. Näheres steht in der Widerrufsbelehrung.

9. Recht
Es gilt deutsches Recht. Verbraucher behalten den Schutz der zwingenden Vorschriften des Landes, in dem sie wohnen.`;

export async function rechtEinstellungen(env) {
  const r = (await env.DB.prepare("SELECT schluessel, wert FROM einstellungen WHERE schluessel IN ('recht_widerruf','recht_agb','recht_frei')").all()).results;
  const e = Object.fromEntries(r.map((x) => [x.schluessel, x.wert]));
  return { widerruf: e.recht_widerruf || WIDERRUF_ENTWURF, agb: e.recht_agb || AGB_ENTWURF, frei: e.recht_frei === "1" };
}
// Leeres Feld = wieder der Entwurf
export async function rechtSpeichern(env, b) {
  const setze = (k, w) => env.DB.prepare("INSERT OR REPLACE INTO einstellungen VALUES (?, ?)").bind(k, w).run();
  if ("widerruf" in b) await setze("recht_widerruf", String(b.widerruf || "").slice(0, 12000));
  if ("agb" in b) await setze("recht_agb", String(b.agb || "").slice(0, 12000));
  if ("frei" in b) await setze("recht_frei", b.frei ? "1" : "0");
}
// Texte für den Kunden, null solange nicht freigegeben
export async function rechtFuerKunden(env, absender, mail) {
  const r = await rechtEinstellungen(env);
  if (!r.frei) return null;
  const w = { name: absender.name, anschrift: [absender.strasse, absender.ort].filter(Boolean).join(", "), tel: absender.tel, mail };
  const voll = (t) => t.replace(/\{(name|anschrift|tel|mail)\}/g, (_, k) => w[k] || "");
  return { widerruf: voll(r.widerruf), agb: voll(r.agb) };
}
