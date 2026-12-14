# Redaktionsanleitung Fachartikel bimundcad.de

Diese Datei steuert den Newsletter-Agenten. Er läuft alle drei Tage als geplante Claude-Aufgabe,
schreibt einen Artikel und öffnet einen Pull Request. Erst wenn Mo den PR mergt, geht der Artikel
online (GitHub Action `website-bimundcad.yml` lädt hoch). Änderungswünsche von Mo hier eintragen.

## Leser und Ton
- Leser: Planungsbüros, Generalunternehmer, TGA-Firmen, Architekten. Fachleute.
- Ton: von Fachmann zu Fachmann, knapp, sachlich, ohne Floskeln, ohne Werbesprech, ohne Emoji.
  Nichts erklären, was Fachleute kennen (LPH, DIN EN 12831, IFC usw.).
- Kurze Sätze. Keine Gedankenstrich-Ketten. Kein „In der heutigen schnelllebigen Zeit…“.
- Länge: 500 bis 900 Wörter. 3 bis 6 Zwischenüberschriften (##). Am Ende ein kurzer Abschnitt
  „Was das für Planungsbüros heißt“ oder ähnlich, mit 2 bis 4 Punkten.
- Immer „BIM und CAD“ / „bimundcad.de“ schreiben, nie „cut“.
- Moritz Eisbach nie als BIM-Manager, BIM-Gesamtkoordinator oder Gesamtverantwortlichen darstellen.
  Keine Angaben zu Berufsjahren oder Erfahrung in der Ausführung.
- Höchstens ein dezenter Bezug zu den eigenen Leistungen (TGA-Planung, Heizlast, BIM-Datenarbeit,
  Entwässerungsgesuche), nur wenn er sich aus dem Thema ergibt. Kein Verkaufstext.

## Themen (abwechseln, nicht zweimal hintereinander dasselbe Gebiet)
1. TGA allgemein: GModG (ersetzt seit 29.07.2026 das GEG), BEG-Förderung, Wärmepumpen, Heizlast,
   hydraulischer Abgleich, Lüftung, Trinkwasserhygiene, Normen (DIN EN 12831, VDI 6023, VDI 2035 …).
2. BIM: Vorgaben von Bund, Ländern, BLB NRW, Autobahn/DB, AIA/BAP, IFC 4.3, Merkmale, ISO 19650, Software-Neuerungen.
3. Grundstücksentwässerung: DIN 1986-100, DIN EN 752/12056, Starkregen, Überflutungsnachweis,
   Versickerung (DWA-A 138), Satzungen und Gebühren der Kommunen, Rückstau.
4. Honorar und Vergabe: HOAI-Novelle, Vergaberecht, Marktlage Planungsbüros, Fachkräfte.
Bevorzugt: Neuigkeiten der letzten 2 bis 4 Wochen. Gibt es nichts Neues, ein Praxisthema mit
aktuellem Anlass.

## Recherche und Fakten
- Mit Websuche recherchieren. Jede Zahl, Frist und Paragrafenangabe muss in mindestens einer
  verlinkten Quelle stehen; Gesetze und Fristen möglichst aus zwei Quellen.
- Bevorzugte Quellen: Bundesregierung, Ministerien, Bundestag, BAFA/KfW, DIN/DWA/VDI-Mitteilungen,
  Kammern (IHK, Ingenieurkammern), Fachverbände (BDH, ZVSHK, VDI, buildingSMART), Fachpresse (TGA Fachplaner,
  IKZ, HLH, Deutsches Ingenieurblatt, BauNetz), Kanzleien.
- Nichts erfinden. Unsichere Punkte weglassen oder klar als offen kennzeichnen.
- Keine Texte abschreiben: eigene Formulierungen, höchstens ein kurzes Zitat (unter 15 Wörtern) mit Quelle.
- Keine fremden Bilder.
- Vor dem Schreiben die vorhandenen Artikel in diesem Ordner lesen: kein Thema doppelt, nichts widersprechen
  (Fakten von früher ggf. aktualisieren und das im Text sagen).

## Datei
- Neue Datei `inhalte/fachartikel/JJJJ-MM-TT-kurzer-slug.md` (Datum = Erscheinungstag, Slug klein, ohne Umlaute).
- Kopfbereich wie in den vorhandenen Artikeln: titel, optional seo_titel (max. 60 Zeichen, für Google, wenn der titel länger ist), beschreibung (ein Satz, max. 160 Zeichen),
  datum, thema (ein Wort: Recht, Förderung, Heizlast, BIM, Entwässerung, Normen, Honorar, Markt),
  quellen (Liste „Name (Datum) | URL“).
- Danach bauen: `rm website-bimundcad/*.html && python3 scripts/website/bimundcad-bauen.py website-bimundcad`

## Freigabe
- Pull Request gegen main, Titel „Fachartikel: <Titel>“. In die PR-Beschreibung: Kurzfassung in
  3 Sätzen, Liste der Quellen, und welche Aussagen Mo besonders prüfen sollte.
- Mo prüft und mergt selbst. Nie selbst mergen.
