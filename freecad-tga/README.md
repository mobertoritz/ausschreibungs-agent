# TGA für FreeCAD

Kleines TGA-CAD für Entwässerung, Trinkwasser und Heizung. Grundlage ist das freie Programm
[FreeCAD](https://www.freecad.org) (Version 26.3). FreeCAD selbst bleibt unverändert, dieser Ordner ist nur eine Erweiterung.
So lassen sich neue FreeCAD-Versionen einfach übernehmen.

## Einrichten (Windows)
1. FreeCAD 26.3 von der [offiziellen Seite](https://github.com/FreeCAD/FreeCAD/releases/tag/26.3) installieren.
2. In diesem Ordner `npm ci && node bauen.mjs --paket` ausführen. Danach liegt `dist/TGA.zip` bereit.
3. In FreeCAD unter „Makro → Makros“ den angezeigten Benutzerordner öffnen und daneben in den Ordner `Mod` entpacken,
   sodass es dort `Mod/TGA/InitGui.py` gibt.
4. FreeCAD neu starten. Es öffnet gleich den Bereich „TGA“ mit offenem Chat, sonst oben in der Auswahl „TGA“ wählen. Beim nächsten Start ist die Oberfläche auf Deutsch.
   Anderer Startbereich: in FreeCAD unter „Bearbeiten → Einstellungen → Allgemein“. Die Wahl bleibt dann so.

### Für andere Büros
`node bauen.mjs --buero` baut `dist/TGA-CAD-Buero.zip`: Erweiterung, Einrichter zum Doppelklicken und Anleitung (`LIESMICH.txt`).
Die KI läuft dort über den Knopf „KI-Zugang“. Den Code legst du im Auftragsmanager an: Menü ⋮ → „KI-Zugänge für Büros“.

## Bedienen
- **Werkzeuge** stehen links im eigenen Fenster „TGA Werkzeuge“, nach Gruppen und mit Text. Am Titel ziehen: frei hinschieben oder andocken. Eine Überschrift anklicken klappt die Gruppe zu.
  Zurück zur Leiste oben: „Wieder als Leiste oben“, und wieder als Fenster: Menü „TGA → Werkzeuge als Fenster“ (Strg+F12).
- **Tastenkürzel** hat jedes Werkzeug, es steht rechts am Knopf. Jedes ist ein einziger Griff und passt so auch auf ein Tastenfeld wie das Stream Deck („Hotkey“). Ändern in FreeCAD unter „Werkzeuge → Anpassen → Tastatur“.
- **Beispielhaus öffnen** zeigt ein Einfamilienhaus mit zwei Geschossen zum Ausprobieren.
- Rechts in der Tafel ein Medium wählen und im Plan klicken. Rechtsklick beendet, Esc bricht ab. Ohne Werkzeug zeigt der Rechtsklick ein kurzes Menü zum angeklickten Teil.
  Beim Zeichnen eine Länge eintippen und mit Eingabe bestätigen.
- **Gegenstände** (WC, Waschtisch, Heizkörper …) drehen sich an der Wand von selbst richtig.
- **Steigstrang setzen** fragt, was der Strang in den anderen Geschossen macht, und legt ihn dort gleich mit an.
- **Layer**: ein- und ausschalten, Farbe, Linienstärke, Druck, Reihenfolge (siehe unten). **Geschosse**: anlegen, Höhe ändern, wechseln (Bild auf / Bild ab).
- **Anklicken und ziehen**: Leitung oder Gegenstand anklicken und mit gedrückter Maustaste verschieben, ohne vorher ein Werkzeug zu wählen. Angeschlossene Leitungen kommen mit (siehe unten).
- Oben: automatisch beschriften, Maßketten, 3D-Ansicht.
- **Geschoss übertragen**: Gleiche Geschosse nur einmal planen und dann in die anderen übernehmen, auf Wunsch nur einzelne Teile
  (z. B. nur die Schächte in den Keller).
- **PDF-Plan** fragt Plankopf, Maßstab, Blatt und Geschosse ab. Alles in einem Plan, Sanitär und Heizung getrennt oder je Gewerk.
- **Pläne** und Beschriftung je Maßstab: siehe unten.
- **DXF für AutoCAD** schreibt je Geschoss eine Datei. **Materialliste** schreibt Rohrmeter, Formstücke und Gegenstände je Geschoss nach Excel.

### Chat, Sprache und Gedächtnis
Der Chat ist rechts gleich offen. Schließen und wieder öffnen: Werkzeug „Chat“ (Strg+Umschalt+C), das merkt sich das Programm.
Ohne Gebäude bietet er „Grundriss laden“, „IFC-Gebäude laden“ und „Beispielhaus öffnen“ an. Schreib einfach, was du willst, zum Beispiel:
- „Lade den Grundriss“, „Lade die IFC-Datei“, „Zeichne das ganze Haus“
- „Mach im Flur die Leitungen an den Rand“, „Heizung im Schlafen an die linke Wand, 8 cm Abstand“
- „Verleg das Abwasser im Erdgeschoss neu“, „Setz noch ein Waschbecken ins Bad“, „Dreh das WC im linken Bad um 90 Grad“
- „Verbinde das Waschbecken im Bad mit dem Schacht“, „Schließ im Bad alles an“, „Halt die Heizung im Flur fest“ (bleibt beim Neuverlegen liegen). In der Vorschau zeigt „Anderer Weg“ weitere Verläufe
- Teil anklicken, dann „Schieb das 10 cm nach links“, „noch mal“, „Kaltwasser im Bad DN 20“
- „Mach alle Heizkörper 20 % größer“ (der Chat nimmt die nächste lieferbare Größe und zeigt sie in der Vorschau), „Heizkörper im Bad 1000 Watt“, „Versetze das Waschbecken in der Küche nach rechts“
- „Neues Geschoss darüber“, „Mach einen Keller drunter“, „Nenn das Obergeschoss Dachgeschoss“, „Maßstab 1:100“, „Mach die Heizung lila“
- „Tausch die Dusche gegen eine Badewanne“, „Kopier das Waschbecken ins Gäste-WC“, „Kopier das Bad ins Obergeschoss“, „Im Erdgeschoss Fußbodenheizung statt Heizkörpern“ (zeichnet Rohrschlangen, Verteiler, Mischer und Pumpe), „Fußbodenheizung auf 35 Grad“, „Doch wieder Heizkörper“
- „Blende die Heizung aus“, „Zeig mir das Obergeschoss in 3D“, „Wie viele Meter Trinkwasser gibt es?“, „rückgängig“

Änderungen kommen erst als Vorschau in die Zeichnung. „Übernehmen“ oder „ja“ setzt sie ein, „Verwerfen“, „nein“ oder Esc nicht. Jede Übernahme ist ein Schritt in „Rückgängig“. Fehlt etwas oder gibt es den Raum mehrmals, fragt der Chat nach.
Diese Sätze gehen ohne Internet. Was so nicht verstanden wird, liest die KI, wenn ein KI-Zugang eingetragen ist. Sie sucht nur den passenden Befehl aus, gezeichnet und geprüft wird hier. Dabei gehen dein Satz, die letzten Sätze im Chat, Raum- und Gegenstandsnamen und deine gemerkten Regeln hinaus, kein Projektname und keine Zeichnung.

**Sprechen:** Knopf mit dem Mikrofon (oder Strg+Umschalt+M). Beim ersten Mal lädt das Programm nach Rückfrage eine Spracherkennung (rund 510 MB, danach 0,7 GB auf der Platte). Sie läuft auf dem PC, kein Ton geht hinaus. Eine kurze Pause beendet den Satz. Nur Windows. Löschen: Ordner `%LOCALAPPDATA%\TGA-Sprache`.

**Gedächtnis** (zweiter Reiter im Chat): Sag „immer“ oder „nie“, zum Beispiel „Heizungsleitungen immer mit 5 cm Abstand zur Wand“, „Im Bad immer Dusche“, „Trinkwasser immer Edelstahl“. Verbesserst du automatisch verlegte Leitungen zweimal gleich, merkt sich das Programm die Regel von selbst und sagt es dir. Es wirkt beim nächsten automatischen Verlegen und Einrichten, auch im Fenster „Leitungen verlegen“. Was du dort für ein Projekt einstellst, geht vor. Jede Regel lässt sich ändern, löschen oder abschalten, auch alle zusammen. Gespeichert wird nur auf diesem PC, ohne Projektnamen.

### Eigenschaften, Heizkörpertypen und eigene Bauteile
- **Teil anklicken**: Links im Fenster „Eigenschaften“ stehen Größe, Werte und eigene Angaben, alles änderbar. Mehrere gewählte Teile ändern sich zusammen, angeschlossene Leitungen kommen mit.
- **Heizkörper**: Platten Typ 10, 11, 20, 21, 22 und 33, Röhren- und Badheizkörper in lieferbaren Größen. Die Leistung kommt aus Herstellerunterlagen, die Herkunft steht dabei. Typ 20 ist nur ein ungeprüfter Richtwert. Ist der Heizkörper zu klein, gibt es einen Vorschlag.
- **Eigener Typ**: „Als eigenen Typ speichern …“. Er steht dann vorn im Reiter „Gegenstände“. Den Typ bearbeiten ändert alle Teile, die ihn haben.
- **Eigenes Bauteil anlegen …** (unter dem Katalog): Gerät mit eigenen Maßen und Anschlüssen, zum Beispiel eine Enthärtungsanlage.
- Eigene Typen lassen sich in allen Projekten anbieten. Größen und Angaben stehen auch in Materialliste und IFC.

### Rohre
Reiter **Rohre** in der Tafel:
- **Einstrich, Mehrstrich oder 3D-Rohr**: ein Klick stellt den ganzen Plan um, auch PDF, DXF und Legende.
- **Rohrart im ganzen Projekt**: je Gewerk wählen, z. B. HT, KG, SML, Kupfer, Edelstahl oder Verbundrohr. Durchmesser, Berechnung und Materialliste richten sich danach.
  Hatte das Projekt schon Rechenwerte, danach neu berechnen.
- **Ausgewählte Leitungen**: einzelne Leitungen oder Steigstränge bekommen eine andere Rohrart oder einen anderen Stil. Die Rohrart steht auch im Eigenschaften-Fenster.
- **Darstellungsstile …**: mitgelieferte Stile anpassen oder eigene anlegen (Farbe, Strich, Zeichen, Füllung, Muffen, Dämmung). Ein eigener Stil kann von selbst für bestimmte Rohrarten gelten
  und ist auf Wunsch auch in neuen Projekten da.
- Beim Zeichnen stehen unter der Rohrart nur Nennweiten, die es gibt, mit echtem Maß.

### Fangen, ziehen, nach vorn legen
- **Objektfang** (Taste F3): rastet an Ecken, Mitten, Schnittpunkten, Mittelpunkten und Kanten ein, senkrecht auf Linien (Lot) und auf gleicher Höhe mit einem anderen Punkt (Flucht: kurz auf dem Punkt stehen bleiben).
  Gilt für Wände, Gegenstände, Leitungen und den hinterlegten Plan. Über den Pfeil am Knopf „Objektfang“ einzeln wählen. Anschlüsse und Leitungen rasten immer.
- **Leitung verschieben**: auf die Leitung drücken und ziehen, die Strecke verschiebt sich parallel. Nach dem Anklicken gibt es dazu blaue Punkte für Ecken und Enden. Bögen und Abzweige kommen mit.
- **Gegenstand verschieben**: anfassen und ziehen. An der Wand rastet er ein, auch an einer anderen Wand. Der runde Griff dreht, die Leertaste dreht um 90°.
- Neben dem Zeiger stehen Weg und Wandabstand. Wird es rot, passt etwas nicht, zum Beispiel weil das Rohr durch ein Gerät liefe. Abgesetzt wird trotzdem, du entscheidest.
- Beim Ziehen: Zahl eintippen und Eingabe für ein genaues Maß, Umschalt ohne Einrasten, Strg löst vom Anschluss, Esc bricht ab. Liegen Teile übereinander, wählt Tab das nächste. In 3D erst anklicken, dann ziehen.
- **Reihenfolge** (Reiter „Layer“): Layer in der Liste oder ein Teil in der Zeichnung anklicken, dann „Ganz nach vorne“, „Weiter vor“, „Weiter hinten“ oder „Ganz nach hinten“. Was vorn liegt, verdeckt das dahinter,
  zum Beispiel der Warmwasserspeicher die Abwasserleitung. Gilt auch für PDF. In der DXF-Datei stimmt die Reihenfolge, Gegenstände sind dort aber durchsichtig.

### Gebäude aus einer IFC- oder Revit-Datei
- **IFC-Gebäude laden**: Datei des Architekten wählen oder ins Fenster ziehen (*.ifc, *.ifczip, zum Beispiel aus Revit, ArchiCAD oder Allplan). Vor dem Übernehmen siehst du jedes Geschoss mit Wänden, Fenstern, Türen und Räumen.
- **Revit-Dateien** (*.rvt, Revit 2015 bis 2027) gehen im selben Fenster, Revit muss nicht installiert sein. Glasfassaden werden eine dünne Außenwand mit großem Fenster. Was fehlt oder unsicher ist, steht vor dem Übernehmen gelb im Fenster. Dafür braucht das Paket den Umwandler, siehe [umwandler/README.md](umwandler/README.md).
- **Rohre** aus der Datei werden zu Leitungen und Steigsträngen, die du wie selbst gezeichnete bearbeiten kannst. Vorher siehst du je System Anzahl, Länge, Nennweite und das vorgeschlagene Gewerk.
- **Geräte, Sanitärgegenstände und Ventile** aus der Datei werden zu Gegenständen mit ihren echten Maßen und hängen an den Rohren. Je Typ schlägt das Fenster vor, was es ist, du kannst es umstellen. Unbekanntes kommt als eigenes Bauteil mit seinem Namen. Lüftungskanäle kommen noch nicht mit.
- Geschosse, die du nicht brauchst, abwählen. Raumhöhe, Rohdecke und Fußbodenaufbau liest das Programm aus dem Modell. Die beiden Deckenmaße kannst du ändern.
- Liegt das Haus schräg oder in Landeskoordinaten, wird es gerade auf den Plan gelegt. **IFC für Revit und Co.** gibt es wieder genau an der Stelle des Architekten aus.
- Kommt eine neue Fassung, die Datei einfach noch einmal laden: Die Geschosse werden ersetzt, Leitungen, Gegenstände und Durchbrüche bleiben liegen. Danach „Durchbrüche“ neu abgleichen.
- Fehlen Räume in der Datei, erkennt das Programm sie aus den Wänden. Runde Wände werden in gerade Stücke geteilt. Treppen und Stützen liegen als Linien im Hintergrund, Dachflächen kommen nicht mit. Eine Datei nur mit Haustechnik geht auch: erst das Gebäude laden, dann die Haustechnik.

### Handskizze vom Papier übernehmen

Grundriss ausdrucken, mit farbigen Stiften Leitungen, Gegenstände und Steigstränge einzeichnen, fotografieren oder scannen. Das Gebäude muss schon im Projekt sein.

1. Werkzeug „Handskizze übernehmen“ (Strg+Umschalt+J, oder im Chat „Skizze laden“), Geschoss wählen, Foto ablegen (JPG, PNG, PDF; kein HEIC).
2. Das Programm legt den Plan auf das Foto, auch wenn es schräg ist. Passt es nicht, die vier Punkte auf die Hausecken ziehen und „Einrasten“ klicken. In das Feld darunter kannst du schreiben, was deine Farben bedeuten.
3. „Zeichnung erkennen“ (braucht die KI, das Bild geht dafür an Claude). Ohne KI kannst du das Foto hinter den Plan legen und nachzeichnen.
4. Vorschau prüfen: Fragen beantworten, Haken wegnehmen, Teile anklicken und ändern oder verschieben. Was offen bleibt, wird nicht übernommen.
5. „Ins Modell übernehmen“. Strg+Z in FreeCAD nimmt alles in einem Schritt zurück.

### Durchbrüche, Schnitte und Zeichenhilfen
- **Schacht setzen …** (Reiter „Zeichnen“): Leitungen und Nennweiten wählen, die Schachtgröße steht sofort da. Ein Klick in den Grundriss setzt Schacht, Steigstränge und Deckendurchbrüche in allen gewählten Geschossen. An Wänden legt er sich bündig mit der langen Seite an, die Leertaste dreht ihn.
- **Durchbruchsplan erstellen** (Fenster „Durchbrüche“): je Geschoss ein Plan nur mit Gebäude und Durchbrüchen, mit Größe, Leitungen und Maßen bis zur nächsten Wand, als PDF und DXF. Geht auch ohne Gebäude, nur aus den Pfeilen der Steigstränge: Dann stehen die Maße zwischen den Durchbrüchen.
  Das Gebäude kommt aus dem eingelesenen Grundriss (DWG, DXF, PDF) oder aus der IFC-Datei des Architekten.
- **Durchbrüche** sucht alle Stellen, an denen Leitungen durch Wände und Decken gehen, nummeriert sie und schreibt sie in den Plan. In der Liste den Stand setzen (geplant, angefragt, freigegeben) und als Excel-Datei ausgeben. Ändern sich die Leitungen, „Neu abgleichen“: Nummern und Notizen bleiben, freigegebene fallen als „geändert, neu prüfen“ auf. Brandschutz prüft das Programm nicht. Liegt eine Leitung in der Wand, wird daraus ein **Wandschlitz** mit Tiefe und der Angabe, wie viel Wand übrig bleibt. Schlitze lassen sich auch von Hand setzen.
- **Wandansichten** zeigt die Wände eines Bads oder einer Küche von vorn: Gegenstände, Leitungen in und vor der Wand, Achsmaße und die Höhe jedes Anschlusses. Als PDF (auch alle Räume auf einmal) und DXF.
- **Mengen** macht aus der Zeichnung ein Leistungsverzeichnis ohne Preise: Rohre, Formstücke, Dämmung, Gegenstände, Durchbrüche und Schlitze. Positionen abwählen, Texte ändern, eigene ergänzen, dann als GAEB-Datei (X83 für Angebote, X81 nur Leistungen) oder Excel speichern. Die GAEB-Datei bitte einmal im eigenen Ausschreibungsprogramm probieren, bevor sie verschickt wird.
- **Schnitt**: Anfang und Ende der Linie anklicken, dann auf die Seite klicken, in die man schaut. Das Fenster zeigt Decken, Wände und Leitungen auf ihrer echten Höhe, auch als PDF oder DXF.
- **Mehrere nebeneinander** (Tafel „Zeichnen“): Vorlauf und Rücklauf oder Kalt, Warm und Zirkulation in einem Zug zeichnen.
- **Leitung teilen**, **Leitung kreuzen** (auf einem Stück höher oder tiefer legen) und **Gleiche auswählen**, um zum Beispiel die Nennweite für alle auf einmal zu ändern.
- **Leitungen oder Räume einfärben** (Tafel „Layer“): Räume nach Heizlast, Temperatur, ob der Heizkörper reicht oder nach dem Stand der Heizlast. Leitungen nach Nennweite, Fließgeschwindigkeit, Druckverlust, Gefälle, Höhe oder danach, was schon berechnet ist. Das ändert nur die Anzeige.
- **IFC für Revit und Co.** schreibt das ganze Haus mit Leitungen, Gegenständen und Durchbrüchen. **Raumbuch** listet alle Räume mit Fläche, Temperatur, Heizlast und Ausstattung nach Excel.

### Heizlast und Heizkreise
- **Heizlast**: Der Auftragsmanager rechnet. „Gebäude senden“, dort die Angaben prüfen, dann „Heizlast holen“ und übernehmen. Ändert sich danach etwas, steht es am Raum und im Raumstempel: „732 W (neu 848 W)“.
- **Heizkörper auslegen …** (im selben Fenster): setzt fehlende Heizkörper und vergrößert zu kleine, mit Liste vorab. Verlegte Rohre bleiben angeschlossen.
- **Heizkreise**: Liste je Verteiler für den Monteur, als PDF und Excel.

### Pläne mit Maßstab und Beschriftungsstil
Fenster „Pläne“: Maßstab wählen, Pläne für alle Geschosse anlegen, links einen Plan anklicken, rechts einstellen.
- Dasselbe Geschoss kann es mehrmals geben, zum Beispiel in 1:50 und 1:100 („Duplizieren“, dann Maßstab ändern). Schriftgröße, Kürzel und Maßketten passen sich an, die Zeichnung bleibt gleich.
- Der **Beschriftungsstil** legt fest, für welche Maßstäbe er gedacht ist, und wird danach automatisch genommen. Im Reiter „Beschriftungsstile“ ändern oder neue anlegen. „Als Vorgabe für neue Projekte“ merkt sie sich auf diesem PC.
- Passt ein Plan nicht aufs Blatt, steht das über der Vorschau, mit Vorschlägen: größeres Blatt, anderer Maßstab, auf mehrere Blätter aufteilen oder Ausschnitt.
- Einen Text verschieben: „In der Zeichnung anpassen“ klicken und den Text in FreeCAD ziehen. Die Lage wird je Maßstab gemerkt.
- Maßstab der Zeichnung selbst: rechts in der Tafel „Zeichnung im Maßstab“.
- Beim Drucken „Tatsächliche Größe“ (100 %) wählen, sonst stimmt der Maßstab nicht. Zum Nachmessen ist unten rechts ein Maßstabsbalken.

### Leitungen in 3D
Fenster „Leitungen verlegen“, Reiter „In 3D“: ganzes Haus oder ein Geschoss wählen, „In 3D verlegen“ klicken.
- „Lösungen durchschalten“ zeigt je Gewerk mehrere Wege in der Zeichnung, im Grundriss und in 3D. Umschalttaste oder Tab: nächste Lösung, Eingabe übernimmt, Esc bricht ab. Danach kommt das nächste Gewerk.
- Die Prüfung darunter listet Zusammenstöße und fehlendes Gefälle. „In der Zeichnung zeigen“ springt hin.
- Nach „Berechnen“ sind Rohre oft dicker: „Jetzt prüfen“ klicken. Wird es eng, erscheint „Enge Stellen lösen“. Das sucht neue Höhen und, wo nötig, neue Wege für Wasser und Heizung.
- Die Dämmung zählt beim Platz mit, je nach Rohr und Lage verschieden dick. Ändern unter „Einstellungen“ beim Gewerk, „Dämmung der Rohre“.
- Fußbodenaufbau, Decke, Vorwand und mehr stehen unter „Einstellungen“, „Maße für 3D“. Die Vorgaben sind nicht mit der Norm geprüft.

### Ganzes Haus automatisch

Gebäude laden (Grundriss oder IFC-Datei), dann oben „Ganzes Haus“ klicken, zwei bis vier Fragen prüfen und „Ganzes Haus zeichnen“.

- Das Programm stellt die Technik auf, sucht Schächte, richtet Bäder, Küchen und Heizflächen ein, verlegt und berechnet die Leitungen und legt Durchbrüche, Schemas und Pläne an.
- Danach die Prüfliste durchgehen: „Fehlt“, „Bitte ansehen“, „Angenommen“. Ein Klick zeigt die Stelle.
- Etwas gefällt dir nicht? Von Hand ändern und beim passenden Schritt „ab hier neu“ klicken. Was du geändert hast, bleibt.
- Abbrechen geht jederzeit, fertige Schritte bleiben stehen. „Alles zurücknehmen“ entfernt nur, was das Programm gezeichnet hat.
- Die Räume brauchen Namen (Bad, WC, Küche, Wohnen, Technik). Vorläufige Werte wie die Heizlast sind ungeprüft und müssen ersetzt werden.

### Reihenfolge für ein ganzes Haus Schritt für Schritt
1. Neues Projekt, unter „Einlesen“ die Grundrisse nacheinander übernehmen (das Geschoss wird aus Dateiname oder Plankopf erkannt).
2. Im Fenster „Heizlast“ das Gebäude senden, im Auftragsmanager prüfen, dann die Werte holen und übernehmen.
3. In einem Wohngeschoss Gegenstände setzen und Schächte zeichnen, dann übertragen. Technik im Keller setzen.
4. Erst „Fehlende Steigstränge setzen“ (mit Zirkulation), dann unter „Leitungen verlegen → In 3D“ das ganze Haus verlegen.
   Schneller Einstieg: rechts „Automatisch verbinden“ klicken, dann Gegenstand, Raum oder „Ganze Etage verbinden“. Oben in der Zeichnung steht, was als Nächstes kommt.
   Wer lieber je Geschoss auswählt, nimmt „Verlegen“ und schaltet die Vorschläge mit der Tab-Taste durch.
   Danach berechnen und beschriften.
5. Schema Abwasser und Schema Trinkwasser erzeugen, Pläne, DXF und Materialliste ausgeben.
- Gespeichert wird wie in FreeCAD üblich mit Strg+S als `.FCStd`.

## Aufbau und Prüfen
Wie Daten, Rechenteile und Fenster zusammenhängen, steht in [web-app/CAD.md](../web-app/CAD.md).
Geprüft wird mit `test/freecad.sh pruefen`, `zeichnen`, `direkt`, `hilfen`, `rohre`, `durchlauf` und `gegenstaende` (lädt FreeCAD beim ersten Mal selbst herunter).

FreeCAD steht unter der LGPL-2.1. Die Erweiterung enthält keinen Code aus FreeCAD.
