'use strict';

// Dartboard-Geometrie. Radien relativ zum äußeren Doppelring (= 170 mm).
const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]; // im Uhrzeigersinn ab 12 Uhr

const RING_INNER_BULL = 0.037; // 6.35 mm
const RING_OUTER_BULL = 0.094; // 15.9 mm
const RING_TRIPLE_IN  = 0.582; // 99 mm
const RING_TRIPLE_OUT = 0.629; // 107 mm
const RING_DOUBLE_IN  = 0.953; // 162 mm
const OFF_BOARD_MERGE = 1.03;  // kleine Toleranz außerhalb

/**
 * Treffer aus einem Punkt berechnen.
 * dx: Abstand rechts von der Boardmitte, dy: Abstand unter der Boardmitte,
 * beide in Einheiten des äußeren Doppelrings.
 * Gibt null zurück, wenn der Punkt außerhalb liegt.
 */
function scoreFromPoint(dx, dy) {
  const r = Math.hypot(dx, dy);
  if (r > OFF_BOARD_MERGE) return null;

  if (r <= RING_OUTER_BULL) {
    const inner = r <= RING_INNER_BULL;
    return {
      ring: 'B', sector: 25, value: inner ? 50 : 25,
      label: inner ? 'Bullseye' : 'Outer Bull'
    };
  }

  // Winkel: 0° = 12 Uhr, im Uhrzeigersinn
  let a = (Math.atan2(dx, -dy) * 180) / Math.PI;
  if (a < 0) a += 360;
  const sector = SECTORS[Math.floor(((a + 9) % 360) / 18)];

  let ring = 'S', value = sector;
  if (r > RING_DOUBLE_IN)               { ring = 'D'; value = sector * 2; }
  else if (r > RING_TRIPLE_IN && r <= RING_TRIPLE_OUT) { ring = 'T'; value = sector * 3; }

  const prefix = ring === 'T' ? 'Triple ' : ring === 'D' ? 'Double ' : '';
  return { ring, sector, value, label: prefix + sector };
}
