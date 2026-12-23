# CLAUDE.md – ausschreibungs-agent

Repo von BIM und CAD / heizlast-profi.de.
Alles, was der Inhaber liest (PR-Texte, Commit-Nachrichten, Oberflächen, README), auf Deutsch und in einfachen Worten, ohne Fachjargon.

## Was wo liegt
- `src/`, `.github/workflows/agent.yml`: Ausschreibungs-Agent (GitHub Actions, Mo–Fr 5:00 UTC, Mail über Resend).
  Regeln je Fachgebiet in `src/regeln/*.js`. `daten/gesehen.json` und `daten/treffer.json` pflegt der Agent selbst: nicht von Hand ändern.
- `web-app/`: Auftragsmanager (Cloudflare Worker, Build `node bauen.mjs`). Eigene Hinweise in `web-app/CLAUDE.md`.
- `website-bimundcad/`, `website-heizlast/`: Live-Websites. Ein Merge nach `main` lädt sie per SFTP sofort zu Strato hoch.
- `android-app/`, `desktop-app/`: Handy-App und .exe (Builds über Actions).
- `freecad-tga/`: TGA-CAD als Erweiterung für FreeCAD (läuft am PC). Gemeinsame Rechenteile in `web-app/public/cad/`, Aufbau in `web-app/CAD.md`.
- `scripts/website/`, `inhalte/fachartikel/`: Bau-Skripte und Fachartikel.

## Prüfen
- Web-App-Tests: `cd web-app && npm ci && npm test` (node --test, ca. 1 s). Eine Datei: `node --test test/kontakte.test.mjs`.
- Neue Funktion = neuer oder erweiterter Test in `web-app/test/`.
- Keine Bildschirmfotos oder Testdateien in `web-app/public/` ablegen (wird mit ausgeliefert).
- Oberfläche: wie ein Nutzer durchklicken (Skill `app-durchklicken`), Handy und PC, Bildschirmfotos nach `/mnt/project-files/<thema>/`.
- Im Bericht immer den Befehl und das Ergebnis nennen, nicht nur „alles grün“.
- Automatisch: GitHub-Ablauf `tests.yml` prüft jeden PR (Tests + Schreibfehler in `public/*.js`). Rot = nicht mergen.
  Ein Stop-Hook (`.claude/hooks/tests-vor-fertig.sh`) lässt die Tests laufen, bevor eine Sitzung mit Änderungen in `web-app/` oder `src/` fertig meldet.

## Feste Regeln
- Nur über Pull Requests auf einem `claude/…`-Zweig. Nie direkt auf `main` pushen, nie selbst mergen.
  Der Inhaber merged gesammelt, wenn keine Aufgaben mehr laufen. Merge nach `main` = live (Websites, Web-App).
- Nichts nach außen ohne Freigabe des Inhabers: keine Mails, Briefe, Formulare, Posts. Mail-Funktionen bauen nur Entwürfe oder senden nach Klick.
- Schreibweise immer „BIM und CAD“ / „bimundcad.de“, nie „bimundcut“.
- Texte für Websites und Briefe: vor dem Schreiben das Projekt-Gedächtnis zu Ton und Positionierung lesen.
- Bei heizlast-profi.de die Adressen (URLs) der Stadtseiten nicht ändern, sie sind bei Google indexiert.
- Keine leeren oder halbfertigen Reiter/Knöpfe ausliefern. Was nicht fertig ist, wird nicht angezeigt.
- Keine Passwörter, Schlüssel oder Kundendaten ins Repo (das Repo ist öffentlich). Secrets liegen in GitHub/Cloudflare.
- Lizenzen fremder Bausteine vor dem Einbau prüfen (nur MIT/BSD/Apache o. ä. direkt einbauen).

## Wenn mehrere Threads gleichzeitig arbeiten
- Ablauf für Nacht-Teams: Skill `nacht-team`. Vor dem Sammel-Merge: Skill `sammel-merge`.
- Jeder Thread bleibt in seinem Ordner und auf seinem Zweig. Gemeinsame Dateien (z. B. `web-app/src/index.js`, `web-app/public/app.js`) nur klein und gezielt ändern, damit die PRs sich sauber mergen lassen.
- Vor dem PR `git fetch origin main` und auf Konflikte prüfen.
