#!/usr/bin/env bash
# Stop-Hook: Bevor Claude „fertig“ meldet, laufen die Web-App-Tests,
# aber nur wenn auf diesem Zweig etwas unter web-app/ oder src/ geändert wurde.
# Exit 2 = Claude muss weiterarbeiten (Fehlerausgabe geht an Claude zurück).
cd "$(git rev-parse --show-toplevel 2>/dev/null)" || exit 0
basis=$(git merge-base HEAD origin/main 2>/dev/null) || exit 0
geaendert=$( { git diff --name-only "$basis"; git diff --name-only; git ls-files --others --exclude-standard; } | grep -E '^(web-app|src)/' )
[ -z "$geaendert" ] && exit 0
cd web-app || exit 0
[ -d node_modules ] || npm ci --silent >/dev/null 2>&1
ausgabe=$(npm test 2>&1); status=$?
if [ $status -ne 0 ]; then
  echo "Web-App-Tests schlagen fehl. Erst reparieren, dann fertig melden:" >&2
  echo "$ausgabe" | grep -E "not ok|fail|Error|assert" | head -40 >&2
  exit 2
fi
for f in public/*.js; do
  if ! node --check "$f" 2>/tmp/check.txt; then echo "Schreibfehler in web-app/$f:" >&2; cat /tmp/check.txt >&2; exit 2; fi
done
exit 0
