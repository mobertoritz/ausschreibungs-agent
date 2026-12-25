// Füllt den Beispiel-Auftragsmanager so, wie ihn jemand nach ein paar Wochen Arbeit hätte. Alles geht über die echten Wege der App.
export async function fuellen(basis) {
  let keks = "";
  const api = async (pfad, m = "GET", daten) => {
    const r = await fetch(basis + "/api" + pfad, { method: m, headers: { "content-type": "application/json", cookie: keks }, body: daten === undefined ? undefined : JSON.stringify(daten) });
    if (r.headers.get("set-cookie")) keks = r.headers.get("set-cookie").split(";")[0];
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${m} ${pfad}: ${j.fehler || r.status}`);
    return j;
  };
  const demo = async (x) => { const r = await (await fetch(basis + "/_demo", { method: "POST", body: JSON.stringify(x) })).json(); if (r.fehler) throw new Error(r.fehler); return r; };
  // Uhr bis zu diesem Zeitpunkt vorstellen
  const bis = async (zeit) => { const { jetzt } = await demo({}); await demo({ stunden: (Date.parse(zeit) - jetzt) / 36e5 }); };
  const mail = async (von, name, betreff, text, dateien = [], mehr = {}) => { await demo({ stunden: 0.4, mail: { von, name, betreff, text, dateien, ...mehr } }); await demo({ laeufe: 5 }); };
  const frei = async (art, kunde, aktion = "senden") => {
    const l = (await api("/autopilot")).schritte, s = l.find((x) => x.art === art && (!kunde || String(x.kunde).includes(kunde)));
    if (!s) throw new Error(`Keine Freigabe „${art}“ für ${kunde}, da sind: ${l.map((x) => x.art + "/" + x.kunde).join(", ")}`);
    return api("/autopilot/ausfuehren", "POST", { ...s, ...(s.mail || {}), aktion });
  };
  const liefern = async (hid) => { const { entwurf } = await api("/agent/projekt/" + hid); return api(`/agent/projekt/${hid}/ergebnis`, "POST", { ...entwurf, bericht: true }); };
  const hl = async (name) => (await api("/heizlast")).projekte.find((p) => `${p.kunde} ${p.name}`.includes(name));

  await api("/login", "POST", { passwort: "beispiel" });
  await api("/einstellungen", "PUT", { standort_plz: "42651", stundensatz: "65", shk_startliste: "beispiel" });
  await api("/firma", "PUT", { name: "Alex Beispiel", firma: "Planungsbüro Beispiel", strasse: "Musterweg 1", ort: "42651 Solingen", tel: "0212 000 000", mail: "info@heizlast-profi.de", web: "heizlast-profi.de", steuernummer: "123/456/78901", iban: "DE02120300000000202051", bank: "Musterbank" });

  const HAUS = (str, ort, jahr, m2) => `Guten Tag,\n\nich brauche eine Heizlastberechnung für unser Einfamilienhaus, ${str}, ${ort}. Baujahr ${jahr}, ${m2} m² Wohnfläche, Raumhöhe 2,50 m. Das Haus hat ein beheiztes Erdgeschoss, der Keller ist unbeheizt. Außenwände Ziegel ungedämmt, Dach 2012 gedämmt, Fenster 2010 zweifach verglast, Kellerdecke ungedämmt. Geplant ist eine Wärmepumpe.`;
  const PLAN = ["Grundriss EG.pdf"], A = "\n\nViele Grüße\n";

  await bis("2026-11-23T08:00:00Z");
  await mail("winter@kunde.example", "Thomas Winter", "Heizlast für unser Haus", HAUS("Lindenweg 4", "42651 Solingen", 1972, 69) + A + "Thomas Winter", PLAN);
  await frei("anfrage_angebot", "Winter");
  await mail("winter@kunde.example", "Thomas Winter", "Re: Heizlast für unser Haus", "Hiermit beauftrage ich Sie." + A + "Thomas Winter");
  await frei("zusage", "Winter", "zusage"); await frei("bestaetigung", "Winter");
  await bis("2026-11-24T14:00:00Z"); await liefern((await hl("Winter")).id); await frei("rechnung", "Winter");

  await bis("2026-11-26T08:00:00Z");
  await mail("lindner@kunde.example", "Petra Lindner", "Anfrage Heizlast", HAUS("Rosenstraße 11", "51373 Leverkusen", 1965, 69) + A + "Petra Lindner", PLAN);
  await frei("anfrage_angebot", "Lindner");
  await mail("lindner@kunde.example", "Petra Lindner", "Re: Anfrage Heizlast", "Vielen Dank, das Angebot nehme ich gern an. Hiermit beauftrage ich Sie." + A + "Petra Lindner");
  await frei("zusage", "Lindner", "zusage"); await frei("bestaetigung", "Lindner");
  await bis("2026-11-27T13:00:00Z"); await liefern((await hl("Lindner")).id); await frei("rechnung", "Lindner");
  { const b = (await api("/buchungen")).buchungen.find((x) => /Lindner/.test(x.partner)); await api("/buchung/" + encodeURIComponent(b.id), "PUT", { status: "bezahlt", bezahlt_am: "2026-12-02" }); }

  await bis("2026-12-01T09:00:00Z");
  await mail("keller@kunde.example", "Jonas Keller", "Heizlast Wärmepumpe", HAUS("Am Hang 23", "42103 Wuppertal", 1984, 69) + A + "Jonas Keller", PLAN);
  await frei("anfrage_angebot", "Keller");

  await bis("2026-12-08T09:00:00Z");
  await mail("hartwig@kunde.example", "Sabine Hartwig", "Heizlast für Wärmepumpe", HAUS("Gartenstraße 8", "50667 Köln", 1978, 69) + A + "Sabine Hartwig", PLAN);
  await frei("anfrage_angebot", "Hartwig");
  await bis("2026-12-09T15:00:00Z");
  await mail("aydin@kunde.example", "Deniz Aydin", "Was kostet eine Heizlast?", "Guten Tag,\n\nwir möchten unsere alte Gasheizung gegen eine Wärmepumpe tauschen und brauchen dafür eine Heizlast. Das Haus ist ein Einfamilienhaus in 45127 Essen, Baujahr 1962. Was kostet das und wie lange dauert es?" + A + "Deniz Aydin");
  await mail("hartwig@kunde.example", "Sabine Hartwig", "Re: Heizlast für Wärmepumpe", "Guten Tag,\n\ndas Angebot passt für uns. Hiermit beauftrage ich Sie mit der Heizlastberechnung." + A + "Sabine Hartwig");
  await mail("kontakt@werbung.example", "Reichweite Plus", "Mehr Kunden für Sie", "Wir bringen Sie auf Google Platz 1 und liefern Ihnen täglich neue Leads.");
  await demo({ bim: true, mail: { von: "buero@weitblick.example", name: "Clara Weitblick", betreff: "Entwässerungsgesuch EFH Essen", text: "Guten Tag,\n\nfür den Neubau eines Einfamilienhauses in 45127 Essen brauchen wir ein Entwässerungsgesuch. Grundrisse, Schnitt und Lageplan hängen an. Die Abgabe bei der Stadt ist Mitte Januar geplant.\n\nMit freundlichen Grüßen\nClara Weitblick\nArchitekturbüro Weitblick", dateien: ["Grundrisse.pdf", "Schnitt A-A.pdf", "Lageplan.pdf"] } });
  await demo({ laeufe: 4 });

  // Akquise
  await api("/treffer/holen", "POST", {}); for (let i = 0; i < 3; i++) await api("/treffer/ki", "POST", {});
  await api("/shk/osm", "POST", { lat: 51.17, lon: 7.08, km: 60, max: 50 }); await api("/bueros/osm", "POST", { lat: 51.17, lon: 7.08, km: 60, max: 50 });
  const tr = (n) => "/bearbeitung/" + encodeURIComponent(n);
  await api(tr("bim|demo:6"), "PUT", { status: "Angefragt", gelesen: 1, wiedervorlage: "2026-12-10", auftragswert: "2800", verlauf_eintrag: "Status: Interessant → Angefragt" });
  await api(tr("entwaesserung|demo:8"), "PUT", { status: "Interessant", gelesen: 1, auftragswert: "1200", verlauf_eintrag: "Status: Neu → Interessant" });
  await api(tr("heizlast|demo:3"), "PUT", { status: "Gewonnen", gelesen: 1, auftragswert: "3400", verlauf_eintrag: "Status: Angebot abgegeben → Gewonnen" });
  await api(tr("heizlast|demo:7"), "PUT", { status: "Passt nicht", gelesen: 1, grund: "Bauleistung / Lieferung, keine Planung", verlauf_eintrag: "Status: Neu → Passt nicht" });

  // Aufgaben, Zeiten, Geld
  for (const a of [{ titel: "Büro Modellraum zurückrufen", faellig: "2026-12-10", prioritaet: 1, projekt: "Akquise" }, { titel: "Belege November sortieren", faellig: "2026-12-10", prioritaet: 3, projekt: "Büro", wiederholung: "jeden monat" },
    { titel: "Drucker-Papier bestellen", faellig: "", prioritaet: 4 }, { titel: "Lageplan Essen prüfen", faellig: "2026-12-14", prioritaet: 2, projekt: "Entwässerung" }]) await api("/aufgaben", "POST", a);
  const zeit = (tag, von, min, projekt, beschreibung, mehr = {}) => api("/zeiten", "POST", { beginn: `${tag}T${von}:00.000Z`, ende: new Date(Date.parse(`${tag}T${von}:00Z`) + min * 6e4).toISOString(), minuten: min, projekt, beschreibung, bereich: "planung", stundensatz: 65, ...mehr });
  await zeit("2026-12-07", "08:00", 150, "Wohnanlage Lindenhof", "Raumliste angelegt"); await zeit("2026-12-08", "07:30", 210, "Wohnanlage Lindenhof", "Heizlast Haus 1 und 2");
  await zeit("2026-12-09", "08:15", 95, "Wohnanlage Lindenhof", "Heizlast Haus 3"); await zeit("2026-12-09", "12:30", 60, "Akquise", "Anrufe Büros", { stundensatz: 0 });
  const b = [];
  const ein = (nr, datum, bezahlt_am, partner, beschreibung, kategorie, betrag, bereich = "planung") => b.push({ art: "einnahme", bereich, nummer: nr, datum, bezahlt_am, partner, beschreibung, kategorie, betrag, status: bezahlt_am ? "bezahlt" : "offen" });
  const aus = (datum, partner, beschreibung, kategorie, betrag, bereich = "planung") => b.push({ art: "ausgabe", bereich, datum, bezahlt_am: datum, partner, beschreibung, kategorie, betrag, status: "bezahlt" });
  ein("2026-A01", "2026-02-12", "2026-02-24", "Haustechnik Sonnenfeld GmbH", "Heizlast 4 Häuser", "Heizlast", 1480); ein("2026-A02", "2026-03-20", "2026-04-02", "Architekturbüro Weitblick", "Entwässerungsgesuch", "Entwässerung", 950);
  ein("2026-A03", "2026-05-08", "2026-05-20", "Büro Modellraum PartG mbB", "Attribute im Modell", "BIM", 2100); ein("2026-A04", "2026-06-30", "2026-07-10", "TGA-Planung Morgenrot GmbH", "TGA-Pläne Zuarbeit", "TGA", 1850);
  ein("2026-A05", "2026-09-11", "2026-09-25", "Haustechnik Sonnenfeld GmbH", "Heizlast Wohnanlage", "Heizlast", 1290); ein("2026-A06", "2026-10-16", "2026-10-30", "Büro Modellraum PartG mbB", "Ortskennzeichnung", "BIM", 1760);
  ein("K-2026-01", "2026-10-31", "2026-11-04", "Kletterhalle Beispiel", "Training Oktober", "Training", 320, "training"); ein("2025-A07", "2025-11-14", "2025-11-28", "Architekturbüro Weitblick", "Entwässerungsgesuch", "Entwässerung", 1100);
  aus("2026-01-15", "Softwarehaus Beispiel", "CAD-Programm, Jahr", "Software", 480); aus("2026-04-10", "Technikladen", "Bildschirm", "Arbeitsmittel", 289); aus("2026-08-03", "Netz Beispiel", "Internet und Telefon", "Telefon / Internet", 210); aus("2026-11-05", "Papier Muster", "Büromaterial", "Büromaterial", 46.9);
  await api("/buchungen", "POST", { buchungen: b });
  await bis("2026-12-10T07:40:00Z");
  return { api, demo, bis, mail, frei, keks: () => keks };
}
