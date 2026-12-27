# Schema Abwasser

{{wo: x_schema | Leiste „Berechnung“, Knopf „Schema Abwasser“}}

Das Strangschema zeigt alle Fallstränge, Anschlüsse, Einbauteile und die Grundleitung übersichtlich nach Geschossen, mit Nennweiten und einer Tabelle der Abflüsse. {{u}}

Es gibt zwei Wege:

- **Aus dem Grundriss:** „Schema erzeugen“ klicken. Fertig.
- **Direkt zeichnen**, wenn es noch keinen Grundriss gibt: mit einem Fallstrang beginnen und Gegenstände anhängen.

## Im Schema weiterarbeiten

{{bild: sch-abwasser | Eine Waschmaschine wurde ergänzt | breit}}

1. Links einen Gegenstand wählen, auch über das Suchfeld. Dann im Geschoss an die gewünschte Stelle klicken, er hängt sich an den Strang.
2. Rechts die Werte des gewählten Teils: Gegenstand, Beschriftung, Anschlusswert, Dimension, Länge und Einbauteile.
3. Ausgeben als „DXF“ oder „PDF“.
{: .nr}

| Du willst | So geht’s |
|---|---|
| einen weiteren Strang | „Fallstrang“ oder „Regenstrang“ wählen und in die Zeichnung klicken |
| direkt in die Grundleitung | links unten „Direkt an die Grundleitung“ anhaken, dann setzen |
| Reihenfolge ändern | Teil anklicken, „Nach links“ oder „Nach rechts“ |
| Rückstauverschluss, Hebeanlage, Revision | Gruppe „Einbauteile“ aufklappen, dann auf Leitung oder Gegenstand klicken |
| etwas entfernen | anklicken, [[Entf]] |
| Geschosse ergänzen | nichts auswählen, rechts „Oben dazu“ oder „Unten dazu“ |

Ist nichts gewählt, stehen rechts die **Hinweise**: zum Beispiel fehlende Entlüftung, zu lange Anschlussleitung oder Abläufe unter der Rückstauebene. Dort trägst du auch Überschrift, Nutzung und Rückstauebene ein.

::: fehler
Über dem Schema steht „Der Grundriss wurde geändert“
: „Schema neu erzeugen“ klicken. Eigene Ergänzungen im Schema gehen dabei verloren, deshalb erst zum Schluss von Hand verfeinern.

Das Schema ist leer oder ein Gegenstand fehlt
: Er hängt im Grundriss an keinem Strang. Leitung bis zum Anschluss ziehen und neu erzeugen.
:::

# Schema Trinkwasser

{{wo: x_schema_tw | Leiste „Berechnung“, Knopf „Schema Trinkwasser“}}

Zeigt Hausanschluss, Speicher, Stränge für kalt, warm und Zirkulation und alle Zapfstellen, mit Nennweiten, Wandscheiben und einer Tabelle der Durchflüsse. Bedient wird es wie das Abwasserschema.

## Übliche Armaturen ergänzen

{{bild: sch-armaturen | Armaturen auf Knopfdruck | breit}}

Der Knopf (1) setzt Absperrventile an die Abzweige, Filter und Rückflussverhinderer an den Hausanschluss, Absperrung und Rückflussverhinderer vor den Speicher und die Pumpe in die Zirkulation. Das ist ein **Vorschlag**. {{u}} Einzelne Armaturen setzt du links unter „Einbauteile“.

Druck, Nutzung und Rohrart stellst du im Fenster „Berechnen“ ein.

# Schnitt

{{wo: x_schnitt | Leiste „Berechnung“, Knopf „Schnitt“}}

Zeigt das Haus von der Seite: Decken, Wände und Leitungen auf ihrer echten Höhe.

1. „Neuen Schnitt legen“ klicken.
2. Im Grundriss Anfang und Ende der Linie anklicken.
3. Auf die Seite klicken, in die du schaust.

| Einstellung | Bedeutung |
|---|---|
| Name | Buchstabe, zum Beispiel A für den Schnitt A–A |
| Blicktiefe | so weit hinter der Linie wird noch gezeigt |
| Andere Seite ansehen | dreht die Blickrichtung um |
| Leitungen hinter Wänden zeigen | sonst sind sie verdeckt |
| Beschriften | Nennweite und Unterkante an jeder Leitung |

Eine Leitung im Schnitt anklicken zeigt sie im Grundriss. Ausgabe als PDF oder DXF im gewählten Maßstab.

::: fehler
Zwischen Decke und Wand klafft eine Lücke
: Raumhöhe und Geschosshöhe passen nicht zusammen. Tafel, Reiter „Geschosse“, Boden und Höhe prüfen. Das Fenster weist darauf hin.

Der Schnitt ist fast leer
: Blicktiefe erhöhen oder die Linie näher an die Leitungen legen.
:::

# Wandansichten

{{wo: x_wandansicht | Leiste „Berechnung“, Knopf „Wandansichten“}}

Zeigt die Wände eines Raums von vorn: Gegenstände, Leitungen in und vor der Wand, Abstände und die Höhe jedes Anschlusses. Das ist der Plan für den Monteur im Bad.

{{bild: fen-wandansicht | Die Wände im Bad | breit}}

1. Raum wählen. Räume mit Sanitär stehen mit Anzahl in der Liste.
2. „PDF“ für diesen Raum, daneben „Alle Räume mit Sanitär als PDF“.
3. Maßstab, üblich sind 1:20 und 1:25.
{: .nr}

Alle Höhen gelten ab dem fertigen Fußboden. Gestrichelte Leitungen liegen in der Wand. „Übersicht“ zeigt, welche Wand welche Nummer hat. „Alle Wände, auch leere“ zeigt auch Wände ohne Anschlüsse.

# Pläne

{{wo: x_plaene | Leiste „Berechnung“, Knopf „Pläne“}}

Hier entstehen die Pläne zum Ausgeben: mit Blatt, Rahmen, Plankopf, Legende und Maßstabsbalken. Die Zeichnung bleibt dabei unverändert. Dasselbe Geschoss kann es mehrmals geben, zum Beispiel in 1:50 und in 1:100.

## Pläne anlegen und ausgeben

1. Maßstab wählen und den Knopf „Pläne für … Geschosse anlegen“ klicken.
2. Links einen Plan anklicken, in der Mitte erscheint die Vorschau, rechts die Einstellungen.
3. Unter „Für alle Pläne gleich“ Bauvorhaben, Bauherr, Datum und Planverfasser eintragen.
4. Häkchen setzen, welche Pläne ausgegeben werden, und unten auf „… als PDF“ klicken.

Beim Drucken „Tatsächliche Größe“ oder 100 % wählen, sonst stimmt der Maßstab nicht. Zum Nachmessen dient der Balken unten rechts.

## Einstellungen eines Plans

{{bild: pla-massstab | Derselbe Grundriss als Plan 1:100 | breit}}

1. Anderer Maßstab: Das Blatt wird von selbst kleiner.
2. Die Beschriftung passt sich an, hier „Entwurf 1:100“ mit kürzeren Texten.
{: .nr}

| Einstellung | Bedeutung |
|---|---|
| Blatt, Ausrichtung | „Kleinstes passendes“ sucht das Format selbst, A4 bis A0 |
| Durchbruchsplan | nur Gebäude und Durchbrüche |
| Entwässerung, Trinkwasser, Heizung | Gewerke ein- und ausblenden. So entstehen getrennte Pläne |
| Fehlende Beschriftungen ergänzen | beschriftet im Plan, was in der Zeichnung keinen Text hat |
| Hinterlegter Grundriss | Originalplan mit, ohne Maße und Texte oder gar nicht zeigen |
| Maßketten | unten, links, oben, rechts |
| Nur einen Ausschnitt | Rahmen in der Zeichnung ziehen |
| Planinhalt, Plan-Nr. | Text im Plankopf |

„Duplizieren“ macht eine Kopie, bei der du nur den Maßstab änderst. **„In der Zeichnung anpassen“** stellt die Zeichnung auf diesen Maßstab um. Dort ziehst du Texte an eine bessere Stelle. Die Lage merkt sich das Programm für jeden Maßstab einzeln.

## Beschriftungsstile

{{wo: x_plaene | Fenster „Pläne“, Reiter „Beschriftungsstile“}}

Ein Stil legt fest, **was** beschriftet wird, **wie groß** und **mit welchem Text**, und für welche Maßstäbe er gedacht ist. Mitgeliefert sind „Detail 1:20“, „Ausführung 1:50“, „Entwurf 1:100“ und „Übersicht 1:200“.

{{bild: pla-stile | Der Stil „Entwurf 1:100“ | breit}}

1. Stil links anklicken oder „Neuer Stil“.
2. Rechts die Maßstäbe anklicken, für die er gelten soll.
3. Je Gruppe festlegen, ob beschriftet wird, mit welcher Schrifthöhe und welchem Text. Kurze Leitungen lässt du über „Erst ab … mm Länge auf dem Papier“ weg.
4. „Als Vorgabe für neue Projekte“ merkt sich deine Stile auf diesem PC.

::: fehler
„Der Plan passt in 1:50 nicht auf A3“
: Über der Vorschau stehen gleich die Auswege: größeres Blatt, anderer Maßstab, auf mehrere Blätter aufteilen oder Ausschnitt wählen.

Eine Leitung hat im Plan keine Beschriftung
: Sie ist kürzer als der Wert „Erst ab“ im Beschriftungsstil, oder „Fehlende Beschriftungen ergänzen“ ist aus.
:::

# Mengen

{{wo: x_mengen | Leiste „Berechnung“, Knopf „Mengen“}}

Macht aus der Zeichnung ein Leistungsverzeichnis ohne Preise: Rohre, Bögen, Abzweige, Wandscheiben, Rohrschellen, Dämmung, Gegenstände, Durchbrüche und Schlitze.

{{bild: men-fenster | Mengen für die Ausschreibung | breit}}

1. **GAEB für Angebote (X83)** geht an Firmen, die anbieten sollen. Die X81 daneben enthält nur die Leistungen.
2. **Excel** für die eigene Kalkulation.
3. **Eigene Position**, zum Beispiel für eine Druckprobe.
4. **Zuschlag für Verschnitt** in Prozent. Er gilt für Rohre und Dämmung.
{: .nr}

- Position abwählen: Haken davor wegnehmen.
- Text ändern: auf den Kurztext klicken. Kurz- und Langtext sind Vorschläge, lies sie vor dem Verschicken.
- „Dämmung als eigene Positionen“ abwählen, wenn sie im Rohrpreis stecken soll.

{{bild: men-position | Eigene Position | klein}}

::: ungeprueft
Die GAEB-Dateien wurden bisher in keinem Ausschreibungsprogramm eingelesen. Probier sie einmal in deinem eigenen Programm, bevor du sie verschickst.
:::

::: fehler
Mengen stimmen nicht mit der Zeichnung überein
: Es zählt alles, auch ausgeblendete Layer und andere Geschosse. Die Spalte „je Geschoss“ zeigt, woher die Menge kommt.

Es stehen falsche Rohrarten darin
: Wo keine Rohrart gewählt ist, gilt die Vorgabe. Tafel, Reiter „Rohre“ einstellen.
:::

## Rohrschellen

Das Programm zählt die Schellen aus der Rohrlänge und dem größten erlaubten Abstand. Leitungen im Erdreich bekommen keine. {{u}}

1. „Schellenabstände …“ klicken.
2. Je Rohrart den Abstand vom Hersteller eintragen, 0,3 bis 10 m. Leere Felder nehmen die Vorgabe, sie steht grau darin.
3. „Übernehmen“. Die Stückzahlen ändern sich sofort.

{{bild: men-schellen | Für HT-Rohr ist 1 m eingetragen | klein}}

Sollen die Schellen im Rohrpreis stecken, nimm den Haken bei „Rohrschellen als eigene Positionen“ weg.

# Schnelle Ausgabe

Die Leiste „Ausgabe“ speichert ohne Umweg über ein Fenster.

## PDF-Plan

{{wo: pdf | Leiste „Ausgabe“}}

Für einen schnellen Plan ohne eigene Einstellungen. Plankopf ausfüllen, Aufteilung, Maßstab, Blatt und Geschosse wählen, „Plan speichern …“. Jedes Geschoss wird eine Seite.

{{bild: aus-pdf | PDF-Plan | mittel}}

„Aufteilung“ macht aus einem Geschoss mehrere Seiten: alles in einem Plan, Sanitär und Heizung getrennt, jedes Gewerk für sich, oder nur den Durchbruchsplan. Brauchst du mehr Einfluss, nimm das Fenster „Pläne“ ({{seite: Pläne}}).

## DXF für AutoCAD

{{wo: dxf | Leiste „Ausgabe“}}

Schreibt je Geschoss eine DXF-Datei mit Layern, Farben und Linienstärken. Gezeichnet ist in echten Maßen, die Layernamen sind dieselben wie in der Tafel.

## IFC für Revit und andere

{{wo: ifc | Leiste „Ausgabe“}}

Speichert das ganze Haus in 3D: Wände, Räume, Leitungen, Gegenstände und Durchbrüche, als IFC4. In Revit wurde die Datei noch nicht ausprobiert, bitte einmal testen.

## Materialliste

{{wo: material | Leiste „Ausgabe“}}

Excel-Datei mit Rohrmetern, Formstücken, Rohrschellen und Gegenständen, je Geschoss und zusammen. Für eine Bestellung reicht das, für eine Ausschreibung nimm „Mengen“.

## Raumbuch

{{wo: raumbuch | Leiste „Ausgabe“}}

Excel-Datei mit allen Räumen: Fläche, Temperatur, Heizlast und was darin steht.

::: fehler
„… konnte nicht gespeichert werden“
: Die Datei ist noch in einem anderen Programm offen, zum Beispiel in Excel. Dort schließen und noch einmal speichern.

„Es gibt noch keine Räume“
: Das Raumbuch braucht einen eingelesenen Grundriss oder von Hand angelegte Räume.
:::

# Mit dem Auftragsmanager verbinden

{{wo: verbinden | Leiste „Projekt“, Knopf „Auftragsmanager“}}

Der Auftragsmanager ist das eigene Büroprogramm von BIM und CAD. Wer es nutzt, holt damit Räume, Heizlasten und eigene Rechenwerte ins CAD und kann eingelesene Grundrisse als Heizlast-Projekt anlegen.

1. „Auftragsmanager“ klicken.
2. Die Adresse eingeben, so wie sie im Browser steht.
3. Das Passwort eingeben. Es wird nicht gespeichert.

In der Fassung für andere Büros fehlt dieser Knopf. Alles andere ist gleich.

# Heizlast aus dem Auftragsmanager

{{wo: x_heizlast | Leiste „Berechnung“, Knopf „Heizlast“}}

Die Heizlast rechnet der Auftragsmanager. Das CAD schickt ihm das Gebäude und holt den Wärmebedarf jedes Raums zurück.

1. „Heizlast“ öffnen. Unbeheizte Räume abwählen und „Norden im Plan“ prüfen.
2. „Gebäude senden“. Das legt im Auftragsmanager ein Heizlast-Projekt an. Gibt es dort schon eins, wählst du es oben aus.
3. Im Auftragsmanager unter „Heizlast“ die U-Werte und die Angaben zum Gebäude prüfen.
4. Zurück im CAD „Heizlast holen“, dann „Heizlast für … Räume übernehmen“. Der Wert steht jetzt im Raumstempel.
5. „Heizkörper auslegen …“ wählt je Raum die passende Größe.

Das Programm merkt sich, woher jeder Wert kommt. In der Spalte „Stand“ steht, was los ist:

- **im Auftragsmanager geändert**: Dort kommt jetzt ein anderer Wert heraus. Im Raumstempel stehen beide, zum Beispiel „732 W (neu 848 W)“.
- **Seitdem hat sich ein Raum geändert**: Du hast im CAD etwas am Gebäude geändert. „Gebäude neu senden“ schickt es noch einmal. Was du im Auftragsmanager an den anderen Räumen eingetragen hast, bleibt.
- **von Hand**: Diesen Wert hast du selbst eingetragen. Er wird nur ersetzt, wenn du den Haken setzt.

Unter „Einfärben“ zeigst du im Grundriss die Heizlast, die Temperatur, ob der Heizkörper reicht oder den Stand jedes Raums.

::: fehler
„Die Heizlast ist noch nicht vollständig“
: Im Auftragsmanager fehlen Angaben, zum Beispiel ein U-Wert. Die Liste nennt sie. Solche Räume lassen sich noch nicht übernehmen.

„… gibt es im Auftragsmanager nicht mehr“
: Das Heizlast-Projekt wurde dort gelöscht. „Anderes Projekt“ wählen und das Gebäude neu senden. Die Werte im CAD bleiben.
:::

# Heizkreisliste

{{wo: x_heizkreise | Leiste „Berechnung“, Knopf „Heizkreise“}}

Für jeden Verteiler der Fußbodenheizung eine Liste mit Raum, Rohrlänge, Abstand, Durchfluss und Druckverlust. Der Monteur stellt damit die Heizkreise ein.

1. „Heizkreise“ öffnen. Ein Klick auf einen Raum zeigt den Kreis in der Zeichnung.
2. „PDF für die Baustelle“ macht je Verteiler ein Blatt mit einer leeren Spalte zum Eintragen. „Excel“ speichert dieselben Zahlen als Tabelle.

Steht vor der Länge „ca.“, ist sie gerechnet und noch nicht gezeichnet. Die Rechenwerte sind noch nicht mit der Norm abgeglichen.
