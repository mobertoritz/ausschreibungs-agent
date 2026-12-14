# web-app – Hinweise für Claude

- Tests: `npm test` (alle) oder `node --test test/<name>.test.mjs`. Vor jedem PR alle Tests laufen lassen.
- Build/Deploy macht Cloudflare nach dem Merge auf `main` (`node bauen.mjs`, dann `npx wrangler deploy`). Nicht selbst deployen.
- Datenbank ist Cloudflare D1. Neue Tabellen/Spalten so anlegen, dass bestehende Daten erhalten bleiben (nur hinzufügen, nie löschen oder umbenennen).
- Die App muss auf dem Handy (Leiste unten) und am PC funktionieren. Beides durchklicken (Skill `app-durchklicken`).
- API-Überblick: `API.md`. Bedienungsanleitung: `README.md`, bei neuen Funktionen dort kurz ergänzen.
