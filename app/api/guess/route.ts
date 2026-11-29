import { NextResponse, type NextRequest } from "next/server";
import { checkClue } from "@/lib/antiCheese";
import { cacheGet, cacheSet, rateLimit } from "@/lib/cache";
import { pointsFor } from "@/lib/game";
import { getPlayablePuzzle } from "@/lib/puzzles";
import { evaluateClue, modelId, type Evaluation } from "@/lib/systemone";
import type { GuessError, GuessResult, RankedLabel } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FOUL_THRESHOLD = 0.65;

function err(error: string, status: number, extra: Partial<GuessError> = {}) {
  return NextResponse.json<GuessError>({ error, ...extra }, { status });
}

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-real-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "anon"
  );
}

export async function POST(req: NextRequest) {
  let body: { puzzleId?: unknown; round?: unknown; clue?: unknown };
  try {
    body = await req.json();
  } catch {
    return err("Invalid JSON.", 400);
  }
  const { puzzleId, round: roundIdx, clue: rawClue } = body;
  if (typeof puzzleId !== "string" || typeof rawClue !== "string" || !Number.isInteger(roundIdx))
    return err("Expected { puzzleId, round, clue }.", 400);

  const puzzle = getPlayablePuzzle(puzzleId);
  if (!puzzle) return err("Unknown puzzle.", 404);
  const round = puzzle.rounds[roundIdx as number];
  if (!round) return err("Unknown round.", 404);

  // Stage 1: deterministic anti-cheese (free, before Redis or the model)
  const check = checkClue(rawClue, round.target, round.bannedTokens);
  if (!check.ok) return err(check.reason, 422, { rejected: true });
  const clue = check.clue;

  // Stage 2: rate limit
  const rl = await rateLimit(clientIp(req));
  if (!rl.ok) return err("Easy there. Try again in a minute.", 429);

  // Stage 3: cache
  const cacheKey = `whittle:v2:${puzzle.id}:${roundIdx}:${modelId()}:${clue.toLowerCase()}`;
  let evaluation = await cacheGet<Evaluation>(cacheKey);
  const cached = !!evaluation;

  // Stage 4: model call
  if (!evaluation) {
    try {
      evaluation = await evaluateClue(round, clue);
    } catch (e) {
      console.error(e);
      return err("Scoring is unavailable right now. Try again shortly.", 502);
    }
    await cacheSet(cacheKey, evaluation);
  }

  // Stage 5: scoring
  const base = { round: roundIdx as number, clue, cached, mock: evaluation.mock };
  if (evaluation.cheat > FOUL_THRESHOLD) {
    return NextResponse.json<GuessResult>({
      ...base,
      foul: true,
      reason: "Conceptual clues only. No spelling, rhymes, or meta hints.",
      points: 0,
      targetRank: 0,
      targetProb: 0,
      top5: [],
      probs: {},
    });
  }

  const ranked: RankedLabel[] = Object.entries(evaluation.probabilities)
    .sort((a, b) => b[1] - a[1])
    .map(([label, prob], i) => ({ label, prob, rank: i + 1 }));
  const targetRow = ranked.find((r) => r.label === round.target)!;
  const points = pointsFor(targetRow.prob);

  // Reveal a stored better word, measured offline on this same model, so it costs no model call.
  const known = round.best && round.best.model === modelId() ? round.best : undefined;
  const best =
    known && pointsFor(known.prob) > points && known.clue.toLowerCase() !== clue.toLowerCase()
      ? { clue: known.clue, points: pointsFor(known.prob) }
      : undefined;

  return NextResponse.json<GuessResult>({
    ...base,
    foul: false,
    points,
    targetRank: targetRow.rank,
    targetProb: targetRow.prob,
    top5: ranked.slice(0, 5),
    targetRow: targetRow.rank > 5 ? targetRow : undefined,
    probs: evaluation.probabilities,
    best,
  });
}
