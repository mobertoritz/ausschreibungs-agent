# Grundriss einlesen {teil="Nachschlagen"}

{{wo: x_einlesen | Leiste „Berechnung“, Knopf „Grundriss einlesen“}}

Aus dem Plan des Architekten macht das Programm ein Gebäude mit Wänden, Fenstern, Türen und Räumen. Du prüfst es und übernimmst es dann als Geschoss. Ohne Gebäude kannst du zwar zeichnen, aber nicht automatisch setzen, verlegen oder bemaßen.

| Datei | Wie gut es geht |
|---|---|
| DWG, DXF | am besten. Räume, Maße und Namen stehen als Text in der Datei |
| PDF aus einem Zeichenprogramm | gut. Der Maßstab wird aus Plankopf und Maßzahlen gelesen |
| Scan oder Foto (PDF, PNG, JPG) | brauchbar. Wände werden aus dem Bild erkannt, Raumnamen liest die KI oder du trägst sie ein |

Hast du vom Architekten eine IFC- oder Revit-Datei, nimm {{titel: IFC-Gebäude laden}}. Größer als 80 MB darf eine Plandatei nicht sein.

## Einen Plan einlesen

1. Datei auf das Feld ziehen oder „Datei wählen“ klicken.
2. Bei mehrseitigen PDFs rechts die Seite wählen.
3. **Maßstab** ansehen. Grün heißt: an Maßzahlen geprüft. Bei Gelb oder Rot erst den Maßstab klären ({{seite: Maßstab prüfen und setzen}}).
4. Unter **„Bitte prüfen“** jeden Eintrag anklicken. Der Plan springt zur Stelle. Stimmt es, „Passt“ klicken, sonst korrigieren.
5. Unter **„Geschoss“** Name, Kürzel, Fußbodenhöhe und Raumhöhe prüfen.
6. **„In den Plan übernehmen“** klicken.

Für das nächste Geschoss „Andere Datei“ klicken und von vorn. Das Programm schlägt „neues Geschoss“ vor und legt es passend über oder unter die vorhandenen.

### Einstellungen im Bereich „Geschoss“

| Feld | Bedeutung |
|---|---|
| Übernehmen als | ein neues Geschoss anlegen oder ein vorhandenes ersetzen. Beim Ersetzen bleiben Leitungen und Gegenstände liegen, nur das Gebäude wird getauscht |
| Name, Kürzel | erscheinen in Plänen, Listen und Dateinamen |
| Fußboden bei (m) | Oberkante fertiger Fußboden, bezogen auf das Erdgeschoss mit 0,00 |
| Raumhöhe (m) | lichte Höhe. Leer heißt: der Wert aus dem Plan, sonst 2,50 m |

## Maßstab prüfen und setzen

Stimmt der Maßstab nicht, stimmt keine einzige Länge. Deshalb lohnt der Blick darauf immer.

1. „Maß prüfen“ (1) anklicken.
2. Anfang und Ende einer Strecke anklicken, deren Länge du kennst, am besten eine ganze Außenwand.
3. Rechts steht die gemessene Länge (2). Passt sie nicht, die richtige eintragen und „Setzen“ klicken.

{{bild: ein-mass | Außenwand nachmessen | breit}}

Schneller geht es, wenn du den Maßstab kennst: bei PDFs unter „Gedruckt in“ zum Beispiel 1:100 wählen, bei DWG unter „Gezeichnet in“ die Einheit.

## Erkanntes korrigieren

| Werkzeug | So geht’s |
|---|---|
| Auswählen | Wand, Fenster, Tür oder Raum anklicken und rechts die Werte ändern. Endpunkte einer Wand lassen sich ziehen |
| Wand | Anfang und Ende anklicken. Die Enden rasten an vorhandenen Wänden ein |
| Fenster, Tür | die Wand an der Stelle anklicken, danach rechts Breite, Höhe und Brüstung eintragen |
| Ausschnitt | einen Rahmen um das Geschoss ziehen, wenn mehrere auf einem Blatt liegen |
| ↶ ↷ | letzten Schritt zurücknehmen oder wiederholen |

{{bild: ein-korrigieren | Eine neue Wand teilt die Küche, das Fenster ist gerade gewählt | breit}}

1. Mit „Wand“ wurde die Küche geteilt. Der neue Raum heißt noch „Raum 7“ und ist gelb, bis er einen Namen hat.
2. Das neue Fenster ist gewählt. Rechts stehen seine Maße.
3. „Rückgängig“ nimmt Schritt für Schritt zurück.
{: .nr}

Der **Raumname** ist wichtig: Danach entscheidet das Programm, welche Gegenstände in den Raum gehören und ob er beheizt ist.

Wurde zu viel oder zu wenig als Wand erkannt, öffne „Ebenen mit Wänden wählen“ und hake nur die Ebenen an, auf denen der Architekt die Wände gezeichnet hat.

## Scans mit KI ablesen

Bei Scans und Fotos fehlen dem Programm die Texte. Unter „KI-Hilfe“ liest die KI Raumnamen, Flächen, Maße und Fenster aus dem Bild. Die Schritte stehen unter {{titel: Scan oder Foto ablesen}}. Ohne KI klickst du die Räume an und trägst die Namen selbst ein.

## Eingelesenen Plan weitergeben

Unter „Speichern oder an die Heizlast geben“ kannst du das erkannte Gebäude als **DWG**, **DXF** oder **IFC** speichern. So wird aus einer PDF eine Zeichnung, die andere weiterverwenden können. Mit verbundenem Auftragsmanager legst du daraus auch gleich ein Heizlast-Projekt an. Liegt das Gebäude schon in der Zeichnung, nimm dafür besser {{titel: Heizlast aus dem Auftragsmanager}}. Dann merkt sich das CAD die Verbindung.

::: fehler
„Diese Datei verweist auf …, der Inhalt steckt aber nicht darin“
: Die DWG bindet eine andere Datei ein. Diese andere Datei öffnen oder beim Architekten eine „gebundene“ DWG anfordern.

Es werden keine Räume erkannt
: Meist hat eine Wand eine Lücke. Mit „Wand“ schließen, dann entsteht der Raum von selbst.

Alle Maße sind um das Zehnfache falsch
: Bei DWG unter „Gezeichnet in“ zwischen Millimeter und Zentimeter wechseln.

„In diesem Rahmen ist kein Grundriss“
: Den Ausschnitt größer ziehen, mit allen Außenwänden darin.
:::

# IFC-Gebäude laden

{{wo: x_ifc_einlesen | Leiste „Berechnung“, Knopf „IFC-Gebäude laden“}}

Arbeitet der Architekt in 3D, bekommst du von ihm eine IFC-Datei, zum Beispiel aus Revit, ArchiCAD oder Allplan. Daraus entstehen alle Geschosse auf einmal, mit echten Höhen. Das ist genauer als ein eingelesener Plan.

1. *.ifc, *.ifczip oder *.rvt auf das Feld ziehen oder „Datei wählen“ klicken.
2. Oben die Geschosse durchsehen und rechts die Angaben prüfen.

{{bild: ifc-pruefen | Beide Geschosse des Beispielhauses vor dem Übernehmen | breit}}

1. Zwischen den Geschossen wechseln.
2. Geschosse, die du nicht brauchst, abwählen. Name und Kürzel kannst du ändern.
3. Rohdecke und Fußbodenaufbau prüfen. Danach richten sich Leitungen unter der Decke und Durchbrüche.
4. „In den Plan übernehmen“ klicken.
{: .nr}

Liegt das Haus in der Datei schräg, dreht das Programm es gerade. Beim Ausgeben über „IFC für Revit und Co.“ liegt es wieder an der Stelle des Architekten.

## Revit-Dateien

Auch die Projektdatei aus Revit (*.rvt, Revit 2015 bis 2027) geht direkt. Revit brauchst du dafür nicht. Das Programm wandelt die Datei auf deinem PC um, das dauert einige Sekunden, bei großen Dateien länger. Kannst du wählen, nimm die IFC-Datei: Sie ist vollständiger.

Schau vor dem Übernehmen auf die gelben Hinweise rechts:

- **Glasfassaden** werden eine dünne Außenwand mit einem großen Fenster. Prüfe die Fensterflächen, bevor du die Heizlast rechnest.
- **Räume ohne Namen** sind im Plan gelb. Meist fehlt dort in Revit eine Wand. Den Namen gibst du nach dem Übernehmen ein.
- **Raumflächen** rechnet das Programm zwischen den Wänden.

## Rohre aus der Datei

Stecken in der IFC- oder Revit-Datei Rohre, baut das Programm sie nach. Danach kannst du sie anklicken, ziehen, ändern und löschen wie selbst gezeichnete.

{{bild: ifc-rohre | Jedes System der Datei bekommt ein Gewerk | breit}}

1. Nur das Gebäude gewünscht? Dann hier den Haken wegnehmen.
2. Zu jedem System das Gewerk prüfen. Das Programm schlägt es nach dem Namen vor, zum Beispiel „Hydronic Supply“ als Heizung Vorlauf.
{: .nr}

- **Was nicht passt**, steht auf „nicht übernehmen“, zum Beispiel Löschwasser oder Gas. Diese Rohre liegen als graue Linien im Hintergrund.
- **Nennweite:** Das Programm schließt sie aus dem Durchmesser. Sie bleibt beim Berechnen stehen. Soll das Programm sie neu rechnen, in den Eigenschaften „automatisch“ wählen.
- **Rohrart:** Sie steht meist nicht in der Datei. Bitte prüfen und in den Eigenschaften ändern.
- **Bögen und Abzweige** zeichnet das CAD selbst. Gebogene und biegsame Rohre baut es aus geraden Stücken nach.
- **Lüftungskanäle** kommen noch nicht mit. Wie viele fehlen, steht im Fenster.
- **Gebäude und Haustechnik in zwei Dateien:** zuerst das Gebäude laden, danach die Haustechnik. Das Gebäude bleibt dabei, wie es ist.
- **Neue Fassung:** Rohre und Geräte aus der Datei werden erneuert. Was du geändert hast, bleibt. Was du gelöscht hast, kommt wieder.

## Geräte und Sanitärgegenstände aus der Datei

Auch WC, Waschtische, Heizkörper, Geräte und Ventile aus der Datei werden zu Gegenständen, die du anklicken, ziehen und ändern kannst. Sie stehen an ihrer Stelle und haben ihre echten Maße.

{{bild: ifc-geraete | Je Typ ein Vorschlag, was es ist | breit}}

1. Nur die Rohre gewünscht? Dann hier den Haken wegnehmen.
2. Zu jedem Typ prüfen, was es ist. Steht „geraten“ dabei, sagt die Datei es nicht, und das Programm hat nach Größe und Lage entschieden.
{: .nr}

- **Eigenes Bauteil:** So kommt ein Gerät, das das Programm nicht kennt, mit seinem Namen und seinen Maßen.
- **Anschlüsse:** Welches Rohr wohin gehört, steht nicht in der Datei. Das Programm schließt an, was mit einem Rohrende am Gerät liegt. Ziehst du das Gerät, kommen die Rohre mit.
- **Leistungen** stehen nicht in der Datei. Trage sie in den Eigenschaften ein, bevor du rechnest.
- **Was du nicht übernimmst**, liegt als Umriss im Hintergrund.

## Dateien aus mh-software

Eine Projektdatei aus mh-software öffnet das CAD nicht. Gib das Gebäude dort als **IFC** aus und lade die IFC-Datei hier wie jede andere. Mit einer Datei aus mh-software wurde das noch nicht ausprobiert.

## Neue Fassung vom Architekten

Die neue Datei einfach noch einmal laden. Die Geschosse werden ersetzt, **Leitungen, Gegenstände und Durchbrüche bleiben liegen**. Danach im Fenster „Durchbrüche“ neu abgleichen und in der Zeichnung ansehen, ob noch alles zu den Wänden passt.

::: fehler
„Das ist die Projektdatei des CAD-Programms und keine IFC-Datei“
: Den Architekten bitten, das Modell als IFC auszugeben.

„Diese Datei ist aus Revit …“, „beschädigt“ oder „kommt nicht zurecht“
: Den Architekten um eine IFC-Datei bitten. Das geht in jeder Revit-Fassung.

„Der Revit-Umwandler fehlt“ oder „lässt sich nicht starten“
: Das TGA-CAD neu einrichten. Sperrt der Virenschutz das Programm, dort die genannte Datei freigeben.

Es kommen kaum Wände an
: In der Datei steckt vielleicht nur die Haustechnik. Für Wände und Räume brauchst du das Architekturmodell.

Etwas fehlt oder sieht vereinfacht aus
: Dachflächen kommen nicht mit. Runde Wände werden in gerade Stücke geteilt. Treppen, Stützen und Sanitärgegenstände des Architekten liegen nur als Linien im Hintergrund.
:::

# Geschosse und Räume

{{bild: ui-geschosse | Tafel, Reiter „Geschosse“ | schmal}}

## Geschosse verwalten

{{wo: geschoss | Tafel, Reiter „Geschosse“}}

- **Geschoss zeigen:** in der Liste anklicken oder [[Bild auf]] und [[Bild ab]].
- **Name, Boden, Höhe ändern:** Wert doppelt anklicken, ändern, [[Eingabe]].
- **Neu anlegen:** „Darüber anlegen“ (1) oder „Darunter anlegen“ (2), Namen eingeben. Auf Wunsch übernimmt das Programm Wände, Fenster und Türen aus dem jetzigen Geschoss.
- **Löschen:** „Löschen“ (3) entfernt das Geschoss mit allem, was darin liegt.

„Höhe“ ist der Abstand von Fußboden zu Fußboden, nicht die Raumhöhe.

## Geschoss übertragen

{{wo: uebertragen | Leiste „Bearbeiten“ oder Tafel, Reiter „Geschosse“, „Planung in andere Geschosse übertragen …“}}

Bei gleichen Geschossen planst du nur eines und überträgst es in die anderen.

1. Das fertig geplante Geschoss zeigen.
2. „Geschoss übertragen“ klicken.
3. Oben ankreuzen, **wohin**, darunter, **was**: Gegenstände, Leitungen, Steigstränge, Beschriftungen, Maßketten, Schächte.
4. „Übertragen“ klicken.

{{bild: ui-uebertragen | Vom Obergeschoss ins 2. Obergeschoss | mittel}}

Alles landet an derselben Stelle. Wände und Räume im Ziel bleiben, wie sie sind. Was dort schon genauso liegt, wird nicht doppelt gesetzt. Mit „Dort Vorhandenes davon vorher löschen“ ersetzt du eine alte Planung.

::: fehler
„Dafür braucht es mindestens zwei Geschosse“
: Erst im Reiter „Geschosse“ ein weiteres anlegen.

Gegenstände stehen im Zielgeschoss in der Wand
: Die Grundrisse sind nicht gleich. Dort verschieben oder nur Steigstränge übertragen.
:::

## Raum von Hand anlegen

{{wo: e_raum | Tafel, Reiter „Zeichnen“, Knopf „Raum“}}

Für Fälle ohne eingelesenen Grundriss, zum Beispiel einen einzelnen Technikraum.

1. „Raum“ klicken und die erste Ecke anklicken, an der Innenkante der Wand.
2. Die gegenüberliegende Ecke anklicken und mit Rechtsklick abschließen. Für andere Formen einfach weitere Ecken setzen.
3. Namen eingeben.

Ein Raum von Hand hat eine Fläche, aber keine Wände.
