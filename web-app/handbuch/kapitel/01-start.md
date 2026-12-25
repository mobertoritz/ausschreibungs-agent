# Was der Auftragsmanager macht {teil="Erste Schritte"}

Der Auftragsmanager begleitet einen Auftrag von der ersten Mail bis zur bezahlten Rechnung. Er läuft im Browser, am PC und am Handy, und alle Geräte sehen denselben Stand.

| Schritt | Was die App vorbereitet | Was du tust |
|---|---|---|
| Anfrage kommt per Mail | liest das Postfach, prüft die Anfrage, schreibt eine Antwort und ein Angebot | lesen und freigeben |
| Kunde sagt zu | erkennt die Zusage, legt nach deinem Klick das Projekt an, schreibt die Auftragsbestätigung | bestätigen |
| Heizlast rechnen | lädt die Pläne, liest sie mit KI aus, rechnet | Räume prüfen |
| Ergebnis senden | Bericht, Excel-Tabelle und Rechnung | senden |
| Geld kommt | erinnert an offene Rechnungen, führt die Übersicht | Zahlung eintragen |

Daneben hilft die App bei der Suche nach neuen Aufträgen: Sie zeigt Ausschreibungen, eine Anrufliste und eine Karte.

**Eine Regel gilt überall:** Eine Mail an einen Kunden geht erst raus, wenn du sie freigibst. Die einzige Ausnahme musst du selbst einschalten: „Rückfragen automatisch senden“ in den Einstellungen des Projekt-Agenten, {{seite: Der Projekt-Agent}}.

## So benutzt du dieses Handbuch

- **Neu hier?** Kapitel 2 und 3 lesen, dann das Beispiel in {{titel: Ein Auftrag von Anfang bis Ende}} durchgehen.
- **Du suchst eine bestimmte Sache?** Teil 3 geht die Bereiche in der Reihenfolge des Menüs durch. Am Ende stehen Stichwörter mit Seitenzahl.
- **Du willst wissen, was die KI macht?** Das steht gesammelt in Teil 4, ab {{seite: Alle KI-Funktionen im Überblick}}.

Knöpfe und Felder stehen in „Anführungszeichen“, Tasten so: [[Strg]] + [[K]]. Rote Nummern im Bild gehören zur Liste daneben.

::: tipp
Alle Namen, Adressen und Beträge in den Bildern sind erfunden. Auch die Antworten der KI in den Bildern sind nachgestellt. Eine echte Antwort kann anders ausfallen.
:::

# Anmelden und einrichten

## Anmelden

{{bild: anmelden | Die Anmeldung | schmal}}

1. Die Adresse der App im Browser öffnen.
2. Das App-Passwort eintippen und „Anmelden“ klicken.

Das Gerät bleibt danach angemeldet. Abmelden geht über ⋮ → „Abmelden“.

**Passwort vergessen oder ändern:** Das Passwort steht bei Cloudflare im Worker „auftragsmanager“ unter „Settings“ → „Variables and Secrets“ als `APP_PASSWORT`. Dort einen neuen Wert eintragen. Danach sind alle Geräte abgemeldet, und auch die Verbindung zu Claude endet.

## Als App aufs Gerät legen

- **Windows, Chrome oder Edge:** in der Adresszeile rechts auf „App installieren“ klicken. Der Auftragsmanager bekommt ein eigenes Fenster und ein Symbol im Startmenü.
- **Android, Chrome:** Browser-Menü → „App installieren“ oder „Zum Startbildschirm hinzufügen“.
- **iPhone, Safari:** Teilen-Symbol → „Zum Home-Bildschirm“.

Die Anleitung steht auch in der App unter ⋮ → „So installierst du die App“.

## Deine Angaben eintragen

{{wo: | ⋮ → „Einstellungen“}}

Diese Angaben stehen auf Briefen, Angeboten und Rechnungen. Du pflegst sie nur hier.

{{bild: einstellungen | Einstellungen | schmal}}

1. **Absender:** Name, Anschrift, Telefon, E-Mail und Website.
2. **Rechnungen:** Steuernummer und IBAN. Mit IBAN druckt die App einen GiroCode auf die Rechnung, den der Kunde mit der Banking-App scannt.
3. **Kunden:** Link zu deiner Bewertungsseite. Er steht dann in der Bitte um eine Bewertung.
4. **Standort und Stundensatz:** Aus der Postleitzahl rechnet die App alle Entfernungen. Der Stundensatz gilt für neue Zeiten.
5. **Datensicherung:** siehe {{seite: Daten sichern}}.
{: .nr}

Zum Schluss „Speichern“ klicken.

::: fehler
Eine Rechnung lässt sich nicht festschreiben
: Es fehlt eine Pflichtangabe. Meist sind es die Steuernummer hier oder die vollständige Anschrift des Kunden im Projekt.
:::

## Postfächer verbinden

Die App liest zwei Postfächer: eines für heizlast-profi.de und eines für bimundcad.de. Die Zugangsdaten stehen nicht in der App, sondern geschützt bei Cloudflare.

1. Bei Cloudflare den Worker „auftragsmanager“ öffnen, dann „Settings“ → „Variables and Secrets“ → „Add“.
2. Als Typ „Secret“ wählen und nacheinander die Namen aus der Tabelle anlegen.
3. Speichern. Unter „Anfragen“ steht das Postfach danach oben mit der Zeit der letzten Prüfung.

| Name | Wert |
|---|---|
| `POST_BENUTZER` | Mail-Adresse des Postfachs für heizlast-profi.de |
| `POST_PASSWORT` | Passwort dieses Postfachs |
| `BIM_POST_BENUTZER` | Mail-Adresse des Postfachs für bimundcad.de |
| `BIM_POST_PASSWORT` | Passwort dieses Postfachs |

Die App liest nur mit: Im Postfach bleibt alles, wie es ist, auch der Punkt für „ungelesen“. Gesendete Mails legt sie dort unter „Gesendet“ ab.

## Google Drive und Google Kalender

Beides ist freiwillig.

**Drive** legt je Projekt einen Ordner an, sammelt dort Mail-Anhänge, Angebote und Rechnungen und holt Pläne ab, die du hineinlegst. Die Einrichtung steht Schritt für Schritt in der App: „Projekte“ → „Einstellungen“ → „Google Drive und Projektliste“. Der Abgleich läuft alle 10 Minuten oder mit „Jetzt abgleichen“ im Heizlast-Projekt. Gelöscht wird nie etwas. {{u}}

**Kalender** zeigt deine Google-Termine im Kalender der App, siehe {{seite: Google-Termine anzeigen}}. {{u}}

## Den Claude-Schlüssel hinterlegen

Der Schlüssel schaltet die gute Bilderkennung für Grundrisse frei. Ohne ihn arbeitet die App mit kostenlosen Modellen weiter.

1. Unter platform.claude.com ein Konto anlegen, ein Zahlungsmittel hinterlegen und einen API-Schlüssel erstellen.
2. Bei Cloudflare im Worker „auftragsmanager“ unter „Settings“ → „Variables and Secrets“ → „Add“ ein Secret mit dem Namen `ANTHROPIC_API_KEY` anlegen und den Schlüssel als Wert einfügen.
3. In der App „Projekte“ → „Heizlast“ öffnen. Oben steht jetzt „Bilderkennung: Claude“.

Ob der Schlüssel arbeitet, zeigt der Probelauf, {{seite: Der Probelauf mit Musterplan}}.

::: tipp
Setze im Claude-Konto eine Ausgabengrenze. Dann kann auch bei einem Fehler nicht mehr abgebucht werden, als du willst.
:::

# So ist die App aufgebaut

{{bild: aufbau | Links das Menü, oben die Leiste, in der Mitte der gewählte Bereich | breit}}

1. **Menü** mit allen Bereichen. Die Zahl dahinter sagt, wie viel dort wartet.
2. **Bereich.** Nach dem Öffnen siehst du immer den Bereich, in dem du zuletzt warst.
3. **Suche** über alles, auch mit [[Strg]] + [[K]].
4. **Glocke** mit Erinnerungen.
5. **Neu laden** holt neue Ausschreibungen und den aktuellen Stand.
6. **＋** legt etwas Neues an.
7. **⋮** öffnet das Menü mit Einstellungen und Ausgaben, {{seite: Das Menü ⋮}}.
8. **Dunkel** schaltet auf dunkle Farben um. Daneben stehen die Tastenkürzel.
{: .nr .zwei}

Manche Bereiche haben oben Reiter: Bei „Projekte“ wechselst du dort zwischen „Projekte“ und „Heizlast“, bei „Akquise“ zwischen „Heute“, „Büros“, „SHK-Partner“ und „Karte“.

## Etwas Neues anlegen

{{bild: plus-menue | Das Menü hinter ＋ | schmal}}

Der Knopf ＋ oben rechts ist von überall erreichbar, auch mit der Taste [[N]]. Er legt ein To-do, einen Kontakt, ein Angebot, ein Heizlast-Projekt, eine Rechnung, eine Ausgabe und mehr an.

## Suchen und Befehle

{{wo: | Feld „Suchen oder Befehl …“ | Strg + K}}

{{bild: suche | Ein Name findet Anfragen, Projekte und Kontakte zugleich | mittel}}

1. [[Strg]] + [[K]] drücken und tippen: Name, Ort, Nummer oder Bereich.
2. Mit den Pfeiltasten wählen, [[Eingabe]] öffnet den Treffer.

Zwei nützliche Tricks:

- **Wer ruft da an?** Die Telefonnummer eintippen, egal in welcher Schreibweise.
- **Schnell eine Aufgabe:** „Müller anrufen morgen“ tippen und „To-do anlegen“ wählen.

## Erinnerungen

{{bild: glocke | Erinnerungen hinter der Glocke | schmal}}

Die rote Zahl an der Glocke zählt, was fällig ist: Wiedervorlagen, Fristen, To-dos und überfällige Rechnungen. Ein Klick auf eine Zeile springt zur Sache.

## Speichern

Einen Knopf zum Speichern gibt es nur in Fenstern. Angebot, Rechnungsentwurf, Heizlast und Notizen speichert die App beim Tippen von selbst. Bricht die Verbindung kurz ab, versucht sie es bis zu dreimal neu. Etwas neu anlegen oder senden wiederholt sie nie von selbst, damit nichts doppelt entsteht.

Nach vielen Aktionen erscheint unten kurz „Rückgängig“.

## Mit der Tastatur

{{wo: | links unten „Tastenkürzel“ | ?}}

| Taste | Wirkung |
|---|---|
| [[Strg]] + [[K]] oder [[/]] | Suche |
| [[N]] | Menü zum Anlegen |
| [[Q]] | Schnelleingabe der To-dos |
| [[T]] | Zeiterfassung starten und stoppen |
| [[Alt]] + [[1]] bis [[9]] | Bereich öffnen, Reihenfolge wie im Menü |
| [[G]], dann ein Buchstabe | gehe zu: Ü Übersicht, D To-dos, K Kalender, F Anfragen, P Pipeline, A Ausschreibungen, B Büros, J Projekte, W Heizlast, Z Zeit, E Geld |
| [[J]] und [[K]] | nächste und vorige Ausschreibung in der Liste |
| [[Strg]] + [[Umschalt]] + [[L]] | hell oder dunkel |
| [[Esc]] | Fenster schließen |
| [[?]] | alle Tastenkürzel |

## Am Handy

{{bild: handy-start | Übersicht am Handy | halb}}{{bild: handy-todos | To-dos am Handy | halb}}

Die App ist für den PC gebaut. Am Handy reicht sie zum Nachsehen und für To-dos. Unten stehen Übersicht, To-dos, Projekte und Heizlast, „Mehr“ zeigt alle anderen Bereiche.
