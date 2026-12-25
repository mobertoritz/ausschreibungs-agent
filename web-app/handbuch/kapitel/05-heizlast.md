# Heizlast

{{wo: | „Projekte“ → „Heizlast“}}

Aus einem Grundriss wird eine raumweise Heizlast nach DIN EN 12831-1. Die KI liest den Plan ab, du prüfst, und fester Programmcode rechnet. Gleiche Eingaben ergeben immer dasselbe Ergebnis.

## Projekt anlegen und Plan hochladen

Bei Anfragen per Mail legt der Projekt-Agent das Projekt selbst an. Von Hand:

1. „＋ Neues Projekt“ klicken, Name, Kunde und Adresse eintragen, „Anlegen“.
2. „＋ Plan hochladen“ klicken und PDF oder Foto wählen. Am besten ist ein PDF direkt aus dem Zeichenprogramm.
3. Je Geschoss einen Plan hochladen.

„Beispiel laden“ füllt das Projekt mit einem erfundenen Haus, zum Ausprobieren.

## Plan mit KI auslesen

{{bild: ki-auslesen | Vor dem Auslesen | mittel}}

1. „✨ Mit KI auslesen“ klicken.
2. Einen Hinweis eintragen, wenn etwas nicht im Plan steht, zum Beispiel „Keller unbeheizt“.
3. Starten und warten, bis die Raumliste erscheint. Die Seite dabei offen lassen.

Danach stehen alle Räume mit Flächen, Wänden und Fenstern in der Liste. Was die KI nicht sicher lesen konnte, ist orange.

**War das vorige Ergebnis besser?** Unter ⋯ holt „Raumliste von vor dem Auslesen“ den alten Stand zurück.

{{bild: heizlast-mehr | Das Menü ⋯ im Projekt | schmal}}

Wie die KI arbeitet und was sie kostet, steht in {{titel: Grundrisse auslesen}}.

## Ohne KI

Räume lassen sich auch von Hand eintragen: „＋ Raum“ ganz unten, dann im Raum „＋ Bauteil“. Gibt es mehrere gleiche Räume, hilft „Raum kopieren“.

## Angaben zum ganzen Haus

{{bild: heizlast-gebaeude | Gebäude und Bauteile | mittel}}

„Gebäude und Bauteile“ aufklappen. Am wichtigsten sind:

- **Norm-Außentemperatur** des Ortes
- **Baujahr**, daraus schlägt die App U-Werte vor
- **Luftdichtheit** und **Wärmebrücken**
- was **unter** dem untersten und **über** dem obersten beheizten Geschoss liegt
- **Wandmaße:** Standard sind Innenmaße. Mit Außenmaßen nach Beiblatt 1 zeigt die App beide Ergebnisse im Vergleich.

Fehlt etwas, fragt die Prüfliste oben unter „Kurz ergänzen“ danach.

## Räume prüfen

{{bild: heizlast-raum | Ein Raum mit allen Bauteilen | breit}}

1. Den Raum anklicken, er klappt auf.
2. Nutzung, Fläche, Höhe und Maße mit dem Plan vergleichen.
3. Bauteile prüfen: Wo grenzt die Wand an? Stimmt die Länge? Stimmen die Fenster?
4. „+F“ ergänzt ein Fenster in der Wand, „+T“ eine Tür, ✕ löscht die Zeile.
5. „von mir geprüft“ anhaken.

Graue Zahlen sind übernommene Werte, zum Beispiel aus „Gebäude und Bauteile“. Trägst du etwas ein, gilt dein Wert nur für diesen Raum.

{{bild: heizlast-unsicher | Unsicherer Wert mit dem Grund | mittel}}

Orange Hinweise nennen den Grund. Wert prüfen, dann „✓ stimmt“ klicken.

## Heizlast in den Grundriss schreiben

{{wo: | „✏️ Im Grundriss“}}

{{bild: im-grundriss | Jeder Raum bekommt einen Stempel | breit}}

1. **Raum wählen.** Nach jedem Klick springt die Auswahl zum nächsten Raum.
2. **Stempel setzen:** in den Raum klicken.
3. **Umriss zeichnen:** Ecken anklicken, [[Eingabe]] schließt. Dann ist die Raumform auch in DXF und IFC richtig.
4. **Maßstab:** zwei Punkte mit bekanntem Abstand anklicken und die Länge in Metern eingeben.
5. **Bild** speichert den Plan mit Stempeln.
{: .nr .zwei}

„Fertig“ schließt das Fenster. Die Stempel stehen danach auch im Bericht.

## Heizkörper und Abgleich

{{wo: | im Projekt ganz unten „Heizkörper und Abgleich“}}

Reichen die vorhandenen Heizkörper für eine Wärmepumpe? Und wie muss der Monteur die Ventile einstellen?

{{bild: heizkoerper | Raum für Raum: reicht, knapp oder zu klein | breit}}

1. Vorlauf und Spreizung oben eintragen.
2. „Jedem Raum einen Heizkörper anlegen“ klicken.
3. Typ, Höhe und Länge je Heizkörper eintragen. Steht die Leistung im Datenblatt, gehört sie ins Feld „Norm W“.
4. Ergebnis lesen: Hinter jedem Raum steht „reicht“, „knapp“ oder „zu klein“, dazu ein Vorschlag zum Tausch.
5. „Vorlauf auf … setzen“ übernimmt die Temperatur, bei der alle Räume warm werden.
6. Für Einstellwerte unter „Ventile und Stufen …“ das Ventil mit seinen Stufen aus dem Datenblatt anlegen.
7. „📄 Monteur-Blatt (PDF)“ druckt alle Einstellungen.

## Bericht und Dateien

{{bild: heizlast-bericht | Der Bericht vor dem Herunterladen | mittel}}

„📄 Bericht“ zeigt das PDF. Darin steht „Entwurf“, solange die Rechenwerte nicht als geprüft eingetragen sind, und „unvollständig“, solange Angaben fehlen.

{{bild: heizlast-export | Export | schmal}}

| Export | Wofür |
|---|---|
| Excel-Tabelle | für Kunden und zum Weiterrechnen |
| DXF für CAD | Grundriss mit Heizlast je Raum |
| IFC | für Rohrnetz- und BIM-Programme |
| Raumliste CSV | einfache Liste |

## Ergebnis senden

„📤 Ergebnis senden“ öffnet die Mail an den Kunden, siehe {{titel: Ergebnis und Rechnung senden}}. Hast du das Ergebnis anders übergeben, wähle ⋯ → „Als geliefert markieren (ohne Mail)“.

## Rechenwerte einmal prüfen

{{wo: | „Heizlast“ → „Rechenwerte“}}

{{bild: rechenwerte | Startwerte sind grau, orange heißt besonders prüfen | mittel}}

Hier stehen alle Zahlen, mit denen gerechnet wird: Innentemperaturen, Zuschläge, Luftwechsel und Faktoren. Die Startwerte stammen aus öffentlichen Quellen.

1. Werte mit deiner Norm vergleichen, Abweichungen eintragen. Eine vorhandene Datei liest „Normwerte-Datei laden“ ein.
2. Ganz unten eintragen, dass du sie geprüft hast.
3. „Speichern“. Danach verschwindet der Hinweis „Entwurf“ im Bericht.

::: fehler
Die Heizlast zeigt nur einen Strich
: Es fehlen Angaben. Die Prüfliste nennt jede einzelne, meistens U-Werte oder die Außentemperatur.

Die beheizte Fläche passt nicht zur Angabe des Kunden
: Es fehlt ein Geschoss, oder ein Raum ist doppelt. Der Projekt-Agent weist darauf hin.

Der Bericht zeigt keine Werte im Grundriss
: Erst mit „✏️ Im Grundriss“ die Stempel setzen.
:::

# Zeiterfassung

{{wo: | Menü „Zeiterfassung“ | Alt + 6}}

{{bild: zeit | Uhr, Woche und offene Stunden | breit}}

1. **Tätigkeit:** Woran arbeitest du?
2. **Projekt oder Kunde.**
3. **Start.** Auch mit der Taste [[T]].
4. **Nachtragen,** was du vergessen hast.
5. **Eintrag** anklicken zum Ändern.
6. **Rechnung erstellen** aus offenen Stunden.
{: .nr .zwei}

## Zeit stoppen

{{bild: uhr-oben | Die laufende Uhr | klein}}

Die Uhr läuft oben auf jeder Seite weiter, auch wenn du den Browser schließt. Stoppen: Knopf neben der Uhr oder [[T]].

## Zeit nachtragen

{{bild: zeit-nachtragen | Von und Bis, oder nur die Dauer | schmal}}

1. „＋ Nachtragen“ klicken.
2. Tag und „Von“ eintragen, dann „Bis“ oder die Dauer, zum Beispiel `2:30`.
3. Projekt eintragen, „Speichern“.

Zeit, die der Kunde nicht bezahlen soll, bekommt den Stundensatz `0`. Sie steht dann als „ohne Berechnung“ in der Liste und zählt nicht zum Betrag. Ein leeres Feld heißt: Es gilt dein Standardsatz.

## Stunden abrechnen

{{bild: zeit-rechnung | Rechnung aus Stunden | mittel}}

Es gibt zwei Wege:

- **Mit Rechnung als PDF:** im Projekt unter „3. Rechnung“ auf „Aus Stunden“ klicken. Damit die Stunden dort ankommen, startest du die Uhr am besten im Projekt mit „⏱ Zeit starten“. Dann stimmt der Name.
- **Nur als Buchung:** hier „Rechnung erstellen“ klicken. Das legt unter „Geld“ eine offene Einnahme an und markiert die Stunden als abgerechnet. Eine Rechnung als PDF entsteht dabei nicht.

::: tipp
Die Rechnungsnummer ist schon ausgefüllt: Bei Planung ist es die nächste freie Nummer deiner RE-Reihe, bei einem anderen Bereich geht dessen letzte Nummer weiter. Eine Nummer, die es schon gibt, nimmt die App nicht an.
:::
