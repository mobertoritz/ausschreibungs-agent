# Heizlast-Straße: Aufbau und Hintergrund

| Schritt | Datei | Was passiert |
|---|---|---|
| Plan speichern | `api.js` | Upload in 1-MB-Stücken in D1 (`heizlast_dateien`, `heizlast_teile`), damit der Worker kaum Rechenzeit braucht |
| Erfassen | `erfassen.js` | Claude (Opus 5.5, Bild/PDF-Eingabe, festes JSON-Schema) liest ab, rechnet nicht. `entwurfAusErfassung` macht daraus Räume und Bauteile |
| Prüfen | `public/heizlast.js` | Plan neben Raumliste, unsichere Werte orange, Live-Rechnung im Browser mit demselben Kern (`bauen.mjs` kopiert ihn nach `public/heizlast-kern/`) |
| Rechnen | `rechnen.js` | Raumweise Norm-Heizlast, Standardverfahren, nur Code |
| Ausgabe | `api.js` (`excelBlaetter`), `xlsx.js`, Bericht in `public/heizlast.js` | Excel mit 4 Blättern, Druckansicht → PDF |
| Startwerte | `parameter.js` | Öffentliche Quellen, Mos geprüfte Werte liegen in D1 (`einstellungen.heizlast_parameter`) |

## Warum so

- **KI liest nur ab.** Studien zu Grundrissen (z. B. Blueprint-Bench, FloorplanQA, 2025) zeigen: Sprachmodelle sind schwach darin, Geometrie aus Bildern zu *messen*. Gut sind sie darin, gedruckten Text zu *lesen*. Deutsche Werkpläne tragen fast alles als Text: Raumstempel mit m², Maßketten, Fenster „B/H“. Deshalb liest Claude diese Zahlen ab und schätzt nur, wenn nichts bemaßt ist (dann markiert).
- **PDF aus dem CAD ist am genauesten**, weil Claude dort die Textebene mitbekommt. Fotos werden auf max. 4000 px verkleinert.
- **Feste Prüfungen** nach dem Auslesen: gedruckte Fläche gegen Länge × Breite, Fensteranteil, Fenster ohne Außenwand, auffällige W/m².
- **Kein fertiger Open-Source-Rechenkern** für DIN EN 12831-1 + DIN/TS 12831-1 gefunden, der deutsch, raumweise und pflegbar wäre. Daher eigener, kleiner Kern mit Tests, die von Hand nachgerechnet sind.
- **U-Werte nach Baualter:** Bekanntmachung der Regeln zur Datenaufnahme im Wohngebäudebestand (BAnz AT 04.12.2020 B1), amtliches Werk, frei nutzbar. TABULA/IWU-Typologie wäre die Alternative für ganze Gebäudetypen.

## Rechenweg (Kurzfassung)

- Transmission je Bauteil: `Φ = A · (U + ΔU_WB) · (θ_int − θ_a)`; nach innen ohne ΔU_WB.
- Unbeheizt: `θ_a = θ_int − b_u · (θ_int − θ_e)` oder Temperatur direkt.
- Erdreich: `Φ = A · (U_äq + ΔU_WB) · f_g1 · G_w · (θ_int − θ_m,e)`, `U_äq` nach EN ISO 13370 aus B' = A/(0,5·P).
- Lüftung (freie Lüftung): `q_inf,Gebäude = n50 · V · e_z`, auf Räume nach Außenfläche verteilt; `q_v = max(q_inf, n_min · V)`; `Φ_V = 0,34 · q_v · (θ_int − θ_e)`.
- Gebäude: Transmission ohne Ströme zwischen eigenen beheizten Räumen + `0,34 · max(q_inf, n_min,Geb · V) · (θ_m − θ_e)`.
- Aufheizleistung nur, wenn vereinbart (W/m²).

Noch nicht drin: mechanische Lüftung mit Zuluft/Wärmerückgewinnung, hohe Räume > 4 m, Höhenkorrektur θ_e, Normaußentemperatur je PLZ (keine freie Quelle).

## Norm und Urheberrecht

Das Repository ist öffentlich. Hier stehen nur eigener Code, Formeln in eigenen Worten und Zahlen aus frei zugänglichen Quellen. Kein Normtext, keine Normtabellen. Abweichende Normwerte trägt Mo in der App ein (nur in D1).
