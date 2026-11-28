import puzzlesJson from "@/data/puzzles.json";
import type { PublicPuzzle, WhittlePuzzle } from "./types";

const puzzles = puzzlesJson as WhittlePuzzle[];
const byId = new Map(puzzles.map((p) => [p.id, p]));
const sorted = [...puzzles].sort((a, b) => a.id.localeCompare(b.id));

/** Daily rollover is at UTC midnight so every player shares one puzzle. */
export function todayId(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Today's puzzle. If the queue has run dry (or we're before launch), cycle
 * through the archive deterministically so the game never 404s.
 */
export function getActivePuzzle(now = new Date()): WhittlePuzzle {
  const exact = byId.get(todayId(now));
  if (exact) return exact;
  const day = Math.floor(now.getTime() / 86_400_000);
  return sorted[((day % sorted.length) + sorted.length) % sorted.length];
}

/** Allow today's puzzle plus anything already released, never a future one. */
export function getPlayablePuzzle(id: string, now = new Date()): WhittlePuzzle | null {
  const active = getActivePuzzle(now);
  if (id === active.id) return active;
  const p = byId.get(id);
  if (!p || p.id > todayId(now)) return null;
  return p;
}

export function toPublic(p: WhittlePuzzle): PublicPuzzle {
  return {
    id: p.id,
    number: p.number,
    rounds: p.rounds.map(({ category, target, candidates }) => ({ category, target, candidates })),
  };
}

export function allPuzzles(): WhittlePuzzle[] {
  return sorted;
}
