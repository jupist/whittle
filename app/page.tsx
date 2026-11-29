import Game from "@/components/Game";
import { getActivePuzzle, levelList, toPublic } from "@/lib/puzzles";

// Re-render on every request so the board rolls over at UTC midnight.
export const dynamic = "force-dynamic";

export default function Page() {
  const daily = getActivePuzzle();
  return <Game key={daily.id} puzzle={toPublic(daily)} levels={levelList()} dailyId={daily.id} />;
}
