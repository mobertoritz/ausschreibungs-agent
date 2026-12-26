// =====================================================================
//  TGA-CAD – Rechenwerte (Startwerte)
//
//  WICHTIG: NOCH NICHT MIT DER NORM GEPRÜFT. Hier steht kein Normtext und
//  keine abgeschriebene Normtabelle. Es sind einzelne Startwerte aus frei
//  zugänglichen Fachquellen, die Quelle steht am Block (QUELLEN).
//  Mo kann in der App eine eigene Werte-Datei laden (Berechnen → Rechenwerte).
//  Sie wird über diese Startwerte gelegt und bleibt in der Datenbank,
//  nicht im öffentlichen Repository. Nur Blöcke, die in "_geprueft" der
//  Datei stehen, gelten danach als geprüft.
// =====================================================================

export const QUELLEN = {
  sbz_abwasser: { name: "SBZ Monteur 9/2008, Bemessung von Schmutzwasserleitungen", url: "https://www.sbz-monteur.de/sites/default/files/wp-content/uploads/2008/09/Download-Bemessung-von-Schmutzwasserleitungen.pdf" },
  jade: { name: "Jade Hochschule, Skript Gebäudeentwässerung, Kapitel 4", url: "https://www.jade-hs.de/fileadmin/fb_architektur/downloads/Organisation/Mitarbeiter/Mayer/Sanitaer/Kapitel_04-Gebaeudeentwaesserung-Auslegungen_von_Abwasseranlagen-ohne_VDI.pdf" },
  geberit_abwasser: { name: "Geberit, Entwässerung (Rauheit 1,0 mm, Abflussvermögen)", url: "https://www.heinze.de/m2/52/62052/pdf/36/15230736px595x842.pdf" },
  sbz_gefaelle: { name: "SBZ Monteur, Gefälle von Entwässerungsleitungen", url: "https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_300357.pdf" },
  ksb: { name: "KSB, Planungshinweise Druckerhöhungsanlagen", url: "https://ksb.com/resource/blob/166102/ba471791a585f61ef41e07e6ee6cea39/planungshinweise-druckerhoehungsanlagen-data.pdf" },
  kemper: { name: "Geberit/Kemper, Bemessung von Trinkwasserinstallationen", url: "https://www.geberit.at/_assets/local-media/unterlagen/leitffaeden-kompetenz/geberit-kemper-bemessung-trinkwasserinstallationen.pdf" },
  shkprofi: { name: "SHK Profi Technik, Trinkwasser-Rohrnetz bemessen", url: "https://www.shk-profi.de/download/495181/SHK_Profi_Technik_19813_136_1_2_3.pdf" },
  geberit_heizung: { name: "Geberit, Druckverlust Heizung Mapress C-Stahl", url: "https://www.geberit.at/_assets/local-media/unterlagen/profibereich/downloads-rohrleitungssysteme/druckverlusttabellen/druckverlust-heizung-mapress-c-stahl.pdf" },
  uponor: { name: "Uponor, Technische Information Classic", url: "https://brandportal.uponor.com/m/21a508e88e79fbdf/original/TI-Classic-UFH-C-DE-1144019-v2.pdf" },
  tece: { name: "TECE, Technische Information TECEfloor", url: "https://www.tece.com/sites/default/files/media-documents/main/2026-05/TI_TECEfloor_2024-2_DE_1.pdf" },
  geberit_db20: { name: "Geberit Silent-db20, Rohrabmessungen", url: "https://heinze.de/m2/52/62052/etc/43/44897443.pdf" },
  ostendorf_ht: { name: "Ostendorf, HT-System", url: "https://res.cloudinary.com/baywa-ag-p/raw/upload/A3180061.pdf" },
  ostendorf_kg: { name: "Ostendorf, KG-System", url: "https://res.cloudinary.com/baywa-ag-p/raw/upload/A3180058.pdf" },
  wavin_pe: { name: "Wavin, HT-PE Lieferprogramm", url: "https://promo.wavin.com/hubfs/Germany/Landing%20Page/DE02%20-%20Gebaeudetechnik/Wavin_HT-PE_Lieferprogramm.pdf" },
  dueker: { name: "Düker, Datenblatt SML-Rohre", url: "https://shop.koestner.de/documents/file/kataloge/dueker/datenblatt/pdf/db_rohre.pdf" },
  aquatherm: { name: "aquatherm green, Katalog 2024 (SDR 7,4)", url: "https://aquatherm.de/fileadmin/user_upload/Germany/Downloads/Kataloge/aquatherm_green_Katalog_2024.pdf" },
  gewinderohr: { name: "HaustechnikDialog, Gewinderohr mittelschwer", url: "https://www.haustechnikdialog.de/SHKwissen/2186/Rohrleitungstabelle-Gewinderohr" },
  handel: { name: "Handelsübliche Rohrmaße (Annahme, Herstellerdatenblatt geht vor)", url: "" },
  sbz_zirkulation: { name: "SBZ 15/2002, Zirkulationsleitungen berechnen (Erich Diehl)", url: "https://www.sbz-online.de/sites/default/files/ulmer/de-sbz/document/file_150670.pdf" },
  sbz_zirk_kurz: { name: "SBZ Monteur 9/2006, Zirkulation", url: "https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_163776.pdf" },
  sbz_regen: { name: "SBZ Monteur, Dachentwässerung", url: "https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_358314.pdf" },
  sita: { name: "Sita, Abflussvermögen von Regenleitungen", url: "https://www.sita-bauelemente.de/fileadmin/webdaten/pdfs/Abflussmengen/Abflussvermögen_Vergleich_DIN-Rohr_SitaPipe_Edelstahl_10.2021.pdf" },
  frankenthal: { name: "Stadt Frankenthal, Abflussbeiwerte", url: "https://www.frankenthal.de/ewf/de/abwasser/grundstuecksentwaesserung/informationen-fuer-den-bauherrn/abflussbeiwerte-nach-din1986-100-2016-12.pdf?cid=3n5" },
  sbz_abwasser11: { name: "SBZ Monteur 3/2011, Schmutzwasserleitungen (belüftete Anschlussleitungen)", url: "https://www.sbz-monteur.de/sites/default/files/wp-content/uploads/2011/03/Download-Bemessung-von-Schmutzwasserleitungen.pdf" },
  tga_entwurf: { name: "TGA+E Fachplaner 7/2025, Normentwurf Entwässerung", url: "https://www.tga-fachplaner.de/sanitaertechnik/abwassernorm-novellierung-von-din-1986-100-bringt-zahlreiche-aenderungen" },
  haustec_entwurf: { name: "haustec 5/2025, Normentwurf Entwässerung", url: "https://www.haustec.de/management/normen-recht/gebaeudeentwaesserung-din-1986-100-bringt-zahlreiche-aenderungen" },
  bosy_gefaess: { name: "bosy-online.de, Ausdehnungsgefäße und Druckhaltung", url: "http://www.bosy-online.de/Ausdehnungsgefaesse.htm" },
  bosy_dehnung: { name: "bosy-online.de, Dehnungsausgleicher", url: "http://www.bosy-online.de/Dehnungsausgleicher.htm" },
  bosy_warmwasser: { name: "bosy-online.de, Trinkwassererwärmung", url: "http://www.bosy-online.de/Trinkwassererwaermung.htm" },
  sbz_dehnung: { name: "SBZ, Biegeschenkel für Trinkwasserrohre", url: "https://www.sbz-online.de/sites/default/files/ulmer/de-sbz/document/file_188531.pdf" },
  viessmann_speicher: { name: "Viessmann, Datenblatt Vitocell 100-V (Beispiel)", url: "https://www.heizungsdiscount24.de/pdf/Viessmann-Vitocell-100-V-Datenblatt.pdf" },
  bosy_puffer: { name: "bosy-online.de, Pufferspeicher und Wärmepumpen", url: "http://www.bosy-online.de/Pufferspeicher.htm" },
  ikz_puffer: { name: "IKZ-Haustechnik 22/2014, Auslegung von Wärmepumpen, Teil 3", url: "https://www.ikz.de/fileadmin/Kundenbereich/Medien/IKZ-Haustechnik/IKZ_22_14/Auslegung_Teil_3.pdf" },
  vdz_puffer: { name: "VdZ-Leitfaden Wärmepumpen", url: "https://www.shk-profi.de/download/1918450/VdZ_Waermepumpen_WEB_Einzelseiten.pdf" },
  annahme: { name: "Annahme, bitte prüfen", url: "" },
};

export const WERTE_STANDARD = {
  abwasser: {
    // Innendurchmesser in mm
    di: { 40: 34, 50: 44, 56: 56, 70: 68, 80: 75, 90: 79, 100: 96, 125: 113, 150: 146, 200: 184 },
    dn_auswahl: [40, 50, 70, 90, 100, 125, 150, 200], // DN 56 und 80 nur, wenn hier oder an der Rohrart (dn_dazu) ergänzt
    rohr: "ht",
    k: { wohnen: 0.5, buero: 0.5, hotel: 0.7, schule: 0.7, krankenhaus: 0.7, oeffentlich: 1.0 },
    // Einzelanschluss unbelüftet
    einzel: { laenge: 4, boegen: 3, hoehe: 1, gefaelle: 1 },
    // Sammelanschluss unbelüftet: größte ΣDU bei K = 0,5 / 0,7 / 1,0, Länge in m, höchste Zahl WCs
    sammel: {
      50: { du: [1, 1, 0.8], laenge: 4, wc: 0 }, 56: { du: [2, 2, 1], laenge: 4, wc: 0 }, 70: { du: [9, 4.6, 2.2], laenge: 4, wc: 0 },
      80: { du: [13, 8, 4], laenge: 10, wc: 2 }, 90: { du: [13, 10, 5], laenge: 10, wc: 2 }, 100: { du: [16, 12, 6.4], laenge: 10, wc: 99 },
    },
    // Fallleitung mit Hauptlüftung: größter Abfluss l/s [Abzweig ohne, mit Innenradius]
    fall: { 56: [0.5, 0.7], 70: [1.5, 2], 80: [2, 2.6], 90: [2.7, 3.5], 100: [4, 5.2], 125: [5.8, 7.6], 150: [9.5, 12.4], 200: [16, 21] },
    fall_innenradius: false,
    fall_70_kuechen: 4,
    liegend: { fuellung: 0.5, gefaelle: 1, gefaelle_min: 0.5, v_min: 0.5, v_max: 2.5, kb: 1.0 },
    // Grundleitung außerhalb des Gebäudes: mehr Füllung erlaubt, dafür schneller
    aussen: { fuellung: 0.7, v_min: 0.7 },
    // Anschlussleitung mit Belüftung: größte Länge und größter Höhenunterschied in m
    belueftet: { laenge: 10, hoehe: 3 },
    // Fallleitung, die seitlich versetzt weiterläuft (Stand Normentwurf 2025, die fertige Norm kann abweichen).
    // versatz: bis dahin nur kleiner Versprung · lang, sehr_lang: Länge der Fallleitung darüber · kurz: zu kurz für Anschlüsse
    // frei: m ohne Anschluss [vor dem oberen Bogen, danach, vor dem unteren Bogen, danach]
    verzug: { versatz: 1, lang: 10, sehr_lang: 22, kurz: 2, frei: [2, 1, 1, 1] },
  },
  regen: {
    r: 300,                     // l/(s·ha), Berechnungsregen. Annahme (Hamburg 258, München 335): örtlichen Wert (KOSTRA-DWD) eintragen
    r_not: null,                // l/(s·ha), Jahrhundertregen für den Notüberlauf, örtlicher Wert
    c: { dach: 1, kiesdach: 0.8, gruendach: 0.5, gruendach_dick: 0.2, asphalt: 1, pflaster: 0.9, pflaster_fugen: 0.7, kies: 0.7, rasen: 0.2 },
    fall_fuellung: 0.33, fall_kb: 0.25, // Regenfallleitung: Füllungsgrad, Rauheit in mm
    fuellung: 0.7,              // liegende Regen- und Mischwasserleitungen
  },
  zirkulation: {
    verlust_keller: 11, verlust_schacht: 7, // W/m, gedämmte Warmwasserleitung
    abkuehlung: 2,              // K vom Speicher bis zum Anschluss der Zirkulation
    v_max: 0.5, v_fern: 0.3,    // m/s, Sammelleitung und einzelner Ast
    di_min: 10, zuschlag: 0.3,  // mm; Einzelwiderstände
    dp_rueckfluss: 30,          // mbar, Rückflussverhinderer
  },
  trinkwasser: {
    // V̇_S = a · (ΣV̇_R)^b − c
    spitze: {
      wohnen: [1.48, 0.19, 0.94], seniorenheim: [1.48, 0.19, 0.94], pflegeheim: [1.4, 0.14, 0.92], hotel: [0.7, 0.48, 0.13],
      schule: [0.91, 0.31, 0.38], buero: [0.91, 0.31, 0.38], krankenhaus: [0.75, 0.44, 0.18],
    },
    spitze_von: 0.2, spitze_bis: 500,
    // false: ΣV̇_R zählt alle Entnahmestellen (sichere Seite). true: je Nutzungseinheit nur die beiden größten.
    summe_je_einheit_begrenzt: false,
    v_max: 2.0,                 // m/s; mehr nur bei kurzer Entnahme und strömungsgünstigen Armaturen
    einzel_anteil: 0.5,         // Anteil der Einzelwiderstände am Gesamtverlust (40 bis 60 %)
    versorgungsdruck: 4.0,      // bar, Mindestdruck am Hausanschluss: beim Versorger erfragen
    dp_zaehler: 0.65, dp_filter: 0.2, dp_erwaermer: 0.2, dp_durchlauferhitzer: 0.8, // bar
    temp_kalt: 10, temp_warm: 60,
    liter_warm_max: 3,          // Wasserinhalt bis zur Zapfstelle ohne Zirkulation
    rohr: "verbund",
  },
  heizung: {
    vorlauf: 55, spreizung: 10,
    r_max: 100,                 // Pa/m
    v_anbindung: 0.3, v_verteilung: 0.5, v_strang: 0.8, // m/s
    einzel_zuschlag: 0.3,       // auf die Rohrreibung (Bögen, T-Stücke)
    dp_ventil: 100, dp_erzeuger: 0, // mbar
    rohr: "kupfer",
  },
  fbh: {
    vorlauf: 35, spreizung_min: 5, spreizung_max: 10,
    abstaende: [300, 250, 200, 150, 100], // mm, der größte passende gewinnt
    ueberdeckung: 45, lambda_estrich: 1.2,
    belag: 0.1,                 // R_λ,B in m²K/W, wenn am Raum nichts steht
    belag_bad: 0.01,
    belag_max: 0.15,
    oberflaeche: { wohnen: 29, bad: 33, rand: 35 }, // °C, höchste Temperatur an der Oberfläche
    alpha: 10.8,                // W/(m²K), Übergang Boden an Raum
    alpha_unten: 5.9,           // W/(m²K), Decke darunter
    daemmung: 0.75,             // m²K/W unter dem Rohr, über beheizten Räumen
    decke: 0.1,                 // m²K/W, Rohdecke mit Putz (Annahme)
    temp_unten: 20,
    // Liegt darunter kein beheizter Raum: Mindestdämmung in m²K/W und angenommene Temperatur in °C
    unten: { unbeheizt: { daemmung: 1.25, temp: 10 }, erdreich: { daemmung: 1.25, temp: 10 }, aussenluft: { daemmung: 2.0, temp: -10 } },
    kreis_max: 100,             // m einschließlich Anbindung
    dp_max: 200,                // mbar je Heizkreis
    belegt: 0.9,                // Anteil der Raumfläche mit Rohr (Annahme: ohne Einbauten und Randstreifen)
    anbindung: 5,               // m einfacher Weg, wenn nicht gezeichnet
    rohr: "fbh16",
    kh_tabelle: {},             // eigene K_H-Werte, z. B. { "150": [K_H bei Belag 0, 0.05, 0.10, 0.15] }; leer = gerechnet
  },
  // Ausdehnungsgefäße. Drücke in bar Überdruck
  ausdehnung: {
    prozent: { 40: 0.72, 50: 1.15, 60: 1.66, 70: 2.24, 80: 2.88, 90: 3.58, 100: 4.34 }, // Wasser ab 10 °C
    heizung: {
      temp_min: 70,             // °C, gerechnet wird mindestens damit (Annahme: Störfall, Warmwasserladung)
      vordruck_zuschlag: 0.3, vordruck_min: 1.0, fuell_zuschlag: 0.3,
      ventil: 3, ventil_abstand: 0.5,
      vorlage_anteil: 0.005, vorlage_min: 3, klein_bis: 15, klein_vorlage: 0.2, // Wasservorlage; kleine Gefäße: Anteil ihrer Größe
      liter_je_kw: 9,           // Plattenheizkörper, je kW Normleistung
      leitung: [[20, 12], [350, 20], [2100, 25], [3600, 32]], // Ausdehnungsleitung bis 10 m: [bis kW, Innendurchmesser mm]
      temp_gefaess: 70,         // °C, darüber gehört ein Vorschaltgefäß davor
      reihe: [8, 12, 18, 25, 35, 50, 80, 100, 140, 200, 250, 300, 400, 500, 600, 800, 1000], // handelsüblich (Annahme)
    },
    trinkwasser: {
      temp: 60, ruhedruck: 4, ventil: 10,
      vordruck_abstand: 0.2, ende_anteil: 0.8, ruhe_max: 0.67, zuschlag: 1.03, // so eingestellt, dass die Tabelle der Quelle herauskommt
      reihe: [8, 12, 18, 25, 33, 60, 80, 100, 200, 300, 400, 500], // handelsüblich (Annahme)
    },
  },
  // Wärmedehnung. Je Rohrart stehen dehnung und bogen unten bei rohre
  dehnung: { einbau: 10, grenze: 10 }, // °C beim Einbau (Annahme); m, ab dieser geraden Länge braucht es einen Ausgleich
  // Warmwasserspeicher: Bedarf je Wohnung nach dem Verfahren der DIN 4708
  speicher: {
    temp: 60,
    personen: { 1: 2, 2: 2, 2.5: 2.3, 3: 2.7, 3.5: 3.1, 4: 3.5, 4.5: 3.9, 5: 4.3, 5.5: 4.6, 6: 5, 6.5: 5.4, 7: 5.6 }, // je Zimmerzahl
    klein_bis: 2, klein_personen: 2.5, // gibt es im Haus nur so kleine Wohnungen, wird mit mehr Personen gerechnet
    bedarf: { wanne: 5820, wanne_gross: 6510, dusche: 3660, dusche_spar: 1630, dusche_luxus: 7320 }, // Wh je Benutzung
    normal_personen: 3.5,       // Normalwohnung: 3,5 Personen und eine Badewanne
    temp_faktor: { 45: 0.3, 50: 0.55, 55: 0.75, 60: 1 }, // was von der Leistungskennzahl bei kälterem Speicher bleibt
    // [Liter, Leistungskennzahl, Heizleistung in kW] bei 70 °C Heizwasser. 1000: Wert des Speichers mit 910 l
    reihe: [[160, 2.2, 19], [200, 3.5, 19], [300, 8.7, 23], [500, 16.5, 33], [750, 25, 54], [1000, 39, 54]],
    grossanlage: 400, liter_tag: [30, 50], // l; l je Person und Tag mit 45 °C
  },
  // Pufferspeicher an der Wärmepumpe
  puffer: {
    liter_kw: 20,   // l je kW, Faustwert
    mindest_kw: 3,  // l je kW, die immer durchströmt sein müssen
    sperrzeit: 0,   // h, in denen der Stromversorger abschaltet
    reihe: [50, 80, 100, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000], // handelsüblich (Annahme)
  },
  // Rohre: dehnung in mm je m und K, bogen = Beiwert für den Schenkel eines Dehnungsbogens, k in mm, reihe: [DN, Bezeichnung (außen x Wand), Innendurchmesser mm], gewerke: wofür es zur Auswahl steht.
  // Abwasser wird mit den kleineren Mindest-Innendurchmessern aus abwasser.di gerechnet, die Reihe sagt nur, welche Nennweiten es gibt.
  rohre: {
    verbund: { name: "Verbundrohr", gewerke: ["trinkwasser", "heizung"], dehnung: 0.026, bogen: 23.3, k: 0.007, reihe: [[12, "16x2,0", 12], [15, "20x2,0", 16], [20, "26x3,0", 20], [25, "32x3,0", 26], [32, "40x3,5", 33], [40, "50x4,0", 42], [50, "63x4,5", 54]] },
    kupfer: { name: "Kupferrohr", gewerke: ["trinkwasser", "heizung"], dehnung: 0.017, bogen: 32, k: 0.0015, reihe: [[10, "12x1", 10], [12, "15x1", 13], [15, "18x1", 16], [20, "22x1", 20], [25, "28x1,5", 25], [32, "35x1,5", 32], [40, "42x1,5", 39], [50, "54x2", 50], [65, "64x2", 60], [65, "76,1x2", 72.1], [80, "88,9x2", 84.9], [100, "108x2,5", 103]] },
    edelstahl: { name: "Edelstahlrohr", gewerke: ["trinkwasser", "heizung"], dehnung: 0.017, bogen: 32, k: 0.0015, reihe: [[12, "15x1,0", 13], [15, "18x1,0", 16], [20, "22x1,2", 19.6], [25, "28x1,2", 25.6], [32, "35x1,5", 32], [40, "42x1,5", 39], [50, "54x1,5", 51], [65, "76,1x2,0", 72.1], [80, "88,9x2,0", 84.9], [100, "108x2,0", 104]] },
    cstahl: { name: "C-Stahl-Pressrohr", gewerke: ["heizung"], dehnung: 0.012, bogen: 20.5, k: 0.01, reihe: [[10, "12x1,2", 9.6], [12, "15x1,2", 12.6], [15, "18x1,2", 15.6], [20, "22x1,5", 19], [25, "28x1,5", 25], [32, "35x1,5", 32], [40, "42x1,5", 39], [50, "54x1,5", 51], [65, "76,1x2,0", 72.1], [80, "88,9x2,0", 84.9], [100, "108x2,0", 104]] },
    ppr: { name: "PP-R-Rohr", gewerke: ["trinkwasser"], dehnung: 0.18, bogen: 21.2, k: 0.007, reihe: [[12, "16x2,2", 11.6], [15, "20x2,8", 14.4], [20, "25x3,5", 18], [25, "32x4,4", 23.2], [32, "40x5,5", 29], [40, "50x6,9", 36.2], [50, "63x8,6", 45.8]] },
    stahl: { name: "Stahlrohr (Gewinderohr)", gewerke: ["heizung"], dehnung: 0.012, bogen: 20.5, k: 0.045, reihe: [[10, "17,2x2,35", 12.5], [15, "21,3x2,65", 16], [20, "26,9x2,65", 21.6], [25, "33,7x3,25", 27.2], [32, "42,4x3,25", 35.9], [40, "48,3x3,25", 41.8], [50, "60,3x3,65", 53], [65, "76,1x3,65", 68.8], [80, "88,9x4,05", 80.8], [100, "114,3x4,5", 105.3]] },
    ht: { name: "HT-Rohr", gewerke: ["abwasser"], reihe: [[40, "40x1,8", 36.4], [50, "50x1,8", 46.4], [70, "75x1,9", 71.2], [90, "90x2,2", 85.6], [100, "110x2,7", 104.6], [125, "125x3,1", 118.8], [150, "160x3,9", 152.2]] },
    kg: { name: "KG-Rohr", gewerke: ["abwasser"], reihe: [[100, "110x3,2", 103.6], [125, "125x3,2", 118.6], [150, "160x4,0", 152], [200, "200x4,9", 190.2]] },
    pe: { name: "PE-Abflussrohr", gewerke: ["abwasser"], reihe: [[40, "40x3,0", 34], [50, "50x3,0", 44], [56, "56x3,0", 50], [70, "75x3,0", 69], [90, "90x3,5", 83], [100, "110x4,2", 101.6], [125, "125x4,8", 115.4], [150, "160x6,2", 147.6], [200, "200x7,7", 184.6]] },
    sml: { name: "SML-Gussrohr", gewerke: ["abwasser"], dn_dazu: [80], reihe: [[40, "48x3,0", 42], [50, "58x3,5", 51], [70, "78x3,5", 71], [80, "83x3,5", 76], [100, "110x3,5", 103], [125, "135x4,0", 127], [150, "160x4,0", 152], [200, "210x5,0", 200]] },
    silent: { name: "Schallschutzrohr", gewerke: ["abwasser"], reihe: [[56, "56x3,2", 49.6], [70, "75x3,6", 67.8], [90, "90x5,5", 79], [100, "110x6,0", 98], [125, "135x6,0", 123], [150, "160x7,0", 146]], dn_dazu: [56] },
    fbh14: { name: "Heizrohr 14x2", k: 0.007, da: 14, di: 10, lambda: 0.35 },
    fbh16: { name: "Heizrohr 16x2", k: 0.007, da: 16, di: 12, lambda: 0.35 },
    fbh17: { name: "Heizrohr 17x2", k: 0.007, da: 17, di: 13, lambda: 0.35 },
    fbh20: { name: "Heizrohr 20x2", k: 0.007, da: 20, di: 16, lambda: 0.35 },
  },
  // Gegenstände. du l/s, dn Einzelanschluss, vr l/s kalt/warm, p Mindestfließdruck in bar,
  // gruppe: zweiter Gegenstand derselben Gruppe zählt in einer Nutzungseinheit nicht mit
  gegenstaende: {
    waschtisch: { name: "Waschtisch", du: 0.5, dn: 40, kalt: 0.07, warm: 0.07, p: 1, gruppe: "waschen" },
    doppelwaschtisch: { name: "Doppelwaschtisch", du: 1.0, dn: 50, kalt: 0.14, warm: 0.14, p: 1, gruppe: "waschen" },
    handwaschbecken: { name: "Handwaschbecken", du: 0.5, dn: 40, kalt: 0.07, warm: 0, p: 1, gruppe: "waschen" },
    bidet: { name: "Bidet", du: 0.5, dn: 40, kalt: 0.07, warm: 0.07, p: 1, gruppe: "wc" },
    dusche: { name: "Dusche", du: 0.6, dn: 50, kalt: 0.15, warm: 0.15, p: 1, gruppe: "baden" },
    wanne: { name: "Badewanne", du: 0.8, dn: 50, kalt: 0.15, warm: 0.15, p: 1, gruppe: "baden" },
    wc: { name: "WC (6 l)", du: 2.0, dn: 80, kalt: 0.13, warm: 0, p: 0.5, gruppe: "wc", wc: true },
    wc45: { name: "WC (4,5 l)", du: 1.8, dn: 80, kalt: 0.13, warm: 0, p: 0.5, gruppe: "wc", wc: true },
    wc9: { name: "WC (9 l)", du: 2.5, dn: 100, kalt: 0.13, warm: 0, p: 0.5, gruppe: "wc", wc: true },
    urinal: { name: "Urinal", du: 0.8, dn: 50, kalt: 0.3, warm: 0, p: 1, gruppe: "wc" },
    spuele: { name: "Küchenspüle", du: 0.8, dn: 50, kalt: 0.07, warm: 0.07, p: 1, kueche: true },
    geschirrspueler: { name: "Geschirrspüler", du: 0.8, dn: 50, kalt: 0.07, warm: 0, p: 0.5 },
    waschmaschine: { name: "Waschmaschine (bis 6 kg)", du: 0.8, dn: 50, kalt: 0.15, warm: 0, p: 0.5 },
    waschmaschine12: { name: "Waschmaschine (bis 12 kg)", du: 1.5, dn: 56, kalt: 0.15, warm: 0, p: 0.5 },
    ausguss: { name: "Ausgussbecken", du: 0.8, dn: 50, kalt: 0.15, warm: 0.15, p: 1 },
    bodenablauf: { name: "Bodenablauf", du: 0.8, dn: 50, kalt: 0, warm: 0, p: 0 }, // DN 70: 1,5 l/s, DN 100: 2,0 l/s
    dachablauf: { name: "Dachablauf", c: 1, dn: 100 },
    hofablauf: { name: "Hofablauf", c: 1, dn: 100 },
    wc_stand: { name: "WC bodenstehend (6 l)", du: 2.0, dn: 100, kalt: 0.13, warm: 0, p: 0.5, gruppe: "wc", wc: true },
    wc_barrierefrei: { name: "WC barrierefrei (6 l)", du: 2.0, dn: 80, kalt: 0.13, warm: 0, p: 0.5, gruppe: "wc", wc: true },
    waschtisch_barrierefrei: { name: "Waschtisch barrierefrei", du: 0.5, dn: 40, kalt: 0.07, warm: 0.07, p: 1, gruppe: "waschen" },
    dusche_rinne: { name: "Bodengleiche Dusche", du: 0.6, dn: 50, kalt: 0.15, warm: 0.15, p: 1, gruppe: "baden" },
    dusche_stoepsel: { name: "Dusche mit Stöpsel", du: 0.8, dn: 50, kalt: 0.15, warm: 0.15, p: 1, gruppe: "baden" },
    wanne_frei: { name: "Badewanne freistehend", du: 0.8, dn: 50, kalt: 0.15, warm: 0.15, p: 1, gruppe: "baden" },
    wanne_eck: { name: "Eckbadewanne", du: 0.8, dn: 50, kalt: 0.15, warm: 0.15, p: 1, gruppe: "baden" },
    urinal_druck: { name: "Urinal mit Druckspüler", du: 0.5, dn: 50, kalt: 0.3, warm: 0, p: 1, gruppe: "wc" },
    urinal_trocken: { name: "Urinal ohne Wasser", du: 0.1, dn: 50, kalt: 0, warm: 0, p: 0 },
    spuele_gs: { name: "Küchenspüle mit Geschirrspüler", du: 0.8, dn: 50, kalt: 0.14, warm: 0.07, p: 1, kueche: true },
    bodenablauf70: { name: "Bodenablauf DN 70", du: 1.5, dn: 70, kalt: 0, warm: 0, p: 0 },
    bodenablauf100: { name: "Bodenablauf DN 100", du: 2.0, dn: 100, kalt: 0, warm: 0, p: 0 },
    kellerablauf: { name: "Kellerablauf DN 100", du: 2.0, dn: 100, kalt: 0, warm: 0, p: 0 },
    bodenrinne: { name: "Bodenrinne, Ablauf DN 100", du: 2.0, dn: 100, kalt: 0, warm: 0, p: 0 },
    // annahme: In den Tabellen gibt es dafür keinen eigenen Wert. Die App nennt diese Gegenstände beim Rechnen.
    waschrinne: { name: "Waschrinne (3 Plätze)", du: 1.5, dn: 50, kalt: 0.21, warm: 0.21, p: 1, annahme: "3 Waschtische" },
    trinkbrunnen: { name: "Trinkbrunnen", du: 0.5, dn: 40, kalt: 0.07, warm: 0, p: 1, annahme: "wie ein Waschtisch" },
    urinalrinne: { name: "Urinalrinne (3 Plätze)", du: 0.6, dn: 50, kalt: 0.3, warm: 0, p: 1, annahme: "3 Plätze zu 0,2 l/s" },
    gewerbespuele: { name: "Gewerbespüle (2 Becken)", du: 1.6, dn: 50, kalt: 0.15, warm: 0.15, p: 1, kueche: true, annahme: "2 Küchenspülen" },
    trockner: { name: "Wäschetrockner", du: 0.5, dn: 40, kalt: 0, warm: 0, p: 0, annahme: "wie ein Waschtisch" },
    ablauftrichter: { name: "Ablauftrichter", du: 0.5, dn: 40, kalt: 0, warm: 0, p: 0, annahme: "wie ein Waschtisch" },
    steckbecken: { name: "Steckbeckenspüler", du: 2.0, dn: 100, kalt: 0.15, warm: 0.15, p: 1, wc: true, annahme: "wie ein WC mit 6 l" },
    attikaablauf: { name: "Attikaablauf", c: 1, dn: 100 },
    dachrinne: { name: "Dachrinne", c: 1, dn: 100 },
    balkonablauf: { name: "Balkonablauf", c: 1, dn: 70 },
    entwaesserungsrinne: { name: "Entwässerungsrinne", c: 1, dn: 100 },
    strassenablauf: { name: "Straßenablauf", c: 1, dn: 150 },
    lichtschachtablauf: { name: "Ablauf Lichtschacht", c: 1, dn: 100 },
    aussenzapfstelle: { name: "Außenzapfstelle", du: 0, dn: 0, kalt: 0.3, warm: 0, p: 0.5, dauer: true },
  },
};

// Woher stammt welcher Block (Anzeige in der App)
export const HERKUNFT = [
  { block: "abwasser", titel: "Abwasser: Innendurchmesser, Belastung je DN, Abflusskennzahl", quellen: ["sbz_abwasser", "jade"] },
  { block: "abwasser.liegend", titel: "Abwasser: liegende Leitungen (gerechnet nach Prandtl-Colebrook)", quellen: ["geberit_abwasser", "sbz_gefaelle"] },
  { block: "abwasser.aussen", titel: "Abwasser: Grundleitung außerhalb des Gebäudes", quellen: ["sbz_abwasser", "jade"] },
  { block: "abwasser.belueftet", titel: "Abwasser: Grenzen der belüfteten Anschlussleitung", quellen: ["sbz_abwasser11", "jade"] },
  { block: "abwasser.verzug", titel: "Abwasser: seitlich versetzte Fallleitung, nach dem Entwurf von 2025", quellen: ["tga_entwurf", "haustec_entwurf"] },
  { block: "trinkwasser.spitze", titel: "Trinkwasser: Formel für den Spitzendurchfluss", quellen: ["ksb", "kemper"] },
  { block: "trinkwasser", titel: "Trinkwasser: Geschwindigkeit, Zähler, Einzelwiderstände, Nutzungseinheit", quellen: ["shkprofi", "ksb"] },
  { block: "regen", titel: "Regenwasser: Abflussbeiwerte, Füllungsgrad, Notüberlauf; die Regenspende ist eine Annahme", quellen: ["sbz_regen", "frankenthal", "sita", "annahme"] },
  { block: "zirkulation", titel: "Zirkulation: Wärmeverlust, Abkühlung, Geschwindigkeit", quellen: ["sbz_zirkulation", "sbz_zirk_kurz"] },
  { block: "gegenstaende", titel: "Gegenstände: Abfluss und Litermenge", quellen: ["sbz_abwasser", "jade", "ksb"] },
  { block: "heizung", titel: "Heizung: Geschwindigkeiten; Druckgefälle 100 Pa/m und Zuschlag sind Faustwerte", quellen: ["geberit_heizung", "annahme"] },
  { block: "fbh", titel: "Fußbodenheizung: Grenzen und Aufbau; Wärmeabgabe wird aus der Wärmeleitung im Estrich gerechnet", quellen: ["tece", "uponor", "annahme"] },
  { block: "fbh.unten", titel: "Fußbodenheizung: Dämmung je nach Lage; die Temperaturen darunter sind Annahmen", quellen: ["tece", "annahme"] },
  { block: "ausdehnung", titel: "Ausdehnungsgefäße: Ausdehnung, Vordruck, Wasservorlage; Gefäßgrößen und Mindesttemperatur sind Annahmen", quellen: ["bosy_gefaess", "annahme"] },
  { block: "dehnung", titel: "Wärmedehnung: Grenze für gerade Strecken, Dehnung je Rohrart, Dehnungsbogen aus Kupfer und Stahl; Einbau bei 10 °C ist eine Annahme", quellen: ["bosy_dehnung", "annahme"] },
  { block: "dehnung", titel: "Wärmedehnung: Dehnungsbogen aus Verbundrohr und PP-R, aus dem Biegeschenkel für die halbe Dehnung umgerechnet", quellen: ["sbz_dehnung"] },
  { block: "speicher", titel: "Warmwasserspeicher: Personen je Wohnung, Bedarf je Benutzung, Speichertemperatur", quellen: ["bosy_warmwasser"] },
  { block: "speicher.reihe", titel: "Warmwasserspeicher: Leistungskennzahl je Größe, Beispiel eines Herstellers", quellen: ["viessmann_speicher"] },
  { block: "puffer", titel: "Pufferspeicher: warum er nötig ist und wie er angeschlossen wird", quellen: ["bosy_puffer"] },
  { block: "puffer", titel: "Pufferspeicher: 20 l je kW und mindestens 3 l je kW, bosy-online nennt dafür keine Zahl; die Größen im Handel sind eine Annahme", quellen: ["ikz_puffer", "vdz_puffer", "annahme"] },
  { block: "rohre", titel: "Rohrmaße und Rauheiten", quellen: ["handel", "kemper", "aquatherm", "gewinderohr", "ostendorf_ht", "ostendorf_kg", "wavin_pe", "dueker", "geberit_db20"] },
];

const istObjekt = (x) => x && typeof x === "object" && !Array.isArray(x);
const VERBOTEN = new Set(["__proto__", "constructor", "prototype"]);
function mische(a, b) {
  if (!istObjekt(b)) return b == null ? a : b;
  const o = { ...(istObjekt(a) ? a : {}) };
  for (const [k, v] of Object.entries(b)) if (!VERBOTEN.has(k) && v != null) o[k] = mische(o[k], v);
  return o;
}
export function werteMischen(eigene) { return mische(WERTE_STANDARD, eigene || {}); }

// Gegen Tippfehler in der Werte-Datei: gleiche Art (Zahl, Liste, Text …) wie im Startwert
export function werteFehler(eigene) {
  if (!istObjekt(eigene)) return ["Die Datei enthält keine Rechenwerte."];
  const f = [];
  const pruefe = (soll, ist, pfad) => {
    for (const [k, v] of Object.entries(ist)) {
      if (pfad === "" && k === "_geprueft") { if (!Array.isArray(v)) f.push("_geprueft muss eine Liste sein."); continue; }
      if (k.startsWith("_")) continue;
      const p = pfad ? pfad + "." + k : k, s = soll && soll[k];
      if (s === null) { if (v !== null && typeof v !== "number") f.push(`„${p}“ muss eine Zahl sein.`); continue; }
      if (p === "fbh.kh_tabelle") { if (!istObjekt(v) || Object.values(v).some((z) => !Array.isArray(z) || z.length !== 4 || !z.every((y) => y > 0))) f.push("„fbh.kh_tabelle“ braucht je Abstand vier Zahlen größer 0."); continue; }
      const frei = ["gegenstaende", "rohre"].includes(pfad); // hier dürfen neue Einträge dazukommen
      if (s === undefined) {
        if (frei && istObjekt(v)) continue;
        if (/^\d+$/.test(k) || (pfad && istObjekt(soll) && Object.values(soll).every((x) => typeof x === typeof v && Array.isArray(x) === Array.isArray(v)))) continue;
        f.push(`„${p}“ ist unbekannt.`); continue;
      }
      if (istObjekt(s)) { if (istObjekt(v)) pruefe(s, v, p); else f.push(`„${p}“ hat die falsche Form.`); }
      else if (Array.isArray(s) !== Array.isArray(v) || (!Array.isArray(s) && typeof s !== typeof v)) f.push(`„${p}“ hat die falsche Form.`);
      else if (typeof v === "number" && !(Number.isFinite(v) && (v >= 0))) f.push(`„${p}“ muss eine Zahl ab 0 sein.`);
      else if (Array.isArray(v) && Array.isArray(s) && typeof s[0] === "number" && (!v.length || !v.every((x) => Number.isFinite(x)))) f.push(`„${p}“ darf nur Zahlen enthalten.`);
    }
  };
  pruefe(WERTE_STANDARD, eigene, "");
  return f;
}
export function istGeprueft(eigene, block) {
  return !!(eigene && Array.isArray(eigene._geprueft) && eigene._geprueft.some((g) => block === g || block.startsWith(g + ".")));
}
