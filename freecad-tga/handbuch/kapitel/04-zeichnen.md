# Leitungen zeichnen

{{bild: zei-tafel | Tafel, Reiter „Zeichnen“ | schmal}}

1. **Medium wählen** und losklicken: vier Arten Entwässerung, drei Arten Trinkwasser, Vorlauf und Rücklauf.
2. **Mehrere nebeneinander** zeichnen.
3. **Rohrart** und **Nennweite.** Darunter steht das echte Maß.
4. **Höhe über Boden** und **Gefälle** für Abwasser.
5. **Nur 45°- und 90°-Bögen**, „Neue Leitungen beschriften“.
6. **Objektfang** ein- und ausschalten.
7. **Pfeil** für Steigstränge.
8. **Weitere Werkzeuge:** Steigstrang, Beschriftung, Maßkette, Raum, Schacht.
{: .nr}

## Leitung zeichnen

{{wo: e_leitung | Tafel, Reiter „Zeichnen“, ein Medium anklicken}}

1. Medium anklicken, zum Beispiel „Schmutzwasser“. Nennweite und Höhe prüfen.
2. Den Anfang anklicken. Nah an einem Gegenstand springt der Zeiger auf den passenden Anschluss.
3. Punkt für Punkt weiterklicken.
4. An einem Anschluss, einem Steigstrang oder einer anderen Leitung endet die Leitung von selbst. Sonst mit Rechtsklick oder [[Eingabe]] abschließen.

{{bild: zei-leitung | Leitung vom WC zur Ecke | mittel}}

| Taste beim Zeichnen | Wirkung |
|---|---|
| Zahl, dann [[Eingabe]] | genau diese Länge in Metern, zum Beispiel `1,25` |
| [[Tab]] | zuerst schräg oder zuerst gerade |
| [[Umschalt]] halten | freier Winkel statt 45° und 90° |
| [[Rückschritt]] | letzten Punkt wegnehmen |
| Rechtsklick, [[Eingabe]] | fertig |
| [[Esc]] | abbrechen |

**Abzweig:** Auf eine vorhandene Leitung klicken. Das Programm setzt ein T-Stück oder einen Abzweig, bei Abwasser schräg in Fließrichtung.

**Abwasser immer mit 45°:** Zeichne die Leitung einfach mit ihren Ecken. Das Programm baut jede Ecke mit zwei Bögen zu 45°, auch von senkrecht nach waagerecht und unten am Fallstrang. Grundriss, 3D, Mengenliste und IFC zeigen die Bögen. Die blauen Punkte zum Ziehen bleiben auf den Ecken. Reicht der Platz an einer Stelle nicht, steht sie unter „Prüfung“ als gelber Hinweis „Baustelle“. Lass dort mehr Abstand.

::: fehler
Die Leitung rastet am falschen Anschluss ein
: Näher heranzoomen. Kalt, Warm und Abwasser liegen oft nur wenige Zentimeter auseinander.

Beim Verlegen heißt es, ein Gegenstand sei nicht angeschlossen, obwohl eine Leitung hinführt
: Das Ende liegt daneben. Die Leitung anklicken und den blauen Punkt auf den Anschluss ziehen, bis das grüne Zeichen erscheint.

Ich kann keine anderen Winkel zeichnen
: [[Umschalt]] halten oder in der Tafel „Nur 45°- und 90°-Bögen“ ausschalten.
:::

## Mehrere Leitungen nebeneinander

{{wo: | Tafel, Reiter „Zeichnen“, „Mehrere nebeneinander“}}

1. Kombination wählen: Vorlauf und Rücklauf, Kalt und Warm, Kalt, Warm und Zirkulation, oder Kalt, Warm, Vorlauf und Rücklauf.
2. Den Abstand von Rohrmitte zu Rohrmitte eintragen. Vorgabe sind 10 cm.
3. „Zeichnen“ klicken und wie eine einzelne Leitung zeichnen. In den Ecken bleibt der Abstand gleich.

{{bild: zei-paket | Vorlauf und Rücklauf in einem Zug | mittel}}

## Objektfang

{{wo: | Tafel, Reiter „Zeichnen“, „Objektfang (F3)“ | F3}}

Der Objektfang zieht den Zeiger auf genaue Punkte. [[F3]] schaltet ihn aus und wieder ein. Über den kleinen Pfeil am Knopf wählst du einzelne Arten ab.

| Zeichen | rastet ein an |
|---|---|
| Quadrat | Endpunkt oder Ecke |
| Dreieck | Mitte einer Linie oder Wand |
| Kreuz | Schnittpunkt zweier Linien |
| Kreis | Mittelpunkt von Kreisen und Durchbrüchen |
| Winkel | Lot, also senkrecht auf eine Linie |
| Sanduhr | irgendwo auf einer Kante |

Die Farbe sagt, was passiert: **Grün** verbindet mit einem Anschluss oder einer Leitung, **Orange** ist ein gewöhnlicher Fangpunkt, **Blaugrün** eine Flucht.

{{bild: zei-fang-anschluss | Grün: Hier wird angeschlossen | mittel}}

**Flucht** heißt: auf gleicher Höhe mit einem anderen Punkt. Bleib eine halbe Sekunde auf einer Ecke stehen, dann merkt sich das Programm diesen Punkt. Fährst du danach waagerecht oder senkrecht davon weg, erscheint eine gestrichelte Linie.

Anschlüsse und Leitungen rasten immer ein, auch bei ausgeschaltetem Objektfang. Die Einstellung merkt sich das Programm auf deinem PC.

## Steigstrang setzen

{{wo: e_strang | Tafel, Reiter „Zeichnen“, „Steigstrang setzen“}}

Ein Steigstrang führt eine Leitung durch mehrere Geschosse. Im Plan ist er ein Kreis mit Pfeilen.

1. Medium und Nennweite wählen.
2. Den Pfeil wählen, der zu **diesem** Geschoss passt.
3. „Steigstrang setzen“ klicken und die Stelle anklicken.
4. Im Fenster den Namen und den Verlauf in den anderen Geschossen prüfen, dann „Setzen“.

{{bild: zei-strang-dialog | Der Strang SW 1 wird in beiden Geschossen angelegt | mittel}}

| Pfeil | bedeutet |
|---|---|
| Beginnt hier, geht nach oben | zum Beispiel Trinkwasser vom Hausanschluss |
| Beginnt hier, geht nach unten | zum Beispiel oberster Ablauf ohne Lüftung |
| Kommt von unten, endet hier | oberstes Geschoss bei Trinkwasser und Heizung |
| Kommt von oben, endet hier | unterstes Geschoss |
| Geht durch | Geschosse dazwischen, in beide Richtungen wählbar |
| Geht nach unten, Entlüftung nach oben | oberstes Geschoss bei Abwasser |
| Endet hier in der Grundleitung, Entlüftung nach oben | Abwasser nur im untersten Geschoss |
| Nur Entlüftung, geht nach oben durch | Geschosse, in denen nichts mehr anschließt |

Stränge mit **gleichem Namen** gehören zusammen. Änderst du die Lage in einem Geschoss, prüfe die anderen.

## Schacht mit Leitungen setzen

{{wo: | Tafel, Reiter „Zeichnen“, „Schacht setzen …“, oder Fenster „Durchbrüche“}}

Setzt in einem Zug den Schacht, alle Steigstränge und die Deckendurchbrüche, in allen Geschossen dazwischen.

1. Je Medium die Anzahl und die Nennweite eintragen.
2. „Von“ und „Bis“ wählen.
3. Die nötige Größe ablesen. {{u}}
4. „Im Grundriss platzieren“ klicken, Stelle anklicken, mit Rechtsklick beenden. An Wänden rastet der Schacht bündig ein, die [[Leertaste]] dreht ihn.

| Einstellung | Bedeutung |
|---|---|
| Anordnung | alle Rohre in einer Reihe oder in zwei |
| Abstand zwischen den Rohren | Luft von Dämmung zu Dämmung, Vorgabe 5 cm |
| Schmutzwasser über Dach entlüften | setzt oben den passenden Pfeil |

::: fehler
„‚Von‘ muss unter ‚Bis‘ liegen“
: Die beiden Geschosse sind vertauscht.

Der Schacht ist zu klein für die Brandschutz-Manschetten
: Die Größe berücksichtigt keinen Brandschutz. Abstand erhöhen oder die Maße im Fenster „Durchbrüche“ ändern.
:::

# Gegenstände setzen

{{bild: zei-gegenstaende | Tafel, Reiter „Gegenstände“ | schmal}}

## Von Hand setzen

{{wo: e_gegenstand | Tafel, Reiter „Gegenstände“}}

1. Gruppe wählen oder in das Suchfeld tippen, zum Beispiel „Dusche“.
2. Bild anklicken.
3. In den Plan klicken. Nahe an einer Wand dreht sich der Gegenstand von selbst mit dem Rücken zur Wand.
4. Weiterklicken setzt noch einen. Rechtsklick beendet.

[[Leertaste]] dreht um 90°, [[S]] spiegelt, zum Beispiel für die Wannenseite.

{{bild: zei-gegenstand-setzen | Der Gegenstand hängt am Zeiger und dreht sich zur Wand | mittel}}

Zwei Arten verhalten sich besonders:

- **Einbauteile** wie Absperrventil, Pumpe oder Reinigungsöffnung setzt du direkt **auf eine Leitung**.
- **Ziele** wie Kanalanschluss, Zisterne oder Rigole rasten am **Ende einer Leitung** ein.

Die bunten Punkte sind die Anschlüsse: braun Abwasser, grün kalt, rot warm oder Vorlauf, blau Rücklauf. Alle Gegenstände stehen im {{titel: Alle Gegenstände}}.

Solange der Gegenstand am Zeiger hängt, stellst du links unter „Eigenschaften“ seine Größe ein. Sie gilt für alle, die du danach setzt.

## Heizkörper auswählen

{{wo: e_gegenstand | Tafel, Reiter „Gegenstände“, danach Fenster „Eigenschaften“}}

| Bauart | Auswahl |
|---|---|
| Plattenheizkörper | Typ 10, 11, 20, 21, 22, 33, Höhe 300 bis 900 mm, Länge 400 bis 3000 mm |
| Röhrenheizkörper | 2 bis 6 Säulen, Höhe 300 bis 2000 mm |
| Badheizkörper | Höhe 862 bis 1807 mm, Breite 450 bis 750 mm |

Die erste Zahl beim Typ ist die Zahl der Platten, die zweite die der Lamellenbleche. Typ 22 hat also zwei Platten und zwei Lamellenbleche.

Das Programm zeigt Normleistung und Herkunft der Zahl. Kennt es den Bedarf des Raums, steht daneben, ob der Heizkörper reicht. Reicht er nicht, schlägt es eine passende Größe vor.

::: ungeprueft
Die Leistungen stammen aus Unterlagen von Buderus, Arbonia und Purmo. Für Typ 20 gibt es nur einen Richtwert. Baust du ein anderes Fabrikat ein, trag die Normleistung vom Datenblatt ein.
:::

## Eigene Typen und Bauteile

{{wo: e_gegenstand | Tafel, Reiter „Gegenstände“, und Fenster „Eigenschaften“}}

**Eigener Typ:** Teil anklicken, Größe und Angaben einstellen, dann „Als eigenen Typ speichern …“. Der Typ steht danach vorn im Katalog. Über „Typ bearbeiten …“ änderst du alle Teile dieses Typs auf einmal.

**Eigenes Bauteil**, das es im Katalog nicht gibt:

1. Unter dem Katalog „Eigenes Bauteil anlegen …“ klicken.
2. Name, Form und Maße eintragen.
3. Für jedes Rohr „Anschluss hinzufügen“: Medium, Nennweite, Seite und Höhe.
4. „Anlegen und setzen“ klicken, dann in den Plan klicken.

{{bild: kat-bauteil | Eigenes Bauteil mit zwei Anschlüssen | mittel}}

Mit „Auch in anderen Projekten anbieten“ stehen deine Typen in jedem neuen Projekt bereit.

## Automatisch setzen

{{wo: x_routing | Fenster „Leitungen verlegen“, Reiter „Gegenstände“}}

Das Programm schaut auf den Raumnamen und stellt die übliche Ausstattung an die Wände: Bad, WC, Küche, Hauswirtschaftsraum und Heizkörper unter Fenster.

1. Geschoss zeigen.
2. Räume abwählen, die leer bleiben sollen.
3. „Gegenstände setzen“ klicken, Ergebnis ansehen, bei Bedarf verschieben.

Was schon steht, bleibt. Technik wie Wärmeerzeuger, Speicher, Hausanschluss und Kanalanschluss setzt du immer von Hand.

**Seitenabstand ändern:** Neben WC, Waschtisch, Handwaschbecken, Bidet, Urinal und Ausgussbecken bleibt Platz frei, zum Nachbarn und zur Wand. {{u}} Dusche, Wanne und Küche dürfen direkt an der Wand stehen.

{{bild: geg-abstand | Hier ist das WC auf 30 cm geändert, Geändertes steht fett | schmal}}

1. Weiter unten „Seitenabstand zur Wand und zum Nachbarn“ aufklappen.
2. Maß eintragen. Es gilt für dieses Projekt.
3. „Gegenstände setzen“ klicken. Was schon steht, rückt nicht nach: erst löschen, dann neu setzen.

::: fehler
„WC steht nur 12 cm von der Seitenwand oder vom Schacht entfernt“
: Der Raum ist für den eingestellten Abstand zu klein. Das Programm hat den Gegenstand trotzdem gesetzt. Verschieben, einen kleineren Gegenstand nehmen oder den Abstand ändern.

„keine Ausstattung hinterlegt“
: Der Raumname sagt dem Programm nichts, zum Beispiel „Raum 7“ oder „Technik“. Raum anklicken und links unten den Namen ändern, oder von Hand setzen.
:::

## Wandscheiben und Einbau an der Wand

{{wo: | Gegenstand anklicken, Fenster „Eigenschaften“, „Einbau“}}

Waschtisch, Dusche, Wanne und Spüle bekommen an den Wasseranschlüssen **Wandscheiben**. Wo sie und die Rohre sitzen, entscheidet das Programm beim Setzen und beim Verlegen nach der Wand dahinter. Du kannst es je Gegenstand selbst festlegen:

| Einbau | Bedeutung | Wann das Programm es wählt |
|---|---|---|
| automatisch | das Programm entscheidet | Vorgabe |
| in der Wand (Schlitz) | Rohr und Wandscheibe liegen im Schlitz, das Gewinde endet an der Wandfläche | dicke Innenwand |
| in der Vorwand | vor der Wand steht ein Ständerwerk, der Gegenstand rückt um dessen Tiefe vor | Außenwand, dünne Wand und immer beim WC |
| vor der Wand (sichtbar) | Rohr und Scheibe sitzen auf der Wand | Keller, dazu Spüle und Geschirrspüler an der Außenwand: Dort laufen die Rohre hinter den Schränken |

1. Gegenstand anklicken.
2. Links unten bei „Einbau“ die Art wählen. Angeschlossene Leitungen ziehen mit.
3. Im Fenster „Durchbrüche“ neu abgleichen. Schlitze stehen danach in der Liste.

{{bild: ein-bau | Bad mit Vorwand hinter WC, Wanne und Waschtisch | mittel}}

Die Wandscheiben erscheinen im Grundriss, im Schema, in den Wandansichten, in 3D und in der Mengenliste. Brauchst du sie bei einem Gegenstand nicht, stell „OhneWandscheiben“ auf „true“.

::: ungeprueft
Schlitztiefe und Vorwandtiefe sind übliche Maße von der Baustelle. Was das Programm zu einem Schlitz sagt, steht unter {{titel: Darf der Schlitz in diese Wand?}}. Das letzte Wort hat der Statiker.
:::

# Ändern

Verschieben geht direkt mit der Maus. Die Werkzeuge dieses Kapitels wirken auf das, was gerade gewählt ist. Also: **erst anklicken, dann das Werkzeug.** Vergisst du das, sagt das Programm „Bitte zuerst etwas im Plan anklicken“.

## Anklicken und ziehen

Solange kein Werkzeug läuft, fasst du Leitungen und Gegenstände einfach mit der Maus an.

1. Auf die Leitung oder den Gegenstand drücken und die Maustaste halten.
2. Ziehen. Neben dem Zeiger stehen der Weg und der Abstand zur Wand.
3. Loslassen setzt ab. „Rückgängig“ holt den alten Stand zurück.

Bei einer **Leitung** verschiebt sich die Strecke parallel. Ein **Gegenstand** rastet an der Wand ein, auch an einer anderen. Angeschlossene Leitungen kommen immer mit.

{{bild: aen-ziehen | Das WC wird mit der Maus verschoben, die Leitungen ziehen mit | mittel}}

Ein einzelner Klick wählt aus (gelb) und zeigt Griffe: blaue Punkte für Ecken und Enden einer Leitung, einen runden Griff zum Drehen bei Gegenständen.

| Taste | Wirkung |
|---|---|
| Zahl, [[Eingabe]] | genau so viele Meter in Zugrichtung |
| [[Umschalt]] halten | nicht einrasten |
| [[Strg]] halten | vom Anschluss lösen |
| [[Esc]] | abbrechen |
| [[Leertaste]] | gewählten Gegenstand um 90° drehen |
| [[Tab]] | nächstes Teil an dieser Stelle, wenn mehrere übereinander liegen |
| [[Entf]] | gewähltes Teil löschen |

Wird das Schild am Zeiger **rot**, passt etwas nicht: Das Rohr liefe zum Beispiel durch ein Gerät oder ein Ende wäre lose. Absetzen kannst du trotzdem.

In 3D erst anklicken, dann ziehen. Ziehen ohne Auswahl dreht dort wie gewohnt die Ansicht.

## Genau verschieben und kopieren

{{wo: verschieben kopieren | Leiste „Bearbeiten“}}

1. Teile auswählen, mehrere mit [[Strg]].
2. „Verschieben“ oder „Kopieren“ klicken.
3. Einen Bezugspunkt anklicken, dann das Ziel. Statt des zweiten Klicks kannst du die Entfernung in Metern eintippen und [[Eingabe]] drücken.

{{bild: aen-verschieben | Das WC wird verschoben, die Leitung zieht mit | mittel}}

Angeschlossene Leitungen kommen mit. Hältst du [[Strg]] beim Absetzen, löst sich das Teil von seinen Leitungen.

## Drehen und spiegeln

{{wo: drehen spiegeln | Leiste „Bearbeiten“}}

Am schnellsten: Gegenstand anklicken und [[Leertaste]] drücken, oder am runden Griff ziehen. „Um 90° drehen“ dreht gegen den Uhrzeigersinn, „Spiegeln“ tauscht links und rechts. Für andere Winkel links unten bei „Drehung“ die Gradzahl eintragen.

## Leitungen ziehen

{{wo: griffe | Leitung anklicken, oder Leiste „Bearbeiten“, „Punkte ziehen“}}

Nach dem Anklicken erscheinen Griffe:

- **Grüne Balken** verschieben eine **ganze Strecke** parallel. Die Nachbarstücke werden länger oder kürzer, Abzweige, Ventile und Beschriftung kommen mit.
- **Blaue Punkte** verschieben eine **Ecke** oder ein Ende.

{{bild: aen-griffe | Griffe an einer Leitung | mittel}}

Ziehen und loslassen, oder: Griff anklicken, Abstand in Metern eintippen, [[Eingabe]]. Mit gedrückter [[Strg]]-Taste löst sich nur dieser Punkt vom Anschluss. [[Esc]] beendet.

## Leitung teilen

{{wo: teilen | Leiste „Bearbeiten“}}

Teilt eine Leitung an der angeklickten Stelle. Danach können beide Stücke eine eigene Nennweite, Höhe oder Rohrart haben. Verbunden bleiben sie.

## Leitung kreuzen

{{wo: umgehen | Leiste „Bearbeiten“}}

Legt eine Leitung auf einem Stück höher oder tiefer, damit sie eine andere kreuzen kann.

1. „Leitung kreuzen“ klicken.
2. Auf der Leitung den Anfang und das Ende des Stücks anklicken.
3. Eintragen, um wie viele Zentimeter es höher liegt. Ein Minus davor heißt tiefer.

{{bild: aen-kreuzen-dialog | 10 cm höher | klein}}

## Gleiche auswählen

{{wo: gleiche | Leiste „Bearbeiten“}}

Praktisch, um zum Beispiel alle Schmutzwasserleitungen DN 50 auf einmal zu ändern.

1. Ein Teil anklicken, dann „Gleiche auswählen“.
2. Ankreuzen, was übereinstimmen muss: Medium, Nennweite, Rohrart. Bei Gegenständen die Art.
3. „Nur in diesem Geschoss“ an- oder abwählen, dann „Auswählen“.
4. Links im Fenster „Eigenschaften“ den Wert ändern. Er gilt für alle.

{{bild: aen-gleiche | Was muss übereinstimmen? | mittel}}

## Löschen

Teile wählen und [[Entf]] drücken. Bei einem Steigstrang verschwindet nur das Stück in diesem Geschoss.

# Rohre und Darstellung

{{bild: roh-tafel | Tafel, Reiter „Rohre“ | schmal}}

## Einstrich, Mehrstrich oder 3D-Rohr

{{wo: | Tafel, Reiter „Rohre“, oben}}

Ein Klick stellt den ganzen Plan um, auch PDF, DXF und Legende.

- **Einstrich:** eine Linie je Leitung. Am übersichtlichsten bis 1:100.
- **Mehrstrich:** das Rohr in echter Breite mit beiden Kanten.
- **3D-Rohr:** wie Mehrstrich, mit Farbe und Schattierung.

{{bild: roh-einstrich | Einstrich | halb}}
{{bild: roh-3d | 3D-Rohr | halb}}

## Rohrart festlegen

- **Für das ganze Projekt:** je Gewerk unter „Rohrart im ganzen Projekt“ wählen, zum Beispiel HT, KG, SML, Kupfer, Edelstahl oder Verbundrohr.
- **Für einzelne Leitungen:** Leitungen wählen, dann unten bei „Ausgewählte Leitungen“ die Rohrart setzen.

Durchmesser, Berechnung und Mengenliste richten sich danach. War schon berechnet, danach neu berechnen.

## Eigene Darstellungsstile

{{wo: | Tafel, Reiter „Rohre“, „Darstellungsstile …“}}

Ein Stil legt fest, wie eine Rohrart aussieht: Farbe, Strich, Zeichen auf der Linie, Füllung, Muffen, Dämmung.

1. Links einen Stil wählen, „Kopieren“ oder „Neu“.
2. Rechts die Werte ändern. Unten siehst du sofort eine Vorschau.
3. Unter „Gilt für“ ankreuzen, für welche Rohrarten er von selbst genommen wird.
4. „Auch für neue Projekte merken“ anhaken, dann „Speichern“.

{{bild: roh-stile | Darstellungsstile | breit}}

# Layer

{{bild: lay-tafel | Tafel, Reiter „Layer“ | schmal}}

Ein Layer ist eine Ebene, zum Beispiel „ABW Schmutzwasser“ oder „BAU Waende“. Jedes Teil liegt von selbst auf dem richtigen.

## Ein- und ausblenden, Farbe, Strichstärke, Druck

| Spalte | Wirkung |
|---|---|
| Haken vor dem Namen | in der Zeichnung sichtbar |
| Farbe | anklicken und Farbe wählen |
| mm | Linienstärke auf dem gedruckten Plan |
| Druck | erscheint in PDF und Plänen |

Der eingelesene Originalplan liegt auf „0 Grundriss Hinterlegung“ ganz unten in der Liste.

## Nach vorn oder hinten legen

Was in der Liste oben steht, liegt vorn und verdeckt, was darunter steht.

1. Einen Layer in der Liste anklicken (1) oder ein Teil in der Zeichnung.
2. „Ganz nach vorne“ (2), „Weiter vor“, „Weiter hinten“ oder „Ganz nach hinten“ klicken.
3. „Übliche Reihenfolge für diesen Layer“ (3) stellt die Vorgabe wieder her.

{{bild: lay-vorher | Schmutzwasser vorn | halb}}
{{bild: lay-nachher | Schmutzwasser hinten | halb}}

Das gilt auch für PDF. In der DXF-Datei stimmt die Reihenfolge, Gegenstände sind dort aber durchsichtig. Der hinterlegte Grundriss bleibt immer ganz hinten.

## Leitungen und Räume nach Werten einfärben

{{wo: | Tafel, Reiter „Layer“, „Leitungen oder Räume einfärben“}}

Zeigt auf einen Blick, was sonst nur in Tabellen steht: Nennweite, Fließgeschwindigkeit, Druckverlust, Gefälle, Höhe oder was schon berechnet und was von Hand gesetzt ist. Räume färbst du nach Heizlast, Temperatur, danach, ob der Heizkörper reicht, oder nach dem Stand der Heizlast. Darunter erscheint die Legende. Mit „Medium (normal)“ ist alles wie vorher. Pläne und Dateien ändern sich dadurch nicht.

{{bild: lay-einfaerben | Eingefärbt nach Nennweite | breit}}

::: fehler
Ein Gegenstand ist unsichtbar, obwohl er gesetzt wurde
: Sein Layer ist ausgeblendet, oder er gehört zu einem anderen Geschoss.

Etwas fehlt nur in der PDF
: Im Reiter „Layer“ ist der Haken bei „Druck“ aus, oder im Fenster „Pläne“ ist das Gewerk abgewählt.
:::

# Beschriften und bemaßen

## Automatisch beschriften

{{wo: beschriften | Leiste „Beschriftung“}}

Beschriftet alle Leitungen und Steigstränge des gezeigten Geschosses, zum Beispiel „SW DN 100 1 %“. Die Texte weichen Wänden und anderen Texten aus. Ändert sich die Nennweite, ändert sich der Text mit. Was schon beschriftet ist, bleibt.

## Eigenen Text setzen

{{wo: e_text | Tafel, Reiter „Zeichnen“, „Beschriftung“}}

- **Auf eine Leitung klicken:** Es entsteht eine Beschriftung, die ihre Werte von der Leitung nimmt.
- **An eine freie Stelle klicken:** Text eintippen, „OK“.

Texte verschiebst du wie jedes andere Teil. Größe und Vorlage stehen links unten. In der Vorlage sind Platzhalter wie `{dn}` oder `{strang}` erlaubt.

## Automatische Maßketten

{{wo: massketten | Leiste „Beschriftung“}}

Bemaßt das gezeigte Geschoss von außen, unten und links, mit allen Fenstern und Türen. Die Maße aus dem eingelesenen Plan werden dabei ausgeblendet, damit nichts doppelt steht.

## Maßkette von Hand

{{wo: e_mass | Tafel, Reiter „Zeichnen“, „Maßkette“}}

1. „Maßkette“ klicken und nacheinander alle Punkte anklicken, die bemaßt werden.
2. Rechtsklick, dann die Stelle anklicken, an der die Maßlinie liegen soll.

{{bild: zei-masse | Maßketten, Strang und Text | mittel}}

## Maß zur Wand

{{wo: masswand | Leiste „Beschriftung“}}

Gegenstände oder Steigstränge wählen und klicken. Das Programm setzt die Abstände zu den nächsten Wänden. Das braucht der Monteur für die Anschlüsse.

::: fehler
Beschriftung oder Maße fehlen im anderen Geschoss
: Alle Knöpfe gelten nur für das gezeigte Geschoss. Geschoss wechseln und noch einmal klicken.

Texte sind zu groß oder zu klein
: Oben in der Tafel „Zeichnung im Maßstab“ anpassen. Für ausgegebene Pläne regelt das der Beschriftungsstil ({{seite: Beschriftungsstile}}).
:::
