---
name: app-durchklicken
description: Die Web-App wie ein Nutzer durchklicken (Playwright, Handy und PC), tote oder leere Stellen finden und mit einer Note 1–5 bewerten. Nach jeder Oberflächen-Änderung und vor jedem PR für web-app/.
---

1. Web-App lokal starten (`cd web-app && npm ci && node bauen.mjs && npx wrangler dev --local`) oder die Vorschau-URL des Zweigs nehmen.
2. Mit Playwright (vorinstalliert, `require('playwright')`) zwei Durchläufe: PC 1440×900 und Handy (`devices['Pixel 7']`).
3. Jeden Reiter öffnen und jeden sichtbaren Knopf einmal drücken. Pro Reiter festhalten:
   - lädt er ohne Fehler in der Konsole?
   - zeigt er Inhalt oder eine verständliche Leer-Meldung mit nächstem Schritt?
   - tut jeder Knopf etwas Sichtbares?
4. Mit gängiger Software vergleichen (CRM, Handwerker-Software): Was fehlt, das ein Nutzer selbstverständlich erwartet (Suche, Sortieren, Rückgängig, Export, Bestätigung vor Löschen)?
5. Bildschirmfotos der wichtigsten Stellen nach `/mnt/project-files/<thema>/` speichern.
6. Bericht: Tabelle Reiter · Note 1–5 · Problem · Vorschlag. Erst die Probleme beheben, die Nutzer sofort stören würden, dann erneut durchklicken.
