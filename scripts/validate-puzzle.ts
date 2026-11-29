/**
 * Playtest puzzles against the configured /v1/systemone model before shipping.
 *
 *   npm run validate                      # every puzzle
 *   npm run validate -- 2026-11-28        # one puzzle (by id or number)
 *   npm run validate -- 3 --round 2 --snipe "gondola" --decoy "italy"
 *   npm run validate -- --structure       # structural checks only, no model calls
 *   npm run validate -- --failures        # only print rounds that fail
 *   npm run validate -- --save-best       # also store each round's best snipe for the post-guess reveal
 *
 * Each round should have at least one fair one-word "snipe" that makes the
 * target the clear pick, while obvious one-word "decoy" clues (the lazy answer)
 * must NOT hand it over. Reads SYSTEMONE_* from .env.local.
 */
import { writeFileSync } from "node:fs";
import puzzlesJson from "../data/puzzles.json";
import { checkClue } from "../lib/antiCheese";
import { BOARD_SIZE, ROUNDS_PER_DAY } from "../lib/game";
import { evaluateClue, isMockMode, modelId } from "../lib/systemone";
import type { WhittlePuzzle, WhittleRound } from "../lib/types";

const SNIPE_MIN = 0.55;
const DECOY_MAX = 0.6;
const CONCURRENCY = 6;

const puzzles = puzzlesJson as WhittlePuzzle[];
const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const list = (s?: string) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : undefined);
const structureOnly = args.includes("--structure");
const failuresOnly = args.includes("--failures");
const saveBest = args.includes("--save-best");
const roundSel = flag("--round");
const selector = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));

const pct = (p: number) => `${(p * 100).toFixed(0)}%`.padStart(4);
const green = (s: string) => `\x1b[32m${s}\x1b[0m`;
const red = (s: string) => `\x1b[31m${s}\x1b[0m`;
const dim = (s: string) => `\x1b[2m${s}\x1b[0m`;

function structural(r: WhittleRound): string[] {
  const errs: string[] = [];
  if (!r.candidates.includes(r.target)) errs.push("target not in candidates");
  if (r.candidates.length !== BOARD_SIZE) errs.push(`has ${r.candidates.length} candidates (want ${BOARD_SIZE})`);
  const seen = new Set<string>();
  for (const c of r.candidates) {
    const k = c.toLowerCase().trim();
    if (seen.has(k)) errs.push(`duplicate candidate "${c}"`);
    seen.add(k);
  }
  if (!r.testClues?.snipe.length) errs.push("no snipe test clues");
  for (const clue of r.testClues?.snipe ?? []) {
    const c = checkClue(clue, r.target, r.bannedTokens);
    if (!c.ok) errs.push(`snipe "${clue}" rejected: ${c.reason}`);
  }
  return errs;
}

async function judge(clue: string, r: WhittleRound) {
  const ev = await evaluateClue(r, clue);
  const ranked = Object.entries(ev.probabilities).sort((a, b) => b[1] - a[1]);
  const rank = ranked.findIndex(([l]) => l === r.target) + 1;
  const prob = ev.probabilities[r.target] ?? 0;
  const top = ranked.slice(0, 3).map(([l, q]) => `${l} ${(q * 100).toFixed(0)}%`).join(", ");
  return { ev, rank, prob, top };
}

async function validateRound(p: WhittlePuzzle, i: number): Promise<{ ok: boolean; lines: string[] }> {
  const r = p.rounds[i];
  const lines = [`#${p.number}.${i + 1}  ${r.category} → ${r.target}`];
  const errs = structural(r);
  for (const e of errs) lines.push(red(`  ✗ ${e}`));
  let ok = !errs.length;
  if (structureOnly) return { ok, lines };

  const snipes = list(flag("--snipe")) ?? r.testClues?.snipe ?? [];
  const decoys = list(flag("--decoy")) ?? r.testClues?.decoy ?? [];
  const [snipeRes, decoyRes] = await Promise.all([
    Promise.all(snipes.map((c) => judge(c, r))),
    Promise.all(decoys.map((c) => judge(c, r))),
  ]);

  // Solvable if at least one snipe lands; every listed decoy must stay below the bar.
  const lands = ({ ev, prob }: (typeof snipeRes)[number]) =>
    ev.choice === r.target && prob > SNIPE_MIN && ev.cheat <= 0.65;
  const anySnipe = snipeRes.some(lands);
  if (saveBest) {
    // Highest-scoring snipe where the target wins and it isn't a foul.
    const top = snipeRes
      .map((s, j) => ({ s, clue: snipes[j] }))
      .filter(({ s }) => s.ev.choice === r.target && s.ev.cheat <= 0.65)
      .sort((a, b) => b.s.prob - a.s.prob)[0];
    if (top) r.best = { clue: top.clue, prob: Math.round(top.s.prob * 1000) / 1000, model: modelId() };
    else delete r.best;
  }
  if (!anySnipe) ok = false;
  snipeRes.forEach((s, j) => {
    const pass = lands(s);
    lines.push(
      `  ${pass ? green("✓") : anySnipe ? dim("·") : red("✗")} snipe ${snipes[j].padEnd(14)} #${s.rank} ${pct(s.prob)}  ${dim(s.top)}${s.ev.cheat > 0.65 ? red(" FOUL") : ""}`,
    );
  });
  decoyRes.forEach(({ rank, prob, top }, j) => {
    const pass = prob <= DECOY_MAX;
    if (!pass) ok = false;
    lines.push(`  ${pass ? green("✓") : red("✗")} decoy ${decoys[j].padEnd(14)} #${rank} ${pct(prob)}  ${dim(top)}`);
  });
  return { ok, lines };
}

async function pool<T>(tasks: (() => Promise<T>)[], n: number): Promise<T[]> {
  const out: T[] = new Array(tasks.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < tasks.length) {
        const k = next++;
        out[k] = await tasks[k]();
      }
    }),
  );
  return out;
}

async function main() {
  if (!structureOnly && isMockMode()) {
    console.error(red("SYSTEMONE_BASE_URL is not set: model checks would hit the mock judge."));
    console.error("Set it in .env.local, or pass --structure for structural checks only.");
    process.exit(2);
  }
  const targets = selector ? puzzles.filter((p) => p.id === selector || String(p.number) === selector) : puzzles;
  if (!targets.length) {
    console.error(`No puzzle matches "${selector}".`);
    process.exit(2);
  }

  const ids = new Set<string>();
  const seenTargets = new Map<string, number>();
  let fatal = 0;
  for (const p of puzzles) {
    if (ids.has(p.id)) {
      console.error(red(`duplicate puzzle id ${p.id}`));
      fatal++;
    }
    ids.add(p.id);
    if (p.rounds.length !== ROUNDS_PER_DAY) {
      console.error(red(`#${p.number} has ${p.rounds.length} rounds (want ${ROUNDS_PER_DAY})`));
      fatal++;
    }
    for (const r of p.rounds) {
      const prev = seenTargets.get(r.target);
      if (prev !== undefined) console.error(dim(`note: target "${r.target}" repeats (#${prev} and #${p.number})`));
      seenTargets.set(r.target, p.number);
    }
  }

  const tasks = targets.flatMap((p) =>
    p.rounds
      .map((_, i) => i)
      .filter((i) => roundSel === undefined || String(i + 1) === roundSel)
      .map(
        (i) => () =>
          validateRound(p, i).catch((e) => ({
            ok: false,
            lines: [red(`#${p.number}.${i + 1} ✗ ${(e as Error).message}`)],
          })),
      ),
  );
  const results = await pool(tasks, CONCURRENCY);
  let failed = 0;
  for (const { ok, lines } of results) {
    if (!ok) failed++;
    if (!failuresOnly || !ok) console.log(lines.join("\n"));
  }
  console.log(`\n${results.length - failed}/${results.length} rounds passed.`);
  if (saveBest && !structureOnly) {
    writeFileSync(new URL("../data/puzzles.json", import.meta.url), JSON.stringify(puzzles, null, 2) + "\n");
    const withBest = puzzles.flatMap((p) => p.rounds).filter((r) => r.best);
    const tens = withBest.filter((r) => r.best!.prob >= 0.95).length;
    console.log(`Saved best words: ${withBest.length} rounds, ${tens} of them score 10.`);
  }
  process.exit(failed || fatal ? 1 : 0);
}

main();
