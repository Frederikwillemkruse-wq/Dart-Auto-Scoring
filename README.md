# 🎯 Dart Auto Scoring

Web-App, die Darts per Kamera automatisch erkennt und die Spiele zählt.

## Features

- **Automatische Dart-Erkennung**: Die Kamera beobachtet das Board. Über eine
  Kalibrierung (Board-Mitte + Doppelring-Rand antippen) wird jedes neu stecken
  gebliebene Dart per Bild-Differenz erkannt und in ein Segment übersetzt
  (Single/Double/Triple/Bull).
- **Sprachausgabe**: Jeder erkannte Wurf wird angesagt („Triple 20").
- **Spielmodi**:
  - **X01** – 301 / 501 / 701, optional Double Out, mit Bust-Erkennung
  - **Around the Clock** – 1 bis 20, dann Bull
  - **Shanghai** – 7 Runden, Single + Double + Triple = sofortiger Sieg
- **1–4 Spieler**, Undo-Funktion, manuelle Eingabe als Fallback.

## Benutzung

1. Tab **Kamera** → „Kamera starten" (Kameraerlaubnis bestätigen).
2. „Kalibrieren" → Board-Mitte antippen → äußeren Rand des Doppelrings antippen.
   Der gestrichelte Kreis muss auf der Wertungszone des Boards liegen.
3. Tab **Spiel** → Modus, Spieler, Punkte wählen → „Spiel starten".
4. Werfen – erkannte Darts werden angesagt und gezählt. Der Referenz-Baseline
   wird nach jedem Wurf automatisch erneuert (Dart bleibt im Board).
5. Fallback: Manuelle Eingabe mit Single/Double/Triple, 25/50 und Miss.

## Technik

Reines HTML/CSS/JavaScript, keine Abhängigkeiten, keine Build-Step.

- `js/board.js` – Dartboard-Geometrie (Segmente, Radien relativ zum Doppelring)
- `js/games.js` – Spiellogik inkl. Bust-/Double-Out-Regeln und Undo
- `js/vision.js` – Kamera, Kalibrierung, Frame-Differenz-Erkennung, Blob-Suche
- `js/app.js` – UI, Sprachausgabe (Web Speech API), manuelle Eingabe

## Tipps für gute Erkennung

- Kamera fest und frontal aufs Board (Stativ/Halterung), gutes, gleichmäßiges Licht
- Kalibrierung exakt: Mitte = Bull, Rand = äußere Kante des Doppelrings
- Helle Darts auf dunklem Sisal-Board werden am besten erkannt
- Der Spieler darf nach dem Wurf nicht durchs Bild laufen – dafür gibt es die
  automatische Baseline und die Undo-Taste

## Falsche Erkennung?

- „↩ Dart zurücknehmen" im Spiel-Tab
- Kalibrierung wiederholen
- Kamera stoppen/starten, um das Referenzbild neu aufzunehmen
