export const ROUNDS_PER_DAY = 7;
export const BOARD_SIZE = 10;
export const MAX_POINTS = 10;

export function pointsFor(targetProb: number): number {
  return Math.max(0, Math.min(MAX_POINTS, Math.round(targetProb * MAX_POINTS)));
}

/** Spoiler-free tile for share cards and the progress bar. */
export function tile(points: number | null): string {
  if (points === null) return "⬜";
  if (points >= 8) return "🟩";
  if (points >= 5) return "🟨";
  if (points >= 1) return "🟧";
  return "⬛";
}

/** CSS colour for a played set, matching the share tiles. */
export function tone(points: number): string {
  if (points >= 8) return "var(--green)";
  if (points >= 5) return "var(--yellow)";
  if (points >= 1) return "var(--orange)";
  return "var(--absent)";
}
