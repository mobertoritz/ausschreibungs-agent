# Ganzes Haus zeichnen lassen

{{wo: x_ganzes_haus | Leiste „Berechnung“, Knopf „Ganzes Haus“}}

Aus dem geladenen Gebäude macht das Programm einen Vorschlag für die ganze Haustechnik: Technik und Schächte, Gegenstände, Leitungen, Nennweiten, Durchbrüche, Schemas und Pläne. Du prüfst ihn danach und änderst ihn wie jede andere Zeichnung.

{{bild: gh-3d | Das Beispielhaus, in einem Durchgang gezeichnet | schmal}}

## Zeichnen lassen

1. Gebäude laden: {{titel: Grundriss einlesen}} oder {{titel: IFC-Gebäude laden}}.
2. Raumnamen prüfen. Am Namen erkennt das Programm, was in den Raum gehört: Bad, WC, Küche, Wohnen, Technik.
3. „Ganzes Haus“ öffnen und die Fragen durchgehen. Überall ist schon etwas eingetragen.

{{bild: gh-fragen | Wenige Fragen vorab | mittel}}

1. Heizkörper, Fußbodenheizung oder keine Heizung.
2. Wärmeerzeuger im Haus oder Wärmepumpe draußen. Bei der Wärmepumpe kommen drei Fragen dazu, siehe {{titel: Wärmepumpe draußen}}.
3. Der Raum für Speicher, Hausanschluss und Wärmeerzeuger.
4. Vorläufige Heizlast {{u}}. Die Frage kommt nur, wenn Räume noch keine haben. Übernimm besser vorher die berechneten Werte.
5. **„Ganzes Haus zeichnen“** startet.
{: .nr}

Ein Einfamilienhaus dauert etwa zwei Minuten, ein großes Haus länger. Am längsten braucht der Schritt „Berechnung“, weil das Programm dort noch enge Stellen löst und Wege begradigt. Mit „Abbrechen“ hörst du jederzeit auf. Fertige Schritte bleiben stehen, „Weiter mit …“ macht dort weiter.

## Ergebnis prüfen

{{bild: gh-ergebnis | Das Erdgeschoss nach dem Durchlauf | mittel}}

Unten im Fenster steht die **Prüfliste**. Ein Klick auf einen Eintrag zeigt die Stelle in der Zeichnung. Erledigte Punkte verschwinden von selbst.

{{bild: gh-pruefliste | Prüfliste mit gewähltem Eintrag | schmal}}

1. **„Bitte ansehen“:** Stellen, bei denen das Programm unsicher ist.
2. **„Angenommen“:** Werte, die es selbst gewählt hat, etwa Schachtgröße oder Heizlast.
{: .nr}

Steht ganz oben „Fehlt oder stimmt nicht“, fang damit an. Dort findest du zum Beispiel Anschlüsse ohne Leitung oder eine Wärmepumpe, für die kein Platz mit genug Abstand frei war.


::: ungeprueft
Alle Vorgaben sind Erfahrungswerte und nicht mit einer Norm abgeglichen. Schächte, Schlitze und Durchbrüche müssen Architekt, Statiker und Brandschutz freigeben. Lage und Tiefe des Kanals erfragst du beim Kanalamt.
:::

## Wärmepumpe draußen

{{bild: gh-waermepumpe | Die Fragen zur Wärmepumpe | mittel}}

1. „Wärmepumpe draußen“ wählen.
2. **Wie wird der Pufferspeicher angeschlossen?** „Trennspeicher“ ist die Vorgabe. Den Unterschied erklärt {{titel: Wärmepumpe mit Pufferspeicher}}.
3. **Abstand** zu Fenstern, Türen und Lichtschächten. 1 m ist nur eine Vorgabe {{u}}. Den Schutzbereich legt der Hersteller fest, sieh in seinen Unterlagen nach.
4. **Wie hoch liegt das Gelände draußen?** Aus dem Grundriss lässt sich das nicht ablesen. Auf dieser Höhe steht das Gerät, auch wenn die Technik im Keller ist.
{: .nr}

Nach „Ganzes Haus zeichnen“ steht das Gerät an einer Außenwand, möglichst nah am Technikraum:

{{bild: gh-waermepumpe-plan | Wärmepumpe vor dem Technikraum | mittel}}

Pufferspeicher, Umschaltventil und Pumpe setzt das Programm gleich mit. Stecken Ventil und Pumpe schon in deinem Gerät, lösche sie.

Gezeichnet ist die Wärmepumpe im Geschoss der Technik. Liegt die Technik im Keller, findest du sie also im Kellerplan.

**Abstand später ändern:** „Berechnen“, Reiter „Heizung“, „Abstand zu Fenstern, Türen und Lichtschächten“. Steht das Gerät zu dicht, melden es die Prüfliste und „Jetzt prüfen“ im Reiter „In 3D“. Gemessen wird zu allem, was eingezeichnet ist. Lichtschächte erkennt das Programm am Gegenstand „Ablauf Lichtschacht“ oder am Namen der Fläche.

**Geländehöhe später ändern:** unter „Angaben“ neu wählen, dann „Mit diesen Angaben neu zeichnen“.

## Ändern und neu rechnen

Verschiebe, lösche oder ergänze in der Zeichnung, was dir nicht passt. Danach:

{{bild: gh-schritte | Alle zehn Schritte sind fertig | schmal}}

1. Das Ergebnis ansehen. Daneben geht es zu Plänen und Schemas.
2. „Alles zurücknehmen“ entfernt, was dieser Ablauf gezeichnet hat.
3. **„ab hier neu“** rechnet diesen Schritt und alle danach neu.
{: .nr}

Was du selbst gezeichnet oder geändert hast, bleibt in jedem Fall stehen. Hast du etwa einen Heizkörper verschoben, klicke bei „Heizung“ auf „ab hier neu“. Die Leitungen laufen dann zum neuen Platz. Meldet die Prüfliste danach eine enge Stelle, hilft {{titel: Ergebnis prüfen und enge Stellen lösen}}.

Andere Antworten gibst du unter „Angaben“, dann „Mit diesen Angaben neu zeichnen“. Jeder Schritt lässt sich mit [[Strg]] + [[Z]] einzeln zurücknehmen.

Mit einem KI-Zugang erscheint zusätzlich „KI beim Verlegen mitdenken lassen“. Ihr Weg wird nur genommen, wenn er nicht schlechter ist, siehe {{titel: Die KI nutzen}}.

::: fehler
„Die Wärmepumpe ist nicht gesetzt“
: An keiner Außenwand ist mit diesem Abstand Platz. Selbst setzen, etwas weiter weg vom Haus, oder einen kleineren Abstand wählen, wenn der Hersteller ihn erlaubt.

Ein Raum bleibt leer
: Der Name sagt nichts über die Einrichtung, zum Beispiel „Ankleide“. Raum umbenennen und bei „Gegenstände“ auf „ab hier neu“ klicken, oder von Hand einrichten.

Das Fenster zeigt nur „Grundriss einlesen“ und „IFC-Gebäude laden“
: Es gibt noch kein Gebäude oder keine Räume. Erst das Gebäude laden.

Der Schacht liegt ungünstig
: Schacht in jedem Geschoss gleich weit verschieben, dann bei „Steigstränge und Kanal“ auf „ab hier neu“ klicken.
:::

# Leitungen automatisch verlegen

{{wo: x_routing | Leiste „Berechnung“, Knopf „Leitungen verlegen“}}

Das Programm sucht den Weg von jedem Anschluss zum Strang oder zum Gerät: an Wänden entlang, mit wenigen Bögen und Durchbrüchen, um Heizkörper herum, ohne Zusammenstöße. Du bekommst mehrere Vorschläge und nimmst den besten.

**Was vorher da sein muss:** ein Gebäude mit Räumen, die Gegenstände und zu jedem Medium ein Ziel. Ziele sind Steigstränge, Kanalanschluss, Hausanschluss, Speicher und Wärmeerzeuger.

Eine **Wärmepumpe** wird nie direkt mit Heizkörpern oder Verteilern verbunden. Fehlt der Pufferspeicher, setzt ihn das Programm beim Verlegen der Heizung selbst dazu. Ist dafür kein Platz, bleibt die Heizung offen und du bekommst eine Meldung.

| Reiter | Nimm ihn, wenn … |
|---|---|
| Verbinden | du einzelne Gegenstände, Räume oder eine Etage mit ein paar Klicks anschließen willst. Der schnellste Einstieg |
| Verlegen | du ein Geschoss im Grundriss planst und selbst zwischen Vorschlägen wählen willst |
| In 3D | das ganze Haus auf einmal mit echten Höhen verlegt werden soll |
| Gegenstände | noch Gegenstände oder Steigstränge fehlen |
| Einstellungen | die Regeln nicht zu deinem Haus passen |

## Automatisch verbinden

{{wo: auto_verbinden | Zeichentafel, Knopf „Automatisch verbinden“}}

Du klickst in der Zeichnung an, was angeschlossen werden soll, und das Programm sucht den Weg. Das Fenster „Leitungen verlegen“ geht dabei mit auf und muss offen bleiben.

1. „Automatisch verbinden“ klicken. Jeder offene Anschluss bekommt einen Ring.
2. Anklicken, was verbunden werden soll:

| Anklicken | Ergebnis |
|---|---|
| einen Gegenstand | alle seine Anschlüsse |
| freien Platz im Raum | der ganze Raum |
| erst eine Leitung, dann den Gegenstand | der Gegenstand kommt an genau diese Leitung |
| mehrere mit [[Strg]] | alle zusammen |
| Knopf „Ganze Etage verbinden“ | alles, was auf dem Geschoss noch offen ist |

3. Der Vorschlag liegt dick in der Zeichnung. Oben steht, wie lang er ist und worauf du achten solltest.

{{bild: vb-vorschau | Das WC ist angeklickt, der Weg ist erst ein Vorschlag | mittel}}

4. [[Eingabe]] oder Rechtsklick übernimmt. [[Tab]] zeigt einen anderen Weg, [[Esc]] verwirft. [[Strg]] + [[Z]] nimmt einen übernommenen Vorschlag in einem Schritt zurück.

{{bild: vb-fenster | Reiter „Verbinden“ | schmal}}

Dasselbe geht im Fenster:

1. Übernehmen.
2. Die gefundenen Wege im Vergleich. Anklicken zeigt sie in der Zeichnung.
3. Nur bestimmte Medien verbinden, zum Beispiel erst das Abwasser.
{: .nr}

Weiter unten steht „Raum für Raum“ mit der Zahl der offenen Anschlüsse. Ein Klick verbindet den Raum.

**Eine Leitung festhalten:** Leitung anklicken, dann „Festhalten“. Beim Neuverlegen bleibt sie genau so liegen. „Loslassen“ hebt das wieder auf.

**KI nach einem Weg fragen** ist freiwillig. Schreib dazu, was dir wichtig ist, etwa „im Flur an der linken Wand entlang“. Du bekommst einen zusätzlichen Vorschlag. Mehr dazu unter {{titel: Einen Weg erfragen}}.

::: fehler
Es fehlt ein Steigstrang
: „Fehlende Steigstränge setzen“ klicken, der Knopf steht gleich dabei. Geht das nicht, zuerst einen Schacht einzeichnen.

„schon verbunden“
: Der Gegenstand hat bereits Leitungen. „Neu verlegen“ ersetzt sie.

Die Zeichnung reagiert nicht mehr auf Klicks
: Das Fenster „Leitungen verlegen“ wurde geschlossen. In der Leiste oben in der Zeichnung wieder öffnen.
:::

## Ein Geschoss verlegen

1. Das Geschoss zeigen und den Reiter **„Verlegen“** öffnen.

{{bild: ver-fenster | Reiter „Verlegen“ | schmal}}

1. Gewerke ankreuzen. Rechts steht, wie viele Anschlüsse gefunden wurden.
2. Auf Wunsch Bereiche einzeichnen, siehe unten.
3. „Mehrere Vorschläge zeigen“ an lassen.
4. „Leitungen verlegen“ klicken.
{: .nr}

2. In der Zeichnung erscheint der erste Vorschlag, mit Länge, Bögen und Wanddurchbrüchen.

{{bild: ver-vorschlag | Vorschlag 1 von 4 für die Entwässerung | mittel}}

3. Mit [[Tab]] oder kurzem Antippen von [[Umschalt]] zum nächsten Vorschlag, mit [[Umschalt]] + [[Tab]] zurück.
4. [[Eingabe]] übernimmt, [[Esc]] bricht ab. Danach kommt das nächste Gewerk dran.

Im Fenster siehst du alle Vorschläge nebeneinander und kannst sie dort anklicken.

{{bild: ver-vorschlag-fenster | Die Vorschläge im Vergleich | mittel}}

Beim nächsten Mal heißt der Knopf „Neu verlegen“. Er ersetzt nur Leitungen, die das Programm selbst gelegt hat. Was du von Hand gezeichnet oder geändert hast, bleibt. „Automatische Leitungen löschen“ räumt auf.

## Bereiche vorgeben

{{wo: | Reiter „Verlegen“, Abschnitt „Wo“}}

| Bereich | Wirkung |
|---|---|
| Sperrfläche | hier darf keine Leitung durch, zum Beispiel unter einer Dusche mit Rinne oder einem Kamin |
| Leitungsbereich | hier sollen die Leitungen laufen. Dafür oben „Nur in den Bereichen, die ich einzeichne“ wählen |
| Schacht | hier dürfen Leitungen nach oben und unten |

Knopf klicken, zwei gegenüberliegende Ecken anklicken, Rechtsklick. Die Bereiche stehen danach als Liste im Fenster, mit „zeigen“ und „löschen“.

{{bild: ver-sperre | Eine Sperrfläche in der Diele, die Leitung läuft daran vorbei | mittel}}

## In 3D verlegen

{{wo: x_routing | Reiter „In 3D“}}

Hier bekommt jede Leitung eine echte Höhe: im Fußboden, in der Vorwand oder unter der Decke, Abwasser mit durchgehendem Gefälle. Das Programm sucht gerade Wege mit wenig Bögen. Vorlauf und Rücklauf liegen nebeneinander, Warmwasser und Zirkulation möglichst auch. Kreuzende Leitungen weichen einander aus. Der Grundriss bleibt ein normaler Plan.

{{bild: ver-3d-fenster | Reiter „In 3D“ | schmal}}

1. „Ganzes Haus“ oder nur das gezeigte Geschoss wählen.
2. Gewerke ankreuzen.
3. „In 3D verlegen“ klicken, oder „Lösungen durchschalten“, wenn du auswählen möchtest.
4. Unter „Prüfung“ die Liste ansehen. „In der Zeichnung zeigen“ springt zur Stelle.

## Ergebnis prüfen und enge Stellen lösen

{{wo: x_routing | Reiter „In 3D“, unten}}

**„Jetzt prüfen“** geht jederzeit, auch bei selbst gezeichneten Leitungen. Möbel und Formstücke zählen dabei nicht als Hindernis.

| Farbe | Beispiele | Was tun |
|---|---|---|
| rot | Zusammenstoß, fehlendes Gefälle, passt nicht unter den Estrich | muss weg, bevor der Plan rausgeht |
| gelb | „Wandschlitz“, „Baustelle“ | ansehen und selbst entscheiden |

Die Hinweise **„Baustelle“** sagen, was sich schlecht bauen lässt: zum Beispiel zu dicht an der Wand, zu nah an der Türzarge, zu viele Rohre nebeneinander oder keine Reinigungsöffnung. Darunter steht, woher die Regel kommt und wie sicher sie ist. {{u}}

**Nach dem Berechnen** sind Rohre oft dicker als vorher, dann wird es an Kreuzungen eng:

{{bild: ver-eng | Nach dem Berechnen berühren sich zwei Heizungsrohre | schmal}}

1. „Jetzt prüfen“ klicken, beim nächsten Mal heißt der Knopf „Noch einmal prüfen“. Ist etwas eng, erscheint ein zweiter Knopf.
2. **„Enge Stellen lösen“** sucht neue Höhen und, wo nötig, neue Wege für Wasser und Heizung. Die Nennweiten rechnet das Programm dabei neu.
{: .nr}

Bleibt etwas übrig, steht im Ergebnis, in welchem Geschoss. Das hilft, am besten in dieser Reihenfolge:

- **„Die Suche hat nach knapp einer Minute aufgehört“:** noch einmal „Enge Stellen lösen“ klicken. Dann sucht das Programm weiter.
- **„Kein besserer Weg gefunden“:** Noch einmal klicken bringt hier nichts. Verschiebe ein Gerät oder einen Steigstrang in der Nähe um 10 bis 20 cm. Dann neu verlegen, neu berechnen und noch einmal „Enge Stellen lösen“. Im Beispielhaus reichte es, den Wärmeerzeuger 20 cm zu verschieben.
- Die Leitung dort von Hand außen herum zeichnen.
- Unter „Maße für 3D“ einen höheren Fußbodenaufbau eintragen, wenn das am Bau möglich ist.

Was du selbst gezeichnet oder festgehalten hast, bleibt liegen. Sollen auch die übrigen Wege genau so bleiben, nimm „Höhen neu ordnen“: Das ändert nur die Höhen.

## Fehlende Steigstränge setzen

{{wo: x_routing | Reiter „Gegenstände“, unten}}

Unter „Steigstränge“ steht, für welches Medium ein durchgehender Strang fehlt. **„Fehlende Steigstränge setzen“** legt sie in den Schacht oder an die Stelle aus dem Nachbargeschoss, in allen nötigen Geschossen. Die Pfeilrichtung ist ein Vorschlag, prüf sie.

**Zirkulation** kommt von selbst dazu, wenn mehrere Wohnungen an einem Speicher hängen oder in der Leitung bis zur letzten Zapfstelle mehr als 3 Liter Warmwasser stehen. {{u}} Umstellen kannst du das unter „Einstellungen“, „Trinkwasser“ auf „immer“ oder „nicht anlegen“.

## Einstellungen beim Verlegen

{{bild: ver-einstellungen | Regeln für die Entwässerung | schmal}}

Die Regeln gelten für dieses Projekt und wirken beim nächsten Verlegen. Geänderte stehen fett. Jedes Gewerk hat eigene Werte. {{u}}

| Regel | Entwässerung | Trinkwasser | Heizung |
|---|---|---|---|
| An Wänden entlang | möglichst immer | möglichst immer | lieber an der Wand |
| Abstand zur Wand | 10 cm | 6 cm | 10 cm |
| Abstand zur Wand im Fußboden | 20 cm | 20 cm | 20 cm |
| Abstand zwischen Leitungen | 15 cm | 8 cm | 8 cm |
| Kaltwasser neben warmen Leitungen | – | 15 cm | – |
| Ein Bogen weniger ist so viel Umweg wert | 1 m | 0,6 m | 0,6 m |
| Ein Wanddurchbruch weniger | 2 m | 1,5 m | 2 m |
| Eine Kreuzung weniger | 0,5 m | 0,4 m | 0,4 m |
| Durch Außenwände | nein | nein | nein |
| Durch Türöffnungen | wie eine Wand | gern | gern |
| Anschlussart | mit Abzweigen | mit T-Stücken | mit T-Stücken |
| Richtungswechsel | 45° | 90° | 90° |
| Räume meiden | Schlaf, Kind, Treppe | Schlaf, Kind, Treppe | Treppe |
| Höhe über Fußboden | −10 cm | −5 cm | −5 cm |
| Gefälle | 1 % | – | – |
| Hinweis ab Anschlusslänge | 4 m | – | – |
| Dämmung der Rohre | – | nach Rohr und Lage | nach Rohr und Lage |

**Kaltwasser** soll nicht neben warmen Leitungen liegen, damit es kalt bleibt. Die 15 cm zählen von Rohrmitte zu Rohrmitte. Fehlt der Platz, wird es enger. {{u}}

Unter **„Maße für 3D“** stehen die Maße des Hauses: Fußbodenaufbau 16 cm, davon Estrich und Belag 5 cm, Rohdecke 20 cm, Platz unter der Decke 30 cm, Tiefe der Vorwand 25 cm, Kanalanschluss 80 cm unter dem Fußboden. Trag hier die echten Werte ein, bevor du in 3D verlegst.

## Dämmung der Rohre

Die Dämmung zählt beim Platz mit. „Nach Rohr und Lage“ rechnet so: {{u}}

| Rohr | Wo | Dicke der Dämmung |
|---|---|---|
| Heizung und Warmwasser | Schacht, Keller, unter der Decke, Fußboden über Keller oder Erdreich | bis DN 20: 2 cm, DN 25 und 32: 3 cm, ab DN 40 so dick wie das Rohr |
| Heizung und Warmwasser | sonst im beheizten Bereich | 0,9 cm |
| Zirkulation | überall | wie in der ersten Zeile |
| kaltes Trinkwasser | Schacht und unter der Decke | 1,3 cm |
| kaltes Trinkwasser | sonst | 0,9 cm |

Möchtest du eine feste Dicke, stell „Dämmung der Rohre“ auf „überall gleich dick“ und trag darunter das Maß ein.

::: fehler
„Auf diesem Geschoss fehlt …, deshalb bleibt der Anschluss offen“
: Für dieses Medium fehlt ein Strang, Kanalanschluss, Hausanschluss, Speicher oder Wärmeerzeuger. Setzen und neu verlegen.

Die Leitung macht große Umwege
: Meist ist ein Raum unter „Räume meiden“ eingetragen oder eine Sperrfläche im Weg. Für kurze Wege „An Wänden entlang“ auf „egal, kurzer Weg zählt“ stellen.

Zusammenstoß oder „passt nicht unter den Estrich“
: „Enge Stellen lösen“ klicken. Bleibt etwas übrig, ein Gerät oder einen Steigstrang in der Nähe 10 bis 20 cm verschieben, siehe {{titel: Ergebnis prüfen und enge Stellen lösen}}. Unter „Maße für 3D“ prüfen, ob Fußbodenaufbau und Vorwand stimmen.

[[Tab]] schaltet nicht weiter
: Einmal in die Zeichnung klicken, damit sie die Tasten bekommt.
:::

# Chat, Sprache und Gedächtnis

{{wo: chat | Leiste „Ansicht“, Knopf „Chat“, oder [[Strg]] + [[Umschalt]] + [[C]]}}

Statt einen Knopf zu suchen, schreibst du, was du willst. Der Chat zeichnet es als Vorschau, du entscheidest.

{{bild: chat-vorschau | „Setz noch ein Waschbecken ins Bad“ | schmal}}

1. Satz eintippen, [[Eingabe]].
2. Die Vorschau in der Zeichnung ansehen.
3. „Übernehmen“ oder „Verwerfen“ klicken. Du kannst auch „ja“ oder „nein“ schreiben.

Fehlt eine Angabe oder gibt es den Raum mehrmals, fragt der Chat nach. Jede Übernahme ist ein Schritt in „Rückgängig“.

## Was du schreiben kannst

| Du willst | Zum Beispiel |
|---|---|
| Leitungen verschieben | „Mach im Flur die Leitungen an den Rand“ |
| verlegen | „Verleg das Abwasser im Erdgeschoss neu“ |
| anschließen | „Verbinde das Waschbecken im Bad mit dem Schacht“, „Schließ im Bad alles an“ |
| Gegenstände setzen und drehen | „Setz noch ein Waschbecken ins Bad“, „Dreh das WC im Bad um 90 Grad“ |
| das gewählte Teil ändern | „Schieb das 10 cm nach links“, danach „noch mal“ |
| Heizkörper gegen Fußbodenheizung tauschen | „Fußbodenheizung statt Heizkörpern im Obergeschoss“, „Doch wieder Heizkörper“ |
| Nennweiten | „Kaltwasser im Bad DN 20“ |
| etwas festhalten | „Halt die Heizung im Flur fest“ |
| ansehen | „Blende die Heizung aus“, „Zeig mir das Obergeschoss in 3D“ |
| fragen | „Wie viele Meter Trinkwasser gibt es?“ |
| zurück | „rückgängig“ |

Diese Sätze gehen ohne Internet und ohne KI. Versteht der Chat einen Satz nicht, kann die KI ihn lesen, wenn ein KI-Zugang eingetragen ist. Mehr dazu unter {{titel: Freie Sätze im Chat}}.

## Sprechen

{{wo: mikro | Mikrofon im Chat, oder [[Strg]] + [[Umschalt]] + [[M]]}}

Nur unter Windows. Beim ersten Mal lädt das Programm nach Rückfrage eine Spracherkennung, rund 510 MB. Sie läuft auf deinem PC, dein Ton geht nicht ins Internet. Eine kurze Pause beendet den Satz. Mit einem echten Mikrofon ist das Sprechen noch nicht ausprobiert.

## Gedächtnis

{{wo: chat | Chat, Reiter „Gedächtnis“}}

Sag „immer“ oder „nie“, dann merkt sich das Programm die Regel: „Heizungsleitungen immer mit 5 cm Abstand zur Wand“, „Im Bad immer Dusche“, „Trinkwasser immer Edelstahl“.

{{bild: chat-gedaechtnis | Eine gemerkte Regel | klein}}

Verbesserst du automatisch verlegte Leitungen zweimal auf dieselbe Art, merkt es sich das von selbst und sagt es dir. Die Regeln gelten ab dem nächsten automatischen Verlegen und Setzen. Was du im Fenster „Leitungen verlegen“ für ein Projekt einstellst, geht vor.

Jede Regel lässt sich ändern, löschen oder über den Haken abschalten. Gespeichert wird nur auf diesem PC.

# Die KI nutzen

Die KI ist ein Helfer, kein Muss. Sie liest gescannte Pläne ab, denkt bei Leitungswegen mit und versteht freie Sätze im Chat. Zeichnen, rechnen und prüfen tut immer das Programm selbst, nach festen Regeln.

| Wo | Was die KI tut | Eine Anfrage |
|---|---|---|
| Grundriss einlesen | liest Raumnamen, Flächen, Maße, Türen und Fenster aus Scan oder Foto | je Klick auf „Mit KI ablesen“ |
| Leitungen verlegen, „Verlegen“ | schlägt einen eigenen Weg vor | je Klick auf „Leitungen verlegen“ |
| Leitungen verlegen, „In 3D“ | dasselbe, auch mit Höhenlage | je Geschoss |
| Automatisch verbinden | sucht einen zusätzlichen Weg nach deinem Wunsch | je Klick auf „KI fragen“ |
| Leitungen verlegen, „In 3D“, Prüfung | schaut auf das fertige Ergebnis | je Klick auf „KI drüberschauen lassen“ |
| Ganzes Haus | denkt beim Verlegen mit und schaut am Ende drüber | je Geschoss und Gewerk, dazu eine am Ende |
| Chat | übersetzt freie Sätze in Befehle | je Satz, den das Programm nicht selbst versteht |

Zuerst brauchst du einen Zugang: {{titel: KI einschalten}}.

## Was ohne KI geht

Alles außer dem Ablesen von Bildern. DWG-, DXF- und IFC-Dateien und die meisten PDFs enthalten ihre Texte schon, dort bietet das Programm die KI gar nicht erst an. Auch das automatische Verlegen und Verbinden, Berechnen, Durchbrüche, Schemas, Pläne und alle Chat-Sätze aus der Tabelle in {{titel: Was du schreiben kannst}} laufen ohne KI und ohne Internet.

Fällt die KI aus, ist die Grenze erreicht oder kommt eine unbrauchbare Antwort, arbeitet das Programm mit den festen Regeln weiter und sagt es dir. Deine Zeichnung bleibt, wie sie ist.

## Scan oder Foto ablesen

{{wo: x_einlesen | Fenster „Grundriss einlesen“, Bereich „KI-Hilfe“}}

{{bild: ki-lesen-vorher | Ein Scan vor dem Ablesen: Der Maßstab ist noch unbekannt | mittel}}

1. Scan oder Foto öffnen. Liegt das Bild quer, „Bild um 90° drehen“. Dann mit **„Ausschnitt“** einen Rahmen um den Grundriss ziehen. Nur dieser Teil wird verschickt.
2. **„Mit KI ablesen“** klicken und warten.
{: .nr}

{{bild: ki-lesen | Derselbe Scan nach dem Ablesen | mittel}}

1. Hier steht, wie viele Räume und Öffnungen gelesen wurden, was es gekostet hat und wo die KI unsicher war.
{: .nr}

Danach noch prüfen:

- **Maßstab:** Er gilt nur als sicher, wenn mehrere gelesene Maße zusammenpassen.
- **„Bitte prüfen“:** Was die KI ergänzt hat, trägt den Hinweis „Von der KI ergänzt, bitte Lage prüfen“.
- **Raumnamen:** Raum anklicken und verbessern, wenn etwas falsch gelesen ist.

In diesem Beispiel hat die KI alle 6 Räume, 10 Fenster und 8 Türen richtig gelesen. Es ist aber ein sauberer Scan. Alte, möblierte oder blasse Pläne haben wir noch nicht ausprobiert, dort ist mehr nachzuarbeiten.

Lies zuerst mit der KI ab und verbessere danach. Beim Ablesen gehen eigene Korrekturen verloren, das Programm fragt vorher.

## Leitungen mit KI verlegen

{{wo: x_routing | Leiste „Berechnung“, Knopf „Leitungen verlegen“}}

{{bild: ki-verlegen | Reiter „Verlegen“ mit eingeschalteter KI | schmal}}

1. Gewerke ankreuzen.
2. „KI mitdenken lassen“ ankreuzen.
3. Auf Wunsch etwas mitgeben, zum Beispiel „Heizung mittig im Flur führen“ oder „nichts durch das Schlafzimmer“.
4. „Leitungen verlegen“ klicken.
{: .nr}

Ist der Weg der KI gut, steht er als „Vorschlag der KI“ in der Liste neben den Wegen des Programms. Vergleich Länge, Bögen und Durchbrüche und nimm den, der dir am besten passt.

Ist ihr Weg schlechter oder ließe sich damit weniger anschließen, wird er nicht übernommen. Das Programm sagt es dir im Ergebnis:

{{bild: ki-ergebnis | Hier war der Weg des Programms besser | schmal}}

Die Hinweise der KI bekommst du trotzdem. Hier warnt sie, dass die Badewanne weit vom Fallstrang entfernt ist. Darunter stehen die Kosten.

Steht dort „Die KI hatte am Weg nach den Regeln nichts zu ändern“, fand sie den Weg des Programms gut. Im Reiter „In 3D“ geht es genauso, dort wählt die KI auch die Höhenlage mit.

## KI drüberschauen lassen

{{wo: x_routing | Reiter „In 3D“, Abschnitt „Prüfung“}}

Abstände, Gefälle und Zusammenstöße prüft das Programm selbst. Die KI sucht, was feste Regeln nicht sehen: Fehlt ein Bauteil? Ist etwas falsch verbunden? Macht eine Leitung einen unnötigen Umweg?

1. Oben „Ganzes Haus“ oder nur das gezeigte Geschoss wählen.
2. „Jetzt prüfen“ klicken und Rotes zuerst beheben.
3. **„KI drüberschauen lassen“** klicken. Der Knopf erscheint, wenn Leitungen da sind und die KI eingeschaltet ist.
4. Die Hinweise lesen, höchstens sechs. „In der Zeichnung zeigen“ springt zur Stelle.

Die KI ändert nichts an der Zeichnung. Ihre Hinweise sind {{u}}, entscheide selbst. Nach einer Änderung verschwinden sie, dann kannst du neu fragen.

Mit echter KI ist das noch nicht ausprobiert.

## Einen Weg erfragen

{{wo: auto_verbinden | Zeichentafel, „Automatisch verbinden“}}

1. Einen Gegenstand, Raum oder die ganze Etage anklicken, bis der Vorschlag zu sehen ist.
2. Im Fenster „KI nach einem Weg fragen“ aufklappen.
3. Aufschreiben, was dir wichtig ist, dann **„KI fragen“**.
4. Der Weg erscheint als „Vorschlag der KI“ bei den möglichen Wegen. Übernehmen oder einen anderen wählen.

Mit echter KI ist das noch nicht ausprobiert.

## Freie Sätze im Chat

{{wo: chat | Leiste „Ansicht“, Knopf „Chat“}}

{{bild: ki-chat | Eine Frage an die KI | schmal}}

Versteht das Programm deinen Satz nicht selbst, steht dort „Die KI liest den Satz …“. Sie sucht passende Befehle aus, fragt nach oder antwortet kurz. Du siehst jede Änderung zuerst als Vorschau und entscheidest mit „Übernehmen“ oder „Verwerfen“.

Mit KI kannst du mehrere Dinge in einem Satz sagen oder umschreiben, was du meinst. Sie beantwortet auch Fachfragen. Solche Antworten sind {{u}}, prüfe sie für dein Projekt.

Gewohnheiten merkt sie sich ebenfalls. Schau danach im Reiter „Gedächtnis“ nach, ob die Regel so stimmt.

## Was es kostet

Bezahlt wird je Anfrage. Wo du den Verbrauch siehst, hängt vom Zugang ab:

| Zugang | Anzeige |
|---|---|
| Code für Büros | im Fenster „KI-Zugang“ in Prozent der Monatsgrenze. Am 1. beginnt sie neu |
| über den Auftragsmanager | beim Ablesen, Verlegen und Verbinden in US-Cent direkt im Ergebnis. Der Chat zeigt keinen Betrag |

Zur Orientierung, im Dezember 2026 an kleinen Beispielen gemessen:

| Anfrage | Dauer | Kosten |
|---|---|---|
| Scan eines Erdgeschosses ablesen, ganzes Blatt | 13 Sekunden | 6,5 US-Cent |
| Ein Erdgeschoss verlegen, alle Gewerke | 23 Sekunden | 5,5 US-Cent |
| Erster freier Satz im Chat | 1 bis 2 Sekunden | 2,6 US-Cent |
| Jeder weitere Satz innerhalb von 5 Minuten | 1 bis 2 Sekunden | 0,4 US-Cent |

Größere Geschosse und volle Pläne kosten mehr. Bei „In 3D“ und „Ganzes Haus“ kommt der Betrag mehrmals zusammen, weil je Geschoss gefragt wird.

So bleibt es günstig:

- „KI mitdenken lassen“ nur ankreuzen, wenn der Weg des Programms nicht gefällt. Das Programm merkt sich die Einstellung.
- Nur die Gewerke ankreuzen, um die es geht.
- Beim Scan zuerst Seite, Drehung und Ausschnitt richtig einstellen, dann einmal ablesen.
- Im Chat die einfachen Sätze benutzen, sie kosten nichts.

## Was an die KI geht

| Funktion | Das wird geschickt |
|---|---|
| Ablesen | der gewählte Ausschnitt als Bild, ohne Ausschnitt das ganze Blatt. Stehen Name oder Adresse des Bauherrn darauf, gehen sie mit |
| Verlegen, Verbinden, Drüberschauen, Ganzes Haus | Maße des Geschosses, Raum- und Gegenstandsnamen, Regeln, dein Wunsch |
| Chat | dein Satz, die letzten Sätze, Raum- und Gegenstandsnamen, gemerkte Regeln |

Projektname, Bauherr und deine Zeichnungsdatei gehen beim Verlegen und im Chat nicht mit. Der Weg führt über den Server von BIM und CAD zu Anthropic, dem Anbieter der KI. Zieh vor dem Ablesen einen „Ausschnitt“ um den Grundriss, dann bleibt das Schriftfeld bei dir.

::: fehler
„Es ist noch kein KI-Zugang eingetragen“
: Auf „KI-Zugang“ klicken und den Code einfügen.

„Die KI-Grenze für diesen Monat ist aufgebraucht“
: Bis zum 1. ohne KI weiterarbeiten oder bei BIM und CAD eine höhere Grenze anfragen.

Der Bereich „KI-Hilfe“ fehlt beim Einlesen
: Der Plan enthält seine Texte schon. Die KI wird nicht gebraucht.

„Das Geschoss ist zu groß für einen KI-Vorschlag“
: Einzelne Gewerke ankreuzen und nacheinander verlegen.

„Das Haus ist zu groß für eine KI-Prüfung“
: Oben auf das gezeigte Geschoss umstellen und die Geschosse einzeln prüfen lassen.

Die KI hat einen Raum falsch gelesen
: Raum anklicken und den Namen verbessern. Noch einmal ablesen lohnt nur bei einem besseren Bild.
:::

# Berechnen

{{wo: x_berechnen | Leiste „Berechnung“, Knopf „Berechnen“}}

::: ungeprueft
Alle Formeln und Werte stammen aus frei zugänglichen Fachquellen und sind **noch nicht mit den Normen abgeglichen**. Nutze die Ergebnisse zur Vorplanung und prüfe sie. Unter „Rechenwerte und Quellen“ steht, woher jeder Wert kommt.
:::

Das Fenster rechnet sofort, sobald du etwas änderst. In die Zeichnung kommt erst etwas, wenn du unten auf **„Berechnen und Dimensionen eintragen“** klickst, und zwar nur für den **offenen Reiter**.

So liest du die Listen:

- Jede **Teilstrecke** zeigt Geschoss, Länge, Menge und Ergebnis. Anklicken klappt den **Rechenweg** auf.
- „In der Zeichnung zeigen“ springt zur Leitung.
- Unter „Werte je Gegenstand“ kannst du eigene Werte eintragen. Ein leeres Feld heißt Vorgabe.
- Eine rote Zahl am Reiter sagt, wie viele Fehler dort noch offen sind.

## Abwasser

{{bild: ber-abwasser | Abwasser, eine Teilstrecke aufgeklappt | mittel}}

1. **Nutzung** wählen. Sie bestimmt, wie viel gleichzeitig abläuft.
2. Rechenweg der angeklickten Teilstrecke.
3. Eintragen.
{: .nr}

Hat das Haus Dachabläufe oder Rinnen, erscheinen zusätzlich die Felder „Regenspende“ und „Jahrhundertregen“. Frag die Werte für deinen Ort ab, die Vorgabe ist nur eine Annahme. Bei Dachabläufen trägst du unten die angeschlossene Fläche ein.

## Trinkwasser

{{bild: ber-trinkwasser | Trinkwasser mit ungünstigster Stelle | mittel}}

Oben steht die **ungünstigste Stelle** im Haus und welcher Druck dort noch ankommt. Reicht er nicht, wird es rot.

- **Mindestdruck am Hausanschluss:** beim Wasserversorger erfragen. Ohne Eintrag rechnet das Programm mit 4 bar.
- **Rohr:** gilt für alle Trinkwasserleitungen ohne eigene Rohrart.
- Gibt es eine Zirkulation, stehen auch Fördermenge und Druck der **Zirkulationspumpe** da.
- **Ausdehnungsgefäß am Warmwasserspeicher:** den Inhalt des Speichers in Litern eintragen oder den Vorschlag für die Speichergröße übernehmen, dazu Ruhedruck und Sicherheitsventil. Das Programm nennt Größe und Vordruck.

### Größe des Warmwasserspeichers

Das Programm erkennt die Wohnungen an ihren Küchen, zählt die Zimmer und sieht nach, ob eine Badewanne oder eine Dusche gezeichnet ist. Daraus schlägt es eine Größe vor {{u}}.

{{bild: ber-warmwasser | Vorschlag für den Warmwasserspeicher | breit}}

1. **Temperatur im Speicher.** Je kälter, desto größer muss er sein.
2. **Personen** je Wohnung eintragen. Leer gilt die übliche Belegung nach Zimmerzahl.
3. **Bad** prüfen. Vorgabe ist, was gezeichnet ist.
4. **„… l übernehmen“** trägt den Inhalt am Speicher ein. Das Ausdehnungsgefäß wird gleich mitgerechnet.
{: .nr}

Die Literzahl ist ein Beispiel: Im Datenblatt deines Speichers muss die Leistungskennzahl mindestens so groß sein wie angezeigt. „Ganzes Haus“ trägt den Vorschlag selbst ein und nennt ihn in der Prüfliste.

### Wärmedehnung

{{bild: ber-dehnung | So viel länger werden die warmen Rohre | breit}}

Warme Rohre werden länger. Für Warmwasser, Zirkulation, Vorlauf und Rücklauf zeigt das Programm je Rohrart die längste gerade Strecke und um wie viele Millimeter sie wächst. Ab 10 m ohne Ausgleich kommt eine Meldung: Sie nennt, wie viele Dehnungsbögen nötig sind und wie lang ihre Schenkel sein müssen. Zeichnest du den Bogen in dieser Größe, verschwindet die Meldung. Die 10 m und die Temperatur beim Einbau kannst du ändern. Bei der Heizung steht der Abschnitt im Reiter „Heizung“.

## Heizung

1. Zuerst je Raum die **Heizlast** in Watt eintragen, oder sie aus dem Auftragsmanager holen. Wie das geht, steht unter {{titel: Heizlast aus dem Auftragsmanager}}.
2. **Vorlauf** und **Spreizung** prüfen. Ohne Eintrag rechnet das Programm mit 55 °C.
3. Je Raum steht jetzt, ob der Heizkörper reicht: ✓ oder ⚠ mit der fehlenden Leistung.
4. Beim Speicher die **Ladeleistung** eintragen, sonst fehlt sie in der Leitung.
5. Eintragen.

Alle Heizkörper auf einmal passend machen: Fenster „Heizlast“, „Heizkörper auslegen …“. Räume ohne Heizkörper bekommen einen, zu kleine werden größer. Du siehst vorher eine Liste.

Außerdem bekommst du die Werte für die **Pumpe** und unter „Abgleich“ die Einstellung jedes Ventils.

### Anlagenschema

Das Bild steht im Reiter „Heizung“ und entsteht aus deiner Zeichnung. Es zeigt den Weg vom Wärmeerzeuger bis zu den Heizflächen.

{{bild: ber-anlagenschema | Anlagenschema mit Wärmepumpe | breit}}

Gestrichelt ist, was fehlt oder nicht verbunden ist. Darunter steht dasselbe als Liste, Fehlendes mit ⚠. Ergänze es in der Zeichnung, dann stimmt auch das Bild wieder.

### Ausdehnungsgefäß

Das Programm zählt das Wasser in Rohren, Heizkörpern und Fußbodenheizung zusammen und nennt Größe, Vordruck und Fülldruck. Gibt es einen Pufferspeicher, trag seinen Inhalt in Litern ein oder übernimm den Vorschlag, sonst gibt es kein Ergebnis. Beim Wärmeerzeuger ist der Inhalt freiwillig.

So kommt es in den Plan:

{{bild: ber-gefaess | Ausdehnungsgefäß im Reiter „Heizung“ | breit}}

1. Höchste Wassertemperatur prüfen.
2. Sicherheitsventil wählen, meist 3 bar.
3. Hast du schon ein Gefäß, trag hier seine Liter ein. Das Programm sagt, ob es reicht. Bleibt das Feld leer, gilt die berechnete Größe.
{: .nr}

Dann in der Zeichnung:

1. Tafel, Reiter „Gegenstände“: „Ausdehnungsgefäß“ wählen und neben den Wärmeerzeuger setzen. Beim Warmwasserspeicher heißt es „Ausdehnungsgefäß Trinkwasser“.
2. „Automatisch verbinden“ klicken und dann das Gefäß anklicken.
3. Im Fenster „Berechnen“ auf „Berechnen und Dimensionen eintragen“ klicken. Das Gefäß bekommt seine Größe, sie steht dann auch in den Mengen.

::: ungeprueft
Die Rechnung ist nicht mit der Norm abgeglichen. Aufgeklappt zeigt „Rechenweg“ jeden Schritt zum Nachrechnen.
:::

## Wärmepumpe mit Pufferspeicher

Zwischen Wärmepumpe und Heizkreise gehört ein **Pufferspeicher**. Er sorgt dafür, dass immer genug Wasser umläuft und beim Abtauen Wärme da ist. Hängt ein Heizkörper oder ein Verteiler direkt an der Wärmepumpe, meldet das Programm das in Rot, auch bei Leitungen, die du selbst gezeichnet hast. Gemeldet wird auch, wenn der Speicher verkehrt herum angeschlossen ist oder der Warmwasserspeicher hinter dem Puffer hängt.

| Anschlussart | So läuft das Wasser |
|---|---|
| Trennspeicher (Vorgabe) | Die Wärmepumpe lädt den Speicher, die Heizkreise holen sich die Wärme mit eigener Pumpe |
| Reihenspeicher | Der Vorlauf geht direkt zu den Heizkreisen, der Speicher sitzt nur im Rücklauf. Passt am besten zu reiner Fußbodenheizung. Es müssen immer genug Heizkreise offen sein, oder ein Überströmventil gehört dazu |

So legst du ihn aus:

{{bild: ber-puffer | Pufferspeicher im Reiter „Heizung“ | breit}}

1. **Anschlussart** wählen. Nach einem Wechsel die Heizung neu verlegen.
2. **Liter je kW** Heizlast. 20 ist ein Faustwert {{u}}. Was der Hersteller der Wärmepumpe verlangt, geht vor.
3. **Sperrzeit:** Schaltet dein Stromversorger die Wärmepumpe zeitweise ab, trag die Stunden ein. Der Speicher wird dann deutlich größer, schon eine Stunde braucht im Beispielhaus mehrere hundert Liter.
4. **„… l übernehmen“** trägt den Vorschlag am Speicher ein.
{: .nr}

**Umschaltventil und Pumpe:** Die Wärmepumpe macht entweder Warmwasser oder heizt. Deshalb zählt in der gemeinsamen Leitung nur die größere Wassermenge.

## Fußbodenheizung

{{bild: ber-fussboden | Fußbodenheizung im Wohnzimmer | mittel}}

1. Reiter „Fußboden“, im Raum bei „Heizfläche“ **„Fußbodenheizung“** wählen.
2. Bodenbelag wählen. Holz und Teppich lassen weniger Wärme durch.
3. „Verlegbare Fläche“ prüfen. Vorgabe sind 90 % des Raums.
4. Verlegeabstand auf „automatisch“ lassen oder festlegen.

Das Ergebnis nennt Verlegeabstand, Zahl und Länge der Heizkreise, Wärmeabgabe, Wassermenge und Bodentemperatur. Reicht es nicht, steht dort, welcher Vorlauf nötig wäre. Im Bild fehlen 150 W, die übernimmt ein Heizkörper.

Setz im Plan einen „Verteiler Fußbodenheizung“. Sonst rechnet das Programm mit 5 m Zuleitung je Weg. Die Rohrschlangen zeichnet der Chat.

**Statt Heizkörpern:** Schreib im Chat „Fußbodenheizung statt Heizkörpern im Erdgeschoss, mit eigenem Heizkreis“. Das geht auch für einzelne Räume oder das ganze Haus.

1. Die Heizkörper und ihre Leitungen verschwinden, ein Verteiler kommt dazu und wird angeschlossen.
2. Jeder Raum bekommt seine Rohrschlangen, höchstens 100 m je Heizkreis. Vorlauf ist rot, Rücklauf blau.
3. Ist die übrige Heizung wärmer, sitzen Mischer und Pumpe am Verteiler. Das ist der eigene Heizkreis.
4. Reicht der Boden allein nicht, bleibt ein Heizkörper stehen. Der Chat nennt die fehlende Leistung.

Vorlauf ändern: „Fußbodenheizung auf 35 Grad“. Zurück: „Doch wieder Heizkörper“. Hast du dort nichts von Hand geändert, ist alles genau wie vorher.

Bei engem Rohrabstand kreuzen sich manchmal einzelne Zuleitungen am Verteiler. Der Chat sagt es dir, dann dort nachbessern.

## Eigene Rechenwerte verwenden

{{wo: | Fenster „Berechnen“, „Rechenwerte und Quellen“}}

Hast du Normwerte vorliegen, kannst du sie eintragen:

1. „Werte-Datei herunterladen“ und mit einem Texteditor öffnen.
2. Werte ändern. Unter `_geprueft` eintragen, was du geprüft hast.
3. „Werte-Datei laden“. Der Hinweis „Noch nicht mit der Norm geprüft“ verschwindet dann für diesen Teil.

::: fehler
Der Knopf „eintragen“ ist grau
: Es gibt noch keine zusammenhängenden Leitungen zu einem Ziel. Prüfe, ob die Leitungsenden wirklich auf den Anschlüssen sitzen.

Eine Leitung behält ihre alte Nennweite
: Sie wurde von Hand eingetragen, und Handwerte gehen vor. Mit „Leitungen einfärben nach“, „Berechnet oder von Hand“ siehst du, welche das sind.

Nach der Änderung einer Rohrart stimmen die Maße nicht
: Noch einmal berechnen und eintragen.
:::

# Durchbrüche und Schlitze

{{wo: x_durchbrueche | Leiste „Berechnung“, Knopf „Durchbrüche“}}

Findet alle Stellen, an denen Leitungen durch Wände, Decken und Bodenplatte gehen oder in einer Wand liegen, und führt die Liste für Rohbau und Statik.

::: ungeprueft
Zuschläge und Größen sind Erfahrungswerte. Ob ein Durchbruch oder Schlitz zulässig ist, entscheidet der Statiker. **Brandschutz prüft das Programm nicht.**
:::

## Suchen und abgleichen

1. Leitungen fertig verlegen und berechnen, denn die Größe hängt vom Rohr ab.
2. **„Durchbrüche und Schlitze suchen“** klicken.
3. Einen Eintrag anklicken, um ihn in der Zeichnung zu sehen.

Nach Änderungen klickst du **„Neu abgleichen“**. Nummern, Bemerkungen und Handmaße bleiben. Was schon freigegeben war und sich geändert hat, steht danach auf „geändert, neu prüfen“. Was nicht mehr gebraucht wird, auf „entfällt“.

| Kürzel | Bedeutung |
|---|---|
| WD | Wanddurchbruch |
| DD | Deckendurchbruch |
| BD | Durchbruch in der Bodenplatte |
| SL | Schlitz in der Wand |

`WD-EG-03` ist also der dritte Wanddurchbruch im Erdgeschoss. „UK“ ist die Unterkante über dem fertigen Fußboden.

## Darf der Schlitz in diese Wand?

Bei jedem Schlitz steht in der Spalte „Größe“, wie viel Wand stehen bleibt und was damit geht:

| Text | Bedeutung |
|---|---|
| „Darf gefräst werden.“ | geht auch nachträglich in der fertigen Wand |
| „Nur beim Mauern aussparen …“ | zu groß zum Fräsen. Der Rohbauer lässt den Schlitz beim Mauern frei |
| „Statiker nötig: …“ | braucht einen Nachweis. Der Grund steht dahinter |

{{bild: dur-schlitze | Drei Schlitze von Hand, drei verschiedene Auskünfte | breit}}

Das Programm weiß nicht, ob eine Wand trägt. Es rechnet deshalb immer so, als ob sie trägt.

::: ungeprueft
Die Grenzen stammen aus einem Merkblatt zum Eurocode 6 von 2015 und sind nicht mit der Norm abgeglichen. Sie ersetzen den Statiker nicht.
:::

## Stand verfolgen

Je Eintrag wählst du: geplant, beim Statiker/Architekten, freigegeben, abgelehnt. Mit den Filtern Geschoss, Art und Stand zeigst du nur einen Teil und setzt dann über „Alle gezeigten auf“ alle zusammen. Die „Excel-Liste“ enthält immer alles.

## Maße ändern

„Ändern“ klicken, neue Maße und auf Wunsch eine Bemerkung eintragen, „Übernehmen“. Diese Maße bleiben beim Abgleichen stehen.

{{bild: dur-aendern | Deckendurchbruch im Schacht ändern | klein}}

## Von Hand setzen

Für Durchbrüche ohne Leitung, zum Beispiel für den Elektriker.

1. „Von Hand setzen …“ klicken.
2. Form wählen: eckig, rund, Schlitz senkrecht oder waagerecht.
3. Maße und Unterkante eintragen.
4. „In der Zeichnung platzieren“ und die Stelle anklicken: in einer Wand oder frei für die Decke.

{{bild: dur-schlitz | Waagerechter Schlitz | schmal}}
{{bild: dur-plan | Durchbruch WD-EG-12 und Schlitz SL-EG-01 von Hand gesetzt | mittel}}

## Durchbruchsplan

„Durchbruchsplan erstellen“ legt je Geschoss einen eigenen Plan an: nur Gebäude und Durchbrüche, mit Größe, Leitungen und Maßen bis zur nächsten Wand. Du findest ihn im Fenster „Pläne“ und gibst ihn dort als PDF oder DXF aus.

Das geht auch **ohne Gebäude**, nur aus den Pfeilen der Steigstränge. Dann stehen die Maße zwischen den Durchbrüchen.

## Größen einstellen

{{bild: dur-groessen | „Größen einstellen“ mit der Tabelle für Schlitze | mittel}}

| Wert | Vorgabe | Wirkung |
|---|---|---|
| Luft rundum | 3 cm | Zuschlag auf jeder Seite, zusätzlich zur Dämmung |
| Maße aufrunden auf | 5 cm | nur eckige Durchbrüche |
| Zusammenfassen bis Abstand | 10 cm | näher beieinander wird daraus einer |
| Schlitze: warnen, wenn weniger Wand bleibt als | 11,5 cm | nur ein Hinweis |
| Einzelne Rohre als runde Bohrung | an | aus: alles eckig |

Darunter steht die Tabelle **„Schlitze in tragenden Wänden ohne Statiker“**: je Wanddicke, wie tief und breit ein Schlitz sein darf. Alles in cm, 0 heißt nicht erlaubt. Nennt dir dein Statiker andere Werte, trag sie hier ein, sie gelten sofort. „Tabelle zurücksetzen“ holt die Vorgaben zurück.

::: fehler
Es werden keine Deckendurchbrüche gefunden
: Die Steigstränge fehlen, oder ihr Pfeil geht nicht in das nächste Geschoss.

Sehr viele kleine Durchbrüche nebeneinander
: „Zusammenfassen bis Abstand“ erhöhen und neu abgleichen.

Texte liegen übereinander
: Im Plan über „Pläne“, „In der Zeichnung anpassen“ auseinanderziehen, oder einen größeren Maßstab wählen.
:::
