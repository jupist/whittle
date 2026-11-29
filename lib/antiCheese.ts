// Deterministic, dependency-free clue checks. Safe to import on client and server.

export const MAX_CLUE_LENGTH = 20;

export type CheeseResult =
  | { ok: true; clue: string }
  | { ok: false; reason: string };

/** Trim and collapse internal whitespace. */
export function normalizeClue(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/** Lowercase, strip diacritics, drop everything except letters, digits and spaces. */
export function fold(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const LEET: Record<string, string> = {
  "0": "o",
  "3": "e",
  "4": "a",
  "@": "a",
  "5": "s",
  $: "s",
  "7": "t",
  "8": "b",
  "9": "g",
};

/** Leetspeak variants of a raw string. `1` is ambiguous, so both i and l are produced. */
function leetVariants(raw: string): string[] {
  const base = raw.toLowerCase().replace(/[0345@$789]/g, (c) => LEET[c] ?? c);
  return [base.replace(/[1!|]/g, "i"), base.replace(/[1!|]/g, "l")];
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[b.length];
}

function maxDistance(len: number): number {
  if (len >= 6) return 2;
  if (len >= 4) return 1;
  return 0;
}

interface BannedForm {
  form: string;
  /** From bannedTokens (another name, translation or giveaway) rather than the target itself. */
  alias: boolean;
  /** Whether a substantial fragment of this form ("wom" for wombat) also counts as naming it. */
  fragments: boolean;
}

/** Folded, space-free forms that a clue must not name. */
function bannedForms(target: string, bannedTokens: string[]): BannedForm[] {
  const forms = new Map<string, { fragments: boolean; alias: boolean }>();
  const add = (form: string, fragments: boolean, alias: boolean) => {
    const prev = forms.get(form);
    forms.set(form, { fragments: !!prev?.fragments || fragments, alias: prev ? prev.alias && alias : alias });
  };
  const terms: [string, boolean][] = [[target, true], ...bannedTokens.map((t): [string, boolean] => [t, false])];
  for (const [term, isTarget] of terms) {
    const f = fold(term);
    if (!f) continue;
    // Fragments only apply to the target itself: "knee" is a fair clue even though "kneecap" is banned.
    add(f.replace(/ /g, ""), isTarget, !isTarget);
    // For multi-word targets ("Polar bear"), each meaningful word is also off limits.
    const words = f.split(" ");
    if (words.length > 1) for (const w of words) if (w.length >= 4) add(w, false, !isTarget);
  }
  return [...forms].map(([form, v]) => ({ form, ...v }));
}

function namesTerm(foldedClue: string, banned: BannedForm[]): BannedForm | null {
  const tokens = foldedClue.split(" ").filter(Boolean);
  const squashed = foldedClue.replace(/ /g, "");
  const pieces = [...tokens, squashed];
  for (const entry of banned) {
    const { form: b, fragments } = entry;
    for (const piece of pieces) {
      if (!piece) continue;
      if (piece.includes(b)) return entry;
      // Clue fragment inside the target ("wom" for wombat) only counts when it's substantial.
      if (fragments && b.includes(piece) && (piece.length >= 4 || piece.length * 2 >= b.length)) return entry;
      if (levenshtein(piece, b) <= maxDistance(b.length)) return entry;
    }
  }
  return null;
}

export function checkClue(
  raw: string,
  target: string,
  bannedTokens: string[] = [],
): CheeseResult {
  const clue = normalizeClue(raw);
  if (!clue) return { ok: false, reason: "Type a clue first." };
  if (/\s/.test(clue)) return { ok: false, reason: "One word only." };
  if (clue.length > MAX_CLUE_LENGTH)
    return { ok: false, reason: `Words are capped at ${MAX_CLUE_LENGTH} characters.` };
  // Allow one hyphen or apostrophe ("U-boat", "o'clock") but not hyphen-chained phrases.
  if ((clue.match(/[-'’]/g) ?? []).length > 1)
    return { ok: false, reason: "One word only. No hyphen-chained phrases." };

  const banned = bannedForms(target, bannedTokens);
  const variants = new Set([fold(clue), ...leetVariants(clue).map(fold)]);
  for (const v of variants) {
    const hit = v ? namesTerm(v, banned) : null;
    if (hit)
      return {
        ok: false,
        reason: hit.alias
          ? "That's another name for it, or a giveaway. Describe it instead."
          : "Too close to the answer. Describe it, don't name it.",
      };
  }
  return { ok: true, clue };
}
