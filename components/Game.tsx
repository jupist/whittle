"use client";

import { useCallback, useEffect, useState } from "react";
import { checkClue } from "@/lib/antiCheese";
import { BOARD_SIZE, MAX_POINTS, tile, tone } from "@/lib/game";
import { liveStreak, loadDay, loadStats, recordFinish, saveDay, type DayState, type Stats } from "@/lib/storage";
import type { GuessError, GuessResult, PublicPuzzle } from "@/lib/types";
import BoardGrid from "./BoardGrid";
import GuessInput from "./GuessInput";
import StatsModal, { Modal } from "./ShareModal";

function scoreOf(day: DayState) {
  return day.results.reduce((sum, r) => sum + (r?.points ?? 0), 0);
}

function shareText(puzzle: PublicPuzzle, day: DayState) {
  const max = puzzle.rounds.length * MAX_POINTS;
  return [
    `Whittle #${puzzle.number} ${scoreOf(day)}/${max}`,
    day.results.map((r) => tile(r?.points ?? null)).join(""),
  ].join("\n");
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} className="flex size-9 items-center justify-center text-fg hover:opacity-70">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
        {children}
      </svg>
    </button>
  );
}

export default function Game({ puzzle }: { puzzle: PublicPuzzle }) {
  const total = puzzle.rounds.length;
  const [day, setDay] = useState<DayState>({ results: Array(total).fill(null) });
  const [idx, setIdx] = useState(0); // set being viewed; === total means the summary
  const [stats, setStats] = useState<Stats | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [clue, setClue] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [modal, setModal] = useState<"help" | "stats" | null>(null);

  useEffect(() => {
    const saved = loadDay(puzzle.id, total);
    setDay(saved);
    const next = saved.results.findIndex((r) => r === null);
    setIdx(next === -1 ? total : next);
    const s = loadStats();
    setStats(s);
    setHydrated(true);
    if (s.played === 0 && next === 0) setModal("help");
  }, [puzzle.id, total]);

  const finished = day.results.every(Boolean);
  const score = scoreOf(day);
  const round = puzzle.rounds[idx];
  const result = idx < total ? day.results[idx] : null;

  const goNext = useCallback(() => {
    setNotice(null);
    setClue("");
    const next = day.results.findIndex((r) => r === null);
    setIdx(next === -1 ? total : next);
  }, [day, total]);

  const submit = useCallback(async () => {
    if (!round || result) return;
    setNotice(null);
    const pre = checkClue(clue, round.target);
    if (!pre.ok) {
      setNotice(pre.reason);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/guess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ puzzleId: puzzle.id, round: idx, clue: pre.clue }),
      });
      const data = (await res.json()) as GuessResult | GuessError;
      if (!res.ok || "error" in data) {
        setNotice("error" in data ? data.error : "Something went wrong.");
        return;
      }
      if (data.foul) {
        // Fouls don't use up the guess.
        setNotice(data.reason ?? "Foul.");
        return;
      }
      const results = [...day.results];
      results[idx] = data;
      const next = { results };
      setDay(next);
      saveDay(puzzle.id, next);
      if (results.every(Boolean)) setStats(recordFinish(puzzle.id, scoreOf(next)));
    } catch {
      setNotice("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }, [clue, round, result, puzzle.id, idx, day]);

  // Enter advances once a set is played.
  useEffect(() => {
    if (!result || modal) return;
    const onKey = (e: KeyboardEvent) => e.key === "Enter" && goNext();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [result, goNext, modal]);

  const streak = stats ? liveStreak(stats, puzzle.id) : 0;
  const maxScore = total * MAX_POINTS;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line">
        <div className="mx-auto grid h-14 w-full max-w-xl grid-cols-[1fr_auto_1fr] items-center px-4">
          <div>
            <IconButton label="How to play" onClick={() => setModal("help")}>
              <circle cx="12" cy="12" r="9" />
              <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14" />
              <path d="M12 17.5v.01" />
            </IconButton>
          </div>
          <h1 className="text-2xl font-extrabold tracking-[0.2em] uppercase">Whittle</h1>
          <div className="flex justify-end">
            <IconButton label="Statistics" onClick={() => setModal("stats")}>
              <path d="M5 20V12M12 20V5M19 20v-5" />
            </IconButton>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6">
        <nav className="flex justify-center gap-1.5" aria-label="Sets">
          {day.results.map((r, i) => {
            const current = i === idx;
            return (
              <button
                key={i}
                disabled={!r && !current}
                onClick={() => {
                  setNotice(null);
                  setIdx(i);
                }}
                aria-label={`Set ${i + 1}${r ? `, ${r.points} points` : ""}`}
                aria-current={current ? "step" : undefined}
                className="flex size-10 items-center justify-center border-2 font-mono text-sm font-bold tabular-nums transition-colors"
                style={
                  r
                    ? {
                        backgroundColor: tone(r.points),
                        borderColor: current ? "var(--fg)" : tone(r.points),
                        color: "var(--on-tone)",
                      }
                    : { borderColor: current ? "var(--strong)" : "var(--line)" }
                }
              >
                {r ? r.points : ""}
              </button>
            );
          })}
        </nav>

        {round ? (
          <>
            <div className="text-center">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted">{round.category}</p>
              <h2 className="mt-1 text-3xl font-bold tracking-tight">{round.target}</h2>
            </div>

            <BoardGrid candidates={round.candidates} target={round.target} probs={result?.probs} points={result?.points} />

            {!result ? (
              <section className="space-y-3">
                <GuessInput
                  value={clue}
                  onChange={(v) => {
                    setClue(v);
                    if (notice) setNotice(null);
                  }}
                  onSubmit={submit}
                  busy={busy}
                  autoFocusKey={idx}
                />
                <p className="min-h-5 text-center text-sm font-medium" role="status">
                  {notice}
                </p>
              </section>
            ) : (
              <section key={idx} className="rise flex flex-col items-center gap-4">
                <p className="text-center">
                  <span className="block text-sm font-semibold uppercase tracking-widest text-muted">{result.clue}</span>
                  <span className="block text-5xl font-extrabold tabular-nums" style={{ color: tone(result.points) }}>
                    +{result.points}
                  </span>
                </p>
                <button
                  onClick={goNext}
                  className="h-12 w-full bg-fg text-sm font-bold uppercase tracking-wider text-bg sm:w-56"
                >
                  {finished ? "Results" : "Next set"}
                </button>
              </section>
            )}
          </>
        ) : (
          hydrated && (
            <section className="rise flex flex-col items-center gap-6">
              <p className="text-center">
                <span className="text-7xl font-extrabold tabular-nums tracking-tight">{score}</span>
                <span className="text-2xl font-semibold text-muted">/{maxScore}</span>
              </p>
              <ol className="w-full border-t border-line text-sm">
                {puzzle.rounds.map((r, i) => {
                  const res = day.results[i];
                  return (
                    <li key={i} className="border-b border-line">
                      <button
                        onClick={() => setIdx(i)}
                        className="grid w-full grid-cols-[1fr_auto_2.5rem] items-center gap-3 py-3 text-left hover:opacity-70"
                      >
                        <span className="truncate font-semibold">{r.target}</span>
                        <span className="font-mono uppercase text-muted">{res?.clue}</span>
                        <span
                          className="flex size-8 items-center justify-center justify-self-end font-mono text-sm font-bold tabular-nums"
                          style={{ backgroundColor: tone(res?.points ?? 0), color: "var(--on-tone)" }}
                        >
                          {res?.points ?? 0}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
              <button
                onClick={() => setModal("stats")}
                className="h-12 w-full bg-green text-sm font-bold uppercase tracking-wider text-white sm:w-56"
              >
                Share
              </button>
            </section>
          )
        )}
      </main>

      <Modal open={modal === "help"} onClose={() => setModal(null)} title="How to play">
        <div className="space-y-3 text-[15px] leading-snug">
          <p>Each day has {total} sets of {BOARD_SIZE} words, with one highlighted.</p>
          <p>Type one word that makes the judge pick the highlighted one. Describe it, don&apos;t name it.</p>
          <p>You get one guess per set, worth up to {MAX_POINTS} points.</p>
          <div className="flex gap-1.5 pt-1">
            {[10, 6, 2, 0].map((p) => (
              <span
                key={p}
                className="flex size-9 items-center justify-center font-mono text-sm font-bold"
                style={{ backgroundColor: tone(p), color: "var(--on-tone)" }}
              >
                {p}
              </span>
            ))}
          </div>
          <p className="border-t border-line pt-3 text-sm text-muted">New puzzle at midnight UTC.</p>
        </div>
      </Modal>

      <StatsModal
        open={modal === "stats"}
        onClose={() => setModal(null)}
        text={finished ? shareText(puzzle, day) : null}
        stats={{
          played: stats?.played ?? 0,
          average: stats?.played ? Math.round(stats.totalPoints / stats.played) : 0,
          best: stats?.bestScore ?? 0,
          streak,
        }}
      />
    </div>
  );
}
