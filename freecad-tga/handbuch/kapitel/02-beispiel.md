# Ein Haus von Anfang bis Ende {teil="Durchgehendes Beispiel"}

In diesem Kapitel planst du ein kleines Einfamilienhaus komplett: zwei Geschosse, zwei Bäder, eine Küche, Heizkörper und ein Technikraum. Die Pläne dafür sind im Programm enthalten. Plan etwa eine Stunde ein.

Die Heizlasten im Beispiel sind frei erfunden. In deinem Projekt nimmst du die Werte aus der Heizlastberechnung.

{{bild: bsp-3d | Das Ergebnis: alle Leitungen liegen, ohne Zusammenstöße | mittel}}

## Schritt 1: Erdgeschoss einlesen

1. {{icon: neu}} „Neues Projekt“ klicken, Namen eingeben, mit [[Strg]] + [[S]] speichern.
2. In der Leiste „Berechnung“ {{icon: x_einlesen}} „Grundriss einlesen“ öffnen.
3. Unter „Beispiel ausprobieren“ den DWG-Plan des Erdgeschosses anklicken. Bei einem eigenen Projekt ziehst du deine Datei auf das Feld.

{{bild: bsp-einlesen-start | So beginnt das Einlesen | mittel}}

Nach wenigen Sekunden siehst du das erkannte Gebäude: 6 Räume, 11 Wände, 10 Fenster und 8 Türen. Der Maßstab ist grün, er wurde an 17 Maßzahlen im Plan geprüft.

{{bild: bsp-einlesen-eg | Erkanntes Erdgeschoss | breit}}

1. Den Raum „Arbeiten“ anklicken und rechts in **„Technik“** umbenennen. Dort kommen Kessel und Speicher hin.
2. Bei „Übernehmen als“ steht „Erdgeschoss ersetzen“. Das passt, das leere Erdgeschoss wird gefüllt.
3. „In den Plan übernehmen“ klicken.
{: .nr}

## Schritt 2: Obergeschoss einlesen

1. Oben „Andere Datei“ klicken und das PDF des Obergeschosses wählen.
2. Den Maßstab 1:100 liest das Programm aus dem Plan. Auch dass es ein Obergeschoss ist, erkennt es selbst.

{{bild: bsp-einlesen-og | Das Obergeschoss aus einer PDF | breit}}

1. „Übernehmen als“ steht auf „neues Geschoss“.
2. Die Höhe des Fußbodens ist schon eingetragen, sie folgt aus Raumhöhe und Decke darunter.
3. „In den Plan übernehmen“ klicken. Unter dem Knopf muss stehen, dass das Geschoss passend über dem Erdgeschoss liegt.
{: .nr}

Schließ das Fenster. Der ursprüngliche Plan liegt noch blass unter dem Gebäude. Damit es übersichtlich bleibt, blendest du ihn aus: Tafel, Reiter „Layer“, ganz unten den Haken bei „0 Grundriss Hinterlegung“ wegnehmen.

## Schritt 3: Gegenstände setzen

1. Mit [[Bild ab]] ins Erdgeschoss wechseln.
2. {{icon: x_routing}} „Leitungen verlegen“ öffnen, Reiter „Gegenstände“.
3. **„Gegenstände setzen“** klicken (1). Das Programm schaut auf die Raumnamen und stellt Waschtisch, WC, Wanne, Spüle und Heizkörper an passende Wände.
4. Mit [[Bild auf]] ins Obergeschoss und dasselbe noch einmal.

{{bild: bsp-setzen | Gegenstände nach Raumnamen setzen | mittel}}

Die Technik setzt du von Hand. Geh zurück ins Erdgeschoss, öffne in der Tafel den Reiter „Gegenstände“ und klicke jeweils erst das Bild, dann die Stelle im Plan an. Mit Rechtsklick beendest du.

{{bild: bsp-gegenstaende | Erdgeschoss mit allen Gegenständen | breit}}

1. **Wärmeerzeuger innen** an die rechte Wand im Technikraum, in die obere Hälfte.
2. **Warmwasserspeicher** an dieselbe Wand, unten in die Ecke.
3. **Hausanschluss mit Zähler** an die linke Wand im Technikraum.
4. **Kanalanschluss** draußen rechts neben dem Bad.
{: .nr}

## Schritt 4: Schacht setzen

Alle Leitungen nach oben sollen gemeinsam durch einen Schacht im Technikraum.

1. Tafel, Reiter „Zeichnen“, ganz unten **„Schacht setzen …“**.
2. Die Anzahl der Leitungen eintragen. Schmutzwasser, Trinkwasser kalt und warm stehen schon auf 1.

{{bild: bsp-schacht-dialog | Fünf Leitungen im Schacht | schmal}}

1. Heizung Vorlauf und Heizung Rücklauf auf **1** stellen.
2. „Bis“ steht auf Obergeschoss.
3. Die nötige Größe steht sofort da: 70 × 20 cm. {{u}}
4. „Im Grundriss platzieren“ klicken.
{: .nr}

Jetzt hängt der Schacht am Mauszeiger. Fahr im Technikraum an die obere Wand, dort rastet er bündig ein. Ein Klick setzt ihn, ein Rechtsklick beendet.

{{bild: bsp-schacht | Der Schacht mit fünf Steigsträngen und Deckendurchbruch | mittel}}

Die Steigstränge sind damit in beiden Geschossen da, der Durchbruch in der Decke auch.

## Schritt 5: Leitungen verlegen

1. „Leitungen verlegen“ öffnen, Reiter **„In 3D“**.
2. „KI mitdenken lassen“ ausschalten, wenn du keinen Zugang hast.

{{bild: bsp-verlegen | Fertig verlegt, unten beginnt die Prüfung | schmal}}

1. „Ganzes Haus“ wählen.
2. **„In 3D verlegen“** klicken. Das kann bis zu einer Minute dauern.
3. „3D ansehen“ zeigt dir das Ergebnis räumlich, „Grundriss ansehen“ bringt dich zurück.
{: .nr}

Unter „Prüfung“ muss stehen: „Keine Zusammenstöße“. Gelbe Hinweise mit dem Wort „Baustelle“ sind keine Fehler, sondern Tipps für die Ausführung, siehe {{titel: Ergebnis prüfen und enge Stellen lösen}}. Im Grundriss sieht das Erdgeschoss danach so aus:

{{bild: bsp-leitungen-eg | Erdgeschoss mit Schmutzwasser (braun), Trinkwasser (grün und rot) und Heizung (rot und blau) | mittel}}

## Schritt 6: Berechnen

1. {{icon: x_berechnen}} „Berechnen“ öffnen, Reiter „Heizung“.
2. Beim Warmwasserspeicher eine Ladeleistung von 10 000 W eintragen.
3. Bei den Räumen die Heizlast eintragen:

| Erdgeschoss | W | Obergeschoss | W |
|---|---|---|---|
| Wohnen | 950 | Schlafen | 820 |
| Küche | 750 | Kind 1 | 800 |
| Gäste | 600 | Kind 2 | 600 |
| Diele | 350 | Ankleide | 300 |
| Technik | 250 | Flur | 250 |
| Bad | 560 | Bad | 560 |

{{bild: bsp-berechnen-heizung | Heizung berechnen | mittel}}

1. Jedes Gewerk hat seinen eigenen Reiter.
2. Oben stehen die Vorgaben, hier Vorlauf und Spreizung.
3. **„Berechnen und Dimensionen eintragen“** schreibt die Nennweiten in die Zeichnung.
{: .nr}

::: tipp
Der Knopf gilt nur für den offenen Reiter. Klick ihn deshalb **dreimal**: bei Abwasser, bei Trinkwasser und bei Heizung.
:::

Das Programm meldet: Der Heizkörper im Wohnzimmer schafft nur 857 W, gebraucht werden 950 W. Das ist kein Fehler, sondern genau der Hinweis, den du haben willst. Klick auf „Zeigen“ und wähle links unter „Eigenschaften“ die vorgeschlagene Größe ({{seite: Heizkörper auswählen}}). Im Bad reicht auch der größte Badheizkörper nicht, dort gehört ein zweiter hin.

## Schritt 7: Beschriften und Pläne anlegen

1. In der Leiste „Beschriftung“ {{icon: beschriften}} „Automatisch beschriften“ klicken, dann {{icon: massketten}} „Automatische Maßketten“.
2. Mit [[Bild auf]] ins Obergeschoss wechseln und beides wiederholen. Die Knöpfe gelten immer nur für das Geschoss, das du gerade siehst.

{{bild: bsp-beschriftet | Erdgeschoss mit Beschriftung und Maßketten | mittel}}

3. {{icon: x_plaene}} „Pläne“ öffnen und den Knopf „Pläne für 2 Geschosse“ klicken.

{{bild: bsp-plaene | Das Fenster „Pläne“ | breit}}

1. Der Haken bestimmt, welche Pläne in die PDF kommen.
2. Unter „Für alle Pläne gleich“ das Bauvorhaben eintragen.
3. Als PDF speichern.
{: .nr}

{{bild: bsp-plan-pdf | Der fertige Plan im Maßstab 1:50 | breit}}

## Schritt 8: Durchbrüche

{{icon: x_durchbrueche}} „Durchbrüche“ öffnen. Nach dem Verlegen in 3D stehen die Durchbrüche schon in der Liste. Weil die Rohre durch das Berechnen dicker geworden sind, gleichst du einmal neu ab.

{{bild: bsp-durchbrueche | Durchbrüche nach dem Abgleich | breit}}

1. **„Neu abgleichen“** klicken.
2. „Durchbruchsplan erstellen“ legt je Geschoss einen eigenen Plan an.
3. „Excel-Liste“ für Statiker und Rohbauer.
4. Den Stand setzt du, sobald eine Antwort da ist.
{: .nr}

Den Durchbruchsplan gibst du im Fenster „Pläne“ als PDF aus.

{{bild: bsp-durchbruchsplan | Durchbruchsplan des Erdgeschosses | breit}}

## Schritt 9: Schemas

1. {{icon: x_schema}} „Schema Abwasser“ öffnen und **„Schema erzeugen“** klicken.
2. Rechts unter „Hinweise“ soll „Keine Auffälligkeiten gefunden“ stehen.
3. Mit „PDF“ (1) oder „DXF“ speichern.
4. Dasselbe mit {{icon: x_schema_tw}} „Schema Trinkwasser“.

{{bild: bsp-schema | Strangschema Abwasser | breit}}
{{bild: bsp-schema_tw | Strangschema Trinkwasser | breit}}

## Schritt 10: Schnitt und Mengen

1. {{icon: x_schnitt}} „Schnitt“ öffnen, „Neuen Schnitt legen“ klicken.
2. Im Grundriss den Anfang der Schnittlinie unterhalb des Hauses anklicken, dann das Ende oberhalb, dann auf die Seite, in die du schaust.

{{bild: bsp-schnitt | Schnitt A–A durch Bad und Gästezimmer | breit}}

3. {{icon: x_mengen}} „Mengen“ öffnen und „Excel“ klicken. Du bekommst alle Rohre, Formstücke, Gegenstände und Durchbrüche als Liste.

Damit ist das Haus einmal komplett durchgeplant. Speichern nicht vergessen: [[Strg]] + [[S]].

Zum Vergleich kannst du dasselbe Gebäude noch einmal laden und das Programm alles vorschlagen lassen: {{titel: Ganzes Haus zeichnen lassen}}.
