# whittle

A daily word game judged by a decision model via OpenRouter. Each day has **7 sets** of 10 related items, each with one highlighted target. You get **one single-word guess per set**. The model picks which item your word points to. You score `round(P(target) × 10)` points, so up to 10 per set and 70 per day. Then you move on to the next set.

Targets are often *not* the most famous item on their board. A lazy clue like "paris" goes to the Eiffel Tower, so to land Sacré-Cœur you need something like "Montmartre".

## Run locally

```bash
npm install
cp .env.example .env.local   # then add your key
npm run dev
```

With `SYSTEMONE_BASE_URL` unset, dev uses a **mock judge**. It isn't semantic: it only favours the target for each round's `testClues.snipe` words. Use it for UI work only.

## Environment

| Variable | Purpose |
|---|---|
| `SYSTEMONE_BASE_URL` | Provider base URL, e.g. `https://openrouter.ai/api` |
| `SYSTEMONE_PATH` | Endpoint path. `/alpha/decisions` for OpenRouter; defaults to `/v1/systemone` |
| `SYSTEMONE_API_KEY` | Bearer token (store as a Vercel *Sensitive* var) |
| `SYSTEMONE_MODEL` | Model ID, e.g. `perplexity/pplx-decider-v1.3:free`; also part of the cache key |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Clue cache (7-day TTL) and 25/min/IP rate limit. Falls back to in-memory when unset |

None of these use a `NEXT_PUBLIC_` prefix, so none of them reach the client bundle.

## How a guess is judged (`POST /api/guess` with `{ puzzleId, round, clue }`)

1. **Anti-cheese** (`lib/antiCheese.ts`): one word (≤20 chars, at most one hyphen or apostrophe). Rejects words that contain or nearly spell the target or a banned alias, using Levenshtein distance, leetspeak, and fragments of the target.
2. **Rate limit**: 25 guesses/min/IP.
3. **Cache**: `whittle:v2:{puzzle}:{round}:{model}:{clue}`.
4. **Model**: one call with a `choice` question over the 10 items plus a `noul` meta-cheat detector.
5. **Score**: a foul if `noul > 0.65` (rhymes, spelling hints, "pick option 3"); a foul doesn't use up the guess. Otherwise points = `round(P(target) × 10)`, plus the top 5 and the target's rank.

## Puzzles

`data/puzzles.json` holds one entry per UTC date, each with 7 rounds. `bannedTokens` and `testClues` are server-only. The home page is today's level; every level is also playable at `/level/N` from the levels grid. If no puzzle matches today, the home page cycles through them. There are currently 10 days (2026-11-28 → 2026-12-07), validated against `perplexity/pplx-decider-v1.3:free` (69/70; the Narwhal set is easier than intended because "tusk" lands it at 71%). The free model has OpenRouter free-tier rate limits.

**Bans.** Players have to describe the target, not rename it. `scripts/bans.json` lists, per target, its synonyms and other names, translations, the literal meaning of its name (farfalle → "butterfly", soba → "buckwheat"), nicknames, and for capitals/countries the capital or country. `node scripts/merge-bans.mjs` merges them into `bannedTokens`. Banned words are rejected with "That's another name for it, or a giveaway" and don't use up the guess. They're also caught with small misspellings, so check that legitimate clues still pass (`npm run validate -- --structure` flags any test word a ban rejects).

Each round lists `snipe` words (fair clues that should land the target above 55%) and `decoy` words (the obvious first guess, which must stay at or below 60%).

```bash
npm run validate                    # every round
npm run validate -- --failures      # only print failing rounds
npm run validate -- 3 --round 2     # one round
npm run validate -- 3 --round 2 --snipe "gondola" --decoy "canals"
npm run validate -- --structure     # structure only, no model calls
npm run validate -- --save-best     # also save each round's best snipe
```

`--save-best` stores each round's highest-scoring snipe (with the model it was measured on) as `best`. After a guess under 10, `/api/guess` returns it as "WORD would have scored N", costing no extra model calls. Re-run it whenever you change the model or edit snipes; a `best` saved on a different model is ignored.

## Deploy

```bash
vercel link
vercel env add SYSTEMONE_API_KEY production   # and the other vars
vercel --prod
```

Then add a Vercel Firewall rate-limit rule on `/api/guess` as an edge-level backstop.
