import { tone } from "@/lib/game";

interface Props {
  candidates: string[];
  target: string;
  probs?: Record<string, number>;
  points?: number;
}

function pct(p: number) {
  if (p >= 0.995) return "99%";
  if (p >= 0.01) return `${Math.round(p * 100)}%`;
  return "<1%";
}

export default function BoardGrid({ candidates, target, probs, points }: Props) {
  const revealed = !!probs;

  return (
    <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-5" style={{ perspective: 600 }}>
      {candidates.map((c, i) => {
        const isTarget = c === target;
        const p = probs?.[c] ?? 0;

        let bg = "var(--surface)";
        let fg = isTarget ? "var(--fg)" : "var(--muted)";
        let border = isTarget ? "var(--fg)" : "var(--line)";
        if (revealed) {
          if (isTarget) {
            bg = tone(points ?? 0);
          } else if (p >= 0.05) {
            // Decoys that pulled real weight go solid grey, like a used letter.
            bg = "var(--absent)";
          }
          const filled = isTarget || p >= 0.05;
          fg = filled ? "var(--on-tone)" : "var(--muted)";
          border = filled ? bg : "var(--line)";
        }

        return (
          <li
            key={c}
            className={`flex min-h-16 flex-col items-center justify-center border-2 px-1.5 py-2 text-center ${revealed ? "flip" : ""}`}
            style={{
              backgroundColor: bg,
              color: fg,
              borderColor: border,
              animationDelay: revealed ? `${i * 70}ms` : undefined,
            }}
          >
            <span
              className={`text-[13px] leading-tight break-words uppercase tracking-wide ${isTarget ? "font-bold" : "font-semibold"}`}
              style={{ hyphens: "auto" }}
            >
              {c}
            </span>
            {revealed && <span className="mt-1 font-mono text-[11px] tabular-nums opacity-90">{pct(p)}</span>}
          </li>
        );
      })}
    </ul>
  );
}
