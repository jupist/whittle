/** One set of 10 words with a highlighted target. Each day has ROUNDS_PER_DAY of these. */
export interface WhittleRound {
  category: string; // e.g. "Mammals"
  target: string; // Exact key in candidates
  candidates: string[]; // 10 peers (incl. target) in fixed order
  bannedTokens: string[]; // Extra disallowed roots/aliases beyond target
  /** One-word clues used by scripts/validate-puzzle.ts. Never sent to clients. */
  testClues?: { snipe: string[]; decoy: string[] };
  /** Best-scoring test clue, saved by `npm run validate -- --save-best`. Never sent before a guess. */
  best?: { clue: string; prob: number; model: string };
}

export interface WhittlePuzzle {
  id: string; // e.g. "2026-11-29"
  number: number; // e.g. 14
  rounds: WhittleRound[];
}

/** What the browser is allowed to see. */
export type PublicRound = Omit<WhittleRound, "bannedTokens" | "testClues" | "best">;
export interface PublicPuzzle {
  id: string;
  number: number;
  rounds: PublicRound[];
}

export interface RankedLabel {
  label: string;
  prob: number;
  rank: number;
}

export interface GuessResult {
  round: number;
  foul: boolean;
  reason?: string;
  clue: string;
  /** round(targetProb × 10), 0–10. */
  points: number;
  targetRank: number;
  targetProb: number;
  top5: RankedLabel[];
  /** Present only when the target is outside the top 5. */
  targetRow?: RankedLabel;
  /** Probability for every candidate, for board heat-tinting. */
  probs: Record<string, number>;
  cached?: boolean;
  mock?: boolean;
  /** A known word that scores higher, shown after a guess under 10. */
  best?: { clue: string; points: number };
}

export interface GuessError {
  error: string;
  rejected?: boolean;
}

export interface Level {
  id: string;
  number: number;
}
