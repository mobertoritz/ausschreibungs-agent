---
name: nacht-team
description: Ein Nacht-Team (Teamleader + Fach-Threads + unabhängiger Prüfer) planen, laufen lassen und morgens mit einem einzigen Bericht abschließen. Wenn der Inhaber viele Threads über Nacht oder bis zum nächsten Limit-Reset arbeiten lassen will.
disable-model-invocation: true
---

Grundlage: offizielle Anleitung „Let Claude run without you“ (code.claude.com/docs/en/best-practices). Vor dem Start jede der fünf Fragen pro Thread beantworten.

## 1. Planen (Teamleader, vor dem Start)
Höchstens 5–6 Fach-Threads plus 1 Prüfer. Für jeden Thread in den Auftrag schreiben:
- **Ziel** in einem Satz, ausgerichtet an den Leitzielen aus dem Projekt-Gedächtnis (Geld verdienen, Oberfläche mit Spaß, Automatik).
- **Fertig, wenn …**: prüfbar, z. B. „Reiter X ohne leere Knöpfe, Tests grün, Durchklick PC + Handy ohne Befund“.
- **Darf anfassen**: Ordner/Dateien. Gemeinsame Dateien (`web-app/src/index.js`, `public/app.js`, `public/index.html`, `style.css`) nur mit kleinen, gezielten Änderungen.
- **Runden**: höchstens 3 Verbesserungsrunden, danach PR und Bericht.
- **Sei ehrgeizig**: Leer- und Fehlerzustände, Speichern, Handy gehören dazu.

## 2. Laufen lassen
- Jeder Fach-Thread: eigener `claude/…`-Zweig, ein PR, PR-Nummer an Prüfer und Teamleader schicken.
- Prüfer-Thread: jeden PR mit Skill `app-durchklicken` prüfen, Note 1–5, Stilfragen auslassen, Mängel direkt an den Fach-Thread. Unter 4 = Nacharbeit.
- Threads schreiben sich nur, wenn ihre Arbeit voneinander abhängt.
- Kontingent: ca. 10–15 % für Morgenbericht und Sammel-Merge-Vorbereitung übrig lassen.

## 3. Morgens abschließen (Teamleader)
1. Skill `sammel-merge` ausführen (Konflikte, Tests, Reihenfolge).
2. **Ein** Bericht an den Koordinator für den Hauptchat, höchstens 15 Zeilen: pro PR ein Satz Nutzen + Note, Merge-Reihenfolge, was live geht, was Mo selbst tun muss.
3. Fertige Threads auflösen. Neue Erkenntnisse ins Projekt-Gedächtnis (Code-Regeln in CLAUDE.md).
