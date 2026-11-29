"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { checkClue } from "@/lib/antiCheese";
import { BOARD_SIZE, MAX_POINTS, ROUNDS_PER_DAY, tile, tone } from "@/lib/game";
import { liveStreak, loadDay, loadStats, recordFinish, saveDay, type DayState, type Stats } from "@/lib/storage";
import type { GuessError, GuessResult, Level, PublicPuzzle } from "@/lib/types";
import BoardGrid from "./BoardGrid";
import GuessInput from "./GuessInput";
import StatsModal, { Modal } from "./ShareModal";

function scoreOf(day: DayState) {
  return day.results.reduce((sum, r) => sum + (r?.points ?? 0), 0);
}

function shareText(puzzle: PublicPuzzle, day: DayState) {
  const max = puzzle.rounds.length * MAX_POINTS;
  return [
    `Whittle Level ${puzzle.number} ${scoreOf(day)}/${max}`,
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

const levelHref = (l: Level, dailyId: string) => (l.id === dailyId ? "/" : `/level/${l.number}`);

function LevelsModal({ open, onClose, levels, dailyId, current }: {
  open: boolean;
  onClose: () => void;
  levels: Level[];
  dailyId: string;
  current: string;
}) {
  // Read saved progress only while open, so it reflects play in this session.
  const scores = open
    ? levels.map((l) => {
        const d = loadDay(l.id, ROUNDS_PER_DAY);
        const done = d.results.every(Boolean);
        return { started: d.results.some(Boolean), done, score: scoreOf(d) };
      })
    : [];
  return (
    <Modal open={open} onClose={onClose} title="Levels">
      <ul className="grid grid-cols-5 gap-1.5">
        {levels.map((l, i) => {
          const s = scores[i];
          const avg = s?.done ? Math.round(s.score / ROUNDS_PER_DAY) : null;
          return (
            <li key={l.id}>
              <Link
                href={levelHref(l, dailyId)}
                onClick={onClose}
                aria-label={`Level ${l.number}${s?.done ? `, ${s.score} points` : ""}`}
                className="flex aspect-square flex-col items-center justify-center border-2 hover:opacity-80"
                style={
                  avg !== null
                    ? { backgroundColor: tone(avg), borderColor: l.id === current ? "var(--fg)" : tone(avg), color: "var(--on-tone)" }
                    : { borderColor: l.id === current ? "var(--fg)" : s?.started ? "var(--strong)" : "var(--line)" }
                }
              >
                <span className="text-lg font-bold tabular-nums">{l.number}</span>
                {s?.done ? (
                  <span className="font-mono text-[11px] tabular-nums opacity-90">{s.score}</span>
                ) : (
                  l.id === dailyId && <span className="text-[9px] font-semibold uppercase tracking-wider text-muted">Today</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

export default function Game({ puzzle, levels, dailyId }: { puzzle: PublicPuzzle; levels: Level[]; dailyId: string }) {
  const total = puzzle.rounds.length;
  const [day, setDay] = useState<DayState>({ results: Array(total).fill(null) });
  const [idx, setIdx] = useState(0); // set being viewed; === total means the summary
  const [stats, setStats] = useState<Stats | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [clue, setClue] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [modal, setModal] = useState<"help" | "stats" | "levels" | null>(null);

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
      if (results.every(Boolean)) setStats(recordFinish(puzzle.id, scoreOf(next), puzzle.id === dailyId));
    } catch {
      setNotice("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }, [clue, round, result, puzzle.id, idx, day, dailyId]);

  // Enter advances once a set is played.
  useEffect(() => {
    if (!result || modal) return;
    const onKey = (e: KeyboardEvent) => e.key === "Enter" && goNext();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [result, goNext, modal]);

  const streak = stats ? liveStreak(stats, dailyId) : 0;
  const nextLevel = levels.find((l) => l.number === puzzle.number + 1);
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
            <IconButton label="Levels" onClick={() => setModal("levels")}>
              <rect x="4" y="4" width="6" height="6" />
              <rect x="14" y="4" width="6" height="6" />
              <rect x="4" y="14" width="6" height="6" />
              <rect x="14" y="14" width="6" height="6" />
            </IconButton>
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
                {result.best && (
                  <p className="flex items-center gap-2 text-sm">
                    <span
                      className="flex size-7 items-center justify-center font-mono text-xs font-bold"
                      style={{ backgroundColor: tone(result.best.points), color: "var(--on-tone)" }}
                    >
                      {result.best.points}
                    </span>
                    <span className="font-semibold uppercase tracking-wide">{result.best.clue}</span>
                    <span className="text-muted">would have scored {result.best.points}</span>
                  </p>
                )}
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
              <div className="flex w-full flex-col gap-1.5 sm:w-auto sm:flex-row">
                <button
                  onClick={() => setModal("stats")}
                  className="h-12 w-full bg-green text-sm font-bold uppercase tracking-wider text-white sm:w-44"
                >
                  Share
                </button>
                {nextLevel ? (
                  <Link
                    href={levelHref(nextLevel, dailyId)}
                    className="flex h-12 w-full items-center justify-center bg-fg text-sm font-bold uppercase tracking-wider text-bg sm:w-44"
                  >
                    Next level
                  </Link>
                ) : (
                  <button
                    onClick={() => setModal("levels")}
                    className="h-12 w-full border-2 border-line text-sm font-bold uppercase tracking-wider sm:w-44"
                  >
                    All levels
                  </button>
                )}
              </div>
            </section>
          )
        )}
      </main>

      <Modal open={modal === "help"} onClose={() => setModal(null)} title="How to play">
        <div className="space-y-4 text-[15px] leading-snug">
          <p>
            Type one word. The judge picks which of the {BOARD_SIZE} words it points to. Get it to pick the{" "}
            <strong>highlighted</strong> one.
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>One guess per set, {total} sets per level.</li>
            <li>The surer the judge is, the more points, up to {MAX_POINTS}.</li>
            <li>No naming it or spelling it out. Describe it.</li>
          </ul>
          <div className="border-y border-line py-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">Example</p>
            <p className="mt-1">
              Target <strong>Sacré-Cœur</strong>, among ten Paris landmarks:
            </p>
            {(
              [
                ["paris", 0, "the judge picks the Eiffel Tower"],
                ["montmartre", 10, "the judge is sure it's Sacré-Cœur"],
              ] as const
            ).map(([word, pts, why]) => (
              <p key={word} className="mt-2 flex items-center gap-2.5">
                <span
                  className="flex size-8 shrink-0 items-center justify-center font-mono text-sm font-bold"
                  style={{ backgroundColor: tone(pts), color: "var(--on-tone)" }}
                >
                  {pts}
                </span>
                <span>
                  <span className="font-semibold uppercase">{word}</span>{" "}
                  <span className="text-muted">{why}</span>
                </span>
              </p>
            ))}
          </div>
          <p className="text-sm text-muted">New level every day. Play any level from the grid icon.</p>
        </div>
      </Modal>

      <LevelsModal
        open={modal === "levels"}
        onClose={() => setModal(null)}
        levels={levels}
        dailyId={dailyId}
        current={puzzle.id}
      />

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
