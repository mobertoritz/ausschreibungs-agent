# Praxisregeln fürs Leitungsverlegen

Wie Leitungen auf der Baustelle verlegt werden, in einfachen Worten. Danach verlegt und prüft das TGA-CAD, auch die Vorschläge der KI.

**Ungeprüft:** Die Regeln stammen aus frei zugänglichen Fachquellen und sind nicht mit den Normen abgeglichen. Genannte Normen zeigen nur, wo man nachschlagen kann. Für die Ausführung gelten Planer, Statiker und Hersteller.

Sicherheit: **fest** = Fachquellen sind sich einig, **üblich** = verbreitete Praxis, **unsicher** = Quellen widersprechen sich oder es hängt vom Einzelfall ab.

_Diese Datei wird aus `public/cad/praxisregeln.js` erzeugt: `node scripts/praxisregeln-doku.mjs`. Nicht von Hand ändern._

## Im Fußboden

### Rohre bündeln, Streifen schmal halten

Rohre auf der Rohdecke dicht nebeneinander, gerade und parallel zur Wand führen. Ein Streifen ist samt Dämmung höchstens 30 cm breit, zwischen zwei Streifen bleiben 20 cm frei. Unter einer Vorwand zählt das nicht.

- Sicherheit: **üblich**
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet
- Nachschlagen (ungeprüft): ZDB-Merkblatt „Rohre, Kabel und Kabelkanäle auf Rohdecken“
- Quellen: [TECE, Technische Information TECEflex](https://www.tece.com/sites/default/files/media-documents/main/2024-10/ti_2024_de_teceflex.pdf), [TECE Academy, Trinkwasser kompakt](https://www.tece.com/sites/default/files/media-documents/main/2024-08/BRO_TECE_Academy_Trinkwasser_Kompakt_DE_DS00100817d_low.pdf), [bauhandwerk, Leitungen unter schwimmendem Estrich](https://www.bauhandwerk.de/artikel/bhw_Leitungen_unter_schwimmendem_Estrich-1959369.html)

### Abstand zur Wand

Zwischen Wand und Leitung im Fußboden 20 cm frei lassen, damit der Estrich am Rand voll aufliegt. An Anschlüssen, am Schacht und unter Vorwänden geht es enger. Bei dünnem Estrich werden auch kleinere Maße genannt.

- Sicherheit: **üblich**
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet
- Nachschlagen (ungeprüft): ZDB-Merkblatt „Rohre, Kabel und Kabelkanäle auf Rohdecken“
- Quellen: [TECE, Technische Information TECEflex](https://www.tece.com/sites/default/files/media-documents/main/2024-10/ti_2024_de_teceflex.pdf), [sanier.de, Rohre und Leitungen unter dem Estrich](https://www.sanier.de/bodenbelag/estrich/rohre-und-leitungen-unter-dem-estrich), [bauhandwerk, Leitungen unter schwimmendem Estrich](https://www.bauhandwerk.de/artikel/bhw_Leitungen_unter_schwimmendem_Estrich-1959369.html)

### Türen

Im Fußboden mitten durch die Türöffnung, mindestens 10 cm neben der Laibung. Dort werden Zargen und Schienen verschraubt.

- Sicherheit: **üblich**
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet
- Quellen: [TECE, Technische Information TECEflex](https://www.tece.com/sites/default/files/media-documents/main/2024-10/ti_2024_de_teceflex.pdf)

### Kreuzungen vermeiden

Jede Kreuzung kostet Höhe im Fußbodenaufbau. Lieber einen kleinen Umweg gehen. Wo es nicht anders geht, kreuzen die Rohre rechtwinklig und auf getrennter Höhe.

- Sicherheit: **üblich**
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet. Zusammenstoß (Prüfung in 3D)
- Quellen: [TECE, Technische Information TECEflex](https://www.tece.com/sites/default/files/media-documents/main/2024-10/ti_2024_de_teceflex.pdf), [HaustechnikDialog, Rohrleitungen auf Decken](https://www.haustechnikdialog.de/SHKwissen/771/beheizter-Fussboden-Rohrleitungen-auf-Decken)

## Wand, Schlitz und Vorwand

### Kein Wasser in Außenwänden

Wasser- und Heizungsleitungen laufen nicht in der Außenwand. Dort können sie einfrieren und schwächen die Dämmung. An Außenwänden kommt eine Vorwand davor, in der Küche liegen die Rohre hinter den Schränken.

- Sicherheit: **fest**
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet
- Nachschlagen (ungeprüft): DIN 1988-200, DIN 4108
- Quellen: [bosy-online.de, Aussparungen und Schlitze](http://www.bosy-online.de/Aussparungen-Schlitze.htm), [SBZ Monteur, Frostschutz](https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_160886.pdf)

### Schlitze nur in dicken Wänden

Hinter einem Schlitz muss genug Wand stehen bleiben, je dicker die Wand, desto mehr. Gerechnet wird mit 11,5 cm, ab 30 cm Wand mit 17,5 cm und ab 36,5 cm mit 24 cm. Reicht es nicht, kommt eine Vorwand davor. Nachträglich gefräste Schlitze sind viel flacher erlaubt, waagerechte fast nie. Im Zweifel entscheidet der Statiker.

- Sicherheit: **üblich**
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet
- Nachschlagen (ungeprüft): Eurocode 6 (DIN EN 1996-1-1/NA)
- Quellen: [Zapf Daigfuss, Merkblatt Schlitze und Aussparungen](https://www.zapf-daigfuss.de/sites/default/files/downloads/2016/merkblatt_schlitze_aussparungen_nach_ec_6_12.2015.pdf), [bosy-online.de, Aussparungen und Schlitze](http://www.bosy-online.de/Aussparungen-Schlitze.htm)

### Über dem Fußboden nur in der Vorwand

Was über dem Fußboden an der Wand entlangläuft, braucht eine Vorwand oder Verkleidung. Sonst gehört die Leitung in den Fußboden. Im Keller darf sie sichtbar sein.

- Sicherheit: **üblich**
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet
- Quellen: [WKO, Innenausbau im Schacht](https://www.wko.at/ooe/wirinstallateure/innenausbau-schacht.pdf), [bosy-online.de, Aussparungen und Schlitze](http://www.bosy-online.de/Aussparungen-Schlitze.htm)

### Gerade durch die Wand

Wände werden rechtwinklig durchbohrt, abgebogen wird davor oder dahinter. Das Rohr bekommt eine Hülle aus Dämmung.

- Sicherheit: **üblich**
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet
- Quellen: [TECE, Technische Information TECEflex](https://www.tece.com/sites/default/files/media-documents/main/2024-10/ti_2024_de_teceflex.pdf), [IKZ Praxis, Kernbohrungen](https://www.ikz.de/fileadmin/Kundenbereich/Medien/IKZ-PRAXIS/PRAXIS_19_11/15_Ausbildung.pdf)

### Tragende Bauteile

Durch tragende Wände, Unterzüge und Decken nur nach Rücksprache mit dem Statiker. Nie nahe an der Unterkante eines Unterzugs und mit Abstand zu Ecken, Öffnungen und Auflagern.

- Sicherheit: **fest**
- Im Programm: Verstöße werden gemeldet. Abstand der Durchbrüche zu Ecken und Öffnungen (Prüfung in 3D). Ob eine Wand trägt, weiß das Programm nicht.
- Quellen: [IKZ Praxis, Kernbohrungen](https://www.ikz.de/fileadmin/Kundenbereich/Medien/IKZ-PRAXIS/PRAXIS_19_11/15_Ausbildung.pdf), [bosy-online.de, Aussparungen und Schlitze](http://www.bosy-online.de/Aussparungen-Schlitze.htm)

## Abwasser

### Gefälle

Liegende Abwasserleitungen fallen durchgehend, im Haus mindestens etwa 1 cm je Meter, mehr als 5 cm sind nicht nötig.

- Sicherheit: **fest**
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet. Gefälle (Prüfung in 3D)
- Nachschlagen (ungeprüft): DIN EN 12056-2, DIN 1986-100
- Quellen: [Baunetz Wissen, Verlegung von Abwasserleitungen](https://www.baunetzwissen.de/gebaeudetechnik/fachwissen/entwaesserung/abwasserleitungen-verlegung-2459057), [Jade Hochschule, Gebäudeentwässerung](https://www.jade-hs.de/fileadmin/fb_architektur/downloads/Organisation/Mitarbeiter/Mayer/Sanitaer/Kapitel_04-Gebaeudeentwaesserung-Auslegungen_von_Abwasseranlagen-ohne_VDI.pdf)

### Zwei Bögen mit 45°

Abwasser geht nie mit einem Bogen von 90° um die Ecke, sondern mit zwei Bögen von 45°, auch von senkrecht nach waagerecht. Das CAD baut jede Ecke so und meldet, wo der Platz nicht reicht. Auf dem Weg vom Gegenstand zum Fallstrang höchstens drei Ecken.

- Sicherheit: **fest**. Für liegende Leitungen ist das Vorschrift. Am Fuß kurzer Fallstränge wäre ein Bogen mit 88° erlaubt, zwei mit 45° werden empfohlen.
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet
- Nachschlagen (ungeprüft): DIN 1986-100
- Quellen: [Geberit, Kompetenzbroschüre Abwasserhydraulik (05/2022)](https://www.heinze.de/m2/52/62052/pdf/36/15230736px595x842.pdf), [Baunetz Wissen, Verlegung von Abwasserleitungen](https://www.baunetzwissen.de/gebaeudetechnik/fachwissen/entwaesserung/abwasserleitungen-verlegung-2459057), [SBZ Monteur, Abwasserleitungen verlegen](https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_233467.pdf), [SBZ Monteur, Anschlussleitungen mit und ohne Belüftung](https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_294274.pdf)

### Abzweige mit 45°

Leitungen münden mit 45° in Fließrichtung in liegende Leitungen ein, auch von oben. Am senkrechten Fallstrang sind es 87° bis 88,5°. Seitliche Anschlüsse kommen leicht von oben, 15° bis 45°. Doppelabzweige, also zwei Leitungen von links und rechts an derselben Stelle, gibt es in liegenden Leitungen nicht.

- Sicherheit: **fest**
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet
- Nachschlagen (ungeprüft): DIN 1986-100
- Quellen: [Geberit, Kompetenzbroschüre Abwasserhydraulik (05/2022)](https://www.heinze.de/m2/52/62052/pdf/36/15230736px595x842.pdf), [Baunetz Wissen, Verlegung von Abwasserleitungen](https://www.baunetzwissen.de/gebaeudetechnik/fachwissen/entwaesserung/abwasserleitungen-verlegung-2459057), [SBZ Monteur, Abwasserleitungen verlegen](https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_233467.pdf)

### Kurze Wege zum Fallstrang

Ohne Belüftung ist die Anschlussleitung höchstens etwa 4 m lang, ab DN 80 bis 10 m, und fällt höchstens 1 m. Sonst wird der Geruchverschluss leer gesaugt. Mit Belüftung gehen bis 10 m.

- Sicherheit: **unsicher**. Eine Quelle nennt 4 m für alle Rohrgrößen, eine andere 10 m ab DN 80.
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet
- Nachschlagen (ungeprüft): DIN 1986-100, DIN EN 12056-2
- Quellen: [SBZ Monteur, Anschlussleitungen mit und ohne Belüftung](https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_294274.pdf)

### Nie enger werden

In Fließrichtung bleibt das Rohr gleich weit oder wird weiter.

- Sicherheit: **fest**
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet
- Nachschlagen (ungeprüft): DIN EN 12056
- Quellen: [Jade Hochschule, Gebäudeentwässerung](https://www.jade-hs.de/fileadmin/fb_architektur/downloads/Organisation/Mitarbeiter/Mayer/Sanitaer/Kapitel_04-Gebaeudeentwaesserung-Auslegungen_von_Abwasseranlagen-ohne_VDI.pdf)

### Ruhige Räume schützen

Abwasser nicht durch Schlaf-, Wohn-, Kinder- und Arbeitszimmer führen und nicht an deren Wänden befestigen. Fallstränge gehören an die Wand zu Bad, WC oder Küche.

- Sicherheit: **üblich**
- Im Programm: Verstöße werden gemeldet
- Nachschlagen (ungeprüft): DIN 4109
- Quellen: [SBZ Monteur, Schallschutz](https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_161746.pdf)

### Reinigungsöffnungen

In liegenden Leitungen unter Decke oder Bodenplatte mindestens alle 20 m eine Reinigungsöffnung, dazu am Fuß der Fallleitung und vor dem Austritt aus dem Haus. Sie muss zugänglich bleiben.

- Sicherheit: **üblich**
- Im Programm: Verstöße werden gemeldet
- Nachschlagen (ungeprüft): DIN 1986-100
- Quellen: [SBZ Monteur, Abwasserleitungen verlegen](https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_233467.pdf), [Stadt Frankenthal, Reinigungsöffnungen](https://www.frankenthal.de/ewf/de/abwasser/grundstuecksentwaesserung/informationen-fuer-den-bauherrn/reinigungsoeffnungen.pdf?cid=3mi)

### Fuß langer Fallstränge

Fällt der Strang mehr als 10 m, kommt unten zwischen die zwei Bögen mit 45° ein gerades Stück von 25 cm. Im ersten Meter dahinter wird nichts angeschlossen. Ab 22 m Fallhöhe braucht es zusätzlich eine Umgehungsleitung, die zeichnet das CAD nicht.

- Sicherheit: **üblich**
- Im Programm: Verstöße werden gemeldet
- Nachschlagen (ungeprüft): DIN 1986-100
- Quellen: [Geberit, Kompetenzbroschüre Abwasserhydraulik (05/2022)](https://www.heinze.de/m2/52/62052/pdf/36/15230736px595x842.pdf), [Baunetz Wissen, Verlegung von Abwasserleitungen](https://www.baunetzwissen.de/gebaeudetechnik/fachwissen/entwaesserung/abwasserleitungen-verlegung-2459057), [SBZ Monteur, Fallleitungen](https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_162746.pdf)

### Wenig unter die Bodenplatte

Leitungen unter der Bodenplatte kurz halten, denn dort kommt später niemand mehr heran. Gibt es einen Keller, laufen sie besser sichtbar unter der Kellerdecke.

- Sicherheit: **üblich**
- Im Programm: nur zum Nachlesen, prüft das Programm noch nicht
- Nachschlagen (ungeprüft): DIN 1986-100
- Quellen: [SBZ, Grundleitungen](https://www.sbz-online.de/sites/default/files/ulmer/de-sbz/document/file_157155.pdf)

## Trinkwasser und Heizung

### Eine Leitung mit Abzweigen

Laufen zwei Leitungen mit demselben Inhalt nebeneinander her, reicht eine gemeinsame mit Abzweigen. Das spart Rohr, Platz und stehendes Wasser. Ausnahme: Einzelanschlüsse ab Verteiler.

- Sicherheit: **üblich**
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet
- Quellen: [bosy-online.de, Hygiene in Trinkwasserinstallationen](http://www.bosy-online.de/Hygiene_in_Trinkwasserinstallationen.htm), [TECE Academy, Trinkwasser kompakt](https://www.tece.com/sites/default/files/media-documents/main/2024-08/BRO_TECE_Academy_Trinkwasser_Kompakt_DE_DS00100817d_low.pdf)

### Kaltwasser vor Wärme schützen

Liegen Rohre übereinander, gehört das warme nach oben, denn Wärme steigt auf. Kaltwasser soll unter 25 °C bleiben und läuft möglichst nicht unter der Fußbodenheizung.

- Sicherheit: **fest**
- Im Programm: Verstöße werden gemeldet
- Nachschlagen (ungeprüft): DIN EN 806-2, VDI 6023
- Quellen: [TECE, Technische Information TECEflex](https://www.tece.com/sites/default/files/media-documents/main/2024-10/ti_2024_de_teceflex.pdf), [bosy-online.de, Hygiene in Trinkwasserinstallationen](http://www.bosy-online.de/Hygiene_in_Trinkwasserinstallationen.htm), [Nussbaum, Thermische Trennung](https://nussbaum.ch/upload/rm/pi/20/pi-2022-04-san-thermische-trennung-2.pdf)

### Wasser darf nicht stehen

Stichleitungen kurz halten. Selten benutzte Zapfstellen in Reihe oder im Ring mit oft benutzten verbinden. Stehen mehr als 3 Liter Warmwasser bis zur Zapfstelle in der Leitung, braucht es eine Zirkulation.

- Sicherheit: **fest**
- Im Programm: wird beim Verlegen beachtet. Zirkulation wird ab 3 Litern mitverlegt
- Nachschlagen (ungeprüft): DVGW W 551, VDI 6023
- Quellen: [bosy-online.de, Hygiene in Trinkwasserinstallationen](http://www.bosy-online.de/Hygiene_in_Trinkwasserinstallationen.htm)

### Vor- und Rücklauf nebeneinander

Vor- und Rücklauf gehen denselben Weg nebeneinander, ebenso Warmwasser und Zirkulation.

- Sicherheit: **üblich**
- Im Programm: wird beim Verlegen beachtet
- Quellen: [TECE, Technische Information TECEflex](https://www.tece.com/sites/default/files/media-documents/main/2024-10/ti_2024_de_teceflex.pdf)

## Schacht

### Kaltwasser an den Rand

Im Schacht steht das Kaltwasser neben dem Abwasser, die warmen Leitungen auf der anderen Seite. Noch besser sind getrennte Schächte für kalt und warm.

- Sicherheit: **üblich**
- Im Programm: wird beim Verlegen beachtet, Verstöße werden gemeldet
- Nachschlagen (ungeprüft): DIN EN 806-2, VDI 6023
- Quellen: [Viega, Kaltes Wasser häufig zu warm](https://www.viega.de/content/dam/viegadm/en/temp/download_assets/de/sbz_maerz2019_kalteswasserhaeufigzuwarm.pdf), [Nussbaum, Thermische Trennung](https://nussbaum.ch/upload/rm/pi/20/pi-2022-04-san-thermische-trennung-2.pdf)

### Platz im Schacht

Zwischen gedämmten Rohren an Deckendurchführungen sind je nach Dämmung und Zulassung 0 bis 16 cm Abstand gefordert. Dazu kommt Platz zum Greifen und Dämmen.

- Sicherheit: **unsicher**
- Im Programm: Verstöße werden gemeldet. Fenster „Schacht“ rechnet mit einstellbarem Abstand
- Nachschlagen (ungeprüft): Leitungsanlagen-Richtlinie (MLAR), Zulassung des Herstellers
- Quellen: [SBZ Monteur, Brandschutz und Abstände](https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_162184.pdf), [WKO, Innenausbau im Schacht](https://www.wko.at/ooe/wirinstallateure/innenausbau-schacht.pdf)

## Befestigung, Zugang und Reihenfolge

### Zugänglich bleiben

Absperrungen, Ventile, Zähler und Reinigungsöffnungen brauchen eine Klappe oder einen offenen Platz. Im Schacht eine Revisionsöffnung je Geschoss einplanen.

- Sicherheit: **üblich**
- Im Programm: nur zum Nachlesen, prüft das Programm noch nicht
- Quellen: [WKO, Innenausbau im Schacht](https://www.wko.at/ooe/wirinstallateure/innenausbau-schacht.pdf), [Stadt Frankenthal, Reinigungsöffnungen](https://www.frankenthal.de/ewf/de/abwasser/grundstuecksentwaesserung/informationen-fuer-den-bauherrn/reinigungsoeffnungen.pdf?cid=3mi)

### Befestigung

Rohre schallgedämmt befestigen. Verbundrohr auf der Rohdecke höchstens alle 1 m, Gussrohr etwa alle 2 m, Fallleitungen zweimal je Geschoss. Sonst gilt die Angabe des Herstellers.

- Sicherheit: **üblich**
- Im Programm: nur zum Nachlesen, prüft das Programm noch nicht
- Quellen: [TECE, Technische Information TECEflex](https://www.tece.com/sites/default/files/media-documents/main/2024-10/ti_2024_de_teceflex.pdf), [SBZ Monteur, Befestigung](https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_315523.pdf)

### Reihenfolge der Gewerke

Zuerst Abwasser, weil es Gefälle und den meisten Platz braucht, dann Lüftung, Trinkwasser und Heizung, zuletzt Strom. Eine feste Vorschrift gibt es nicht, die Gewerke stimmen sich ab.

- Sicherheit: **üblich**
- Im Programm: wird beim Verlegen beachtet
- Quellen: [WKO, Koordination der Innenausbaugewerke](https://www.wko.at/wirinstallateure/koordination-der-innenausbaugewerke)
