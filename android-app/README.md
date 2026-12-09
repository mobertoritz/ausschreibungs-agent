# Auftragsmanager für Android

Der Auftragsmanager als App fürs Handy. Gleiche Reiter wie am PC: **Heute**, **Aufträge**, **Pipeline**, **Büros & Akquise**.

## Installieren (einmalig, ca. 2 Minuten)

1. Auf dem Handy diesen Link öffnen: **https://github.com/mobertoritz/ausschreibungs-agent/releases/download/android/Auftragsmanager.apk**
2. Die Datei wird heruntergeladen. Auf **Öffnen** tippen (oder in der Benachrichtigung bzw. im Ordner „Downloads“ antippen).
3. Android fragt beim ersten Mal, ob der Browser (z. B. Chrome) **Apps installieren darf**. Auf **Einstellungen → Zulassen** tippen, dann zurück und **Installieren**.
4. Falls „Play Protect“ warnt („unbekannte App“): **Trotzdem installieren**. Die Warnung kommt nur, weil die App nicht aus dem Play Store kommt.
5. Fertig. Das Symbol „Auftragsmanager“ (blau mit Klemmbrett) liegt jetzt bei deinen Apps.

**Neue Version:** Die App zeigt auf „Heute“ einen Knopf, wenn es eine neue Version gibt. Einfach antippen und wie oben installieren. Deine Daten bleiben erhalten.

## Gemeinsame Daten mit PC und Web-App

Am Anfang arbeitet die App **nur auf dem Handy**: Die Treffer kommen direkt vom Agenten (GitHub), Status und Notizen bleiben auf dem Handy.

Sobald die Web-App bei Cloudflare eingerichtet ist:
1. In der App oben rechts auf das Zahnrad (**Einstellungen**).
2. **Server-Adresse** (z. B. `auftragsmanager.DEIN-NAME.workers.dev`) und **Passwort** eintragen, **Anmelden**.
3. Ab jetzt sind die Daten auf Handy, PC (Browser) und Web-App gleich. Was du vorher auf dem Handy bearbeitet hast, wird automatisch übertragen.

Kein Netz? Kein Problem: Die App merkt sich Änderungen und schickt sie, sobald wieder Verbindung da ist („… Änderungen warten auf Übertragung“).

## Was die App kann

| Reiter | Wozu |
|---|---|
| **Heute** | Fällige Wiedervorlagen, Fristen der nächsten 7 Tage, laufende Projekte, Nachfassen, neue Treffer, Zahlen (Erfolgsquote, Wert in der Pipeline). |
| **Aufträge** | Alle Treffer mit Suche, Fachgebiet, Ansicht (Offene, Ungelesen, …), Umkreis und Sortierung (auch nach PLZ, so arbeitest du Stadt für Stadt ab). Antippen öffnet den Eintrag: Status, Wiedervorlage, Auftragswert, Notizen, Bekanntmachung öffnen, Anfrage-Entwurf. **Schnell sichten:** Interessant / Passt nicht (mit Grund) / Angefragt. **+** = eigener Auftrag (z. B. Anfrage per Telefon). |
| **Pipeline** | Interessant → Angefragt → Angebot abgegeben → Gewonnen → In Arbeit → Abgeschlossen. Seitlich wischen, mit ◀ ▶ weiterschieben, je Spalte die Summe der Auftragswerte. |
| **Büros & Akquise** | Gewinner-Büros aus Zuschlägen, eigene Büros (**+**) und **CSV importieren** (z. B. `planungsbueros_nrw.csv`). **Brief Entwässerung/Heizlast/BIM** öffnet den Druckdialog: drucken oder **Als PDF speichern**. **Briefe für die Liste** macht einen Serienbrief für alle gefilterten Büros (z. B. nach Stadt gesucht). |

**Wichtig zur Akquise:** Erstkontakt nur per **Brief**. E-Mail-Werbung an Firmen ohne vorherige Einwilligung ist unzulässig. Die App öffnet Mails nur als **Entwurf** in deiner Mail-App (du schickst selbst ab) und warnt, wenn das Büro noch nicht geantwortet hat. Wer keine Post mehr möchte, bekommt den Status „Kein Interesse / Sperre“.

Unter **Einstellungen** trägst du deinen Namen, Adresse, Telefon, E-Mail (für Briefe) und deine **PLZ** (für Umkreis und km) ein. Umkreis und km funktionieren, sobald der Server verbunden ist, weil die Ortsdaten von dort kommen. **Feedback für Claude kopieren** sammelt deine „Passt nicht“-Gründe zum Nachschärfen der Agenten-Regeln.

## Technik (für später)

- Kotlin + Jetpack Compose, minSdk 26 (Android 8), Daten in `daten.json` im App-Speicher, Warteschlange für Änderungen.
- Server-API: siehe `web-app/API.md` (gleiches Backend wie die Web-App).
- Gebaut von `.github/workflows/android-bauen.yml` bei jeder Änderung an `android-app/` auf `main`; Version in `android-app/VERSION`.
- Signatur: Test-Schlüssel `signatur/test.jks` (damit Updates ohne Neuinstallation gehen). Für einen eigenen Schlüssel die Secrets `ANDROID_KEYSTORE_BASE64` und `ANDROID_KEYSTORE_PASSWORT` anlegen (Alias `auftragsmanager`). Achtung: Beim Wechsel des Schlüssels muss die App einmal deinstalliert werden (vorher mit dem Server abgleichen).
