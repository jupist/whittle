"use client";

import type { GuessResult } from "./types";

export interface DayState {
  /** One result per round, in order; null until that round is played. */
  results: (GuessResult | null)[];
}

export interface Stats {
  played: number;
  totalPoints: number;
  bestScore: number;
  currentStreak: number;
  maxStreak: number;
  lastPlayedId?: string;
}

const DAY_KEY = (id: string) => `whittle:v2:day:${id}`;
const STATS_KEY = "whittle:v2:stats";

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: game still works for this session */
  }
}

export function loadDay(id: string, rounds: number): DayState {
  const saved = read<DayState>(DAY_KEY(id));
  const results = Array.from({ length: rounds }, (_, i) => saved?.results?.[i] ?? null);
  return { results };
}

export function saveDay(id: string, state: DayState) {
  write(DAY_KEY(id), state);
}

export function loadStats(): Stats {
  return (
    read<Stats>(STATS_KEY) ?? { played: 0, totalPoints: 0, bestScore: 0, currentStreak: 0, maxStreak: 0 }
  );
}

function previousDay(id: string): string {
  const d = new Date(`${id}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Record a finished level. Called once per level (a level can't be re-finished).
 * Only the daily level moves the streak: consecutive days completed.
 */
export function recordFinish(id: string, score: number, daily: boolean): Stats {
  const s = loadStats();
  s.played += 1;
  s.totalPoints += score;
  s.bestScore = Math.max(s.bestScore, score);
  if (daily && s.lastPlayedId !== id) {
    s.currentStreak = s.lastPlayedId === previousDay(id) ? s.currentStreak + 1 : 1;
    s.maxStreak = Math.max(s.maxStreak, s.currentStreak);
    s.lastPlayedId = id;
  }
  write(STATS_KEY, s);
  return s;
}

/** Streak shown on load: broken if the last finished day was before yesterday. */
export function liveStreak(s: Stats, todayId: string): number {
  if (!s.lastPlayedId) return 0;
  if (s.lastPlayedId === todayId || s.lastPlayedId === previousDay(todayId)) return s.currentStreak;
  return 0;
}
