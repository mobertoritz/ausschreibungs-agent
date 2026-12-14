---
name: sammel-merge
description: Alle offenen PRs für den gesammelten Merge vorbereiten: Konflikte und Reihenfolge prüfen, Tests je PR, kurzer deutscher Bericht. Nur auf Wunsch; mergt selbst nicht.
disable-model-invocation: true
---

1. Offene PRs holen: `gh api "repos/mobertoritz/ausschreibungs-agent/pulls?state=open&per_page=100"`.
2. Für jeden PR: Zweig holen, auf aktuelles `main` testweise mergen (`git merge --no-commit --no-ff`), `cd web-app && npm test`, Ergebnis notieren, Merge abbrechen.
3. Prüfen, welche PRs dieselben Dateien ändern, und eine Reihenfolge vorschlagen, die Konflikte vermeidet.
4. Bericht, kurz und auf Deutsch: Tabelle PR · was er bringt (ein Satz) · Tests · Konflikt mit · Reihenfolge. Darunter, was live geht (Websites, Web-App).
5. Nicht mergen. Der Inhaber merged selbst oder sagt ausdrücklich, welche PRs gemergt werden sollen.
