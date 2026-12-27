# Was TGA-CAD kann {teil="Erste Schritte"}

TGA-CAD ist ein Aufsatz für das freie Zeichenprogramm FreeCAD. Damit planst du Entwässerung, Trinkwasser und Heizung für ein ganzes Haus: vom Grundriss des Architekten bis zu Plan, Schema und Mengenliste.

Du zeichnest im Grundriss, also von oben. Das Programm kennt dabei immer die Höhen. Deshalb kannst du jederzeit in die 3D-Ansicht wechseln, einen Schnitt legen oder Durchbrüche suchen lassen, ohne etwas doppelt zu zeichnen.

## Der übliche Weg

| Schritt | Was du tust | Womit | Mehr dazu |
|---|---|---|---|
| 1 | Grundriss des Architekten laden | Grundriss einlesen | {{seite: Grundriss einlesen}} |
| 2 | WC, Waschtisch, Heizkörper und Technik setzen | Leitungen verlegen, Zeichentafel | {{seite: Gegenstände setzen}} |
| 3 | Schacht mit Steigsträngen setzen | Zeichentafel | {{seite: Schacht mit Leitungen setzen}} |
| 4 | Leitungen verlegen, automatisch oder von Hand | Leitungen verlegen, Zeichentafel | {{seite: Leitungen automatisch verlegen}} |
| 5 | Nennweiten berechnen und eintragen | Berechnen | {{seite: Berechnen}} |
| 6 | Durchbrüche und Schlitze suchen | Durchbrüche | {{seite: Durchbrüche und Schlitze}} |
| 7 | Beschriften und bemaßen | Leiste Beschriftung | {{seite: Beschriften und bemaßen}} |
| 8 | Pläne, Schemas und Mengen ausgeben | Pläne, Schema, Mengen | {{seite: Pläne}} |

Die Schritte 2 bis 8 kann dir das Programm auch in einem Durchgang vorschlagen, siehe {{titel: Ganzes Haus zeichnen lassen}}. Prüfen musst du den Vorschlag selbst. Deshalb hilft es, jeden Schritt einmal von Hand gemacht zu haben.

Den Weg von Hand gehst du im Kapitel {{titel: Ein Haus von Anfang bis Ende}} einmal komplett. Wenn du nur eine Stunde Zeit hast, nimm diese.

## So ist das Handbuch aufgebaut

- **Erste Schritte** erklärt Einrichten und Oberfläche.
- **Ein Haus von Anfang bis Ende** führt mit mitgelieferten Beispielplänen durch alles Wichtige.
- **Nachschlagen** beschreibt jedes Werkzeug und jedes Fenster: wofür es ist, wo du es findest, die Schritte, die Einstellungen und was oft schiefgeht.
- **Anhang** enthält alle Tasten, eine Liste „Problem und Abhilfe“, alle Gegenstände und die Grenzen des Programms.

Knöpfe und Felder stehen in „Anführungszeichen“, Tasten so: [[Strg]] + [[Z]]. Rote Nummern in den Bildern gehören zur nummerierten Liste daneben oder darunter.

## Was du selbst prüfen musst

::: ungeprueft
**Rechenwerte sind noch nicht mit den Normen abgeglichen.** Nennweiten, Heizkörper, Fußbodenheizung, Schachtgrößen, Schlitztiefen und die Regeln beim Verlegen beruhen auf frei zugänglichen Fachquellen und üblichen Erfahrungswerten. Nimm die Ergebnisse als Vorschlag und prüfe sie, bevor danach gebaut oder ausgeschrieben wird. Stellen, für die das gilt, tragen in diesem Handbuch das Zeichen {{u}}.
:::

Nicht geprüft werden außerdem Brandschutz, Schallschutz und ob ein Durchbruch statisch zulässig ist. Zu Schlitzen gibt das Programm eine Auskunft, die den Statiker nicht ersetzt. Was noch fehlt, steht unter {{titel: Grenzen und ungeprüfte Werte}}.

# Einrichten

## Zum ersten Mal einrichten

{{wo: | Windows, einmalig, etwa zehn Minuten}}

1. FreeCAD **26.3** von der offiziellen Seite laden und installieren: `github.com/FreeCAD/FreeCAD/releases/tag/26.3`. FreeCAD ist kostenlos.
2. FreeCAD einmal starten und wieder schließen. Dabei legt es seine Ordner an.
3. Die ZIP-Datei mit TGA-CAD entpacken: Rechtsklick, „Alle extrahieren“.
4. Im entpackten Ordner **„TGA einrichten.cmd“** doppelklicken.
5. FreeCAD starten. Es öffnet gleich **„TGA“**, sonst oben in der Auswahl der Arbeitsbereiche wählen.

Beim nächsten Start ist FreeCAD auf Deutsch und TGA-CAD gleich da.

::: fehler
„TGA“ steht nicht in der Auswahl
: FreeCAD war beim Einrichten noch offen, oder es ist eine andere Version als 26.3. FreeCAD schließen, Schritt 4 wiederholen, neu starten.

Der Doppelklick auf „TGA einrichten.cmd“ tut nichts
: Den Ordner „TGA“ von Hand nach `%APPDATA%\FreeCAD\v26-3\Mod` kopieren. Die Adresse kannst du so in die Adresszeile des Explorers eingeben.

Der Doppelklick zeigt einen Fehler, die Datei liegt noch in der ZIP
: Erst entpacken, dann doppelklicken.
:::

## Eine neue Fassung einspielen

FreeCAD schließen, die neue ZIP-Datei entpacken und wieder „TGA einrichten.cmd“ doppelklicken. Projekte, eigene Rechenwerte und der KI-Zugang bleiben erhalten.

## KI einschalten

{{wo: ki | Leiste „Projekt“, Knopf „KI-Zugang“}}

Die KI ist freiwillig. Sie liest Raumnamen und Maße aus gescannten Plänen, denkt beim Verlegen und Verbinden der Leitungen mit und hilft im Chat bei Sätzen, die das Programm allein nicht versteht. Alles andere geht ohne.

1. „KI-Zugang“ anklicken.
2. Den Zugangscode einfügen. Er beginnt mit `tga1.`
3. „Verbinden“ klicken. Danach steht dort, für welches Büro der Code gilt und wie viel vom Monat schon verbraucht ist.

{{bild: aus-ki | Das Fenster „KI-Zugang“, bevor ein Code eingetragen ist | mittel}}

Ist dein CAD mit dem Auftragsmanager verbunden, geht die KI auch ohne Code ({{seite: Mit dem Auftragsmanager verbinden}}).

Was die KI kann, was sie kostet und was dabei verschickt wird, steht unter {{titel: Die KI nutzen}}.

# Die Oberfläche

{{bild: ui-ueberblick | TGA-CAD mit dem Beispielhaus | breit}}

1. **Leisten** mit allen Befehlen, in sechs Gruppen. Sie stehen links im Fenster „TGA Werkzeuge“ mit Namen und Tastenkürzel. Wer sie lieber oben hat wie im Bild: „Wieder als Leiste oben“.
2. **Arbeitsbereich.** Hier muss „TGA“ stehen.
3. **Geschoss tiefer und höher.** Das geht auch mit [[Bild ab]] und [[Bild auf]].
4. **Baum** mit allem, was im Projekt liegt, nach Geschoss und Gewerk sortiert.
5. **Eigenschaften** des Teils, das gerade gewählt ist, zum Beispiel Nennweite und Höhe.
6. **Zeichnung.** Hier zeichnest du. Zoomen und Verschieben geht mit dem Mausrad.
7. **Zeichentafel.** Oben stehen Projekt, Geschoss und Maßstab, darunter immer, was als Nächstes zu tun ist.
8. **Reiter der Tafel:** Zeichnen, Gegenstände, Rohre, Layer und Geschosse.
9. **Statuszeile** von FreeCAD.
{: .nr .zwei}

## Projekt anlegen, öffnen, speichern

{{wo: neu | Leiste „Projekt“, Knopf „Neues Projekt“}}

1. „Neues Projekt“ klicken und den Namen des Bauvorhabens eingeben. Du bekommst ein leeres Projekt mit einem Erdgeschoss.
2. Mit [[Strg]] + [[S]] speichern. Alles liegt in **einer** Datei mit der Endung `.FCStd`, auch der eingelesene Grundriss.
3. Später öffnest du sie über „Datei“, „Öffnen“ oder mit [[Strg]] + [[O]].

Zum Ausprobieren gibt es daneben {{icon: beispiel}} **„Beispielhaus öffnen“**: ein Einfamilienhaus mit zwei Geschossen, in dem schon etwas geplant ist. Du kannst darin nichts kaputt machen.

::: fehler
Alle Knöpfe sind grau
: Es ist kein TGA-Projekt offen. „Neues Projekt“ klicken oder eine Datei öffnen.

Eine normale FreeCAD-Datei ist offen, aber die Tafel sagt „Noch kein TGA-Projekt offen“
: TGA-CAD arbeitet nur mit Projekten, die mit „Neues Projekt“ begonnen wurden.
:::

## Sich in der Zeichnung bewegen

| Was | Wie |
|---|---|
| Näher heran, weiter weg | Mausrad. Es zoomt dorthin, wo der Mauszeiger steht |
| Verschieben | mittlere Maustaste gedrückt halten und ziehen |
| Alles zeigen | Taste [[V]], dann [[F]] |
| Drehen in 3D | [[Umschalt]] halten und mit der rechten Maustaste ziehen |
| Zurück zum Grundriss | {{icon: plan}} „Grundriss“ in der Leiste „Ansicht“ |

Zwischen {{icon: plan}} **Grundriss** und {{icon: dreid}} **3D** wechselst du jederzeit. In 3D siehst du das ganze Haus mit allen Leitungen. Gezeichnet wird im Grundriss.

{{bild: ui-3d | Dasselbe Haus in 3D | mittel}}

::: fehler
Die Ansicht ist schräg oder verdreht
: Einmal „Grundriss“ klicken. Dann schaust du wieder genau von oben.

Die Maus dreht oder verschiebt anders als beschrieben
: Unten rechts in der Statuszeile steht, welche Maussteuerung gewählt ist. Beschrieben ist hier „CAD“.
:::

## Etwas auswählen

- **Ein Teil:** anklicken.
- **Mehrere Teile:** mit gedrückter [[Strg]]-Taste nacheinander anklicken.
- **Alles Gleiche:** ein Teil anklicken, dann {{icon: gleiche}} „Gleiche auswählen“ ({{seite: Gleiche auswählen}}).
- **Nichts mehr:** in eine leere Stelle klicken.

Solange du ein Werkzeug benutzt, wählt ein Klick nichts aus. Beende das Werkzeug zuerst mit Rechtsklick oder [[Esc]].

## Eigenschaften ändern

{{wo: | Fenster „Eigenschaften“ links}}

Klick ein Teil an. Links stehen seine Größe, seine Werte und deine eigenen Angaben. Wert ändern, [[Eingabe]] drücken. Die Zeichnung passt sich sofort an, angeschlossene Leitungen kommen mit.

{{bild: kat-eigenschaften | Ein Heizkörper ist angeklickt | schmal}}

| Teil | Was du ändern kannst |
|---|---|
| Leitung | Rohrart, Nennweite, Höhe über dem Fußboden, Gefälle, ob die Automatik sie neu verlegen darf |
| Heizkörper | Bauart, Typ, Höhe, Länge, Anschluss, Leistung ({{seite: Heizkörper auswählen}}) |
| Steigstrang | Name, Nennweite, Rohrart, Pfeil |
| Andere Gegenstände | Maße, Werte für die Berechnung, Einbau an der Wand, Drehung |
| Raum | Name, Nummer, Temperatur, Heizlast |
| Wand, Fenster, Tür | Dicke, Breite, Höhe, Brüstung |
| Beschriftung | Text, Vorlage, Schrifthöhe, Drehung |
| Durchbruch | Nummer, Breite, Höhe, Bemerkung |
| Schnitt | Name, Blicktiefe |

Graue Werte kommen aus der Tabelle oder vom Programm. Du kannst sie überschreiben. Leerst du das Feld, gilt wieder der graue Wert.

Unter **Angaben** trägst du Hersteller, Bezeichnung oder Artikelnummer ein. „Eigenschaft hinzufügen …“ legt weitere an, zum Beispiel Farbe oder Wartung. Sie stehen auch in der IFC-Datei.

Hast du mehrere Teile gewählt, gilt die Änderung für alle. „verschieden“ heißt: Die Teile haben hier unterschiedliche Werte.

::: tipp
Eine Nennweite, die du hier von Hand einträgst, bleibt beim Berechnen stehen. Das Programm überschreibt sie nicht.
:::

## Rückgängig machen

[[Strg]] + [[Z]] nimmt den letzten Schritt zurück, [[Strg]] + [[Y]] holt ihn wieder. Das gilt für alles, auch für automatisches Verlegen, Berechnen und Geschoss übertragen. Jede dieser Aktionen zählt als ein Schritt.
