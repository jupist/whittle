import { notFound } from "next/navigation";
import Game from "@/components/Game";
import { getActivePuzzle, getByNumber, levelList, toPublic } from "@/lib/puzzles";

export const dynamic = "force-dynamic";

export default async function LevelPage({ params }: { params: Promise<{ n: string }> }) {
  const { n } = await params;
  const puzzle = /^\d+$/.test(n) ? getByNumber(Number(n)) : null;
  if (!puzzle) notFound();
  return <Game key={puzzle.id} puzzle={toPublic(puzzle)} levels={levelList()} dailyId={getActivePuzzle().id} />;
}
