// Merge scripts/bans.json into each round's bannedTokens (by target). Idempotent.
//   node scripts/merge-bans.mjs
import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../data/puzzles.json", import.meta.url);
const puzzles = JSON.parse(readFileSync(file, "utf8"));
const bans = JSON.parse(readFileSync(new URL("./bans.json", import.meta.url), "utf8"));

const used = new Set();
let added = 0;
for (const p of puzzles)
  for (const r of p.rounds) {
    const extra = bans[r.target];
    if (!extra) continue;
    used.add(r.target);
    const have = new Set(r.bannedTokens.map((t) => t.toLowerCase()));
    for (const t of extra) {
      if (have.has(t.toLowerCase())) continue;
      r.bannedTokens.push(t);
      added++;
    }
  }
writeFileSync(file, JSON.stringify(puzzles, null, 2) + "\n");
const unused = Object.keys(bans).filter((k) => !k.startsWith("_") && !used.has(k));
console.log(`Added ${added} bans.${unused.length ? ` No round for: ${unused.join(", ")}` : ""}`);
